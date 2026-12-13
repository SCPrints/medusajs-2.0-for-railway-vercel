// Review 2-31: a job shipped weeks ago and never marked Delivered counted as
// "currently breaching" for ever, so the breach alert kept firing.
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()
const orders = [
  {
    id: "order_shipped",
    display_id: 1,
    status: "pending",
    created_at: daysAgo(50),
    metadata: {
      production_stage: "shipped",
      production_stage_history: [
        { stage: "received", changed_at: daysAgo(45) },
        { stage: "in_production", changed_at: daysAgo(44) },
        { stage: "shipped", changed_at: daysAgo(42) },
      ],
    },
  },
  {
    id: "order_stuck",
    display_id: 2,
    status: "pending",
    created_at: daysAgo(40),
    metadata: {
      production_stage: "in_production",
      production_stage_history: [
        { stage: "received", changed_at: daysAgo(39) },
        { stage: "in_production", changed_at: daysAgo(38) },
      ],
    },
  },
]

jest.mock("../../../../lib/reports/orders", () => ({
  ...jest.requireActual("../../../../lib/reports/orders"),
  loadOrdersOr500: async () => orders,
}))

import { GET } from "../sla-breach/route"

describe("SLA breach: shipped is finished", () => {
  it("lists the stuck job but not the shipped one", async () => {
    const res: any = { json: jest.fn((b: any) => b), status: jest.fn(() => res) }
    await GET({ query: {}, scope: { resolve: () => ({}) } } as any, res)
    const body = res.json.mock.calls[0][0]
    const ids = body.currently_breaching.map((c: any) => c.order_id)
    expect(ids).toContain("order_stuck")
    expect(ids).not.toContain("order_shipped")
  })
})
