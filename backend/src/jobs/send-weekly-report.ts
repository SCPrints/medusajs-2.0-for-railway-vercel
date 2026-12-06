import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { WEEKLY_REPORT_ENABLED } from "../lib/constants"
import { sendWeeklyReport } from "../services/weekly-report/send"

/**
 * Weekly search + traffic report email. Wednesday, not Monday: Search Console
 * dates run on US Pacific time and fill in over a day or two, so Sunday's
 * Google numbers are only complete by Tuesday night Sydney time.
 * Off unless WEEKLY_REPORT_ENABLED=true.
 */
export default async function sendWeeklyReportJob(container: MedusaContainer) {
  if (!WEEKLY_REPORT_ENABLED) return
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const { sent, recipients, period } = await sendWeeklyReport(container)
    logger.info(`send-weekly-report: sent ${sent}/${recipients.length} (${period ?? "no period"})`)
  } catch (err: any) {
    logger.error(`send-weekly-report: ${err?.message ?? err}`)
  }
}

export const config = {
  name: "send-weekly-report",
  // Tuesday 20:00 UTC = Wednesday 07:00 Sydney in summer, 06:00 in winter.
  schedule: "0 20 * * 2",
}
