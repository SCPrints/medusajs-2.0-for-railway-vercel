import { HttpTypes } from "@medusajs/types"

import {
  garmentUrlViewRank,
  getDefaultProductOptions,
  getColourGarmentImageUrls,
  getGarmentImageUrlForPrintSide,
  isGenericGarmentBackUrl,
  getPrimaryGarmentImageUrl,
  getProductColorLabels,
  urlMatchesColorAmongSiblings,
  urlMatchesColorLabelStrict,
} from "./variant-options"

/**
 * Regression: 2026-06-10 — the customizer canvas showed BACK photos on
 * "EDITING: FRONT" for every colour whose images had been touched by the
 * repair script. Root cause: front selection took the FIRST colour-matching
 * url in `product.images` array order; the repair appended recovered colour
 * fronts AFTER the existing backs, flipping the pick to the back for BLACK /
 * GREY MARLE / RED / BUTTER / PINE GREEN / EUCALYPTUS / ORCHID.
 *
 * The fixture below is the REAL as-colour-5080-5080 image array, in the exact
 * prod order that triggered the bug (backs early, recovered fronts at indices
 * 31-40). Selection must be token-aware (front vs back vs side/turn/thumb) and
 * MUST NOT depend on array order — repair/scrape scripts and supplier
 * re-imports append and reorder freely.
 */

const CDN = "https://cdn11.bigcommerce.com/s-lqiq2tqil5/products/576/images"

// Exact prod order, post-repair (2026-06-10). Index comments mark the traps.
const HEAVY_TEE_5080_IMAGES = [
  "5080_HEAVY_TEE_BACK__93475.1709260365.1280.1280.jpg", // [0] generic BACK first!
  "5080_HEAVY_TEE_BLACK_BACK__98152.1779250608.1280.1280.jpg", // [1] back long before front [31]
  "5080_HEAVY_TEE_COBALT__50073.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_COBALT_BACK__94848.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_CYPRESS__24605.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_CYPRESS_BACK__19659.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_ECRU__42443.1751515945.1280.1280.jpg",
  "5080_HEAVY_TEE_ECRU_BACK__46171.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_EUCALYPTUS_BACK__20958.1779250608.1280.1280.jpg", // [8] back; front at [39]
  "5080_HEAVY_TEE_FRONT__15888.1709260350.1280.1280.jpg",
  "5080_HEAVY_TEE_GREY_MARLE_BACK__25232.1779250608.1280.1280.jpg", // [10] back; fronts at [28]/[33]
  "5080_HEAVY_TEE_MAIN__22457.1709260345.1280.1280.jpg",
  "5080_HEAVY_TEE_MIDNIGHT_BLUE__23758.1779250609.1280.1280.jpg",
  "5080_HEAVY_TEE_MIDNIGHT_BLUE_BACK__11614.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_NAVY__89420.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_ORCHID_BACK__56268.1779250608.1280.1280.jpg", // [15] back; front at [35]
  "5080_HEAVY_TEE_PINE_GREEN_BACK__13657.1779250608.1280.1280.jpg", // [16] back; front at [40]
  "5080_HEAVY_TEE_RED_BACK__39476.1779250608.1280.1280.jpg", // [17] back; front at [37]
  "5080_HEAVY_TEE_SIDE__09087.1709260361.1280.1280.jpg",
  "5080_HEAVY_TEE_TURN__23101.1709260356.1280.1280.jpg",
  "5080_HEAVY_TEE_WHITE__04782.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_BUTTER_BACK__28469.1751515945.386.513.jpg", // [21] back; front at [32]
  "5080_HEAVY_TEE_PISTACHIO__44490.1779251341.jpg",
  "5080_HEAVY_TEE_PISTACHIO_BACK__81758.1779251343.jpg",
  "5080_HEAVY_TEE_PISTACHIO_THUMB.jpg", // alt view — never the preferred front
  "5080_HEAVY_TEE_WALNUT__72580.1779251343.jpg",
  "5080_HEAVY_TEE_WALNUT_BACK__64638.1779251340.jpg",
  "5080_HEAVY_TEE_WALNUT_THUMB.jpg",
  "5080_HEAVY_TEE_GREY_MARLE__86773.1779251341.jpg",
  "5080_HEAVY_TEE_NAVY_BACK__88629.1779251340.jpg",
  "5080_HEAVY_TEE_CYPRESS_THUMB__55223.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_BLACK__27290.1779250608.1280.1280.jpg", // [31] recovered front (appended)
  "5080_HEAVY_TEE_BUTTER__11657.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_GREY_MARLE__52844.1779250609.1280.1280.jpg",
  "5080_HEAVY_TEE_NAVY_BACK__83507.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_ORCHID__64883.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_PISTACHIO__42714.1779250609.1280.1280.jpg",
  "5080_HEAVY_TEE_RED__04140.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_WHITE_BACK__58504.1779250608.1280.1280.jpg",
  "5080_HEAVY_TEE_EUCALYPTUS__78206.1779251340.jpg",
  "5080_HEAVY_TEE_PINE_GREEN__03221.1779251340.jpg",
].map((f) => `${CDN}/${f}?c=1`)

