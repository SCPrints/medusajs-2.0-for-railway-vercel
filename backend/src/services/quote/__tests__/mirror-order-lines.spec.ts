import { mirrorOrderLinesToQuote } from "../add-lines-to-order"

/** Screen reprice on an order made from a quote: the quote takes the new figures, so Update order can't undo them. */
describe("mirrorOrderLinesToQuote", () => {
  const setup = (items: any[]) => {
    const saved: any[] = []
    const quote = {
      id: "qt_1",
      line_items: { items: [
        { id: "a", title: "Screen tee", quantity: 20, unit_price: 18, total: 360 },
        { id: "s", title: "Screen setup", quantity: 2, unit_price: 39, total: 78 },
        { id: "z", title: "Split tee", quantity: 10, unit_price: 20, total: 200 },
      ] },
    }
    const services: Record<string, any> = {
      order: { retrieveOrder: async () => ({ id: "order_1", metadata: { quote_id: "qt_1" }, items }) },
      quote: { retrieveQuote: async () => quote, updateQuotes: async (u: any[]) => saved.push(...u) },
    }
    return { saved, container: { resolve: (k: string) => services[k] } as any }
  }

  it("copies the new price and screen count onto the quote lines", async () => {
    const { saved, container } = setup([
      { id: "i1", metadata: { quote_line_id: "a" } },
      { id: "i2", metadata: { quote_line_id: "s" } },
    ])
    expect(await mirrorOrderLinesToQuote(container, "order_1", [{ item_id: "i1", quantity: 20, unit_price: 19.5 }, { item_id: "i2", quantity: 3 }])).toBe(2)
    const lines = saved[0].line_items.items
    expect(lines[0]).toMatchObject({ id: "a", unit_price: 19.5, total: 390 })
    expect(lines[1]).toMatchObject({ id: "s", quantity: 3, unit_price: 39, total: 117 })
    expect(lines[2]).toMatchObject({ id: "z", unit_price: 20 })
  })

  it("leaves a quote line Enter sizes split, and orders not made from a quote", async () => {
    const split = setup([{ id: "i3", metadata: { quote_line_id: "z" } }, { id: "i4", metadata: { quote_line_id: "z" } }])
    expect(await mirrorOrderLinesToQuote(split.container, "order_1", [{ item_id: "i3", unit_price: 22 }])).toBe(0)
    expect(split.saved).toEqual([])
  })
})
