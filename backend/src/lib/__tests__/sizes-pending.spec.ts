import {
  colourFromAnySizeTitle,
  isAsColourLine,
  isAussiePacificLine,
  isSizesPendingLine,
  onlyVariantFor,
  quoteLineNeedsSizes,
  shortSizes,
  sizeChoices,
  sizeSplitError,
  sizesPendingFromQuoteLine,
  sizesPendingUnits,
  stillNeedsBlanks,
} from "../sizes-pending"

describe("colour of a waiting line", () => {
  it("reads it from the pricer title when the line has none", () => {
    expect(colourFromAnySizeTitle("Staple Tee — BLACK (any size)")).toBe("BLACK")
    expect(colourFromAnySizeTitle("Crew shirts — JB's Street Spider Polo, Black/Orange (any size)")).toBe("Black/Orange")
    expect(colourFromAnySizeTitle("Staple Tee — BLACK / M")).toBeNull()
    expect(sizesPendingFromQuoteLine({ colour: "Navy", title: "Tee — BLACK (any size)" }).colour).toBe("Navy")
    expect(sizesPendingFromQuoteLine({ title: "Tee — BLACK (any size)" }).colour).toBe("BLACK")
  })
})

describe("size choices", () => {
  const tee = [
    { id: "b_s", title: "BLACK / S" },
    { id: "w_s", title: "WHITE / S" },
    { id: "b_m", title: "BLACK / M" },
  ]
  it("lists the sizes of the line's colour only", () => {
    expect(sizeChoices(tee, "black")).toEqual([{ variant_id: "b_s", size: "S" }, { variant_id: "b_m", size: "M" }])
    expect(sizeChoices(tee, "Red")).toEqual([])
  })
  it("treats a single size as no size to choose", () => {
    expect(onlyVariantFor(tee, "WHITE")).toBe("w_s")
    expect(onlyVariantFor(tee, "BLACK")).toBeNull()
    expect(onlyVariantFor([{ id: "bag", title: "One Size" }], null)).toBe("bag")
  })
})

describe("shortSizes", () => {
  it("names the sizes the stock can't cover, ignoring untracked ones", () => {
    const want = [
      { variant_id: "s", size: "S", quantity: 4 },
      { variant_id: "l", size: "L", quantity: 4 },
      { variant_id: "x", size: "4XL", quantity: 9 },
    ]
    expect(shortSizes(want, new Map<string, number | null>([["s", 100], ["l", 0], ["x", null]]))).toEqual([{ size: "L", available: 0 }])
  })
})

