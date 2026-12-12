import {
  inferAudiences,
  resolveCategoryHandles,
  TREE,
  type InferenceContext,
} from "../shop-categories"

const ctx = (overrides: Partial<InferenceContext> = {}): InferenceContext => ({
  title: "",
  typeValue: null,
  tags: [],
  brandHandle: null,
  metadata: null,
  ...overrides,
})

describe("inferAudiences", () => {
  it("routes bottles to spirits exclusively", () => {
    expect(
      inferAudiences(ctx({ metadata: { product_class: "bottle" } }))
    ).toEqual(["spirits"])
  })

  it("routes accessory types exclusively (no gender)", () => {
    expect(inferAudiences(ctx({ title: "Mens Cap", typeValue: "Headwear" }))).toEqual(
      ["accessories"]
    )
    expect(inferAudiences(ctx({ title: "Denim Apron", typeValue: "Aprons" }))).toEqual(
      ["accessories"]
    )
  })

  it("infers demographic from title (mens / womens / kids)", () => {
    expect(inferAudiences(ctx({ title: "Mens Polo", typeValue: "Polos" }))).toEqual(["mens"])
    expect(inferAudiences(ctx({ title: "Womens Polo", typeValue: "Polos" }))).toEqual(["womens"])
    expect(inferAudiences(ctx({ title: "Kids Polo", typeValue: "Polos" }))).toEqual(["kids"])
  })

  it("recognises AS Colour's \"Wo's\" women's shorthand (not unisex)", () => {
    // "Wo's Heavy Hood" must route to womens only — previously it missed
    // KW_WOMENS and fell through to the unisex (mens + womens) default,
    // surfacing women's garments under /mens.
    expect(
      inferAudiences(ctx({ title: "Wo's Heavy Hood", typeValue: "Hoodies" }))
    ).toEqual(["womens"])
  })

  it("falls back to unisex (mens + womens) when no demographic cue", () => {
    expect(
      inferAudiences(ctx({ title: "Premium Polo", typeValue: "Polos" })).sort()
    ).toEqual(["mens", "womens"])
  })

  it("adds workwear audience for workwear-source brand", () => {
    const audiences = inferAudiences(
      ctx({
        title: "Womens Polo",
        typeValue: "Polos",
        brandHandle: "syzmik",
      })
    )
    expect(audiences).toContain("workwear")
    expect(audiences).toContain("womens")
  })

  it("adds workwear audience for Hi-Viz title (without workwear brand)", () => {
    const audiences = inferAudiences(
      ctx({ title: "Mens Hi-Vis Polo", typeValue: "Polos" })
    )
    expect(audiences).toContain("workwear")
    expect(audiences).toContain("mens")
  })

  it("adds corporates audience for corporates-source brand", () => {
    const audiences = inferAudiences(
      ctx({
        title: "Womens Business Shirt",
        typeValue: "Shirts",
        brandHandle: "biz-corporates",
      })
    )
    expect(audiences).toContain("corporates")
    expect(audiences).toContain("womens")
  })

  it("detects workwear via Industrial tag", () => {
    expect(
      inferAudiences(
        ctx({
          title: "Heavy Duty Polo",
          typeValue: "Polos",
          tags: ["Industrial"],
        })
      )
    ).toContain("workwear")
  })
})

