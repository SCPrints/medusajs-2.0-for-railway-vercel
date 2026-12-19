import { NPS_REQUEST_DAYS_AFTER_DELIVERED } from "../../../lib/constants"
import { pickNpsOrders } from "../build-candidates"

const now = new Date("2026-12-19T00:00:00Z")
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString()
const ASK = NPS_REQUEST_DAYS_AFTER_DELIVERED

const order = (id: string, email: string, deliveredDaysAgo: number, extra: Record<string, unknown> = {}) => ({
  id,
  display_id: 1,
  email,
  status: "completed",
  metadata: {
    production_stage: "delivered",
    production_stage_changed_at: daysAgo(deliveredDaysAgo),
    production_stage_history: [{ stage: "delivered", changed_at: daysAgo(deliveredDaysAgo) }],
  },
  ...extra,
})

describe("pickNpsOrders", () => {
  it("asks once the ask day has passed, and not before", () => {
    const picked = pickNpsOrders([order("a", "a@x.com", ASK + 1), order("b", "b@x.com", ASK - 1)], now)
    expect(picked.map((c) => c.order_id)).toEqual(["a"])
  })

  it("never asks about an old delivery", () => {
    expect(pickNpsOrders([order("old", "a@x.com", ASK + 31)], now)).toEqual([])
  })

  it("sends one email to a customer with several delivered jobs: the latest", () => {
    const picked = pickNpsOrders(
      [order("first", "A@x.com", ASK + 9), order("latest", "a@x.com", ASK + 2), order("mid", "a@x.com", ASK + 5)],
      now
    )
    expect(picked.map((c) => c.order_id)).toEqual(["latest"])
  })

  it("reads the delivered date from the stage history, not the last track move", () => {
    const o = order("a", "a@x.com", ASK + 40)
    // A blanks-track move yesterday also moved production_stage_changed_at.
    o.metadata.production_stage_changed_at = daysAgo(ASK + 1)
    expect(pickNpsOrders([o], now)).toEqual([])
  })

  it("skips cancelled, fully refunded and already-asked orders", () => {
    const picked = pickNpsOrders(
      [
        order("cancelled", "a@x.com", ASK + 1, { status: "canceled" }),
        order("refunded", "b@x.com", ASK + 1, { summary: { paid_total: 100, refunded_total: 100 } }),
        { ...order("asked", "c@x.com", ASK + 1), metadata: { ...order("asked", "c@x.com", ASK + 1).metadata, nps_request_sent_at: daysAgo(1) } },
      ],
      now
    )
    expect(picked).toEqual([])
  })
})
