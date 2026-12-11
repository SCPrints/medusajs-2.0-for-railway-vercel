import {
  catalogImagesUnoptimized,
  catalogSwatchBackgroundImageUrl,
  ownDomainFileUrl,
  ownDomainImageUrl,
} from "../catalog-image-url"

import storageHost from "@lib/data/storage-host.json"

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

  it("leaves other hosts, other buckets' vector files and empty values alone", () => {
    for (const url of ["https://cdn11.bigcommerce.com/a.jpg", "https://pub-abc.r2.dev/logo.svg", "https://pub-abc.r2.dev/art.pdf", "https://evil.example/x.r2.dev/a.jpg", null, undefined, ""]) {
      expect(ownDomainImageUrl(url, 640)).toBe(url)
    }
  })

  it("sends our bucket's SVGs through the /files rewrite (the image service refuses them)", () => {
    expect(ownDomainImageUrl(`${storageHost.publicUrl}/customer-originals/logo.svg`, 640)).toBe("/files/customer-originals/logo.svg")
  })
})

describe("ownDomainFileUrl", () => {
  it("serves any file in our bucket from /files, as-is", () => {
    expect(ownDomainFileUrl(`${storageHost.publicUrl}/po/order-12.pdf`)).toBe("/files/po/order-12.pdf")
    expect(ownDomainFileUrl(`${storageHost.publicUrl}/customizer/mockup-front-01ABC.jpg`)).toBe("/files/customizer/mockup-front-01ABC.jpg")
  })

  it("leaves other hosts, look-alikes and empty values alone", () => {
    for (const url of ["https://pub-abc.r2.dev/a.pdf", `https://evil.example/${storageHost.publicUrl}/a.pdf`, `${storageHost.publicUrl}.evil.example/a.pdf`, "/files/a.pdf", null, undefined, ""]) {
      expect(ownDomainFileUrl(url)).toBe(url)
    }
  })
})
