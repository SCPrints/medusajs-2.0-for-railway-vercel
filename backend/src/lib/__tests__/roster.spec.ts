import {
  ORDER_ROSTER_MAX_PEOPLE,
  lineNamesFromMetadata,
  cleanRosterMember,
  compactOrderRoster,
  garmentGroupFor,
  packingLabelRows,
  teamOrderFromMetadata, matchRoster } from "../roster"

describe("garmentGroupFor", () => {
  it("sorts garments into size slots", () => {
    expect(garmentGroupFor("T-Shirts Staple Tee")).toBe("tops")
    expect(garmentGroupFor("Short Sleeve Polo")).toBe("tops")
    expect(garmentGroupFor("Stadium Shorts")).toBe("bottoms")
    expect(garmentGroupFor("Track Pants")).toBe("bottoms")
    expect(garmentGroupFor("Caps Trucker Cap")).toBe("headwear")
    expect(garmentGroupFor("Cuff Beanie")).toBe("headwear")
    expect(garmentGroupFor("Carrie Tote Bag")).toBeNull()
  })
})

describe("cleanRosterMember", () => {
  it("needs a name (or an email) and keeps only known size slots", () => {
    expect(cleanRosterMember({ name: "  " })).toBeNull()
    expect(
      cleanRosterMember({ name: " Jo  Steele ", unit: "A Coy", number: 7, sizes: { tops: " L ", shoes: "10" } })
    ).toEqual({ name: "Jo Steele", unit: "A Coy", number: "7", sizes: { tops: "L" }, notes: null, email: null, is_active: true })
  })
})

describe("compactOrderRoster", () => {
  it("returns null for nobody and caps a huge list", () => {
    expect(compactOrderRoster([])).toBeNull()
    expect(compactOrderRoster("junk")).toBeNull()
    const many = Array.from({ length: ORDER_ROSTER_MAX_PEOPLE + 5 }, (_, i) => ({ name: `P${i}` }))
    const out = compactOrderRoster(many)!
    expect(out.people).toHaveLength(ORDER_ROSTER_MAX_PEOPLE)
    expect(out.total).toBe(ORDER_ROSTER_MAX_PEOPLE + 5)
    expect(out.truncated).toBe(true)
  })

  it("re-cleans a roster read back from cart metadata", () => {
    const out = compactOrderRoster({ people: [{ name: "Al", sizes: { tops: "M" }, evil: "<script>" }, { name: "" }] })
    expect(out).toEqual({ people: [{ name: "Al", unit: null, number: null, sizes: { tops: "M" } }], total: 1, truncated: false })
  })
})

describe("teamOrderFromMetadata", () => {
  it("drops unknown packing and per-person packing without people", () => {
    expect(teamOrderFromMetadata({ packing: "gift-wrapped" }).packing).toBeNull()
    expect(teamOrderFromMetadata({ packing: "individual" }).packing).toBe("bulk")
    const t = teamOrderFromMetadata({
      packing: "individual",
      roster: { people: [{ name: "Al" }] },
      personalisation_requested: "yes",
      organisation_id: "org_1",
    })
    expect(t.packing).toBe("individual")
    expect(t.personalisation_requested).toBe(false)
    expect(t.organisation_id).toBe("org_1")
  })
})

describe("packingLabelRows", () => {
  const roster = compactOrderRoster([
    { name: "Zed", unit: "B", sizes: { tops: "S" } },
    { name: "Amy", unit: "B", sizes: { tops: "XL" } },
    { name: "Bob", unit: "A", number: "9", sizes: { tops: "M", headwear: "OSFA" } },
  ])
  it("sorts by unit then name for per-person packing", () => {
    expect(packingLabelRows(roster, "individual").map((r) => r[0])).toEqual(["Bob", "Amy", "Zed"])
  })
  it("sorts by size for by_size and keeps entry order for bulk", () => {
    expect(packingLabelRows(roster, "by_size").map((r) => r[0])).toEqual(["Zed", "Bob", "Amy"])
    expect(packingLabelRows(roster, "bulk")[2]).toEqual(["Bob", "A", "9", "M", "", "OSFA"])
  })
})

describe("lineNamesFromMetadata", () => {
  it("lists who an allowance or group order line is for", () => {
    expect(lineNamesFromMetadata({ allowance_people: [{ name: "Amir", quantity: 1 }, { name: "Bo", quantity: 2 }] })).toEqual([
      "Amir",
      "Bo ×2",
    ])
    expect(lineNamesFromMetadata({ group_order_participants: [{ name: "Cy", quantity: 1, player_number: "7" }] })).toEqual(["Cy (#7)"])
    expect(lineNamesFromMetadata({ customizerDesign: {} })).toEqual([])
    expect(lineNamesFromMetadata(null)).toEqual([])
  })
})

describe("matchRoster (a list upload that replaces the roster)", () => {
  const row = (name: string, email: string | null = null) => ({
    name, email, unit: null, number: null, sizes: {}, notes: null, is_active: true,
  })
  const existing = [
    { id: "r1", name: "Ann Lee", email: "ann@x.com" },
    { id: "r2", name: "Bob Ray", email: null },
    { id: "r3", name: "Cat Moe", email: "cat@x.com" },
  ]

  it("keeps people still on the list, adds the new ones, removes only those left off", () => {
    const out = matchRoster(existing, [row("Ann Lee-Smith", "ANN@x.com"), row("bob ray"), row("Dan Ng")])
    expect(out.updates.map((u) => [u.id, u.name])).toEqual([["r1", "Ann Lee-Smith"], ["r2", "bob ray"]])
    expect(out.creates.map((c) => c.name)).toEqual(["Dan Ng"])
    expect(out.removeIds).toEqual(["r3"])
  })

  it("a same name with a different email is a different person", () => {
    const out = matchRoster(existing, [row("Ann Lee", "other@x.com")])
    expect(out.updates).toEqual([])
    expect(out.removeIds).toEqual(["r1", "r2", "r3"])
  })

  it("each existing person pairs once", () => {
    const out = matchRoster(existing, [row("Bob Ray"), row("Bob Ray")])
    expect(out.updates.map((u) => u.id)).toEqual(["r2"])
    expect(out.creates).toHaveLength(1)
  })
})
