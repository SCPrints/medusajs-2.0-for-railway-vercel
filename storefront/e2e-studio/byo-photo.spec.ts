import { expect, test } from "@playwright/test"
import { photoForUpload } from "../src/modules/home/lib/photo-for-upload"

// The BYO enquiry form sends its photos inside the request, and Vercel takes 4.5 MB a
// request (12 Dec 2026). Runs the real helper in Chromium on a blank page: no site needed.
const run = (page: import("@playwright/test").Page, w: number, h: number, type: string) =>
  page.evaluate(
    async ({ src, w, h, type }) => {
      const shrink = (0, eval)(`(${src})`) as typeof photoForUpload
      const c = document.createElement("canvas")
      c.width = w
      c.height = h
      const ctx = c.getContext("2d")!
      const px = ctx.createImageData(w, h) // noise, so the file is as big as a real photo
      for (let i = 0; i < px.data.length; i++) px.data[i] = i % 4 === 3 ? 255 : (Math.random() * 256) | 0
      ctx.putImageData(px, 0, 0)
      const blob = (await new Promise<Blob | null>((r) => c.toBlob(r, type, 0.95)))!
      const out = await shrink(new File([blob], `shirt.${type.split("/")[1]}`, { type }))
      const img = new Image()
      img.src = out.dataUrl
      await img.decode()
      return { inBytes: blob.size, chars: out.dataUrl.length, mime: out.mime, name: out.name, w: img.width, h: img.height }
    },
    { src: photoForUpload.toString(), w, h, type }
  )

test("a big phone photo comes out 1600 px wide as a small JPEG", async ({ page }) => {
  await page.setContent("<html><body></body></html>")
  const r = await run(page, 4032, 3024, "image/png")
  expect(r.inBytes).toBeGreaterThan(5_000_000)
  expect(r).toMatchObject({ mime: "image/jpeg", name: "shirt.jpg", w: 1600, h: 1200 })
  expect(r.chars).toBeLessThan(r.inBytes)
})

test("a small picture goes as it is", async ({ page }) => {
  await page.setContent("<html><body></body></html>")
  const r = await run(page, 200, 150, "image/png")
  expect(r).toMatchObject({ mime: "image/png", name: "shirt.png", w: 200, h: 150 })
})
