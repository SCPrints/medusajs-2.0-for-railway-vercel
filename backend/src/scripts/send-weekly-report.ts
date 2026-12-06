import { ExecArgs } from "@medusajs/framework/types"

import { resolveWeeklyReportRecipients, sendWeeklyReport } from "../services/weekly-report/send"

/**
 * Sends the weekly report now, whatever WEEKLY_REPORT_ENABLED says.
 *   npx medusa exec src/scripts/send-weekly-report.js
 * WEEKLY_REPORT_TO=a@b.com,c@d.com sends to those inboxes instead of
 * WEEKLY_REPORT_RECIPIENTS; WEEK_END=YYYY-MM-DD (a Sunday) picks another week.
 */
export default async function sendWeeklyReportNow({ container }: ExecArgs) {
  const to = process.env.WEEKLY_REPORT_TO ? resolveWeeklyReportRecipients(process.env.WEEKLY_REPORT_TO) : undefined
  const result = await sendWeeklyReport(container, { to, weekEnd: process.env.WEEK_END || undefined })
  console.log(`weekly-report: sent ${result.sent} of ${result.recipients.length} (${result.period ?? "nothing sent"})`)
}
