import { randomBytes } from "crypto"
import sharp from "sharp"
import { renderMockupAsset, renderPrintAsset } from "../service"
import { artworkInks, artworkPreview } from "../../dsp-pack/pdf"

/**
 * Every kind of file the Studio accepts (PNG, JPEG, SVG, up to 20 MB), through
 * the backend half of the chain: fetch the stored upload → shrink → inline into
 * the design SVG → draw the mockup and the print file. Each fix before this one
 * was tested on the single file that broke; this is the whole range.
 * 14 Dec 2026: a 17 MB transparent PNG broke every proof save (librsvg's 10 MB cap).
 */

// No upload → data URL result (constants.ts reads env at import time).
jest.mock("../../../lib/constants", () => ({
  ...jest.requireActual("../../../lib/constants"),
  MINIO_ENDPOINT: undefined,
}))

jest.setTimeout(180_000)

const MAX_UPLOAD = 20 * 1024 * 1024 // upload-original-storage.ts MAX_BYTES
const W = 200
const H = 250

// Truly random pixels don't compress, so files stay as big as real grainy art. (A simple
// generator's pattern compressed: the "17 MB" PNG came out small and tested nothing.)
const noise = (w: number, h: number, channels: 3 | 4) => randomBytes(w * h * channels)

/** Grainy art with an opaque red block in the middle (what the checks look for). */
const art = (w: number, h: number, opts: { channels: 3 | 4; noiseRows?: number; background?: string }) => {
  const rows = Math.min(h, opts.noiseRows ?? h)
  const block = { w: Math.round(w * 0.3), h: Math.round(h * 0.3) }
  return sharp({
    create: {
      width: w,
      height: h,
      channels: opts.channels,
      background: opts.background ?? (opts.channels === 4 ? { r: 0, g: 0, b: 0, alpha: 0 } : "#ffffff"),
    },
    limitInputPixels: false,
  }).composite([
    { input: noise(w, rows, opts.channels), raw: { width: w, height: rows, channels: opts.channels }, top: 0, left: 0 },
    {
      input: { create: { width: block.w, height: block.h, channels: 4, background: "#ff0000" } },
      top: Math.round((h - block.h) / 2),
      left: Math.round((w - block.w) / 2),
    },
  ])
}

const files: Record<string, { body: Buffer; type: string }> = {}

const host = (name: string, body: Buffer, type: string) => {
  files[name] = { body, type }
  return `https://pub-hardfiles.r2.dev/customizer/customer-original-${name}`
}

