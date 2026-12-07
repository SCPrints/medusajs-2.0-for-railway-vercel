import {
  catalogImagesUnoptimized,
  catalogSwatchBackgroundImageUrl,
  ownDomainImageUrl,
} from "../catalog-image-url"

describe("catalogImagesUnoptimized", () => {
  const env = process.env

  afterEach(() => {
    process.env = env
  })

  it("returns true when NEXT_PUBLIC_UNOPTIMIZED_IMAGES is true", () => {
    process.env = { ...env, NEXT_PUBLIC_UNOPTIMIZED_IMAGES: "true", VERCEL: undefined }
    expect(catalogImagesUnoptimized()).toBe(true)
  })

  it("returns false when explicitly false", () => {
    process.env = {
      ...env,
      NEXT_PUBLIC_UNOPTIMIZED_IMAGES: "false",
      VERCEL: "1",
    }
    expect(catalogImagesUnoptimized()).toBe(false)
  })

  it("defaults to false on Vercel when env unset", () => {
    process.env = { ...env, NEXT_PUBLIC_UNOPTIMIZED_IMAGES: undefined, VERCEL: "1" }
    expect(catalogImagesUnoptimized()).toBe(false)
  })
})

describe("catalogSwatchBackgroundImageUrl", () => {
  const env = process.env
  const src = "https://cdn.example.com/swatch.jpg"

  afterEach(() => {
    process.env = env
  })

  it("returns the source URL when unoptimized", () => {
    process.env = { ...env, NEXT_PUBLIC_UNOPTIMIZED_IMAGES: "true" }
    expect(catalogSwatchBackgroundImageUrl(src)).toBe(src)
  })

  it("returns /_next/image with valid w=64 when optimized", () => {
    process.env = { ...env, NEXT_PUBLIC_UNOPTIMIZED_IMAGES: "false", VERCEL: undefined }
    expect(catalogSwatchBackgroundImageUrl(src)).toBe(
      `/_next/image?url=${encodeURIComponent(src)}&w=64&q=75`
    )
  })

  it("honours an explicit width for PDP swatches", () => {
    process.env = { ...env, NEXT_PUBLIC_UNOPTIMIZED_IMAGES: "false", VERCEL: undefined }
    expect(catalogSwatchBackgroundImageUrl(src, 256)).toBe(
      `/_next/image?url=${encodeURIComponent(src)}&w=256&q=75`
    )
  })
})

describe("ownDomainImageUrl", () => {
  const r2 = "https://pub-abc.r2.dev/customizer/mockup-front-01ABC.jpg"

  it("serves a storage-bucket picture through this site", () => {
    expect(ownDomainImageUrl(r2, 640)).toBe(`/_next/image?url=${encodeURIComponent(r2)}&w=640&q=75`)
  })

  it("leaves other hosts, vector files and empty values alone", () => {
    for (const url of ["https://cdn11.bigcommerce.com/a.jpg", "https://pub-abc.r2.dev/logo.svg", "https://pub-abc.r2.dev/art.pdf", "https://evil.example/x.r2.dev/a.jpg", null, undefined, ""]) {
      expect(ownDomainImageUrl(url, 640)).toBe(url)
    }
  })
})
