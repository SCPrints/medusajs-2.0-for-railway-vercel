import * as React from "react"
// react-email's render() does a dynamic import Jest can't run; prerender waits for the same suspended parts.
import { prerender } from "react-dom/static"

jest.mock("../build-candidates", () => ({ buildReorderCandidates: jest.fn() }))
jest.mock("../../../lib/marketing-email", () => ({ shouldSendMarketingEmail: jest.fn(async () => ({ ok: true })) }))

import { buildReorderCandidates } from "../build-candidates"
import { generateEmailTemplate } from "../../../modules/email-notifications/templates"

// send-reminders reads STOREFRONT_URL when it loads; CI has no .env, so set it before requiring.
process.env.STOREFRONT_URL ||= "https://www.scprints.com.au"
const { sendReorderReminders } = require("../send-reminders") as typeof import("../send-reminders")

/**
 * The reorder reminder is ON in production but had never sent one by 13 Dec 2026 (no
 * customer was due yet). The staff quote alert failed every send for two months on a
 * payload its sender couldn't use, so this runs the job's own payload through the
 * template, as the Resend sender does, before a customer is first due one.
 */
describe("reorder reminder: the job's email renders", () => {
  it("sends a payload the template accepts, with a subject and the reorder link", async () => {
    ;(buildReorderCandidates as jest.Mock).mockResolvedValue([
      {
        customer_id: "cus_1",
        email: "pat@example.com",
        first_name: "Pat",
        last_order_id: "order_1",
        last_order_display_id: 142,
        last_order_at: "2026-10-01T00:00:00.000Z",
        last_order_total: 412.5,
        median_gap_days: 60,
        days_since_last: 73,
        order_count: 3,
        reorder_line_item_id: "ordli_1",
        country_code: "au",
        currency_code: "aud",
      },
    ])
    const sent: any[] = []
    const container = {
      resolve: (key: string) =>
        key === "logger"
          ? { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
          : { createNotifications: async (n: any) => sent.push(n), retrieveCustomer: jest.fn(), updateCustomers: jest.fn() },
    } as any

    const result = await sendReorderReminders(container)
    expect(result).toMatchObject({ sent: 1, failures: 0 })
    const [n] = sent
    expect(n.to).toBe("pat@example.com")
    expect(n.data.emailOptions.subject).toBe("Time to reorder? (your last was #142)")

    const { prelude } = await prerender(generateEmailTemplate(n.template, n.data) as React.ReactElement)
    const html = (await new Response(prelude).text()).replace(/<!-- -->/g, "")
    expect(html).toContain("Pat")
    expect(html).toContain(n.data.reminder.reorderUrl.replace(/&/g, "&amp;"))
    expect(html).toContain(n.data.unsubscribeUrl.replace(/&/g, "&amp;"))
  })
})
