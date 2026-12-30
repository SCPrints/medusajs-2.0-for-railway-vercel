import { devices, expect, test } from "@playwright/test"

import {
  artifactFor,
  cartId,
  chooseScreen,
  dragObjectTo,
  emptyCart,
  fetchCart,
  makeImage,
  measureArtwork,
  openStudio,
  prepareContext,
  PUBLISHABLE_KEY,
  studioCanvas,
  studioObjects,
  submitDesign,
  touchDrag,
  uploadArtwork,
  waitForDesignLine,
} from "./helpers"

// Most traffic is phones. Same journey, phone screen + touch device profile.
test.use({ ...devices["Pixel 7"] })

test.beforeEach(async ({ context }) => {
  await prepareContext(context)
})

test.afterEach(async ({ context }) => {
  await emptyCart(context)
})

test("phone: upload, drag and add to cart", async ({ page, context }) => {
  test.skip(!PUBLISHABLE_KEY, "needs STUDIO_PUBLISHABLE_KEY to read the cart back")
  await openStudio(page)
  await uploadArtwork(page, { name: "logo.png", mimeType: "image/png", buffer: await makeImage(page, { width: 3000, height: 2250 }) })

  await page.locator("canvas.upper-canvas").first().scrollIntoViewIfNeeded()
  const [placed] = await studioObjects(page)
  await dragObjectTo(page, placed, 0.5, 0.7)
  const [moved] = await studioObjects(page)
  const { visible } = await studioCanvas(page)
  // A drag must move the art, not resize it via a corner handle.
  expect(Math.abs(moved.scene.width - placed.scene.width)).toBeLessThan(0.5)
  expect(moved.scene.top).toBeGreaterThan(placed.scene.top + visible.height * 0.2)

  // The bottom bar is what a phone shopper taps (it was blank until 28 Dec 2026).
  await submitDesign(page, { within: page.getByTestId("studio-phone-bar") })
  const line = await waitForDesignLine(context, ["front"])
  const mockup = await measureArtwork(page, artifactFor(line, "front").mockupUrl)
  expect(mockup.ok && mockup.hits).toBeGreaterThan(0)
})

// A phone customer was refused four times over the colour count, never found
// the tick box, then saw the cart ask $594 more than the Studio (30 Dec 2026).
test("phone: a screen job totals what the cart will, and a colour block opens the tick box", async ({ page, context }) => {
  test.skip(!PUBLISHABLE_KEY, "needs STUDIO_PUBLISHABLE_KEY to read the cart back")
  await openStudio(page)
  // White and tan on a black box: on the default black tee the black isn't an ink, so two.
  const logo: number[] = await page.evaluate(async () => {
    const c = document.createElement("canvas")
    c.width = 2400
    c.height = 1200
    const x = c.getContext("2d")!
    for (const [colour, box] of [
      ["#000000", [100, 100, 2200, 1000]],
      ["#ffffff", [200, 200, 1000, 800]],
      ["#b07a3c", [1300, 200, 900, 800]],
    ] as const) {
      x.fillStyle = colour
      x.fillRect(...(box as [number, number, number, number]))
    }
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"))
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  await uploadArtwork(page, { name: "logo.png", mimeType: "image/png", buffer: Buffer.from(logo) })
  await chooseScreen(page)
  await expect(page.getByText(/Artwork looks like ~2 colours/)).toBeAttached()
  await page.getByLabel(/Ink colours in your design/).selectOption("1")

  const bar = page.getByTestId("studio-phone-bar")
  const openQuantity = async () => {
    const qty = page.getByLabel("Quantity L")
    if (!(await qty.isVisible().catch(() => false))) {
      await page.getByRole("button", { name: /Quantity & checkout/ }).click()
    }
    await qty.fill("25")
  }
  await openQuantity()
  // One ink plus the white base: two screens.
  await expect(bar).toContainText("incl. $198.00 setup")
  const shown = Number((await bar.innerText()).match(/\$([\d,]+\.\d\d)/)![1].replace(/,/g, ""))

  await bar.getByRole("button", { name: "Add to cart" }).click()
  const tick = page.getByRole("checkbox", { name: /Print it in 1 colour anyway/ })
  await expect(tick).toBeInViewport()
  await page.screenshot({ path: test.info().outputPath("blocked.png") })
  // Fails if the error popup covers the box.
  await tick.check()
  await expect(page.getByRole("button", { name: "Dismiss message" })).toHaveCount(0)

  await openQuantity()
  await bar.getByRole("button", { name: "Add to cart" }).click()
  await waitForDesignLine(context, ["front"])
  await expect
    .poll(
      async () => {
        const cart = await fetchCart((await cartId(context))!)
        return cart.items.reduce((sum: number, i: any) => sum + i.unit_price * i.quantity, 0)
      },
      { timeout: 60_000 }
    )
    // Preview sites have no setup-fee product, so only the live site's cart can hold the $198.
    .toBeCloseTo(new URL(page.url()).hostname.endsWith("scprints.com.au") ? shown : shown - 198, 2)
})

// Small, common and large phones, as the browser leaves them (URL bar showing).
for (const [width, height] of [
  [360, 640],
  [390, 664],
  [430, 932],
] as const) {
  test.describe(`phone ${width}x${height}`, () => {
    test.use({ viewport: { width, height } })

    test("a finger moves small artwork, and its corner still resizes it", async ({ page }) => {
      await openStudio(page)
      await uploadArtwork(page, { name: "logo.png", mimeType: "image/png", buffer: await makeImage(page, { width: 3000, height: 2250 }) })
      await page.locator("canvas.upper-canvas").first().scrollIntoViewIfNeeded()
      await page.screenshot({ path: test.info().outputPath("studio.png") })

      const frame = (await page.locator("canvas.upper-canvas").first().boundingBox())!
      expect(frame.height, "garment is big enough to work on").toBeGreaterThan(height * 0.23)

      const [placed] = await studioObjects(page)
      const centre = (o: typeof placed) => ({ x: o.viewport.x + o.viewport.width / 2, y: o.viewport.y + o.viewport.height / 2 })
      const from = centre(placed)
      // A finger rarely lands dead centre.
      const press = { x: from.x + 8, y: from.y + 6 }
      await touchDrag(page, press, { x: press.x, y: press.y + frame.height * 0.3 })
      await expect.poll(async () => centre((await studioObjects(page))[0]).y).toBeGreaterThan(from.y + frame.height * 0.2)
      const [moved] = await studioObjects(page)
      expect(Math.abs(moved.scene.width - placed.scene.width)).toBeLessThan(0.5)

      // The corner handle sits on a box at least 44px across (lib/grab-area.ts).
      const at = centre(moved)
      const pad = Math.max(4, Math.ceil((44 - Math.min(moved.viewport.width, moved.viewport.height)) / 2))
      const corner = { x: at.x + moved.viewport.width / 2 + pad + 2, y: at.y + moved.viewport.height / 2 + pad + 2 }
      await touchDrag(page, corner, { x: corner.x + 25, y: corner.y + 25 })
      await expect.poll(async () => (await studioObjects(page))[0].scene.width).toBeGreaterThan(moved.scene.width + 2)
    })
  })
}
