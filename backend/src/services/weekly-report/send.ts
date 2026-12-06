import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { INotificationModuleService, MedusaContainer } from "@medusajs/framework/types"

import { ADMIN_PUBLIC_URL, BACKEND_URL, WEEKLY_REPORT_RECIPIENTS } from "../../lib/constants"
import { EmailTemplates } from "../../modules/email-notifications/templates"
import { addDays, buildWeeklyReport, lastCompleteWeekEnd } from "./build"
import { collectSearchAndTraffic, loadWeeklyOrders, REPORT_WEEKS } from "./collect"
import { renderWeeklyCharts } from "./charts"

export const resolveWeeklyReportRecipients = (raw = WEEKLY_REPORT_RECIPIENTS): string[] =>
  (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.includes("@"))

/**
 * Builds the report for the last complete week and emails it, charts as
 * inline images. `to` overrides WEEKLY_REPORT_RECIPIENTS (manual sends).
 */
export async function sendWeeklyReport(
  container: MedusaContainer,
  options: { to?: string[]; weekEnd?: string } = {}
): Promise<{ sent: number; recipients: string[]; period?: string }> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const recipients = options.to ?? resolveWeeklyReportRecipients()
  if (!recipients.length) {
    logger.info("weekly-report: no recipients (WEEKLY_REPORT_RECIPIENTS unset), skipped")
    return { sent: 0, recipients }
  }

  const weekEnd = options.weekEnd ?? lastCompleteWeekEnd(new Date())
  const from = addDays(weekEnd, -(REPORT_WEEKS * 7 - 1))
  const [traffic, orders] = await Promise.all([
    collectSearchAndTraffic(weekEnd),
    loadWeeklyOrders(
      container.resolve(ContainerRegistrationKeys.QUERY),
      container.resolve(ContainerRegistrationKeys.PG_CONNECTION),
      from,
      weekEnd
    ),
  ])
  const report = buildWeeklyReport({ ...traffic, orders })
  const charts = await renderWeeklyCharts(report)

  const notifications: INotificationModuleService = container.resolve(Modules.NOTIFICATION)
  let sent = 0
  for (const to of recipients) {
    try {
      await notifications.createNotifications({
        to,
        channel: "email",
        template: EmailTemplates.WEEKLY_REPORT,
        attachments: charts.map((c) => ({
          filename: `${c.id}.png`,
          content: c.png.toString("base64"),
          content_type: "image/png",
          disposition: "inline",
          id: c.id,
        })),
        data: {
          emailOptions: { subject: `SC Prints weekly report: ${report.period.label}` },
          report,
          charts: charts.map(({ id, alt, width, height }) => ({ id, alt, width, height })),
          adminUrl: ADMIN_PUBLIC_URL?.trim() || BACKEND_URL,
        },
      })
      sent += 1
    } catch (err: any) {
      logger.error(`weekly-report: failed to send to ${to}: ${err?.message ?? err}`)
    }
  }
  return { sent, recipients, period: report.period.label }
}
