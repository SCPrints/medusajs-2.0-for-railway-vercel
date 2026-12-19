import sharp from "sharp"
import { garmentHex, garmentHexFromPhoto } from "../service"

describe("garmentHex: the garment's colour for the artwork panels", () => {
  it("finds a colour by product and name, whatever the case", () => {
    expect(garmentHex("as-colour-staple-tee-5001", "Black")).toMatch(/^#[0-9a-f]{6}$/i)
    expect(garmentHex("as-colour-staple-tee-5001", "BLACK")).toBe(garmentHex("as-colour-staple-tee-5001", "black"))
  })
  it("is null for an unknown product or colour, and for no colour", () => {
    expect(garmentHex("no-such-product", "Black")).toBeNull()
    expect(garmentHex("as-colour-staple-tee-5001", "")).toBeNull()
    expect(garmentHex("as-colour-staple-tee-5001", "Definitely Not A Colour")).toBeNull()
  })
})

/** A mockup-like photo: white studio background, a garment block, an optional print on it. */
async function photo(garment: { w: number; h: number; colour: string }, print?: { w: number; h: number; colour: string }) {
  const block = (w: number, h: number, colour: string) => sharp({ create: { width: w, height: h, channels: 3, background: colour } }).png().toBuffer()
  const layers = [{ input: await block(garment.w, garment.h, garment.colour), left: (400 - garment.w) >> 1, top: 60 }]
  if (print) layers.push({ input: await block(print.w, print.h, print.colour), left: (400 - print.w) >> 1, top: 120 })
  return sharp({ create: { width: 400, height: 500, channels: 3, background: "#ffffff" } }).composite(layers).png().toBuffer()
}

/** Within a few shades per channel: resizing blurs the edges a little. */
function near(hex: string | null, want: string) {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  expect(hex).toMatch(/^#[0-9a-f]{6}$/)
  const got = rgb(hex!)
  rgb(want).forEach((v, c) => expect(Math.abs(got[c] - v)).toBeLessThanOrEqual(3))
}

describe("garmentHexFromPhoto: the colour read off the mockup when the list doesn't have it (job 189)", () => {
  it("reads the garment, not the print or the background", async () => {
    near(await garmentHexFromPhoto(await photo({ w: 300, h: 380, colour: "#656a64" }, { w: 120, h: 60, colour: "#ffffff" })), "#656a64")
    near(await garmentHexFromPhoto(await photo({ w: 300, h: 380, colour: "#181818" }, { w: 120, h: 60, colour: "#cc0000" })), "#181818")
  })
  it("reads a small item, like a cap, off a mostly white photo", async () => {
    near(await garmentHexFromPhoto(await photo({ w: 200, h: 120, colour: "#c1b28a" }, { w: 40, h: 30, colour: "#1d213c" })), "#c1b28a")
  })
  it("calls a white garment on a white photo white, not its logo's colour", async () => {
    near(await garmentHexFromPhoto(await photo({ w: 300, h: 380, colour: "#fbfbfb" }, { w: 60, h: 30, colour: "#cc0000" })), "#ffffff")
  })
  it("is null for a file that isn't a picture", async () => {
    expect(await garmentHexFromPhoto(Buffer.from("not a picture"))).toBeNull()
  })
})
