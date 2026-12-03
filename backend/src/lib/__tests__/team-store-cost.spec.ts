import { embroideryCostExMajor, fullColourFloorExMajor } from "../quote-pricing"
import { decorationCosts, printSizeFor } from "../team-store-cost"

describe("team store decoration costs", () => {
  it("picks the smallest print size the artwork fits, either way up", () => {
    expect(printSizeFor(10, 2.1)).toBe("up_to_a6")
    expect(printSizeFor(15, 10)).toBe("up_to_a6")
    expect(printSizeFor(24, 11.1)).toBe("up_to_a4")
    expect(printSizeFor(29, 42)).toBe("up_to_a3")
    expect(printSizeFor(38, 48)).toBe("oversize")
  })

  it("costs prints from the DTF floor and embroidery from a stitch estimate, inc GST", () => {
    const [print, emb, screen] = decorationCosts(
      [
        { side: "front", method: "print", width_cm: 10, height_cm: 2.1 },
        { side: "back", method: "embroidery", width_cm: 6, height_cm: 9 },
        { side: "left_sleeve", method: "screen", width_cm: 8, height_cm: 8 },
      ],
      1
    )
    expect(print).toMatchObject({ detail: "A6", cost: Math.round(fullColourFloorExMajor("up_to_a6", 0) * 1.1 * 100) / 100 })
    // 6 × 9 cm × 120 = 6,480 → 6,500 stitches
    expect(emb).toMatchObject({ detail: "about 6,500 stitches", cost: Math.round(embroideryCostExMajor(6500, 1) * 1.1 * 100) / 100 })
    expect(screen.cost).toBeNull()
  })

  it("never costs embroidery below 3,000 stitches", () => {
    const [small] = decorationCosts([{ side: "front", method: "embroidery", width_cm: 2, height_cm: 2 }], 10)
    expect(small.detail).toBe("about 3,000 stitches")
  })
})
