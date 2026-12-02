import { expect, test, type BrowserContext, type Page } from "@playwright/test"

import {
  emptyCart,
  makeImage,
  openArtworkStep,
  openStudio,
  prepareContext,
  PUBLISHABLE_KEY,
  studioObjects,
  studioSide,
  cartId,
  fetchCart,
  submitDesign,
  uploadArtwork,
} from "./helpers"

test.beforeEach(async ({ context }) => {
  await prepareContext(context)
})

test.afterEach(async ({ context }) => {
  await emptyCart(context)
})

/** A flat two-ink logo (navy + red, no gradients): the screen counter should say 2. */
async function twoInkLogo(page: Page): Promise<Buffer> {
  const bytes: number[] = await page.evaluate(async () => {
    const c = document.createElement("canvas")
    c.width = 2400
    c.height = 1200
    const x = c.getContext("2d")!
    x.fillStyle = "rgb(0,42,92)"
    x.fillRect(100, 100, 1000, 1000)
    x.fillStyle = "rgb(225,29,72)"
    x.fillRect(1300, 100, 1000, 1000)
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"))
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  return Buffer.from(bytes)
}

/** The cart line's saved screen settings (print files aren't needed for this check). */
async function cartScreenConfigs(context: BrowserContext): Promise<any> {
  let found: any = null
  await expect
    .poll(
      async () => {
        const id = await cartId(context)
        const cart = id ? await fetchCart(id).catch(() => null) : null
        found = (cart?.items ?? []).find((i: any) => i.metadata?.customizerDesign)?.metadata.customizerDesign.sideScreenConfigs
        return Boolean(found)
      },
      { timeout: 120_000, intervals: [2_000] }
    )
    .toBe(true)
  return found
}

/** Choose Screen Print for the side on screen (the method sits in "Print location & size"). */
async function chooseScreen(page: Page) {
  const screen = page.getByRole("button", { name: /Screen Print/ })
  if (!(await screen.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: /Print location & size/ }).click()
  }
  if (!(await screen.isVisible().catch(() => false))) {
    // The technique shows once a location is picked.
    const side = (await studioSide(page)) === "back" ? "Back" : "Front"
    await page.getByRole("tab", { name: new RegExp(`^✓?\\s*${side}$`) }).click()
  }
  await screen.click()
}

test("typing a print width resizes the artwork to it", async ({ page }) => {
  await openStudio(page)
  await uploadArtwork(page, { name: "logo.png", mimeType: "image/png", buffer: await makeImage(page, { width: 3000, height: 2250 }) })

  const width = page.getByLabel("Print width in cm")
  if (!(await width.isVisible().catch(() => false))) {
    const [obj] = await studioObjects(page)
    await page.mouse.click(obj.viewport.x + obj.viewport.width / 2, obj.viewport.y + obj.viewport.height / 2)
  }
  await expect(width).toBeVisible()
  const beforeCm = Number(await width.inputValue())
  const [before] = await studioObjects(page)

  await width.fill("9")
  await width.press("Enter")

  await expect(width).toHaveValue("9")
  const [after] = await studioObjects(page)
  expect(after.scene.width / before.scene.width).toBeCloseTo(9 / beforeCm, 1)
  // Shape kept: height scaled by the same amount.
  expect(after.scene.height / after.scene.width).toBeCloseTo(before.scene.height / before.scene.width, 2)
})

test("a screen side is counted even when you move to the back straight away", async ({ page, context }) => {
  test.skip(!PUBLISHABLE_KEY, "needs STUDIO_PUBLISHABLE_KEY to read the cart back")
  await openStudio(page)

  await uploadArtwork(page, { name: "front.png", mimeType: "image/png", buffer: await twoInkLogo(page) })
  await chooseScreen(page)
  // Straight to the back, the way staff work through a job.
  await page.getByRole("button", { name: /Add print to another location/ }).click()
  await page.getByRole("tab", { name: "Back", exact: true }).click()
  await expect.poll(() => studioSide(page)).toBe("back")
  await uploadArtwork(page, { name: "back.png", mimeType: "image/png", buffer: await twoInkLogo(page) })
  await chooseScreen(page)

  await submitDesign(page, { size: "L", qty: 25 })
  const screen = await cartScreenConfigs(context)
  expect(screen.back.colours).toBe(2)
  expect({ colours: screen.front.colours, counted: screen.front.detectedColours }).toEqual({ colours: 2, counted: 2 })
})

test("artwork placed from the saved-artwork tray is counted", async ({ page, context }) => {
  test.skip(!PUBLISHABLE_KEY, "needs STUDIO_PUBLISHABLE_KEY to read the cart back")
  await openStudio(page)
  const saved = page.waitForResponse((r) => r.url().includes("/upload-original") && r.request().method() === "POST")
  await uploadArtwork(page, { name: "logo.png", mimeType: "image/png", buffer: await twoInkLogo(page) })
  expect((await saved).status()).toBe(200)

  // Come back later: the tray now holds the stored file, not the browser copy
  // (how staff reuse a customer's logo across a job's garments).
  await openStudio(page)
  if ((await studioObjects(page)).length) {
    await page.getByRole("button", { name: /Remove selected/ }).click().catch(() => undefined)
  }
  const before = (await studioObjects(page)).length
  await openArtworkStep(page)
  await page.getByText("logo.png", { exact: true }).first().click()
  await expect.poll(async () => (await studioObjects(page)).length, { timeout: 60_000 }).toBe(before + 1)
  await chooseScreen(page)
  // Counted on its own (2 inks + white base on black), before anyone presses Add.
  await page.getByRole("button", { name: /Quantity & checkout/ }).click()
  await expect(page.getByText(/Front · 3 Colours/i).first()).toBeAttached({ timeout: 30_000 })

  await submitDesign(page, { size: "L", qty: 25 })
  const front = (await cartScreenConfigs(context)).front
  expect({ colours: front.colours, counted: front.detectedColours }).toEqual({ colours: 2, counted: 2 })
})
