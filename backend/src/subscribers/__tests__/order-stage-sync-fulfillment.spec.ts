import { pickBestLocation, splitByShipping, toNum } from "../order-stage-sync-fulfillment"

describe("pickBestLocation", () => {
  it("returns undefined when there is nothing to pick", () => {
    expect(pickBestLocation([])).toBeUndefined()
    expect(pickBestLocation([{ location_id: null }])).toBeUndefined()
  })

  it("picks the location covering the most items", () => {
    expect(
      pickBestLocation([
        { location_id: "sloc_au" },
        { location_id: "sloc_ascolour" },
        { location_id: "sloc_ascolour" },
      ])
    ).toBe("sloc_ascolour")
  })

  // Order #41: the only level is at the supplier warehouse, and its
  // reservations were released when AS Colour shipped it.
  it("picks the single supplier location when it is the only one", () => {
    expect(pickBestLocation([{ location_id: "sloc_ascolour" }])).toBe(
      "sloc_ascolour"
    )
  })

  it("breaks ties deterministically rather than by row order", () => {
    const a = pickBestLocation([{ location_id: "sloc_b" }, { location_id: "sloc_a" }])
    const b = pickBestLocation([{ location_id: "sloc_a" }, { location_id: "sloc_b" }])
    expect(a).toBe("sloc_a")
    expect(a).toBe(b)
  })
})

describe("toNum", () => {
  it("passes plain numbers through", () => {
    expect(toNum(3)).toBe(3)
    expect(toNum(0)).toBe(0)
  })

  // query.graph returns quantities undecorated — a raw BigNumber-ish
  // object rather than the number retrieveOrder would hand back.
  it("unwraps raw BigNumber-ish values", () => {
    expect(toNum({ value: "2" })).toBe(2)
    expect(toNum({ value: 5 })).toBe(5)
  })

  it("parses numeric strings", () => {
    expect(toNum("4")).toBe(4)
  })

  it("falls back when there is no usable number", () => {
    expect(toNum(undefined)).toBe(0)
    expect(toNum(null)).toBe(0)
    expect(toNum({})).toBe(0)
    expect(toNum("abc", 1)).toBe(1)
    expect(toNum(NaN, 1)).toBe(1)
    expect(toNum(undefined, 1)).toBe(1)
  })
})

// Medusa rejects a fulfillment that mixes the two kinds. Since 2.23.1 a garment
// with no stock record needs shipping, so a garment + setup-fee order is mixed.
describe("splitByShipping", () => {
  it("keeps one group when every line is the same kind", () => {
    expect(splitByShipping([{ id: "a", quantity: 1, requires_shipping: true }, { id: "b", quantity: 2, requires_shipping: true }])).toEqual([
      [{ id: "a", quantity: 1 }, { id: "b", quantity: 2 }],
    ])
    expect(splitByShipping([{ id: "fee", quantity: 1 }])).toEqual([[{ id: "fee", quantity: 1 }]])
  })

  it("puts shipped lines and service lines in separate groups", () => {
    expect(
      splitByShipping([
        { id: "tee", quantity: 10, requires_shipping: true },
        { id: "setup", quantity: 1, requires_shipping: false },
      ])
    ).toEqual([[{ id: "tee", quantity: 10 }], [{ id: "setup", quantity: 1 }]])
  })

  it("returns nothing for nothing", () => {
    expect(splitByShipping([])).toEqual([])
  })
})
