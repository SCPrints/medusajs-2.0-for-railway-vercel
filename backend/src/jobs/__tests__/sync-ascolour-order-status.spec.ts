jest.mock("../../lib/order-metadata", () => ({ mergeOrderMetadata: jest.fn() }))

import { mergeOrderMetadata } from "../../lib/order-metadata"
import syncAsColourOrderStatus from "../sync-ascolour-order-status"

describe("sync-ascolour-order-status", () => {
  it("writes only its own ascolour_* keys, never the order details it read earlier", async () => {
    const order = {
      id: "order_1",
      created_at: new Date().toISOString(),
      metadata: { ascolour_order_id: "AC1", ascolour_status: "Processing", artwork_stage: "awaiting_approval" },
    }
    const container: any = {
      resolve: (key: string) =>
        key === "logger"
          ? { info: jest.fn(), warn: jest.fn(), debug: jest.fn() }
          : key === "query"
          ? { graph: async () => ({ data: [order] }) }
          : {
              getClient: () => ({
                getOrder: async () => ({ status: "Shipped" }),
                getOrderShipments: async () => [],
              }),
            },
    }
    await syncAsColourOrderStatus(container)
    const patch = (mergeOrderMetadata as jest.Mock).mock.calls[0][2]
    expect(patch.ascolour_status).toBe("Shipped")
    expect(Object.keys(patch).every((k) => k.startsWith("ascolour_"))).toBe(true)
  })
})