describe("resolveCategoryHandles — multi-audience cross-listing", () => {
  it("a Biz Collection womens cardigan lands in corporates knitwear", () => {
    const handles = resolveCategoryHandles(
      ctx({ title: "Roma Womens Knit Cardigan", typeValue: "Cardigans", brandHandle: "biz-collection" })
    )
    expect(handles).toContain("corporates-knitwear")
  })

  it("Hi-Viz Womens Polo from Syzmik lands in 3 categories", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Womens Hi-Vis Polo",
        typeValue: "Polos",
        brandHandle: "syzmik",
      })
    ).sort()
    expect(handles).toContain("womens-polos")
    expect(handles).toContain("workwear-polos")
    expect(handles).toContain("workwear-hi-viz-polos")
  })

  it("Biz Corporates Mens Business Shirt lands in corporates + mens", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Business Shirt",
        typeValue: "Shirts",
        brandHandle: "biz-corporates",
      })
    )
    expect(handles).toContain("corporates-business-shirts")
    expect(handles).toContain("mens-business-shirts")
  })

  it("Mens Pocket Tee lands in t-shirts + pocket-tees (cross-sub)", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Pocket Tee",
        typeValue: "T-Shirts",
      })
    )
    expect(handles).toContain("mens-t-shirts")
    expect(handles).toContain("mens-pocket-tees")
  })

  it("Mens V-Neck Tee lands in t-shirts + v-necks", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens V-Neck Tee",
        typeValue: "T-Shirts",
      })
    )
    expect(handles).toContain("mens-t-shirts")
    expect(handles).toContain("mens-v-necks")
  })

  it("Mens Active Polo lands in polos + active-polos (fit-driven)", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Active Polo",
        typeValue: "Polos",
      })
    )
    expect(handles).toContain("mens-polos")
    expect(handles).toContain("mens-active-polos")
  })

  it("Womens Active Polo from FashionBiz (with fit=Active tag) lands in polos + active-polos", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Womens Stencil Polo",
        typeValue: "Polos",
        tags: ["Active Fit"],
      })
    )
    expect(handles).toContain("womens-polos")
    expect(handles).toContain("womens-active-polos")
  })

  it("Mens Quarter Zip Hoodie lands in hoodies + quarter-zips", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Quarter Zip Hoodie",
        typeValue: "Hoodies",
      })
    )
    expect(handles).toContain("mens-hoodies")
    expect(handles).toContain("mens-quarter-zips")
  })

  it("Drill Shirt routes to workwear drill-shirts", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Drill Shirt",
        typeValue: "Shirts",
        brandHandle: "syzmik",
      })
    )
    expect(handles).toContain("workwear-drill-shirts")
  })

  it("Hi-Viz Drill Shirt cross-lists to workwear hi-viz-drill-shirts", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Hi-Vis Drill Shirt",
        typeValue: "Shirts",
        brandHandle: "syzmik",
      })
    )
    expect(handles).toContain("workwear-drill-shirts")
    expect(handles).toContain("workwear-hi-viz-drill-shirts")
  })

  it("Womens Skirt from Biz Corporates → corporates-skirts", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Womens A-Line Skirt",
        typeValue: "Skirts",
        brandHandle: "biz-corporates",
      })
    )
    expect(handles).toContain("corporates-skirts")
  })

  it("Mens Knit Cardigan from Biz Corporates → corporates-knitwear", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Knit Cardigan",
        typeValue: "Sweatshirts",
        brandHandle: "biz-corporates",
      })
    )
    expect(handles).toContain("corporates-knitwear")
  })

  it("Womens Softshell Jacket → softshell-jackets sub (not default)", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Womens Softshell Jacket",
        typeValue: "Jackets",
      })
    )
    expect(handles).toContain("womens-softshell-jackets")
  })

  it("Womens Rain Jacket → rain-jackets sub", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Womens Rain Jacket",
        typeValue: "Jackets",
      })
    )
    expect(handles).toContain("womens-rain-jackets")
    expect(handles).not.toContain("womens-softshell-jackets")
  })

  it("Womens Puffer Vest → puffer-vests sub", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Womens Puffer Vest",
        typeValue: "Jackets",
      })
    )
    expect(handles).toContain("womens-puffer-vests")
  })

  it("Long Sleeve Polo with hi-vis tag in workwear → long-sleeves + hi-viz-long-sleeves", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Hi-Vis Long Sleeve Polo",
        typeValue: "Longsleeves",
        brandHandle: "syzmik",
      })
    )
    expect(handles).toContain("workwear-long-sleeves")
    expect(handles).toContain("workwear-hi-viz-long-sleeves")
  })

  it("Syzmik Hi-Vis Long Sleeve Tee (type=T-Shirts) → workwear-long-sleeves NOT t-shirts", () => {
    // FashionBiz API often tags Syzmik long-sleeve products as `t-shirts`.
    // Title says "Long Sleeve" so we should route to long-sleeves not t-shirts.
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Hi Vis Long Sleeve Tee",
        typeValue: "T-Shirts",
        brandHandle: "syzmik",
      })
    )
    expect(handles).toContain("workwear-long-sleeves")
    expect(handles).toContain("workwear-hi-viz-long-sleeves")
    // The t-shirts variants should NOT be added when the title clearly says
    // it's a long-sleeve garment.
    expect(handles).not.toContain("workwear-t-shirts")
    expect(handles).not.toContain("workwear-hi-viz-t-shirts")
  })

  it("Long Sleeve Polo cross-lists into long-sleeves AND polos in workwear", () => {
    // A polo is still a polo; long sleeve is an additional axis. So a Long
    // Sleeve Polo should appear in both browse paths.
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Long Sleeve Polo",
        typeValue: "Polos",
        brandHandle: "syzmik",
      })
    )
    expect(handles).toContain("workwear-polos")
    expect(handles).toContain("workwear-long-sleeves")
  })

  it("Quarter Zip Hoodie in workwear → quarter-zips not hoodies", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Hi-Vis Quarter Zip Hoodie",
        typeValue: "Hoodies",
        brandHandle: "syzmik",
      })
    )
    expect(handles).toContain("workwear-quarter-zips")
    expect(handles).toContain("workwear-hi-viz-quarter-zips")
    expect(handles).not.toContain("workwear-hoodies")
  })

  it("Hi-Vis Work Shirt cross-lists into hi-viz-work-shirts", () => {
    // Syzmik rail shirts ("NSW Rail Shirt - Segmented Tape") with Hi-Vis
    // tag should land in BOTH workwear-work-shirts AND workwear-hi-viz-work-shirts.
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens X Back NSW Rail Shirt",
        typeValue: "Shirts",
        tags: ["Hi-Vis"],
        brandHandle: "syzmik",
      })
    )
    expect(handles).toContain("workwear-work-shirts")
    expect(handles).toContain("workwear-hi-viz-work-shirts")
  })

  it("Biz Corporates Mens Hudson Long Sleeve Shirt → corporates + mens cross-listing", () => {
    // Title-fallback resolves type=Longsleeves for this product (because
    // "long sleeve" wins over "shirt" in the right-to-left scan). The
    // corporates handler must still route to business-shirts even with
    // type=Longsleeves when title indicates a button-up shirt.
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Hudson Long Sleeve Shirt",
        typeValue: "Longsleeves",
        brandHandle: "biz-corporates",
      })
    )
    // Corporates audience routes to business-shirts (the brand default).
    expect(handles).toContain("corporates-business-shirts")
    // Mens audience cross-lists the long-sleeve button-up to both
    // long-sleeves and business-shirts so the customer finds it both ways.
    expect(handles).toContain("mens-long-sleeves")
    expect(handles).toContain("mens-business-shirts")
  })

  it("Biz Corporates Womens Hudson Long Sleeve Shirt → corporates + womens cross-listing", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Womens Hudson Long Sleeve Shirt",
        typeValue: "Longsleeves",
        brandHandle: "biz-corporates",
      })
    )
    expect(handles).toContain("corporates-business-shirts")
    expect(handles).toContain("womens-long-sleeves")
    expect(handles).toContain("womens-business-shirts")
  })

  it("Long Sleeve T-Shirt is NOT misclassified as a business shirt", () => {
    // Sanity check — the long-sleeve-shirt cross-listing must not fire for
    // long-sleeve casual tees.
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Long Sleeve T-Shirt",
        typeValue: "Longsleeves",
      })
    )
    expect(handles).toContain("mens-long-sleeves")
    expect(handles).not.toContain("mens-business-shirts")
    expect(handles).not.toContain("mens-casual-shirts")
  })

  it("apron stays in accessories only (never picks up gender)", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Apron",
        typeValue: "Aprons",
      })
    )
    expect(handles).toEqual(["accessories-aprons"])
  })

  it("kids products only get kids subs (no business-shirts)", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Kids Business Shirt",
        typeValue: "Shirts",
      })
    )
    // No "kids-business-shirts" — that sub doesn't exist in KIDS_SUBS
    expect(handles).not.toContain("kids-business-shirts")
    // Should fall back to nothing or casual-shirts (whichever KIDS_SUBS supports)
    // KIDS_SUBS doesn't have casual-shirts either, so should be empty
    expect(handles.length).toBe(0)
  })

  it("kids pocket tees DO exist (in KIDS_SUBS)", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Kids Pocket Tee",
        typeValue: "T-Shirts",
      })
    )
    expect(handles).toContain("kids-t-shirts")
    expect(handles).toContain("kids-pocket-tees")
  })

  it("unknown type stays empty", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Some Mystery Item",
        typeValue: null,
      })
    )
    expect(handles).toEqual([])
  })

  it("DTF Auto Builder (Easy) — internal service stays unmapped", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "DTF Auto Builder (Easy)",
        typeValue: null,
      })
    )
    expect(handles).toEqual([])
  })
})