const ALL_COLOURS = [
  "BLACK",
  "BUTTER",
  "CYPRESS",
  "ECRU",
  "EUCALYPTUS",
  "GREY MARLE",
  "MIDNIGHT BLUE",
  "NAVY",
  "ORCHID",
  "PINE GREEN",
  "PISTACHIO",
  "RED",
  "WALNUT",
  "WHITE",
]

const buildProduct = (imageUrls: string[]): HttpTypes.StoreProduct =>
  ({
    id: "prod_5080",
    title: "Heavy Tee",
    handle: "as-colour-5080-5080",
    thumbnail: `${CDN}/5080_HEAVY_TEE_MAIN__22457.1709260345.1280.1280.jpg?c=1`,
    options: [
      { id: "opt_colour", title: "Colour" },
      { id: "opt_size", title: "Size" },
    ],
    images: imageUrls.map((url, i) => ({ id: `img_${i}`, url })),
  } as unknown as HttpTypes.StoreProduct)

const buildVariant = (colour: string): HttpTypes.StoreProductVariant =>
  ({
    id: `var_${colour}`,
    title: `${colour} / M`,
    metadata: {},
    options: [
      { option_id: "opt_colour", option: { title: "Colour" }, value: colour },
      { option_id: "opt_size", option: { title: "Size" }, value: "M" },
    ],
  } as unknown as HttpTypes.StoreProductVariant)

const fileOf = (url: string | null) =>
  (url ?? "").split("?")[0].split("/").pop()?.toUpperCase() ?? ""

const colourToken = (colour: string) => colour.replace(/[^A-Z0-9]+/gi, "_").toUpperCase()

describe("garment front/back selection is token-aware and order-independent", () => {
  const orderings: Array<[string, string[]]> = [
    ["prod order (backs first for repaired colours)", HEAVY_TEE_5080_IMAGES],
    ["reversed order", [...HEAVY_TEE_5080_IMAGES].reverse()],
  ]

  describe.each(orderings)("%s", (_label, imageUrls) => {
    const product = buildProduct(imageUrls)

    it.each(ALL_COLOURS)("front view for %s is the colour FRONT, never the back", (colour) => {
      const url = getGarmentImageUrlForPrintSide(
        product,
        buildVariant(colour),
        "front",
        null
      )
      const file = fileOf(url)
      const token = colourToken(colour)
      expect(file).toContain(`_${token}_`)
      expect(file).not.toContain(`_${token}_BACK`)
      expect(file).not.toContain(`_${token}_THUMB`)
    })

    it.each(ALL_COLOURS)("back view for %s is the colour BACK", (colour) => {
      const url = getGarmentImageUrlForPrintSide(
        product,
        buildVariant(colour),
        "back",
        null
      )
      expect(fileOf(url)).toContain(`_${colourToken(colour)}_BACK`)
    })

    it.each(ALL_COLOURS)(
      "primary garment image (cart/thumbnail paths) for %s is not the back",
      (colour) => {
        const url = getPrimaryGarmentImageUrl(product, buildVariant(colour))
        const file = fileOf(url)
        const token = colourToken(colour)
        expect(file).toContain(`_${token}_`)
        expect(file).not.toContain(`_${token}_BACK`)
      }
    )
  })

  it.each(ALL_COLOURS)(
    "gallery view-rank sort leads with the FRONT for %s (hero is never the back)",
    (colour) => {
      // Mirrors ImageGallery: colour-filter in array order, then stable
      // view-rank sort — the first entry is what renders as the hero photo.
      const strict = HEAVY_TEE_5080_IMAGES.filter((u) =>
        urlMatchesColorLabelStrict(u, colour)
      ).sort((a, b) => garmentUrlViewRank(a) - garmentUrlViewRank(b))
      expect(strict.length).toBeGreaterThan(0)
      const hero = fileOf(strict[0])
      const token = colourToken(colour)
      expect(hero).not.toContain(`_${token}_BACK`)
      expect(hero).not.toContain(`_${token}_THUMB`)
    }
  )

  it("no-colour fallback never lands on a back/side/turn shot even when one is first", () => {
    const product = buildProduct(HEAVY_TEE_5080_IMAGES) // index 0 is the generic BACK
    const variantNoColour = {
      id: "var_plain",
      metadata: {},
      options: [],
    } as unknown as HttpTypes.StoreProductVariant
    const file = fileOf(getPrimaryGarmentImageUrl(product, variantNoColour))
    expect(file).not.toContain("_BACK")
    expect(file).not.toContain("_SIDE_")
    expect(file).not.toContain("_TURN_")
  })
})

