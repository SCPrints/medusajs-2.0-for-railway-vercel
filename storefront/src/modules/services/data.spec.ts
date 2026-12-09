import { getServiceBySlug, services } from "./data"

const allText = (s: (typeof services)[number]) =>
  JSON.stringify([s.metaDescription, s.localIntro, s.heroDescription, s.bulletPoints, s.explainer, s.faqs])

describe("service page copy", () => {
  it("shows no prices on any service page (content pages carry no pricing)", () => {
    for (const s of services) expect(allText(s)).not.toMatch(/\$\s?\d/)
  })

  it("never says DTF transfers are printed in-house (they are bought in and pressed at Villawood)", () => {
    expect(allText(getServiceBySlug("digital-transfers")!)).not.toMatch(/print\w*\s+in-house|in-house at/i)
  })

  it("fills the turnaround values into the DTF copy", () => {
    expect(allText(getServiceBySlug("digital-transfers")!)).not.toContain("undefined")
  })
})
