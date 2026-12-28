import { priceRises, type CostRow } from "../price-rises"

const row = (product_id: string, sku: string, cost: number): CostRow => ({
  product_id,
  sku,
  cost,
  handle: `h-${product_id}`,
  title: product_id,
  code: "5001",
})

describe("priceRises", () => {
  it("lists a product once, at its biggest rise, biggest first", () => {
    const rows = [row("tee", "s", 500), row("tee", "xl", 600), row("tee", "xxl", 700), row("hood", "h", 2000)]
    const now = new Map([["s", 5.5], ["xl", 8], ["xxl", 7], ["h", 25]])
    expect(priceRises(rows, now)).toEqual([
      { product_id: "hood", handle: "h-hood", title: "hood", code: "5001", from: 20, to: 25, variants: 1 },
      { product_id: "tee", handle: "h-tee", title: "tee", code: "5001", from: 6, to: 8, variants: 2 },
    ])
  })

  it("ignores same, cheaper, missing and unpriced", () => {
    const rows = [row("a", "same", 1010), row("b", "cheaper", 1000), row("c", "gone", 1000), row("d", "nocost", 0)]
    expect(priceRises(rows, new Map([["same", 10.1], ["cheaper", 9], ["nocost", 5]]))).toEqual([])
  })
})
