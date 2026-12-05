import { optimisedLogoSrc } from "./optimised-logo"

describe("optimisedLogoSrc", () => {
  it("sends a local PNG through the optimiser at 384px", () => {
    const out = optimisedLogoSrc("/images/brands/logos/legend.png")
    expect(out).toContain("/_next/image?url=%2Fimages%2Fbrands%2Flogos%2Flegend.png")
    expect(out).toContain("w=384")
  })
  it("leaves SVGs and remote addresses alone", () => {
    expect(optimisedLogoSrc("/images/brands/logos/gildan.svg")).toBe("/images/brands/logos/gildan.svg")
    expect(optimisedLogoSrc("https://cdn.example.com/logo.png")).toBe("https://cdn.example.com/logo.png")
  })
})