/**
 * Regression: 2026-06-11 — both swatches on the Staple Camo Tee rendered the
 * BLACK CAMO garment. The product's colours are "CAMO" and "BLACK CAMO": one
 * label is a substring of the other, so plain strict matching let "CAMO"
 * claim the `_BLACK_CAMO_` files too, and the black camo front (earlier in
 * `product.images`) won the frontish pick. Matching must be SIBLING-AWARE:
 * a colour never claims a file owned by a more specific sibling colour.
 *
 * Fixture is the REAL as-colour-5001c-5001c image array in exact prod order
 * (black camo files BEFORE green camo files — the trap).
 */
const CAMO_CDN = "https://cdn11.bigcommerce.com/s-lqiq2tqil5/products/431/images"

const STAPLE_CAMO_5001C_IMAGES = [
  "5001C_STAPLE_CAMO_TEE_CAMO_THUMB__59734.1590362849.1280.1280.jpg", // green thumb (alt view)
  "5001C_STAPLE_TEE_BACK__45752.1713216606.1280.1280.jpg",
  "5001C_STAPLE_CAMO_TEE_BLACK_CAMO__50796.1594588153.1280.1280.jpg", // black front BEFORE green front
  "5001C_STAPLE_CAMO_TEE_BLACK_CAMO_BACK__30237.1594588157.1280.1280.jpg",
  "5001C_STAPLE_CAMO_TEE_CAMO__87217.1590362848.1280.1280.jpg", // green front
  "5001C_STAPLE_CAMO_TEE_CAMO_BACK__07119.1590362848.1280.1280.jpg",
  "5001C_STAPLE_TEE_FRONT__82289.1713216597.1280.1280.jpg",
  "5001C_STAPLE_TEE_MAIN__90230.1713216595.1280.1280.jpg",
  "5001C_STAPLE_TEE_SIDE__81390.1713216602.1280.1280.jpg",
  "5001C_STAPLE_TEE_TURN__54105.1713216598.1280.1280.jpg",
].map((f) => `${CAMO_CDN}/${f}?c=1`)

const CAMO_COLOURS = ["CAMO", "BLACK CAMO"]

const buildCamoProduct = (
  imageUrls: string[],
  { optionValues = true }: { optionValues?: boolean } = {}
): HttpTypes.StoreProduct =>
  ({
    id: "prod_5001c",
    title: "Staple Camo Tee",
    handle: "as-colour-5001c-5001c",
    options: [
      {
        id: "opt_colour",
        title: "Colour",
        values: optionValues
          ? CAMO_COLOURS.map((value, i) => ({ id: `optval_${i}`, value }))
          : undefined,
      },
      { id: "opt_size", title: "Size" },
    ],
    variants: CAMO_COLOURS.map((colour) => buildVariant(colour)),
    images: imageUrls.map((url, i) => ({ id: `img_${i}`, url })),
  } as unknown as HttpTypes.StoreProduct)

