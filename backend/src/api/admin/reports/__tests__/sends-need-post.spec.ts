// Review 2-27: report pages sent customer emails from a GET link (?send=1), and the
// admin sign-in cookie goes with a link opened from another site.
const sendWinback = jest.fn(async () => ({ sent: 1 }))
const sendReorder = jest.fn(async () => ({ sent: 1 }))
const sendDigest = jest.fn(async () => ({ sent: 1, recipients: [] }))
jest.mock("../../../../services/churn-queue/send-winback", () => ({ sendWinbackEmails: (...a: any[]) => sendWinback(...a) }))
jest.mock("../../../../services/churn-queue/build-queue", () => ({ buildChurnQueue: async () => [] }))
jest.mock("../../../../services/reorder-reminders/send-reminders", () => ({ sendReorderReminders: (...a: any[]) => sendReorder(...a) }))
jest.mock("../../../../services/reorder-reminders/build-candidates", () => ({ buildReorderCandidates: async () => [] }))
jest.mock("../../../../services/monthly-digest/send-digest", () => ({
  sendMonthlyDigest: (...a: any[]) => sendDigest(...a),
  resolveDigestRecipients: () => [],
}))
jest.mock("../../../../services/monthly-digest/build-digest", () => ({ buildMonthlyDigest: async () => ({}) }))

import * as churn from "../churn-queue/route"
import * as digest from "../monthly-digest/route"
import * as reorder from "../reorder-reminders/route"

const req = (query: Record<string, string> = {}) => ({ query, scope: { resolve: () => console } }) as any
const res = () => {
  const r: any = { statusCode: 200 }
  r.status = jest.fn((c: number) => ((r.statusCode = c), r))
  r.json = jest.fn((b: any) => ((r.body = b), r))
  return r
}

describe("report sends need a POST", () => {
  beforeEach(() => [sendWinback, sendReorder, sendDigest].forEach((m) => m.mockClear()))

  it.each([
    ["churn-queue", churn, sendWinback],
    ["reorder-reminders", reorder, sendReorder],
    ["monthly-digest", digest, sendDigest],
  ])("%s: GET ?send=1 sends nothing; POST sends", async (_name, route: any, send) => {
    const g = res()
    await route.GET(req({ send: "1" }), g)
    expect(g.statusCode).toBe(405)
    expect(send).not.toHaveBeenCalled()

    const p = res()
    await route.POST(req(), p)
    expect(p.statusCode).toBe(200)
    expect(send).toHaveBeenCalledTimes(1)
  })
})