// The artwork fills the whole frame, the way Fabric's toSVG exports an image object.
const designSvg = (url: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><g transform="matrix(1 0 0 1 ${W / 2} ${H / 2})"><image x="${-W / 2}" y="${-H / 2}" width="${W}" height="${H}" preserveAspectRatio="none" xlink:href="${url}"/></g></svg>`

const payload = (url: string) => ({
  side: "front" as const,
  artworkSvg: designSvg(url),
  garmentImageUrl: null,
  placement: { x: 0, y: 0, width: W, height: H },
  canvas: { width: W, height: H },
})

const decode = async (dataUrl: string) =>
  sharp(Buffer.from(dataUrl.split(",")[1], "base64")).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

/** Share of the picture's pixels that are opaque and `like` the colour: the red block is ~9% of the art. */
const share = async (dataUrl: string, like: (rgb: number[]) => boolean) => {
  const { data, info } = await decode(dataUrl)
  let hits = 0
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200 && like([data[i], data[i + 1], data[i + 2]])) hits++
  return { share: hits / (info.width * info.height), width: info.width, height: info.height }
}
const isRed = ([r, g, b]: number[]) => r > 200 && g < 60 && b < 60

const realFetch = global.fetch
beforeAll(() => {
  global.fetch = (async (input: any) => {
    const name = String(input).split("customer-original-")[1]
    const file = name ? files[name] : undefined
    if (!file) return new Response("not found", { status: 404 })
    return new Response(new Uint8Array(file.body), { status: 200, headers: { "content-type": file.type } })
  }) as typeof fetch
})
afterAll(() => {
  global.fetch = realFetch
})

/** The file really is the kind the case names (a pipeline step can silently undo a conversion). */
type Kind = Partial<Pick<sharp.Metadata, "space" | "channels" | "depth" | "isPalette" | "format">>
/** minMB: the file is as big as the case claims, so it tests the size it is named for. */
type Case = { name: string; kind: Kind; minMB?: number; make: () => Promise<{ body: Buffer; type: string }> }

// Encode first, then convert: sharp composites AFTER colour conversions in one pipeline.
const convert = async (img: sharp.Sharp, to: (s: sharp.Sharp) => sharp.Sharp) =>
  to(sharp(await img.png().toBuffer(), { limitInputPixels: false })).toBuffer()

const cases: Case[] = [
  {
    // Order of 14 Dec 2026: under 3000 px so never shrunk, ~17 MB → 23 MB of base64.
    name: "17mb-transparent.png",
    kind: { format: "png", channels: 4 },
    minMB: 16,
    make: async () => ({ body: await art(2100, 2250, { channels: 4 }).png().toBuffer(), type: "image/png" }),
  },
  {
    // Over 3000 px: shrunk, but transparency keeps it PNG and still over 10 MB as base64.
    name: "4000px-transparent.png",
    kind: { format: "png", channels: 4 },
    minMB: 16,
    make: async () => ({ body: await art(4000, 4000, { channels: 4, noiseRows: 1150 }).png().toBuffer(), type: "image/png" }),
  },
  {
    // A print shop's 600 dpi A3: 70 million pixels.
    name: "a3-600dpi.png",
    kind: { format: "png", channels: 4 },
    make: async () => ({ body: await art(7016, 9933, { channels: 4, noiseRows: 200 }).png().toBuffer(), type: "image/png" }),
  },
  {
    name: "photo.jpg",
    kind: { format: "jpeg", channels: 3 },
    minMB: 9,
    make: async () => ({ body: await art(5000, 3600, { channels: 3, noiseRows: 2600 }).jpeg({ quality: 90 }).toBuffer(), type: "image/jpeg" }),
  },
  {
    name: "cmyk.jpg",
    kind: { format: "jpeg", space: "cmyk" },
    make: async () => ({
      body: await convert(art(1200, 1200, { channels: 3, noiseRows: 100 }), (s) => s.toColourspace("cmyk").jpeg({ quality: 90 })),
      type: "image/jpeg",
    }),
  },
  {
    name: "16-bit.png",
    kind: { format: "png", depth: "ushort" },
    make: async () => ({
      body: await convert(art(1200, 1200, { channels: 4, noiseRows: 100 }), (s) => s.toColourspace("rgb16").png()),
      type: "image/png",
    }),
  },
  {
    name: "greyscale.png",
    // Greyscale can't hold red: checked separately below (artwork drawn, not blank).
    kind: { format: "png", channels: 2 },
    make: async () => ({
      body: await convert(art(1200, 1200, { channels: 4, noiseRows: 100 }), (s) => s.toColourspace("b-w").png()),
      type: "image/png",
    }),
  },
  {
    name: "palette.png",
    kind: { format: "png", isPalette: true },
    make: async () => ({
      body: await convert(art(1200, 1200, { channels: 4, noiseRows: 100 }), (s) => s.png({ palette: true })),
      type: "image/png",
    }),
  },
  {
    name: "vector.svg",
    kind: { format: "svg" },
    make: async () => ({
      body: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 400 500"><rect x="100" y="150" width="200" height="200" fill="#ff0000"/></svg>`
      ),
      type: "image/svg+xml",
    }),
  },
  {
    // Illustrator-style SVG with a big picture embedded inside it (staff may upload SVGs to 20 MB).
    name: "embedded-picture.svg",
    kind: { format: "svg" },
    minMB: 13,
    make: async () => {
      const png = await art(1600, 1800, { channels: 4 }).png().toBuffer()
      const body = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1600" height="1800" viewBox="0 0 1600 1800"><image width="1600" height="1800" xlink:href="data:image/png;base64,${png.toString("base64")}"/></svg>`
      )
      return { body, type: "image/svg+xml" }
    },
  },
]

describe("hard files through the render chain", () => {
  it.each(cases.map((c) => [c.name, c] as const))("%s: mockup and print file both draw the artwork", async (_name, c) => {
    const { body, type } = await c.make()
    expect(body.length).toBeLessThanOrEqual(MAX_UPLOAD) // a file the Studio would accept
    expect(body.length).toBeGreaterThanOrEqual((c.minMB ?? 0) * 1024 * 1024)
    expect(await sharp(body, { limitInputPixels: false, unlimited: true }).metadata()).toMatchObject(c.kind)
    const url = host(c.name, body, type)

    const mockup = await renderMockupAsset(payload(url))
    const print = await renderPrintAsset(payload(url))

    // Greyscale can't hold red, and 256 colours may shift it: those must show the file's own block
    // colour (the file's centre is inside the block; the blank garment is #f3f4f6).
    let like = isRed
    if (c.kind.channels === 2 || c.kind.isPalette) {
      const own = await sharp(body).png().toBuffer()
      const { data, info } = await decode(`data:image/png;base64,${own.toString("base64")}`)
      const i = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4
      const want = [data[i], data[i + 1], data[i + 2]]
      like = (rgb) => rgb.every((v, k) => Math.abs(v - want[k]) <= 8)
    }
    const m = await share(mockup.url, like)
    const p = await share(print.url, like)
    expect(m.share).toBeGreaterThan(0.03)
    expect(p.share).toBeGreaterThan(0.03)
    expect(Math.max(p.width, p.height)).toBeGreaterThanOrEqual(2900) // print file at production size
  })

  it("embedded-picture.svg: the DSP pack still reads it (preview + ink colours)", async () => {
    const { body } = await cases.find((c) => c.name === "embedded-picture.svg")!.make()
    expect(await artworkPreview(body, "#000000")).not.toBeNull() // null = artwork silently left out
    expect(await artworkInks(body)).not.toBeNull()
  })
})
