import { cleanProductTitle } from "../product-title"

describe("cleanProductTitle", () => {
  it("fixes the broken DNC titles seen live", () => {
    expect(cleanProductTitle("Ladies HiVis 2 Tone Cool-Breeze Cott on        Sh irt - Long Sleeve")).toBe(
      "Ladies HiVis 2 Tone Cool-Breeze Cotton Shirt - Long Sleeve"
    )
    expect(cleanProductTitle("Classic Mini (Check) Houndstooth\nB.Sh irt - Short sleeve")).toBe(
      "Classic Mini (Check) Houndstooth B.Shirt - Short sleeve"
    )
    expect(cleanProductTitle("Ladies Stretch Yarn Dyed Contrast Stripe Sh irts - 3/4 Sleeve")).toBe(
      "Ladies Stretch Yarn Dyed Contrast Stripe Shirts - 3/4 Sleeve"
    )
  })

  it("leaves good titles alone", () => {
    for (const t of ["Cotton Shirt", "Men's Short Sleeve Polo", "Cottonwood Tee"]) expect(cleanProductTitle(t)).toBe(t)
  })
})