describe("sizeSplitError", () => {
  const allowed = new Set(["s", "m"])
  const e = (variant_id: string, quantity: number, unit_price = 42.74) => ({ variant_id, quantity, unit_price })
  it("accepts sizes that add up to the line", () => {
    expect(sizeSplitError(10, [e("s", 4), e("m", 6), e("m", 0)], allowed)).toBeNull()
  })
  it("refuses the wrong total, unknown sizes, repeats and missing prices", () => {
    expect(sizeSplitError(10, [e("s", 4)], allowed)).toBe("The sizes add up to 4, the line is 10.")
    expect(sizeSplitError(10, [e("x", 10)], allowed)).toMatch(/isn't this garment/)
    expect(sizeSplitError(10, [e("s", 5), e("s", 5)], allowed)).toMatch(/twice/)
    expect(sizeSplitError(10, [e("s", 10, NaN)], allowed)).toMatch(/price/)
    expect(sizeSplitError(10, [], allowed)).toMatch(/at least one/)
  })
})

describe("quoteLineNeedsSizes", () => {
  it("is true for a garment with no variant", () => {
    expect(quoteLineNeedsSizes({ product_handle: "as-colour-classic-tee-5026" })).toBe(true)
    expect(quoteLineNeedsSizes({ product_id: "prod_1" })).toBe(true)
  })
  it("is true for a pricer Any line, even with the first size's variant saved", () => {
    expect(quoteLineNeedsSizes({ id: "jp_r_row1:any", variant_id: "v_s", product_id: "prod_1" })).toBe(true)
    expect(quoteLineNeedsSizes({ sizes_pending: true, product_id: "prod_1" })).toBe(true)
  })
  it("is false for real sizes, fee lines and customer-supplied garments", () => {
    expect(quoteLineNeedsSizes({ id: "jp_r_row1:M", variant_id: "v_m", product_id: "prod_1" })).toBe(false)
    expect(quoteLineNeedsSizes({ id: "01ABC" })).toBe(false)
    // A fee line that happens to carry an ":any" id (thread spools on order #130).
    expect(quoteLineNeedsSizes({ id: "01M76CRFR9NNBM1HAM9D1HXANE:any" })).toBe(false)
    expect(quoteLineNeedsSizes({ id: "jp_r_row1:any", variant_id: "v", product_handle: "custom-service-line" })).toBe(false)
  })
})

describe("sizesPendingUnits", () => {
  it("counts only pending lines", () => {
    const pending = { quantity: 5, metadata: { sizes_pending: { product_id: null, product_handle: "x", colour: null } } }
    const fee = { quantity: 1, metadata: { quote_custom_line: true } }
    expect(isSizesPendingLine(pending)).toBe(true)
    expect(isSizesPendingLine(fee)).toBe(false)
    expect(sizesPendingUnits([pending, fee, { quantity: 2, metadata: null }])).toBe(5)
  })
})

describe("isAsColourLine", () => {
  it("goes by the product handle, so Legend Life hats with the same SKU shape stay out", () => {
    expect(isAsColourLine({ variant_sku: "5001-BLACK-M", product_handle: "as-colour-staple-tee-5001" })).toBe(true)
    expect(isAsColourLine({ variant_sku: "7000-BL", product_handle: "legend-black-cap-7000" })).toBe(false)
    expect(isAsColourLine({ variant_sku: "1300-BLK-S", product_handle: "aussie-pacific-1300" })).toBe(false)
    // No handle on the line (old orders): the SKU shape still decides.
    expect(isAsColourLine({ variant_sku: "5001-BLACK-M" })).toBe(true)
    expect(isAsColourLine({ variant_sku: "X", metadata: { ascolour: { sku: "X" } }, product_handle: "custom" })).toBe(true)
    expect(isAsColourLine({ variant_sku: null, product_handle: "as-colour-staple-tee-5001" })).toBe(false)
  })
})

describe("isAussiePacificLine", () => {
  it("finds online AP orders by their product handle, and needs a SKU", () => {
    expect(isAussiePacificLine({ variant_sku: "1001-BLK-M", product_handle: "aussie-pacific-1001" })).toBe(true)
    expect(isAussiePacificLine({ variant_sku: "1001-BLK-M", metadata: { product_handle: "aussie-pacific-1001" } })).toBe(true)
    expect(isAussiePacificLine({ variant_sku: "X", metadata: { aussiepacific: { sku: "X" } } })).toBe(true)
    expect(isAussiePacificLine({ variant_sku: "5001-BLK-M", product_handle: "ascolour-staple-tee-5001" })).toBe(false)
    expect(isAussiePacificLine({ variant_sku: null, product_handle: "aussie-pacific-1001" })).toBe(false)
  })
})

describe("stillNeedsBlanks", () => {
  it("is true only while nothing is ordered and the job hasn't gone to print", () => {
    expect(stillNeedsBlanks({ blanks: "not_started", downstream: "received" })).toBe(true)
    // Ordered by hand on the job page: must not show as unsent.
    expect(stillNeedsBlanks({ blanks: "ordered", downstream: "received" })).toBe(false)
    expect(stillNeedsBlanks({ blanks: "arrived", downstream: "received" })).toBe(false)
    // Sent to print or shipped without the blanks track being moved.
    expect(stillNeedsBlanks({ blanks: "not_started", downstream: "in_production" })).toBe(false)
    expect(stillNeedsBlanks({ blanks: "not_started", downstream: "shipped" })).toBe(false)
  })
})
