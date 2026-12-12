import { orderLinesChangedOnQuote, quoteLinesMissingFromOrder } from "../quote-order-lines"

describe("quoteLinesMissingFromOrder", () => {
  it("finds shipping added after conversion on an order with no quote_line_id links (order #126)", () => {
    const lines = [
      { id: "a", title: "DTF Setup", quantity: 1, unit_price: 30 },
      { id: "b", title: "DTF Gangsheet Pirate 1m", quantity: 1, unit_price: 50 }, // renamed after conversion
      { id: "c", title: "Shipping", quantity: 1, unit_price: 15 },
    ]
    const items = [
      { title: "DTF Setup", quantity: 1, unit_price: 30, metadata: {} },
      { title: "DTF Gangsheet Pirate", quantity: 1, unit_price: { numeric: 50 }, metadata: {} },
    ]
    expect(quoteLinesMissingFromOrder(lines, items).map((l) => l.id)).toEqual(["c"])
  })

  it("matches by quote_line_id exactly, so a same-priced new line still counts as new", () => {
    const lines = [
      { id: "a", title: "Setup", quantity: 1, unit_price: 30 },
      { id: "b", title: "Rush fee", quantity: 1, unit_price: 30 },
    ]
    const items = [{ title: "Setup", quantity: 1, unit_price: 30, metadata: { quote_line_id: "a" } }]
    expect(quoteLinesMissingFromOrder(lines, items).map((l) => l.id)).toEqual(["b"])
  })

  it("counts postage that conversion made the order's shipping as on the order (no second postage)", () => {
    const lines = [
      { id: "a", title: "Tee", quantity: 10, unit_price: 25 },
      { id: "p", title: "Postage", quantity: 1, unit_price: 28 },
      { id: "r", title: "Rush fee", quantity: 1, unit_price: 30 },
    ]
    const items = [{ title: "Tee", quantity: 10, unit_price: 25, metadata: { quote_line_id: "a" } }]
    const shipping = [{ data: { source: "quote", quote_line_id: "p" } }]
    expect(quoteLinesMissingFromOrder(lines, items, shipping).map((l) => l.id)).toEqual(["r"])
    expect(quoteLinesMissingFromOrder(lines, items).map((l) => l.id)).toEqual(["p", "r"])
  })

  it("treats a legacy design group split by Enter sizes as on the order", () => {
    const lines = [{ id: "a", title: "Tee", quantity: 20, unit_price: 25, group_id: "g1" }]
    const items = [
      { title: "Tee", variant_id: "v_m", quantity: 10, unit_price: 25, metadata: { group_id: "g1" } },
      { title: "Tee", variant_id: "v_l", quantity: 10, unit_price: 25, metadata: { group_id: "g1" } },
    ]
    expect(quoteLinesMissingFromOrder(lines, items)).toEqual([])
  })

  it("each legacy order line matches only one quote line", () => {
    const lines = [
      { id: "a", title: "Setup", quantity: 1, unit_price: 30 },
      { id: "b", title: "Setup", quantity: 1, unit_price: 30 },
    ]
    const items = [{ title: "Setup", quantity: 1, unit_price: 30, metadata: {} }]
    expect(quoteLinesMissingFromOrder(lines, items).map((l) => l.id)).toEqual(["b"])
  })

  it("ignores blank and zero-quantity lines", () => {
    const lines = [
      { id: "a", title: "", quantity: 1, unit_price: 5 },
      { id: "b", title: "Thing", quantity: 0, unit_price: 5 },
    ]
    expect(quoteLinesMissingFromOrder(lines, [])).toEqual([])
  })
})

describe("orderLinesChangedOnQuote", () => {
  const item = (id: string, qid: string, quantity: number, unit_price: unknown, title = "DTF - OQP") => ({
    id,
    title,
    quantity,
    unit_price,
    metadata: { quote_line_id: qid },
  })

  it("carries a price changed on the quote to the order (order #180: $44.99 → $45)", () => {
    const lines = [{ id: "q1", title: "DTF - OQP", quantity: 4, unit_price: 45 }]
    expect(orderLinesChangedOnQuote(lines, [item("i1", "q1", 4, { value: "44.99" })])).toEqual([
      { item_id: "i1", title: "DTF - OQP", from_quantity: 4, from_unit_price: 44.99, quantity: 4, unit_price: 45 },
    ])
  })

  it("carries a quantity change, and nothing when quote and order agree", () => {
    const lines = [
      { id: "q1", title: "Setup", quantity: 1, unit_price: 30 },
      { id: "q2", title: "Bottles", quantity: 6, unit_price: 55 },
    ]
    const items = [item("i1", "q1", 1, 30, "Setup"), item("i2", "q2", 5, "55", "Bottles")]
    expect(orderLinesChangedOnQuote(lines, items).map((c) => [c.item_id, c.quantity, c.unit_price])).toEqual([["i2", 6, 55]])
  })

  it("takes a line off the order when its quote line was deleted", () => {
    const changes = orderLinesChangedOnQuote([], [item("i1", "q1", 4, 44.99)])
    expect(changes.map((c) => [c.item_id, c.quantity])).toEqual([["i1", 0]])
  })

  it("never reprices a line Enter sizes split, but takes the whole split off when deleted", () => {
    const items = [item("m", "q1", 10, 25, "Tee M"), item("x", "q1", 2, 28, "Tee 2XL")]
    expect(orderLinesChangedOnQuote([{ id: "q1", title: "Tee", quantity: 12, unit_price: 26 }], items)).toEqual([])
    expect(orderLinesChangedOnQuote([], items).map((c) => c.item_id)).toEqual(["m", "x"])
  })

  it("leaves unlinked, already-removed and unpriced lines alone", () => {
    const lines = [{ id: "q1", title: "Tee", quantity: null, unit_price: null }]
    const items = [
      { id: "i0", title: "Vectorization", quantity: 1, unit_price: 30, metadata: {} },
      item("i1", "q1", 4, 20, "Tee"),
      item("i2", "gone", 0, 20, "Old"),
    ]
    expect(orderLinesChangedOnQuote(lines, items)).toEqual([])
  })
})
