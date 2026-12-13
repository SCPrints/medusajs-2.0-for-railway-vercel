import { orderLinesChangedOnQuote, quoteLinesMissingFromOrder, shippingRemovedFromQuote } from "../quote-order-lines"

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

describe("shippingRemovedFromQuote", () => {
  const postage = { id: "ordsm_1", name: "Postage", amount: "15", data: { source: "quote", quote_line_id: "line_postage" } }

  it("takes off postage deleted from the quote after conversion (order #184)", () => {
    const lines = [{ id: "jp_tee", title: "Tee", quantity: 1, unit_price: 81.59 }]
    expect(shippingRemovedFromQuote(lines, [postage])).toEqual([
      { item_id: "ordsm_1", title: "Postage", from_quantity: 1, from_unit_price: 15, quantity: 0, unit_price: 15, reason: "deleted from the quote" },
    ])
  })

  it("treats postage set to quantity 0 as deleted, like conversion does", () => {
    const lines = [{ id: "line_postage", title: "Postage", quantity: 0, unit_price: 15 }]
    expect(shippingRemovedFromQuote(lines, [postage]).map((c) => c.item_id)).toEqual(["ordsm_1"])
  })

  it("keeps postage still on the quote, and shipping that didn't come from a quote line", () => {
    const lines = [{ id: "line_postage", title: "Postage", quantity: 1, unit_price: 20 }]
    const website = { id: "ordsm_2", name: "Standard Shipping", amount: { numeric: 12 }, data: {} }
    expect(shippingRemovedFromQuote(lines, [postage, website])).toEqual([])
  })
})

describe("pickup orders owe no postage (order #184)", () => {
  const postage = { id: "ordsm_1", name: "Postage", amount: 15, data: { quote_line_id: "p" } }
  const lines = [
    { id: "t", title: "Tee", quantity: 1, unit_price: 81.59 },
    { id: "p", title: "Postage", quantity: 1, unit_price: 15 },
  ]
  const items = [{ id: "i1", title: "Tee", quantity: 1, unit_price: 81.59, metadata: { quote_line_id: "t" } }]

  it("takes the postage off an order switched to pickup, saying why", () => {
    expect(shippingRemovedFromQuote(lines, [postage], { pickup: true })).toMatchObject([{ item_id: "ordsm_1", quantity: 0, reason: "customer picks up" }])
    expect(shippingRemovedFromQuote(lines, [postage])).toEqual([])
  })

  it("takes off postage that was added as a line while delivered, once it's back to pickup", () => {
    const withPostageItem = [...items, { id: "i2", title: "Postage", quantity: 1, unit_price: 15, metadata: { quote_line_id: "p" } }]
    expect(orderLinesChangedOnQuote(lines, withPostageItem, { pickup: true })).toMatchObject([{ item_id: "i2", quantity: 0, reason: "customer picks up" }])
    expect(orderLinesChangedOnQuote(lines, withPostageItem)).toEqual([])
  })

  it("doesn't offer quote postage as missing on a pickup order, but does once it's delivered", () => {
    expect(quoteLinesMissingFromOrder(lines, items, [], { pickup: true })).toEqual([])
    expect(quoteLinesMissingFromOrder(lines, items, []).map((l) => l.id)).toEqual(["p"])
  })
})

describe("orderLinesChangedOnQuote: wording and quantity 0", () => {
  const items = [{ id: "i1", title: "DTF - OQP", quantity: 4, unit_price: 45, metadata: { quote_line_id: "a", description: "Front only" } }]

  it("takes a line off when its quantity is set to 0 on the quote", () => {
    expect(orderLinesChangedOnQuote([{ id: "a", title: "DTF - OQP", quantity: 0, unit_price: 45 }], items)).toMatchObject([
      { item_id: "i1", quantity: 0, reason: "quantity 0 on the quote" },
    ])
  })

  it("carries a new title or description, with no money change", () => {
    const [c] = orderLinesChangedOnQuote([{ id: "a", title: "DTF - Oversized", description: "Front and back", quantity: 4, unit_price: 45 }], items)
    expect(c).toMatchObject({ item_id: "i1", quantity: 4, unit_price: 45, to_title: "DTF - Oversized", to_description: "Front and back" })
  })

  it("lists nothing when only the order's own wording matches the quote", () => {
    expect(orderLinesChangedOnQuote([{ id: "a", title: "DTF - OQP", description: "Front only", quantity: 4, unit_price: 45 }], items)).toEqual([])
  })

  it("leaves a line Enter sizes replaced with one size line alone (its own title and price)", () => {
    const sized = [{ id: "s1", title: "Staple Tee", variant_id: "v_m", quantity: 4, unit_price: 47, metadata: { quote_line_id: "a" } }]
    expect(orderLinesChangedOnQuote([{ id: "a", title: "Tee — sizes to come", quantity: 4, unit_price: 45 }], sized)).toEqual([])
  })
})
