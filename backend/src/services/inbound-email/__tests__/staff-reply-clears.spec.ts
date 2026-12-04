jest.mock("../../../lib/constants", () => ({
  CONTACT_NOTIFICATION_EMAIL: "info@example.com",
  ORDER_INBOX_DOMAIN: "jobs.example.com",
  SUPPORT_REPLY_TO_EMAIL: "info@example.com",
  RESEND_FROM_EMAIL: "SC Prints <orders@example.com>",
}))
jest.mock("../../attention/notify", () => ({
  clearAttention: jest.fn(async () => 1),
  raiseAttention: jest.fn(async () => ({ task_id: "tsk_1" })),
}))

import { clearAttention, raiseAttention } from "../../attention/notify"
import { recordInboundEmail } from "../record"

const container = {
  resolve: (key: string) =>
    ({
      logger: { info: () => {}, warn: () => {} },
      __pg_connection__: { raw: async () => ({ rows: [{ id: "order_01ABCDEFGHJKMN", display_id: 135, customer_id: "cus_1" }] }) },
    } as any)[key] ?? { createOrderComments: async () => ({}) },
} as any

const email = (from: string) => ({ from, to: ["inbox+ordabcdefghjkmn@jobs.example.com"], subject: "Re: proof", text: "Thanks" }) as any

describe("recordInboundEmail", () => {
  beforeEach(() => jest.clearAllMocks())

  // Dec 2026: staff answering from Gmail left "Reply to the customer" open, emailing daily.
  it("a staff reply from our domain closes the customer-waiting task", async () => {
    await recordInboundEmail(container, email("Sean <sean@example.com>"))
    expect(clearAttention).toHaveBeenCalledWith(container, expect.objectContaining({ kind: "customer_reply", order_id: "order_01ABCDEFGHJKMN" }))
    expect(raiseAttention).not.toHaveBeenCalled()
  })

  it("a customer email raises it", async () => {
    await recordInboundEmail(container, email("pat@club.org"))
    expect(raiseAttention).toHaveBeenCalled()
    expect(clearAttention).not.toHaveBeenCalled()
  })
})
