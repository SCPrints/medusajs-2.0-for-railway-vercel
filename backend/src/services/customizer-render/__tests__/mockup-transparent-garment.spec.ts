import path from "path"
import sharp from "sharp"
import { recolourShading } from "../../../lib/garment-back"
import { renderMockupAsset } from "../service"

// No upload → data URL result (constants.ts reads env at import time).
jest.mock("../../../lib/constants", () => ({
  ...jest.requireActual("../../../lib/constants"),
  MINIO_ENDPOINT: undefined,
}))

// Job 171 (Dec 2026): the generic back photo is a see-through PNG, and the
// mockup JPEG showed everything around the shirt as black.
describe("mockup on a see-through garment photo", () => {
  const realFetch = global.fetch
  afterEach(() => {
    global.fetch = realFetch
  })

  it("puts the light background behind the shirt, not black", async () => {
    const { data, info } = await sharp(path.join(__dirname, "../../../assets/garment-backs/tee.png"))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const whiteTee = await sharp(recolourShading(data, info.channels, [255, 255, 255]), {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .png()
      .toBuffer()
    global.fetch = jest.fn(async () =>
      new Response(new Uint8Array(whiteTee), { headers: { "content-type": "image/png" } })
    ) as unknown as typeof fetch

    const { url } = await renderMockupAsset({
      side: "back",
      artworkSvg: `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="250"></svg>`,
      garmentImageUrl: "https://api.scprints.com.au/garment-back/tee?c=ffffff",
      placement: { x: 0, y: 0, width: 200, height: 250 },
      canvas: { width: 200, height: 250 },
    } as Parameters<typeof renderMockupAsset>[0])

    const jpg = Buffer.from(url.split(",")[1], "base64")
    const px = await sharp(jpg).raw().toBuffer({ resolveWithObject: true })
    const corner = [px.data[0], px.data[1], px.data[2]]
    corner.forEach((v) => expect(v).toBeGreaterThan(230)) // #f3f4f6, give or take JPEG
  })
})
