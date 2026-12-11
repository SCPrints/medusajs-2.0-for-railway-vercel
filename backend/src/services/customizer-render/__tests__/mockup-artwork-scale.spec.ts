import sharp from "sharp"
import { readFileSync } from "fs"
import { join } from "path"
import { mockupOutputSize, renderMockupAsset, renderPrintAsset, scaledOverlayBox } from "../service"
import { renderRequestSchema } from "../types"

// No upload → data URL result. constants.ts reads env at import time, so
// deleting MINIO_ENDPOINT in a hook is too late when backend/.env sets it.
jest.mock("../../../lib/constants", () => ({
  ...jest.requireActual("../../../lib/constants"),
  MINIO_ENDPOINT: undefined,
}))

// Full-canvas red artwork on a 200×250 canvas, no garment photo (grey base).
const W = 200
const H = 250
const payload = (artworkScale?: number) => ({
  side: "front" as const,
  artworkSvg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#ff0000"/></svg>`,
  garmentImageUrl: null,
  placement: { x: 0, y: 0, width: W, height: H },
  canvas: { width: W, height: H },
  artworkScale,
})

// Probe in editor px; the mockup is rendered larger, so map through its scale.
const pixel = async (dataUrl: string, x: number, y: number) => {
  const buf = Buffer.from(dataUrl.split(",")[1], "base64")
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
  const k = info.width / W
  const i = (Math.round(y * k) * info.width + Math.round(x * k)) * info.channels
  return [data[i], data[i + 1], data[i + 2]]
}
const isRed = ([r, g, b]: number[]) => r > 200 && g < 60 && b < 60

describe("mockup artwork scale", () => {
  it("scales about the garment centre line and the top of the print zone", () => {
    expect(scaledOverlayBox(200, 250, 0.5)).toEqual({ left: 50, top: 16, width: 100, height: 125 })
    expect(scaledOverlayBox(200, 250, 1)).toEqual({ left: 0, top: 0, width: 200, height: 250 })
  })

  it("renders a small editor canvas at proof-readable size", async () => {
    expect(mockupOutputSize({ width: 200, height: 250 }).canvas).toEqual({ width: 1280, height: 1600 })
    expect(mockupOutputSize({ width: 2000, height: 2500 }).canvas).toEqual({ width: 2000, height: 2500 })
    const { width, height } = await renderMockupAsset(payload())
    expect([width, height]).toEqual([1280, 1600])
  })

  it("renders the print file at production size, not editor size (order #130: 77 px logo)", async () => {
    // 40×10 editor-px logo on the 200×250 canvas: the logo itself is 3000 px long, not the frame.
    const logo = { ...payload(), artworkSvg: `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect x="80" y="60" width="40" height="10" fill="#ff0000"/><rect x="80" y="60" width="20" height="10" fill="#0000ff"/></svg>` }
    const { url, width, height } = await renderPrintAsset(logo)
    expect(Math.abs(width - 3000)).toBeLessThanOrEqual(2)
    expect(Math.abs(height - 750)).toBeLessThanOrEqual(2)
    // Same picture, bigger: left half blue, right half red, nothing cut off.
    const { data, info } = await sharp(Buffer.from(url.split(",")[1], "base64")).raw().toBuffer({ resolveWithObject: true })
    const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)]
    expect(at(700, 375)).toEqual([0, 0, 255])
    expect(isRed(at(2300, 375))).toBe(true)
    expect(isRed(at(width - 3, height - 3))).toBe(true)
  })

  it("keeps the frame crop when the SVG has no size of its own", async () => {
    const logo = { ...payload(), artworkSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect x="80" y="60" width="40" height="10" fill="#ff0000"/></svg>` }
    const { url, width, height } = await renderPrintAsset(logo)
    expect([width, height]).toEqual([480, 120])
    const { data } = await sharp(Buffer.from(url.split(",")[1], "base64")).raw().toBuffer({ resolveWithObject: true })
    expect(isRed([data[0], data[1], data[2]])).toBe(true)
  })

  it("enlarges a real Studio export (Fabric 7.4 toSVG, frame offset by a 0.85 mockup scale)", async () => {
    // A blue | red block, exported the way exportSideSvgs does. Its soft first-pass edge once
    // tripped the size check and the print stayed 412 px wide.
    const artworkSvg = readFileSync(join(__dirname, "fixtures/studio-print-export.svg"), "utf8")
    const canvas = { width: 235, height: 294 }
    const { url, width, height } = await renderPrintAsset({ ...payload(), artworkSvg, canvas, placement: { x: 0, y: 0, ...canvas } })
    expect(width).toBeGreaterThanOrEqual(2980)
    expect(Math.abs(width / height - 1.5)).toBeLessThan(0.02)
    const { data, info } = await sharp(Buffer.from(url.split(",")[1], "base64")).raw().toBuffer({ resolveWithObject: true })
    const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)]
    const isBlue = ([r, g, b]: number[]) => b > 200 && r < 60 && g < 60
    const mid = Math.round(height / 2)
    expect(isBlue(at(10, mid))).toBe(true) // nothing cut off on either side
    expect(isRed(at(width - 11, mid))).toBe(true)
  })

  it("leaves the mockup unchanged without a scale", async () => {
    const { url } = await renderMockupAsset(payload())
    expect(isRed(await pixel(url, 5, 5))).toBe(true)
  })

  it("shrinks the artwork in the mockup when a scale is given", async () => {
    const { url } = await renderMockupAsset(payload(0.5))
    expect(isRed(await pixel(url, 5, 5))).toBe(false) // corner now garment
    expect(isRed(await pixel(url, 100, 80))).toBe(true) // inside the 50..150 × 16..141 box
    expect(isRed(await pixel(url, 100, 200))).toBe(false) // below it
  })

  it("schema bounds artworkScale to 0.3–1", () => {
    expect(renderRequestSchema.safeParse(payload(0.62)).success).toBe(true)
    expect(renderRequestSchema.safeParse(payload(0.1)).success).toBe(false)
    expect(renderRequestSchema.safeParse(payload(1.5)).success).toBe(false)
  })
})
