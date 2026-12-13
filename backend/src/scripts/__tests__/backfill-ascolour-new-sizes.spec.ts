jest.mock("@medusajs/medusa/core-flows", () => ({}))

import { newSizesToAdd } from "../backfill-ascolour-variants"

describe("newSizesToAdd (review 2-16: no $0 sizes)", () => {
  const api = [{ sku: "5001-BLK-S" }, { sku: "5001-NEW-S" }, { sku: "5001-NEW-M" }, { sku: "5001-ZERO-S" }, { sku: "" }]
  const db = new Set(["5001-BLK-S"])
  const cost = new Map([
    ["5001-BLK-S", 8],
    ["5001-NEW-S", 8.5],
    ["5001-ZERO-S", 0],
  ])

  it("adds only new sizes with a cost above 0", () => {
    const { add, unpriced } = newSizesToAdd(api, db, cost)
    expect(add.map((v) => v.sku)).toEqual(["5001-NEW-S"])
    expect(unpriced.map((v) => v.sku)).toEqual(["5001-NEW-M", "5001-ZERO-S"])
  })
})
