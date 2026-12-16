// Medusa's workflows as spies. Hoisted above the unit-under-test import.
const run = (name: string) => jest.fn(async (_: any): Promise<any> => ({ result: name === "begin" ? { id: "ordch_1", version: 4 } : {} }))
const flows = {
  begin: run("begin"),
  addItems: run("addItems"),
  actions: run("actions"),
  taxLines: run("taxLines"),
  request: run("request"),
  confirm: run("confirm"),
  cancel: run("cancel"),
}
jest.mock("@medusajs/medusa/core-flows", () => ({
  beginOrderEditOrderWorkflow: () => ({ run: flows.begin }),
  orderEditAddNewItemWorkflow: () => ({ run: flows.addItems }),
  createOrderChangeActionsWorkflow: () => ({ run: flows.actions }),
  updateOrderTaxLinesWorkflow: () => ({ run: flows.taxLines }),
  requestOrderEditRequestWorkflow: () => ({ run: flows.request }),
  confirmOrderEditRequestWorkflow: () => ({ run: flows.confirm }),
  cancelBeginOrderEditWorkflow: () => ({ run: flows.cancel }),
  orderEditUpdateItemQuantityWorkflow: () => ({ run: jest.fn() }),
}))
jest.mock("../../../lib/audit-log", () => ({ writeAudit: jest.fn(async () => undefined) }))

import { addQuoteLinesToOrder } from "../add-lines-to-order"

/** Order #184: postage added on the quote after conversion went on as an item, so shipping read $0. */
describe("addQuoteLinesToOrder: postage", () => {
  const setup = () => {
    const quote = {
      id: "qt_1",
      metadata: { order_id: "order_1" },
      line_items: { items: [
        { id: "fee", title: "Artwork fee", quantity: 1, unit_price: 25 },
        { id: "post", title: "Postage", quantity: 1, unit_price: 15 },
      ] },
    }
    const orders = {
      retrieveOrder: jest.fn(async () => ({ id: "order_1", display_id: 184, metadata: { delivery_method: "delivery" }, items: [], shipping_methods: [] })),
      createOrderShippingMethods: jest.fn(async (rows: any[]) => rows.map((r, i) => ({ id: `ordsm_${i}`, amount: r.amount }))),
      deleteOrderShippingMethods: jest.fn(async () => undefined),
    }
    const services: Record<string, any> = {
      quote: { retrieveQuote: async () => quote },
      order: orders,
      fulfillment: { listShippingOptions: async () => [{ id: "so_scp" }] },
    }
    return { orders, container: { resolve: (k: string) => services[k] } as any }
  }
  beforeEach(() => Object.values(flows).forEach((f) => f.mockClear()))

  it("puts postage on as the order's shipping, in the same edit as the other lines", async () => {
    const { orders, container } = setup()
    await addQuoteLinesToOrder(container, { quoteId: "qt_1", lineIds: ["fee", "post"] })

    expect(flows.addItems.mock.calls[0][0].input.items.map((i: any) => i.title)).toEqual(["Artwork fee"])
    expect(orders.createOrderShippingMethods).toHaveBeenCalledWith([
      { name: "Postage", amount: 15, is_tax_inclusive: true, shipping_option_id: "so_scp", data: { source: "quote", quote_line_id: "post" }, order_id: "order_1", version: 4 },
    ])
    expect(flows.actions.mock.calls[0][0].input).toEqual([
      { action: "SHIPPING_ADD", reference: "order_shipping_method", reference_id: "ordsm_0", amount: 15, order_change_id: "ordch_1", order_id: "order_1" },
    ])
    expect(flows.taxLines.mock.calls[0][0].input).toEqual({ order_id: "order_1", shipping_method_ids: ["ordsm_0"] })
    expect(flows.confirm).toHaveBeenCalled()
    expect(flows.cancel).not.toHaveBeenCalled()
  })

  it("deletes the new method and cancels the edit when its action can't be made", async () => {
    const { orders, container } = setup()
    flows.actions.mockRejectedValueOnce(new Error("boom"))
    await expect(addQuoteLinesToOrder(container, { quoteId: "qt_1", lineIds: ["post"] })).rejects.toThrow("boom")

    expect(flows.addItems).not.toHaveBeenCalled()
    expect(orders.deleteOrderShippingMethods).toHaveBeenCalledWith(["ordsm_0"])
    expect(flows.cancel).toHaveBeenCalled()
    expect(flows.confirm).not.toHaveBeenCalled()
  })
})
