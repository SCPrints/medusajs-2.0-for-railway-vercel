import { Modules } from "@medusajs/framework/utils"

import { POST } from "../route"
import { ASCOLOUR_MODULE } from "../../../../../../modules/ascolour"
import { mergeOrderMetadata } from "../../../../../../lib/order-metadata"

jest.mock("../../../../../../lib/order-metadata", () => ({ mergeOrderMetadata: jest.fn() }))
jest.mock("../../../../../../lib/mark-blanks-ordered", () => ({ markBlanksOrdered: jest.fn(async () => {}) }))
jest.mock("../../../../../../lib/posthog", () => ({ getPostHog: () => null }))

const merge = mergeOrderMetadata as jest.Mock

/** A scope with one order, a lock that runs one job per key at a time, and a slow AS Colour. */
const buildScope = () => {
  const order: { id: string; display_id: number; metadata: Record<string, unknown> } = {
    id: "order_1",
    display_id: 190,
    metadata: { note: "keep me" },
  }
  merge.mockReset()
  merge.mockImplementation(async (_c: unknown, _id: string, patch: Record<string, unknown>) => {
    order.metadata = { ...order.metadata, ...patch }
  })
  const createDropshipOrder = jest.fn(async () => {
    await new Promise((r) => setTimeout(r, 20))
    return { id: "ASC-77", status: "Pending" }
  })
  const queues = new Map<string, Promise<unknown>>()
  const services: Record<string, unknown> = {
    [Modules.ORDER]: { retrieveOrder: async () => ({ ...order, metadata: { ...order.metadata } }) },
    [Modules.LOCKING]: {
      execute: (key: string, job: () => Promise<unknown>) => {
        const run = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(job)
        queues.set(key, run)
        return run
      },
    },
    [ASCOLOUR_MODULE]: {
      getOptions: () => ({ default_shipping_method: "Courier", workshop_address: { company: "SC Prints" } }),
      createDropshipOrder,
    },
  }
  return { order, createDropshipOrder, scope: { resolve: (key: string) => services[key] } }
}

const send = (scope: unknown) => {
  const res = { json: jest.fn() }
  const req = {
    scope,
    params: { id: "order_1" },
    body: { overrideItems: [{ sku: "5001-WHITE-M", warehouse: "SYD", quantity: 12 }] },
  }
  return POST(req as any, res as any).then(() => res)
}

describe("POST /admin/orders/:id/send-to-ascolour", () => {
  it("places one supplier order when the button is clicked twice", async () => {
    const { scope, order, createDropshipOrder } = buildScope()

    const results = await Promise.allSettled([send(scope), send(scope)])

    expect(createDropshipOrder).toHaveBeenCalledTimes(1)
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"])
    expect(String((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason?.message)).toMatch(
      /already sent to AS Colour as ASC-77/
    )
    expect(order.metadata.ascolour_order_id).toBe("ASC-77")
  })

  it("writes only its own details, so other changes to the order survive", async () => {
    const { scope } = buildScope()
    await send(scope)
    const patch = merge.mock.calls[0][2]
    expect(Object.keys(patch).sort()).toEqual([
      "ascolour_last_error",
      "ascolour_order_id",
      "ascolour_sent_at",
      "ascolour_status",
    ])
  })
})
