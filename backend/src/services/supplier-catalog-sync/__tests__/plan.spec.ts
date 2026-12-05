import { holdStillStocked, isAsColourGarmentCode, planCatalogSync, type FeedItem, type OurProduct } from "../plan"

const feed = (code: string, extra: Partial<FeedItem> = {}): FeedItem => ({
  code,
  handle: `h-${code}`,
  name: code,
  discontinued: false,
  ...extra,
})
const ours = (code: string, extra: Partial<OurProduct> = {}): OurProduct => ({
  id: `prod_${code}`,
  handle: `h-${code}`,
  title: code,
  status: "published",
  code,
  ...extra,
})

describe("planCatalogSync", () => {
  it("adds new styles, skips discontinued and ones we already have", () => {
    const plan = planCatalogSync(
      [feed("4034"), feed("1130"), feed("5401S", { discontinued: true })],
      [ours("1130")]
    )
    expect(plan.toAdd.map((f) => f.code)).toEqual(["4034"])
    expect(plan.toHide).toEqual([])
  })

  it("never adds things we can't print (socks, boots, gloves, PPE)", () => {
    const plan = planCatalogSync(
      [
        feed("A", { name: "Podium Sport Ankle Sock 5Pack" }),
        feed("B", { name: "Steeler Zip Safety Boot" }),
        feed("C", { name: "Nitrile Gripper Glove (12PK)" }),
        feed("D", { name: "32dB Supreme Ear Muff" }),
        feed("E", { name: "Cotton Drill Belt Loop Shorts" }),
        feed("F", { name: "Tie Dye Tee" }),
        feed("G", { name: "Cargo Pants - knee pads not included" }),
        feed("H", { name: "Bootcut Pant" }),
        feed("I", { name: "Shield Safety Glass (12 PK)" }),
        feed("J", { name: "Foot Bed" }),
        feed("K", { name: "Visor And Browguard" }),
        feed("L", { name: "Renegade Safety Jogger" }),
        feed("M", { name: "Changeable Drawcord And Threader (5PK)" }),
        feed("N", { name: "Chef's Button" }),
        feed("O", { name: "Mens Fleece Jogger" }),
        feed("P", { name: "Button Down Shirt" }),
      ],
      []
    )
    expect(plan.toAdd.map((f) => f.code)).toEqual(["E", "F", "G", "H", "O", "P"])
  })

  it("matches by code even when the handle changed (renamed style)", () => {
    const plan = planCatalogSync([feed("1130", { handle: "as-colour-new-name-1130" })], [ours("1130")])
    expect(plan.toAdd).toEqual([])
  })

  it("never re-adds a style we hid as draft", () => {
    const plan = planCatalogSync([feed("4069")], [ours("4069", { status: "draft" })])
    expect(plan.toAdd).toEqual([])
    expect(plan.toHide).toEqual([])
  })

  it("hides discontinued and no-longer-listed live products", () => {
    const plan = planCatalogSync(
      [feed("A"), feed("B", { discontinued: true })],
      [ours("A"), ours("B"), ours("C"), ours("D", { status: "draft" })]
    )
    expect(plan.toHide.map((p) => [p.code, p.reason])).toEqual([
      ["B", "discontinued"],
      ["C", "not_listed"],
    ])
    expect(plan.hideBlockedReason).toBeNull()
  })

  it("refuses to hide when too many vanished from the feed (bad feed)", () => {
    const many = Array.from({ length: 200 }, (_, i) => ours(`X${i}`))
    const plan = planCatalogSync([feed("X0")], many)
    expect(plan.toHide).toHaveLength(199)
    expect(plan.hideBlockedReason).toMatch(/not hidden/)
  })

  it("trusts explicit discontinued flags even when there are many", () => {
    const codes = Array.from({ length: 15 }, (_, i) => `D${i}`)
    const plan = planCatalogSync(
      codes.map((c) => feed(c, { discontinued: true })),
      codes.map((c) => ours(c))
    )
    expect(plan.toHide).toHaveLength(15)
    expect(plan.hideBlockedReason).toBeNull()
  })

  it("does nothing on an empty feed", () => {
    const plan = planCatalogSync([], [ours("A")])
    expect(plan.toAdd).toEqual([])
    expect(plan.toHide).toEqual([])
    expect(plan.hideBlockedReason).toBeTruthy()
  })
})

describe("holdStillStocked", () => {
  it("holds unlisted styles that still have stock, hides the rest", () => {
    const toHide = [
      { ...ours("ST2000"), reason: "not_listed" as const },
      { ...ours("ST3000"), reason: "not_listed" as const },
      { ...ours("OLD1"), reason: "discontinued" as const },
      { ...ours("X", { code: null }), reason: "not_listed" as const },
    ]
    const { hide, held } = holdStillStocked(toHide, new Set(["ST2000", "OLD1"]))
    expect(held.map((p) => p.code)).toEqual(["ST2000"])
    // A discontinued flag wins over stock; no code means we can't ask, so the normal rule applies.
    expect(hide.map((p) => p.code)).toEqual(["ST3000", "OLD1", null])
  })
})

describe("isAsColourGarmentCode", () => {
  it("keeps garment styles, drops relabels, deals, gift cards and shop fittings", () => {
    for (const c of ["5001", "1105", "5171C", "5401S", "3006"]) expect(isAsColourGarmentCode(c)).toBe(true)
    for (const c of ["RLP1", "RLP18", "GWP2", "9990", "9994", "CARBON_CLICK", "WRAPPED_GIFTCARD", "6840-POS"])
      expect(isAsColourGarmentCode(c)).toBe(false)
  })
})
