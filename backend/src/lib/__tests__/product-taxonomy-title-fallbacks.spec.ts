import {
  applyTitleFallbacks,
  classifyFashionBizProduct,
  isShortSleeveMistype,
  inferDemographicTagFromTitle,
  inferTypeFromTitle,
} from "../product-taxonomy"

describe("inferTypeFromTitle", () => {
  it("returns null for empty / blank input", () => {
    expect(inferTypeFromTitle("")).toBeNull()
    expect(inferTypeFromTitle("   ")).toBeNull()
    expect(inferTypeFromTitle(null)).toBeNull()
    expect(inferTypeFromTitle(undefined)).toBeNull()
  })

  it("picks the garment-type word at the END of the title (right-to-left)", () => {
    expect(inferTypeFromTitle("Parcel Tote")).toBe("Bags")
    expect(inferTypeFromTitle("Womens Venture Short Sleeve Polo")).toBe("Polos")
    expect(inferTypeFromTitle("Botany Kids Polos - N3307")).toBe("Polos")
    expect(inferTypeFromTitle("Mens Classic Premium Crew Tee")).toBe("T-Shirts")
  })

  it("prefers longer multi-word matches at the same anchor", () => {
    // "long sleeve shirt" → Longsleeves should beat "shirt" → Shirts
    expect(inferTypeFromTitle("Mens Long Sleeve Shirt")).toBe("Longsleeves")
    // Hyphenated "T-Shirt" tokenises to "t" + "shirt", so we need the
    // space-form alias "long sleeve t shirt" → Longsleeves to win over
    // the rightmost 2-gram "t shirt" → T-Shirts. Both forms are now in
    // `PRODUCT_TYPE_ALIASES` so this matches.
    expect(inferTypeFromTitle("Womens Long Sleeve T-Shirt")).toBe("Longsleeves")
    expect(inferTypeFromTitle("Mens Long Sleeve Tee")).toBe("Longsleeves")
  })

  it("handles hyphens and slashes as token separators", () => {
    expect(inferTypeFromTitle("AS Colour T-Shirt")).toBe("T-Shirts")
    // Singlets and Tanks are now distinct canonical types (split from the
    // old compound "Singlets / Tanks" — see PRODUCT_TYPE_ALIASES comment).
    // Right-to-left scanning picks the rightmost head noun, so:
    expect(inferTypeFromTitle("Tank/Singlet")).toBe("Singlets")
    expect(inferTypeFromTitle("Singlet/Tank")).toBe("Tanks")
    // "1/4 Zip" is tokenised to "1 4 zip"; the "/" alias alone never matched.
    expect(inferTypeFromTitle("Mawson Mens 1/4 Zip Top")).toBe("Sweatshirts")
  })

  it("knows sweaters and AS Colour's cuffless track pants", () => {
    expect(inferTypeFromTitle("Mawson Mens 1/4 Zip Sweater - 1534")).toBe("Sweatshirts")
    expect(inferTypeFromTitle("3044 Kids Relax Cuffless")).toBe("Trackpants")
  })

  it("ignores punctuation and trailing style codes", () => {
    expect(inferTypeFromTitle("Bayview Lady Shirt - 2906T")).toBe("Shirts")
    expect(inferTypeFromTitle("Botany Kids Polos | N3307")).toBe("Polos")
  })

  it("returns null when no garment-type word is present", () => {
    expect(inferTypeFromTitle("Some Unbranded Mystery Item")).toBeNull()
    expect(inferTypeFromTitle("XYZ 12345")).toBeNull()
  })

  it("logs unknowns to unknownLog when provided", () => {
    const log: string[] = []
    inferTypeFromTitle("Some Unbranded Mystery Item", log)
    expect(log.length).toBe(1)
    expect(log[0]).toContain("Some Unbranded Mystery Item")
  })
})