describe("Healthcare audience (Biz Care)", () => {
  it("biz-care brand routes products to healthcare, NOT workwear", () => {
    const audiences = inferAudiences(
      ctx({
        title: "Womens Comfort Scrub Top",
        typeValue: "Scrub Tops",
        brandHandle: "biz-care",
      })
    )
    expect(audiences).toContain("healthcare")
    expect(audiences).not.toContain("workwear")
    expect(audiences).toContain("womens")
  })

  it("Womens Scrub Top → healthcare-scrub-tops only (no womens cross-list)", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Womens Comfort Scrub Top",
        typeValue: "Scrub Tops",
        brandHandle: "biz-care",
      })
    )
    expect(handles).toContain("healthcare-scrub-tops")
    // Scrub tops don't have a natural home in APPAREL_SUBS — exclusive
    // to healthcare per the design discussion.
    expect(handles).not.toContain("womens-scrub-tops")
    expect(handles).not.toContain("womens-t-shirts")
    expect(handles).not.toContain("womens-shirts")
  })

  it("Womens Biz Care Polo cross-lists into healthcare-polos AND womens-polos", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Womens Medical Polo",
        typeValue: "Polos",
        brandHandle: "biz-care",
      })
    )
    expect(handles).toContain("healthcare-polos")
    expect(handles).toContain("womens-polos")
  })

  it("Biz Care Cardigan → healthcare-cardigans (no womens cross-list)", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Womens Comfy Cardigan",
        typeValue: "Cardigans",
        brandHandle: "biz-care",
      })
    )
    expect(handles).toContain("healthcare-cardigans")
    // Cardigans aren't in APPAREL_SUBS yet — exclusive to healthcare.
    expect(handles).not.toContain("womens-cardigans")
  })

  it("Lab Coat title → healthcare-lab-coats", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Unisex Lab Coat",
        typeValue: "Lab Coats",
        brandHandle: "biz-care",
      })
    )
    expect(handles).toContain("healthcare-lab-coats")
  })

  it("Healthcare detected via title keyword without brand", () => {
    // A workwear brand with a clinical line (hypothetical).
    const audiences = inferAudiences(
      ctx({
        title: "Mens Veterinary Scrub Top",
        typeValue: "Scrub Tops",
        brandHandle: null,
      })
    )
    expect(audiences).toContain("healthcare")
  })

  it("Healthcare tag routes to healthcare audience (not workwear)", () => {
    const audiences = inferAudiences(
      ctx({
        title: "Mens Polo",
        typeValue: "Polos",
        tags: ["Healthcare"],
      })
    )
    expect(audiences).toContain("healthcare")
    expect(audiences).not.toContain("workwear")
  })

  it("Hi-Viz tag still routes to workwear, NOT healthcare", () => {
    // Sanity check — the healthcare split didn't accidentally absorb Hi-Viz.
    const audiences = inferAudiences(
      ctx({
        title: "Mens Hi-Vis Polo",
        typeValue: "Polos",
      })
    )
    expect(audiences).toContain("workwear")
    expect(audiences).not.toContain("healthcare")
  })

  it("Scrub Pant title → healthcare-scrub-pants (not -pants)", () => {
    const handles = resolveCategoryHandles(
      ctx({
        title: "Mens Cargo Scrub Pant",
        typeValue: "Scrub Pants",
        brandHandle: "biz-care",
      })
    )
    expect(handles).toContain("healthcare-scrub-pants")
    expect(handles).not.toContain("healthcare-pants")
  })
})