describe("colour matching is sibling-aware (CAMO vs BLACK CAMO)", () => {
  const orderings: Array<[string, string[]]> = [
    ["prod order (black camo first)", STAPLE_CAMO_5001C_IMAGES],
    ["reversed order", [...STAPLE_CAMO_5001C_IMAGES].reverse()],
  ]

  describe.each(orderings)("%s", (_label, imageUrls) => {
    const product = buildCamoProduct(imageUrls)

    it("front view for CAMO is the green camo front, never a BLACK CAMO file", () => {
      const file = fileOf(
        getGarmentImageUrlForPrintSide(product, buildVariant("CAMO"), "front", null)
      )
      expect(file).toContain("_TEE_CAMO__")
      expect(file).not.toContain("BLACK_CAMO")
    })

    it("back view for CAMO is the green camo back, never a BLACK CAMO file", () => {
      const file = fileOf(
        getGarmentImageUrlForPrintSide(product, buildVariant("CAMO"), "back", null)
      )
      expect(file).toContain("_TEE_CAMO_BACK")
      expect(file).not.toContain("BLACK_CAMO")
    })

    it("front/back views for BLACK CAMO stay on the BLACK CAMO files", () => {
      const front = fileOf(
        getGarmentImageUrlForPrintSide(product, buildVariant("BLACK CAMO"), "front", null)
      )
      expect(front).toContain("_BLACK_CAMO__")
      const back = fileOf(
        getGarmentImageUrlForPrintSide(product, buildVariant("BLACK CAMO"), "back", null)
      )
      expect(back).toContain("_BLACK_CAMO_BACK")
    })

    it("primary garment image for CAMO is the green front (cart/canvas paths)", () => {
      const file = fileOf(getPrimaryGarmentImageUrl(product, buildVariant("CAMO")))
      expect(file).toContain("_TEE_CAMO__")
      expect(file).not.toContain("BLACK_CAMO")
    })

    it("gallery hero for CAMO is the green front (sibling-aware filter + view-rank sort)", () => {
      // Mirrors ImageGallery: sibling-aware colour filter, then view-rank sort.
      const labels = getProductColorLabels(product)
      const strict = imageUrls
        .filter((u) => urlMatchesColorAmongSiblings(u, "CAMO", labels))
        .sort((a, b) => garmentUrlViewRank(a) - garmentUrlViewRank(b))
      expect(strict.length).toBeGreaterThan(0)
      expect(strict.every((u) => !fileOf(u).includes("BLACK_CAMO"))).toBe(true)
      expect(fileOf(strict[0])).toContain("_TEE_CAMO__")
    })
  })

  it("colour labels fall back to variant option values when option.values is absent", () => {
    const product = buildCamoProduct(STAPLE_CAMO_5001C_IMAGES, { optionValues: false })
    expect(getProductColorLabels(product).map((l) => l.toUpperCase()).sort()).toEqual(
      ["BLACK CAMO", "CAMO"]
    )
    // …and the sibling-aware pick still resolves green camo correctly.
    const file = fileOf(getPrimaryGarmentImageUrl(product, buildVariant("CAMO")))
    expect(file).toContain("_TEE_CAMO__")
    expect(file).not.toContain("BLACK_CAMO")
  })

  it("degrades to plain strict matching when no sibling list is available", () => {
    // Empty sibling list = old behaviour (still matches its own files).
    expect(
      urlMatchesColorAmongSiblings(STAPLE_CAMO_5001C_IMAGES[4], "CAMO", [])
    ).toBe(true)
    expect(
      urlMatchesColorAmongSiblings(STAPLE_CAMO_5001C_IMAGES[2], "BLACK CAMO", [])
    ).toBe(true)
  })
})

/**
 * Regression: 2026-06-11 — the Carrie Tote's BACK canvas rendered the ARMY
 * (green) bag while CAMEL was selected. The catalog ships ONE photo per tote
 * colour (no `_BACK` shots at all), and the back-side resolver's positional
 * fallback grabbed `validImages[1]` — another colour's front. When a colour
 * has photos but no back shot, the back view must REUSE that colour's front
 * (totes look the same both sides) — never another colour's photo.
 *
 * Fixture is the REAL as-colour-1001-1001 image array in exact prod order.
 */
const TOTE_CDN = "https://cdn11.bigcommerce.com/s-lqiq2tqil5/products/142/images"

