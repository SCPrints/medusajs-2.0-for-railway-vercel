import { emailImageUrl } from "../email-image-url"

describe("emailImageUrl", () => {
  it("links a storage-bucket picture through the storefront", () => {
    const r2 = "https://pub-abc.r2.dev/customizer/mockup-front-01ABC.jpg"
    expect(emailImageUrl(r2)).toBe(`https://www.scprints.com.au/_next/image?url=${encodeURIComponent(r2)}&w=1080&q=75`)
  })

  it("leaves other hosts and vector files alone", () => {
    for (const url of ["https://www.scprints.com.au/branding/logo.png", "https://pub-abc.r2.dev/logo.svg", "https://evil.example/x.r2.dev/a.jpg"]) {
      expect(emailImageUrl(url)).toBe(url)
    }
  })
})