describe("TREE structure invariants", () => {
  it("contains all 8 audiences", () => {
    const audienceHandles = TREE.map((t) => t.handle).sort()
    expect(audienceHandles).toEqual([
      "accessories",
      "corporates",
      "healthcare",
      "kids",
      "mens",
      "spirits",
      "womens",
      "workwear",
    ])
  })

  it("workwear has hi-viz variants for every base garment type", () => {
    const workwear = TREE.find((t) => t.handle === "workwear")!
    const subHandles = new Set(workwear.children.map((s) => s.handle))
    // For each non-hi-viz sub that's a "garment-like" type, expect a hi-viz variant
    const garmentBases = ["t-shirts", "polos", "long-sleeves", "hoodies", "crewnecks"]
    for (const base of garmentBases) {
      expect(subHandles.has(base)).toBe(true)
      expect(subHandles.has(`hi-viz-${base}`)).toBe(true)
    }
  })

  it("corporates has no hi-viz subs", () => {
    const corporates = TREE.find((t) => t.handle === "corporates")!
    const hiVizSubs = corporates.children.filter((s) =>
      s.handle.startsWith("hi-viz-")
    )
    expect(hiVizSubs.length).toBe(0)
  })

  it("mens and womens share identical sub list", () => {
    const mens = TREE.find((t) => t.handle === "mens")!
    const womens = TREE.find((t) => t.handle === "womens")!
    expect(mens.children.map((s) => s.handle).sort()).toEqual(
      womens.children.map((s) => s.handle).sort()
    )
  })
})