const CARRIE_TOTE_1001_IMAGES = [
  "1001_CARRIE_TOTE_KHAKI_THUMB__81141.1748387706.1280.1280.jpg",
  "1001_CARRIE_TOTE_ARMY__56291.1751581749.1280.1280.jpg", // [1] — the positional-fallback trap
  "1001_CARRIE_TOTE_BLACK__20120.1751581749.1280.1280.jpg",
  "1001_CARRIE_TOTE_BONE__40741.1692160387.1280.1280.jpg",
  "1001_CARRIE_TOTE_CAMEL__96650.1749160365.1280.1280.jpg",
  "1001_CARRIE_TOTE_COAL__30020.1751581750.1280.1280.jpg",
  "1001_CARRIE_TOTE_CREAM__79163.1749160365.1280.1280.jpg",
  "1001_CARRIE_TOTE_FRONT__56861.1712714165.1280.1280.jpg",
  "1001_CARRIE_TOTE_KHAKI__63751.1751581749.1280.1280.jpg",
  "1001_CARRIE_TOTE_MAIN__06426.1712714161.1280.1280.jpg",
  "1001_CARRIE_TOTE_NAVY__81545.1749160365.1280.1280.jpg",
  "1001_CARRIE_TOTE_PETROL_BLUE__77218.1749160365.1280.1280.jpg",
  "1001_CARRIE_TOTE_PINK__50788.1749160365.1280.1280.jpg",
  "1001_CARRIE_TOTE_WALNUT__12585.1751581749.1280.1280.jpg",
].map((f) => `${TOTE_CDN}/${f}?c=1`)

const TOTE_COLOURS = [
  "ARMY",
  "BLACK",
  "BONE",
  "CAMEL",
  "COAL",
  "CREAM",
  "KHAKI",
  "NAVY",
  "PETROL BLUE",
  "PINK",
  "WALNUT",
]

const buildToteProduct = (imageUrls: string[]): HttpTypes.StoreProduct =>
  ({
    id: "prod_1001",
    title: "Carrie Tote",
    handle: "as-colour-1001-1001",
    options: [
      {
        id: "opt_colour",
        title: "Colour",
        values: TOTE_COLOURS.map((value, i) => ({ id: `optval_${i}`, value })),
      },
      { id: "opt_size", title: "Size" },
    ],
    variants: TOTE_COLOURS.map((colour) => buildVariant(colour)),
    images: imageUrls.map((url, i) => ({ id: `img_${i}`, url })),
  } as unknown as HttpTypes.StoreProduct)

describe("back view reuses the colour's front when no back photo exists (totes)", () => {
  const orderings: Array<[string, string[]]> = [
    ["prod order", CARRIE_TOTE_1001_IMAGES],
    ["reversed order", [...CARRIE_TOTE_1001_IMAGES].reverse()],
  ]

  describe.each(orderings)("%s", (_label, imageUrls) => {
    const product = buildToteProduct(imageUrls)

    it.each(TOTE_COLOURS)(
      "back view for %s is that colour's own photo, never another colour's",
      (colour) => {
        const file = fileOf(
          getGarmentImageUrlForPrintSide(product, buildVariant(colour), "back", null)
        )
        const token = colourToken(colour)
        expect(file).toContain(`_TOTE_${token}_`)
        // No cross-colour bleed: the file must not carry any OTHER colour's token.
        for (const other of TOTE_COLOURS) {
          if (other === colour) continue
          // KHAKI_THUMB is still KHAKI; only assert against non-matching colours.
          expect(file).not.toContain(`_TOTE_${colourToken(other)}_`)
        }
      }
    )

    it.each(TOTE_COLOURS)("front and back resolve to the same colour for %s", (colour) => {
      const front = fileOf(
        getGarmentImageUrlForPrintSide(product, buildVariant(colour), "front", null)
      )
      const back = fileOf(
        getGarmentImageUrlForPrintSide(product, buildVariant(colour), "back", null)
      )
      expect(front).toContain(`_TOTE_${colourToken(colour)}_`)
      expect(back).toContain(`_TOTE_${colourToken(colour)}_`)
    })

    it("KHAKI back prefers the real photo over the THUMB alt view", () => {
      const file = fileOf(
        getGarmentImageUrlForPrintSide(product, buildVariant("KHAKI"), "back", null)
      )
      expect(file).toContain("_TOTE_KHAKI__")
      expect(file).not.toContain("_THUMB")
    })
  })
})