describe("inferDemographicTagFromTitle", () => {
  it("detects womens cues", () => {
    expect(inferDemographicTagFromTitle("Womens Venture Polo")).toBe("Women")
    expect(inferDemographicTagFromTitle("Ladies Bayview Shirt")).toBe("Women")
    expect(inferDemographicTagFromTitle("Lady Shirt 3/4 Sleeve")).toBe("Women")
  })

  it("detects mens cues", () => {
    expect(inferDemographicTagFromTitle("Mens Classic Polo")).toBe("Men")
    expect(inferDemographicTagFromTitle("Men's Crew Tee")).toBe("Men")
  })

  it("detects kids cues — including boys/girls/toddler/baby variants", () => {
    expect(inferDemographicTagFromTitle("Botany Kids Polos")).toBe("Kids")
    expect(inferDemographicTagFromTitle("Youth Tee")).toBe("Kids")
    expect(inferDemographicTagFromTitle("Toddler Singlet")).toBe("Kids")
    expect(inferDemographicTagFromTitle("Baby Onesie")).toBe("Kids")
    expect(inferDemographicTagFromTitle("Boys T-Shirt")).toBe("Kids")
    expect(inferDemographicTagFromTitle("Girls Polo")).toBe("Kids")
  })

  it("kids cues win over womens/mens cues (defensive bias)", () => {
    // Unrealistic but the resolution should still be deterministic.
    expect(inferDemographicTagFromTitle("Womens Kids Polo")).toBe("Kids")
  })

  it("returns null when no demographic cue is present", () => {
    expect(inferDemographicTagFromTitle("Parcel Tote")).toBeNull()
    expect(inferDemographicTagFromTitle("Bayview Polo")).toBeNull()
    expect(inferDemographicTagFromTitle("")).toBeNull()
    expect(inferDemographicTagFromTitle(null)).toBeNull()
  })

  it("does not match partial words", () => {
    // "Gentle Touch Polo" shouldn't trip the mens regex on "Gent"
    expect(inferDemographicTagFromTitle("Gentle Touch Polo")).toBeNull()
    // "Kidnap Prevention Tee" (hypothetical) shouldn't trip kids on "Kid"
    expect(inferDemographicTagFromTitle("Kidnap Prevention Tee")).toBeNull()
  })
})

