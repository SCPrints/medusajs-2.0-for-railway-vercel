import { posOrderTotal } from "../checkout"

describe("posOrderTotal", () => {
  it("charges the summary total, not the graph's shipping-only total", () => {
    expect(posOrderTotal({ total: 0, summary: { current_order_total: 100 } } as any)).toBe(100)
  })

  it("prefers the raw summary value", () => {
    expect(
      posOrderTotal({ summary: { raw_current_order_total: { value: "89.5" }, current_order_total: 89.49 } })
    ).toBe(89.5)
  })

  it("refuses to guess when the order has no summary", () => {
    expect(() => posOrderTotal({ summary: null })).toThrow("no summary total")
  })
})