describe("same-colour fallbacks for the customizer canvas (5086 Faded Brown, 2026-11-23)", () => {
  // Real order: the dead `_FADED_BROWN__58904` front sits before the live
  // `_FADED_BROWN__79055` one. The canvas picked the dead one, then fell back to
  // the generic white FRONT shot. Every Faded Brown photo must be offered first.
  const files = [
    "5086_HEAVY_FADED_MINUS_TEE_BACK__90728.jpg",
    "5086_HEAVY_FADED_MINUS_TEE_FRONT__16026.jpg",
    "5086_HEAVY_FADED_MINUS_TEE_FADED_BROWN__58904.386.513.jpg",
    "5086_HEAVY_FADED_MINUS_TEE_FADED_BROWN_BACK__43268.jpg",
    "5086_HEAVY_FADED_MINUS_TEE_FADED_BLACK__13354.jpg",
    "5086_HEAVY_FADED_MINUS_TEE_FADED_BROWN__79055.1280.1280.jpg",
  ]
  const product = {
    ...buildProduct(files.map((f) => `${CDN}/${f}`)),
    options: [
      { id: "opt_colour", title: "Colour", values: [{ value: "FADED BROWN" }, { value: "FADED BLACK" }] },
      { id: "opt_size", title: "Size" },
    ],
  } as unknown as HttpTypes.StoreProduct

  it("front: both Faded Brown fronts, then the back; nothing generic or other-colour", () => {
    expect(getColourGarmentImageUrls(product, buildVariant("FADED BROWN"), "front").map(fileOf)).toEqual([
      "5086_HEAVY_FADED_MINUS_TEE_FADED_BROWN__58904.386.513.JPG",
      "5086_HEAVY_FADED_MINUS_TEE_FADED_BROWN__79055.1280.1280.JPG",
      "5086_HEAVY_FADED_MINUS_TEE_FADED_BROWN_BACK__43268.JPG",
    ])
  })

  it("back: the Faded Brown back leads", () => {
    expect(fileOf(getColourGarmentImageUrls(product, buildVariant("FADED BROWN"), "back")[0])).toBe(
      "5086_HEAVY_FADED_MINUS_TEE_FADED_BROWN_BACK__43268.JPG"
    )
  })
})

describe("generic back drawing when a top has no back photo (Legend Life, 2026-11-26)", () => {
  const ll = (n: string) => `https://www.legendlife.com.au/media/catalog/product/${n}.jpg`
  // Legend Life: one flat front per colour (filename = colour CODE, not name), model shots, no backs.
  const buildLegend = (title: string, colours: Array<[string, string]>): HttpTypes.StoreProduct =>
    ({
      id: "prod_ll",
      title,
      handle: "legend",
      options: [
        { id: "opt_colour", title: "Colour", values: colours.map(([c], i) => ({ id: `v${i}`, value: c })) },
        { id: "opt_size", title: "Size" },
      ],
      images: [...colours.map(([, code]) => ({ url: ll(code) })), { url: ll("model_-_Image_1") }],
    } as unknown as HttpTypes.StoreProduct)
  const variantWithFront = (colour: string, code: string) =>
    ({ ...buildVariant(colour), metadata: { garment_images: { front: ll(code), all: [ll(code)] } } } as HttpTypes.StoreProductVariant)

  const colours: Array<[string, string]> = [["Black Opal", "ST2000-BLO-S"], ["Bottle Green", "ST2000-BG-S"]]

  it("front is the colour's own flat photo", () => {
    const p = buildLegend("Men's Classic T", colours)
    expect(getGarmentImageUrlForPrintSide(p, variantWithFront("Bottle Green", "ST2000-BG-S"), "front", null)).toBe(ll("ST2000-BG-S"))
  })

  it.each([
    ["Men's Classic T", "tee"],
    ["Women Piranha Performance Polo", "polo"],
    ["Men's Dockyard Performance Hoody", "hood"],
    ["Snyder Men's Softshell Jacket", "jacket"],
    ["Men's Long Sleeve Tee", "crew"],
    ["Green Bow 01 Men's Long Sleeve Shirt", "shirt"],
    ["Men's Barnard Singlet", "singlet"],
  ])("%s → generic %s back in the colour, never another colour or a model shot", (title, kind) => {
    const url = getGarmentImageUrlForPrintSide(buildLegend(title, colours), variantWithFront("Bottle Green", "ST2000-BG-S"), "back", null)
    expect(url).toMatch(new RegExp(`/garment-back/${kind}\\?c=[0-9a-f]{6}$`))
    expect(isGenericGarmentBackUrl(url)).toBe(true)
  })

  it("black gets the black swatch colour", () => {
    const p = buildLegend("Men's Classic T", [["Black", "ST2000-BL-S"]])
    expect(getGarmentImageUrlForPrintSide(p, variantWithFront("Black", "ST2000-BL-S"), "back", null)).toMatch(/\/garment-back\/tee\?c=111827$/)
  })

  it("a vest keeps its own front (no sleeveless outerwear back to show)", () => {
    const p = buildLegend("Montana Men's Softshell Vest", colours)
    expect(getGarmentImageUrlForPrintSide(p, variantWithFront("Bottle Green", "ST2000-BG-S"), "back", null)).toBe(ll("ST2000-BG-S"))
  })

  it("a bag keeps its own colour's front on the back, not the next gallery image", () => {
    const p = buildLegend("Motion Backpack", [["Black/Black", "1040-BL.BL"], ["Black/Royal", "1040-BL.RO"]])
    expect(getGarmentImageUrlForPrintSide(p, variantWithFront("Black/Royal", "1040-BL.RO"), "back", null)).toBe(ll("1040-BL.RO"))
  })

  it("a cap keeps its front too", () => {
    const p = buildLegend("Poly Viscose Cap", [["Navy", "4009-NA"], ["Maroon", "4009-MA"]])
    expect(getGarmentImageUrlForPrintSide(p, variantWithFront("Maroon", "4009-MA"), "back", null)).toBe(ll("4009-MA"))
  })

  it("a real back photo still wins", () => {
    const p = buildLegend("Men's Classic T", colours)
    const v = { ...buildVariant("Black Opal"), metadata: { garment_images: { front: ll("ST2000-BLO-S"), back: ll("ST2000-BLO_back"), all: [ll("ST2000-BLO-S"), ll("ST2000-BLO_back")] } } } as HttpTypes.StoreProductVariant
    expect(getGarmentImageUrlForPrintSide(p, v, "back", null)).toBe(ll("ST2000-BLO_back"))
  })
})

