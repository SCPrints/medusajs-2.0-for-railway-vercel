import { withDroppedSkusZeroed } from "../supplier-dropped-skus"

// Review 2-23: Aussie Pacific and Legend Life never zeroed sizes they stopped listing.
describe("withDroppedSkusZeroed", () => {
  const ours = new Map([
    ["LL100", ["LL100-RED-S", "LL100-RED-M", "LL100-BLU-S"]],
    ["LL200", ["LL200-BLK-S"]],
  ])

  it("zeroes our sizes of an answered style that the answer left out", () => {
    const stock = new Map([
      ["LL100-RED-S", 12],
      ["LL100-RED-M", 3],
    ])
    const r = withDroppedSkusZeroed(stock, ours, new Set(["ll100"]))
    expect(r.zeroed).toEqual(["LL100-BLU-S"])
    expect(r.stockBySku.get("LL100-BLU-S")).toBe(0)
    expect(r.stockBySku.get("LL100-RED-S")).toBe(12)
  })

  it("leaves a style the supplier didn't answer for alone", () => {
    const r = withDroppedSkusZeroed(new Map([["LL100-RED-S", 1]]), ours, new Set(["LL100"]))
    expect(r.stockBySku.has("LL200-BLK-S")).toBe(false)
  })

  it("doesn't change the map it was given", () => {
    const stock = new Map([["LL100-RED-S", 1]])
    withDroppedSkusZeroed(stock, ours, new Set(["LL100"]))
    expect(stock.size).toBe(1)
  })
})
