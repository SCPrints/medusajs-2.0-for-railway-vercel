jest.mock("../../../lib/po-number", () => ({
  poNumberFromMetadata: () => null,
  resolveOrderPoNumber: async () => null,
}))

import { loadReceiptOrder } from "../service"
import { taxExemptStamp } from "../../../lib/tax-exempt"

const order = {
  id: "order_1",
  customer_id: "cus_1",
  currency_code: "aud",
  metadata: {},
  items: [{ title: "Tee", quantity: 1, unit_price: 110, is_tax_inclusive: true }],
  shipping_methods: [],
  summary: { current_order_total: 110 },
}
const container = (customerMeta: Record<string, unknown>) =>
  ({
    resolve: (key: string) =>
      key === "order"
        ? { retrieveOrder: async () => order }
        : key === "customer"
        ? { retrieveCustomer: async () => ({ id: "cus_1", metadata: customerMeta }) }
        : { graph: async () => ({ data: [] }) },
  }) as any

describe("taxExemptStamp", () => {
  it("only for an exempt customer", () => {
    expect(taxExemptStamp({ tax_exempt: true, tax_exempt_abn: "12 345" })).toEqual({
      tax_exempt: true,
      tax_exempt_reason: null,
      tax_exempt_abn: "12 345",
    })
    expect(taxExemptStamp({ tax_exempt: "yes" })).toBeNull()
  })
})

describe("loadReceiptOrder tax-exempt read-through", () => {
  it("the order-placed invoice shows no GST for an exempt customer before the stamp lands", async () => {
    const receipt: any = await loadReceiptOrder(container({ tax_exempt: true }), "order_1", { readThroughTaxExempt: true })
    expect(receipt.tax_total).toBe(0)
  })

  it("a later download keeps the order's own snapshot", async () => {
    const receipt: any = await loadReceiptOrder(container({ tax_exempt: true }), "order_1")
    expect(receipt.tax_total).toBeGreaterThan(0)
  })
})
