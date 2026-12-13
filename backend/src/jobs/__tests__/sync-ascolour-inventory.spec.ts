import { sumStockBySku } from "../sync-ascolour-inventory"

// Review 2-24: the delta's changed rows were summed as the whole stock.
describe("sumStockBySku", () => {
  const full = [
    { sku: "5001-BLK-M", quantity: 100 }, // warehouse A, unchanged
    { sku: "5001-BLK-M", quantity: 0 }, // warehouse B, just sold out
    { sku: "5001-WHT-M", quantity: 7 },
    { sku: "5002-NAV-L", warehouses: [{ available: 3 }, { available: 4 }] },
  ]

  it("totals every warehouse row of the changed sizes only", () => {
    const out = sumStockBySku(full, new Set(["5001-BLK-M", "5002-NAV-L"]))
    expect(Object.fromEntries(out)).toEqual({ "5001-BLK-M": 100, "5002-NAV-L": 7 })
  })

  it("totals everything with no filter", () => {
    expect(sumStockBySku(full).get("5001-WHT-M")).toBe(7)
  })
})