describe("brand photos named by colour CODE stay out of every colour's gallery (Comfort Colors, 2026-12-12)", () => {
  // Added only so Google Merchant Center gets a >=500px main picture; the
  // product page must keep showing the colour-named photos for each colour.
  const cc = (file: string) => `https://cdn11.bigcommerce.com/s-25plmff032/products/6366/images/107853361/${file}`
  const colours = ["Black", "Blue Jean", "Blue Spruce", "Butter", "Chalky Mint", "Crimson", "Denim", "Espresso", "Grey", "Hydrangea", "Ivory", "Neon Violet", "Orchid", "Peachy", "Pepper", "Seafoam", "True Navy", "White"]

  it.each(["1466-34P-alt1__78571.1797029524.1280.1280.jpg", "1566-19P-alt1__06273.1797031875.1280.1280.jpg", "3023CL-34P-alt1__20918.1797032712.1280.1280.jpg"])(
    "%s matches no colour name",
    (file) => {
      for (const colour of colours) {
        expect(urlMatchesColorAmongSiblings(cc(file), colour, colours)).toBe(false)
      }
    }
  )
  it("the enlarged Hammer H000 photo on our storage matches neither Black nor White", () => {
    const url = "https://pub-4b98c1b8d55d4d9597ff5cfac6aa611a.r2.dev/gildan-h000-feed-01M9KVR8V9VVSAP0G3MD1KMK3R.jpg"
    for (const colour of ["Black", "White"]) {
      expect(urlMatchesColorAmongSiblings(url, colour, ["Black", "White"])).toBe(false)
    }
  })
})

describe("getDefaultProductOptions", () => {
  const product = (colours: string[]) =>
    ({
      options: [{ id: "opt_c", title: "Colour" }],
      variants: colours.map((value, i) => ({
        id: `v${i}`,
        manage_inventory: false,
        options: [{ option_id: "opt_c", value }],
      })),
    }) as unknown as HttpTypes.StoreProduct

  it("opens on plain Black even when Black Marle is listed first", () => {
    expect(getDefaultProductOptions(product(["BLACK MARLE", "BLACK"]))).toEqual({ Colour: "BLACK" })
  })

  it("still opens on a black shade when there is no plain Black", () => {
    expect(getDefaultProductOptions(product(["WHITE", "BLACK MARLE"]))).toEqual({ Colour: "BLACK MARLE" })
  })
})