describe("applyTitleFallbacks", () => {
  it("fills missing productType from the title", () => {
    const result = applyTitleFallbacks(
      { productType: null, tags: [] },
      "Parcel Tote"
    )
    expect(result.productType).toBe("Bags")
  })

  it("does not overwrite an existing productType", () => {
    const result = applyTitleFallbacks(
      { productType: "Hoodies", tags: [] },
      "Parcel Tote" // would infer Bags
    )
    expect(result.productType).toBe("Hoodies")
  })

  it("appends a demographic tag inferred from the title", () => {
    const result = applyTitleFallbacks(
      { productType: "Polos", tags: [] },
      "Womens Venture Short Sleeve Polo"
    )
    expect(result.tags).toContain("Women")
  })

  it("does not duplicate a demographic tag already present", () => {
    const result = applyTitleFallbacks(
      { productType: "Polos", tags: ["Women"] },
      "Womens Venture Short Sleeve Polo"
    )
    expect(result.tags.filter((t) => t === "Women").length).toBe(1)
  })

  it("does not mutate the input", () => {
    const input = { productType: null, tags: ["Cotton"] }
    const result = applyTitleFallbacks(input, "Womens Polo")
    expect(input.productType).toBeNull()
    expect(input.tags).toEqual(["Cotton"])
    expect(result.productType).toBe("Polos")
    expect(result.tags).toEqual(["Cotton", "Women"])
  })

  it("auto-tags Unisex on genderless product types when no demographic was inferred", () => {
    // Bags / Aprons / Headwear / Socks / Accessories titles rarely carry a
    // Mens / Womens / Kids cue, so without this fallback they'd vanish from
    // every audience browse on the storefront.
    expect(
      applyTitleFallbacks({ productType: null, tags: [] }, "Parcel Tote")
    ).toEqual({ productType: "Bags", tags: ["Unisex"] })
    expect(
      applyTitleFallbacks({ productType: null, tags: [] }, "Canvas Half Apron")
    ).toEqual({ productType: "Aprons", tags: ["Unisex"] })
    expect(
      applyTitleFallbacks({ productType: "Headwear", tags: [] }, "Classic 6-Panel Cap")
    ).toEqual({ productType: "Headwear", tags: ["Unisex"] })
  })

  it("does NOT add Unisex when a demographic tag (Men/Women/Kids) is already present", () => {
    // E.g. a kid's apron — Kids was already set by the supplier classifier,
    // so we must not over-tag.
    const result = applyTitleFallbacks(
      { productType: "Aprons", tags: ["Kids"] },
      "Junior Cooking Apron"
    )
    expect(result.tags).toEqual(["Kids"])
  })

  it("does NOT add Unisex when the inferred demographic from the title fires", () => {
    // "Mens Cooler Bag" — inference adds Men, so Unisex would be redundant.
    const result = applyTitleFallbacks(
      { productType: null, tags: [] },
      "Mens Cooler Bag"
    )
    expect(result.productType).toBe("Bags")
    expect(result.tags).toEqual(["Men"])
  })

  it("does NOT auto-tag Unisex on apparel product types — they need an explicit gender", () => {
    // Polos / T-Shirts / Hoodies are gendered cuts. If the title gives no
    // cue, we leave the tag blank rather than guess Unisex.
    const polos = applyTitleFallbacks(
      { productType: "Polos", tags: [] },
      "Bayview Polo"
    )
    expect(polos.tags).toEqual([])

    const hoodies = applyTitleFallbacks(
      { productType: "Hoodies", tags: [] },
      "Classic Pullover Hood"
    )
    expect(hoodies.tags).toEqual([])
  })

  it("auto-tags Unisex on AS Colour apparel when no demographic was found anywhere", () => {
    // AS Colour designs the bulk of their catalog as unisex (Staple Tee,
    // Heavy Tee, Premium Hood). Absent gender field in their API is
    // intentional, so we default Unisex when the title doesn't gainsay it.
    const tee = applyTitleFallbacks(
      { productType: "T-Shirts", tags: [] },
      "Staple Tee",
      undefined,
      "as-colour"
    )
    expect(tee.tags).toEqual(["Unisex"])

    const hood = applyTitleFallbacks(
      { productType: "Hoodies", tags: [] },
      "Premium Hood",
      undefined,
      "as-colour"
    )
    expect(hood.tags).toEqual(["Unisex"])
  })

  it("AS Colour brand handle does NOT override explicit Mens / Womens / Kids cues", () => {
    // "Womens Maple Tee" — title says Women, so we should tag Women not Unisex.
    const womens = applyTitleFallbacks(
      { productType: "T-Shirts", tags: [] },
      "Womens Maple Tee",
      undefined,
      "as-colour"
    )
    expect(womens.tags).toEqual(["Women"])

    // Classifier already returned a tag — brand handle must not overwrite.
    const preTagged = applyTitleFallbacks(
      { productType: "T-Shirts", tags: ["Men"] },
      "Maple Tee",
      undefined,
      "as-colour"
    )
    expect(preTagged.tags).toEqual(["Men"])
  })

  it("does NOT auto-tag Unisex for non-AS-Colour brand handles", () => {
    // FashionBiz / Aussie Pacific products carry explicit gender via the
    // API — absence of a demographic there is a data gap, not a unisex
    // default. We surface those untagged.
    const fb = applyTitleFallbacks(
      { productType: "Polos", tags: [] },
      "Venture Polo",
      undefined,
      "syzmik"
    )
    expect(fb.tags).toEqual([])

    const ap = applyTitleFallbacks(
      { productType: "Shirts", tags: [] },
      "Bayview Shirt",
      undefined,
      "aussie-pacific"
    )
    expect(ap.tags).toEqual([])

    // No brand handle passed → same as before, no default Unisex.
    const none = applyTitleFallbacks(
      { productType: "T-Shirts", tags: [] },
      "Maple Tee"
    )
    expect(none.tags).toEqual([])
  })

  it("handles the three screenshot cases from the audit", () => {
    // AS Colour: Parcel Tote — API gave us nothing. Now defaults to Unisex
    // so it actually shows up in the storefront audience browse.
    expect(
      applyTitleFallbacks({ productType: null, tags: [] }, "Parcel Tote")
    ).toEqual({ productType: "Bags", tags: ["Unisex"] })

    // FashionBiz: Womens Venture Short Sleeve Polo — API gave us nothing
    expect(
      applyTitleFallbacks(
        { productType: null, tags: [] },
        "Womens Venture Short Sleeve Polo"
      )
    ).toEqual({ productType: "Polos", tags: ["Women"] })

    // Aussie Pacific: Botany Kids Polos — API already produced both fields
    expect(
      applyTitleFallbacks(
        { productType: "Polos", tags: ["Kids"] },
        "Botany Kids Polos - N3307"
      )
    ).toEqual({ productType: "Polos", tags: ["Kids"] })
  })
})

describe("type fallbacks found on live DNC / Ramo products (Dec 2026)", () => {
  it("ignores what a title says is not included", () => {
    expect(
      inferTypeFromTitle("Duratex Cotton Duck Weave Cargo Pants - knee pads not included")
    ).toBe("Pants")
    expect(inferTypeFromTitle("Knee Pads")).toBe("Accessories")
  })

  it("uses a garment tag when the title names no garment", () => {
    expect(
      applyTitleFallbacks({ productType: null, tags: ["Men", "Polo", "Cotton Pique with Piping"] }, "Men's / Unisex Cotton Pique Knit With Piping").productType
    ).toBe("Polos")
    // A demographic tag alone is not a garment type.
    expect(applyTitleFallbacks({ productType: null, tags: ["Women"] }, "Something Else").productType).toBeNull()
  })
})