describe("'Crew' in a title means a crewneck sweatshirt only for sweatshirts", () => {
  // Live products, 5 Dec 2026: Biz Collection's Crew range and crew-neck tees were all
  // listed under Crewneck Sweatshirts.
  it.each([
    ["Mens Crew Short Sleeve Polo", "Polos", "biz-collection", "mens-polos"],
    ["Mens Crew Hoodie", "Hoodies", "biz-collection", "mens-hoodies"],
    ["Men's Cotton Crew", "T-Shirts", "next-level-apparel", "mens-t-shirts"],
    ["Men's Crew Softshell", "Jackets", "stormtech", "mens-softshell-jackets"],
  ])("%s (%s) stays out of crewnecks", (title, typeValue, brandHandle, expected) => {
    const handles = resolveCategoryHandles(ctx({ title, typeValue, brandHandle }))
    expect(handles).toContain(expected)
    expect(handles).not.toContain("mens-crewnecks")
  })

  it.each([
    ["Thread Lab Core Crew", "Sweatshirts"],
    ["Kids Crew Neck Sloppy Joes", null],
  ])("%s (%s) is a crewneck", (title, typeValue) => {
    const handles = resolveCategoryHandles(ctx({ title, typeValue }))
    expect(handles.some((h) => h.endsWith("-crewnecks"))).toBe(true)
  })
})
