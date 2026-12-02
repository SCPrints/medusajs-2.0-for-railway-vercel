import { cleanAllowanceItems, picksToRangeItems, validatePicks } from "../allowance"
import { orderLinkMessage, orderLinkSubject, orderLinkUrl } from "../order-link-email"
import { cleanEmail, cleanRosterMember, lineNamesFromMetadata } from "../roster"

describe("order links: names on garments", () => {
  const items = cleanAllowanceItems([
    { design_id: "fleece", per_person: 2, ask_name: true },
    { design_id: "tee", per_person: 3 },
  ])
  const sizes = { fleece: ["M", "L"], tee: ["S", "M"] }

  it("keeps ask_name only when asked", () => {
    expect(items).toEqual([
      { design_id: "fleece", per_person: 2, ask_name: true },
      { design_id: "tee", per_person: 3 },
    ])
  })

  it("keeps a name per garment where the item asks, drops it where it doesn't", () => {
    const r = validatePicks(
      items,
      [
        { design_id: "fleece", size: "L", quantity: 1, print_name: "  J.   MORGAN " },
        { design_id: "fleece", size: "L", quantity: 1, print_name: "MORGS" },
        { design_id: "tee", size: "M", quantity: 2, print_name: "ignored" },
      ],
      sizes
    )
    expect(r).toEqual({
      ok: true,
      picks: [
        { design_id: "fleece", size: "L", quantity: 1, print_name: "J. MORGAN" },
        { design_id: "fleece", size: "L", quantity: 1, print_name: "MORGS" },
        { design_id: "tee", size: "M", quantity: 2 },
      ],
    })
  })

  it("still caps the count across differently named garments", () => {
    const r = validatePicks(
      items,
      [
        { design_id: "fleece", size: "L", quantity: 2, print_name: "A" },
        { design_id: "fleece", size: "M", quantity: 1, print_name: "B" },
      ],
      sizes
    )
    expect(r.ok).toBe(false)
  })

  it("carries the name to the cart line and the job window", () => {
    const { items: lines } = picksToRangeItems(
      [{ name: "Justin Morgan", picks: [{ design_id: "fleece", size: "L", quantity: 1, print_name: "J. MORGAN" }] }],
      () => "variant_L"
    )
    expect(lines[0].people).toEqual([{ name: "Justin Morgan", quantity: 1, print_name: "J. MORGAN" }])
    expect(lineNamesFromMetadata({ allowance_people: lines[0].people })).toEqual(['Justin Morgan: "J. MORGAN"'])
  })
})

describe("order links: people by email", () => {
  it("accepts a person with only an email, lower-cased", () => {
    expect(cleanRosterMember({ email: " Justin.Morgan@Defence.gov.au " })).toMatchObject({ name: "", email: "justin.morgan@defence.gov.au" })
  })
  it("rejects a row with neither name nor a real email", () => {
    expect(cleanRosterMember({ email: "not an email" })).toBeNull()
    expect(cleanEmail("a@b")).toBeNull()
  })
})

describe("order links: the email", () => {
  const env = { ...process.env }
  afterEach(() => {
    process.env = { ...env }
  })

  it("builds the person's link on the shop", () => {
    process.env.STOREFRONT_URL = "https://www.scprints.com.au/"
    process.env.STOREFRONT_DEFAULT_COUNTRY_CODE = "au"
    expect(orderLinkUrl("abc")).toBe("https://www.scprints.com.au/au/allowance/abc")
    delete process.env.STOREFRONT_URL
    expect(orderLinkUrl("abc")).toBeNull()
  })

  it("says hi by first name, the close date, and that the organisation places the order", () => {
    const m = orderLinkMessage({
      organisation: "AAF",
      orderName: "2027 uniform",
      personName: "Justin Morgan",
      url: "https://x/y",
      closesAt: "2026-12-11T12:59:59Z",
      reminder: false,
    })
    expect(m.body).toBe(
      "Hi Justin,\n\nAAF is ordering 2027 uniform and you've got your own link to choose yours. Pick your items, colours and sizes. You won't be asked to pay on this link: AAF places one order for everyone."
    )
    expect(m.button).toEqual({ label: "Choose my gear", url: "https://x/y" })
    expect(m.footnote).toBe("Choices close on 11 December 2026. This link is just for you, so please don't forward it.")
    expect(orderLinkSubject("AAF", false)).toBe("Choose your AAF gear")
  })

  it("reminders say so, and work without a name or a close date", () => {
    const m = orderLinkMessage({ organisation: "AAF", orderName: "gear", personName: null, url: "u", closesAt: null, reminder: true })
    expect(m.body.startsWith("Hi there,\n\nJust a reminder: you haven't chosen yet. AAF is ordering")).toBe(true)
    expect(m.footnote).toBe("This link is just for you, so please don't forward it.")
    expect(orderLinkSubject("AAF", true)).toBe("Reminder: choose your AAF gear")
  })
})
