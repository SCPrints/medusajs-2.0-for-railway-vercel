import { getCustomerLtv } from "../get-ltv"

// Review 2-28: lifetime value read the order `total`, which adds GST on top of
// GST-inclusive prices, and counted fully refunded orders.
describe("getCustomerLtv", () => {
  const orders = [
    // $1,400 of real orders; the decorated total reads 10% high.
    { id: "o1", total: 770, currency_code: "aud", status: "pending", created_at: "2026-10-01T00:00:00Z", summary: { current_order_total: 700, paid_total: 700, refunded_total: 0 } },
    { id: "o2", total: 770, currency_code: "aud", status: "completed", created_at: "2026-11-01T00:00:00Z", summary: { current_order_total: 700, paid_total: 700, refunded_total: 0 } },
    // Fully refunded: not spend.
    { id: "o3", total: 550, currency_code: "aud", status: "pending", created_at: "2026-11-05T00:00:00Z", summary: { current_order_total: 500, paid_total: 500, refunded_total: 500 } },
  ]
  const container: any = { resolve: () => ({ graph: async () => ({ data: orders }) }) }

  it("sums the summary totals of orders still going ahead", async () => {
    const ltv = await getCustomerLtv(container, "cus_1", { now: new Date("2026-12-13T00:00:00Z") })
    expect(ltv.lifetime_value).toBeCloseTo(1400, 2)
  })
})