// Dec 2026: ~70 live polos/shirts sat in the Shorts menus because "Short Sleeve" ended their titles.
describe("short sleeve is sleeve length, not Shorts", () => {
  it.each([
    ["Polyester Cotton Work Shirt - Short Sleeve", "Shirts"],
    ["HiVis Two Tone Cool Breathe Polo Shirt, Short Sleeve", "Polos"],
    ["Traditional Chef Jacket - Short Sleeve", "Jackets"],
    ["Taslon Shorts", "Shorts"],
    ["Mens Twin Flap Pocket Cotton Chambray - Short Sleeve", "Shirts"],
    ["Chambray Bib Apron", "Aprons"],
  ])("%s → %s", (title, type) => {
    expect(applyTitleFallbacks({ productType: null, tags: [] }, title, []).productType).toBe(type)
  })

  it("FashionBiz 'Short Sleeve' tag doesn't type the garment", () => {
    expect(classifyFashionBizProduct({ slug: "p9000", tags: ["Short Sleeve", "Polos"] } as any).productType).toBe("Polos")
  })

  it("FashionBiz 'shirts and polos' category defers to a tag naming one garment", () => {
    const tags = ["short sleeve", "industrial", "shirts and polos", "syzmik-shirts"]
    expect(classifyFashionBizProduct({ slug: "zw115", tags } as any).productType).toBe("Shirts")
    expect(classifyFashionBizProduct({ slug: "x", tags: ["shirts and polos"] } as any).productType).toBe("Polos")
  })

  it("spots products already typed Shorts this way", () => {
    expect(isShortSleeveMistype("Shorts", "Mens Oceana Short Sleeve Polo")).toBe(true)
    expect(isShortSleeveMistype("Shorts", "Cargo Shorts - short sleeve shirt sold separately")).toBe(false)
    expect(isShortSleeveMistype("Polos", "Mens Short Sleeve Polo")).toBe(false)
  })
})

describe("FashionBiz industry field names the garment (Biz Care, Dec 2026)", () => {
  // Real tags + industry from FashionBiz's API, 5 Dec 2026.
  it.each([
    ["cs950ls", ["aged care", "veterinary", "short sleeve", "daisy print", "shirts", "shirting and tops", "healthwear", "women"], "Tunic", "Tunics"],
    ["ck045lc", ["knitwear", "women", "cardigans", "dentistry", "healthwear", "women"], "Cardigan", "Cardigans"],
    ["cl145ls", ["bottoms", "skirts", "separates", "women"], "Functional Skirt", "Skirts"],
    ["cl956ls", ["nursing", "allied health", "bottoms", "cargo", "separates", "women"], "Functional Skirt", "Skirts"],
    ["rgs307l", ["skirt", "female", "suiting", "women"], "Business Skirt", "Skirts"],
    ["cl957ls", ["nursing", "allied health", "bottoms", "cargo", "separates", "women"], "Functional Short", "Shorts"],
    ["zh320", ["male", "industrial", "shirts and polos", "men"], "High Visibility Polo;Polo", "Polos"],
    ["cst152ms", ["scrubs", "men"], null, "Scrub Tops"],
  ])("%s → %s", (slug, tags, industry, type) => {
    const r = classifyFashionBizProduct({ slug, tags, industry } as any)
    expect(applyTitleFallbacks(r, "", []).productType).toBe(type)
  })
})

describe("FashionBiz industry is skipped when vague or mixed", () => {
  // Real tags, industry and titles from FashionBiz's API, 5 Dec 2026.
  it.each([
    // Three garments listed: tags decide.
    ["zt475", ["hi vis non taped", "long sleeve", "industrial", "outerwear"], "Hi Visibility Fleece, Shirt;Shirt;Hoodie", "Unisex Hi Vis Crew Sweatshirt", "Sweatshirts"],
    // "Accessories" covers caps as well as buttons: the title decides.
    ["ch238", ["hospitality"], "Accessories", "Chef Cap", "Headwear"],
    ["zv697", ["unisex", "industrial"], "Hi Visibility Vest", "Unisex Hi Vis NSW Rail Vest", "Jackets"],
  ])("%s → %s", (slug, tags, industry, title, type) => {
    const r = classifyFashionBizProduct({ slug, tags, industry } as any)
    expect(applyTitleFallbacks(r, title, []).productType).toBe(type)
  })
})
