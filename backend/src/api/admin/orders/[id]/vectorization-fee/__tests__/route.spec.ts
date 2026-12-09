const calls: Record<string, any[]> = { begin: [], add: [], request: [], confirm: [], cancel: [] }
let addFails = false
// Looked up when a workflow runs, not when the mock is hoisted above these declarations.
const mockWorkflow = (key: string) => () => ({
  run: async (args: any) => {
    calls[key].push(args.input)
    if (key === "add" && addFails) throw new Error("add failed")
  },
})
jest.mock("@medusajs/medusa/core-flows", () => ({
  beginOrderEditOrderWorkflow: (...a: any[]) => mockWorkflow("begin")(...(a as [])),
  orderEditAddNewItemWorkflow: (...a: any[]) => mockWorkflow("add")(...(a as [])),
  requestOrderEditRequestWorkflow: (...a: any[]) => mockWorkflow("request")(...(a as [])),
  confirmOrderEditRequestWorkflow: (...a: any[]) => mockWorkflow("confirm")(...(a as [])),
  cancelBeginOrderEditWorkflow: (...a: any[]) => mockWorkflow("cancel")(...(a as [])),
}))
jest.mock("../../../../../../lib/audit-log", () => ({ writeAudit: jest.fn(async () => {}) }))

import { POST } from "../route"

const design = { customizerDesign: { requiresVectorization: true } }
const run = async (items: any[], body: Record<string, unknown>) => {
  const req: any = {
    params: { id: "order_1" },
    body,
    auth_context: { actor_id: "user_1" },
    scope: { resolve: () => ({ graph: async () => ({ data: [{ id: "order_1", display_id: 171, items }] }) }) },
  }
  const res: any = { json: jest.fn() }
  await POST(req, res)
  return res.json.mock.calls[0]?.[0]
}

beforeEach(() => {
  for (const k of Object.keys(calls)) calls[k] = []
  addFails = false
})

describe("POST /admin/orders/:id/vectorization-fee", () => {
  it("adds one GST-inclusive fee line through an order edit", async () => {
    const out = await run([{ id: "li_1", metadata: design }], { amount: "80", label: "Full redraw" })
    expect(out).toEqual({ order_id: "order_1", amount: 80 })
    expect(calls.add[0].items).toEqual([
      {
        title: "Artwork vectorization service (Full redraw)",
        quantity: 1,
        unit_price: 80,
        is_tax_inclusive: true,
        metadata: { vectorization_for_order: true, added_by_staff: true },
      },
    ])
    expect(calls.confirm).toHaveLength(1)
    expect(calls.cancel).toHaveLength(0)
  })

  it("refuses a second fee and orders that never asked for vectorization", async () => {
    await expect(
      run([{ id: "li_1", metadata: design }, { id: "li_2", metadata: { vectorization_for_order: true } }], { amount: 30 })
    ).rejects.toThrow("already on this order")
    await expect(run([{ id: "li_1", metadata: {} }], { amount: 30 })).rejects.toThrow("No line")
    await expect(run([{ id: "li_1", metadata: design }], { amount: 0 })).rejects.toThrow()
    expect(calls.begin).toHaveLength(0)
  })

  it("cancels the order edit when adding the line fails", async () => {
    addFails = true
    await expect(run([{ id: "li_1", metadata: design }], { amount: 30 })).rejects.toThrow("add failed")
    expect(calls.cancel).toEqual([{ order_id: "order_1" }])
    expect(calls.confirm).toHaveLength(0)
  })
})
