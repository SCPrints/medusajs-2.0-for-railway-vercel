import { expect, test, type BrowserContext, type Page } from "@playwright/test"

import {
  chooseScreen,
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

// The white base was set once, when screen print was picked: switching to a black
// shirt, or adding black ones in the colour grid, lost its screen (30 Dec 2026).
test("the white base follows the shirt colour, on one shirt and in a mixed order", async ({ page, context }) => {
  test.skip(!PUBLISHABLE_KEY, "needs STUDIO_PUBLISHABLE_KEY to read the cart back")
  await openStudio(page)
  const shirt = async (colour: string) => {
    // The page behind the Studio holds an inert copy of the swatches.
    const swatch = page.locator(`button[aria-label="Select Colour ${colour}" i]:not([inert] *)`).first()
    if (!(await swatch.isVisible().catch(() => false))) {
      await page.getByRole("button", { name: /Product options/ }).click()
    }
    // Long colour lists show ten and hide the rest behind "+N".
    if (!(await swatch.count())) {
      await page.locator('[data-testid="option-swatch-show-more"]:not([inert] *)').first().click()
    }
    await swatch.click()
  }
  await shirt("White")
  await uploadArtwork(page, { name: "logo.png", mimeType: "image/png", buffer: await twoInkLogo(page) })
  await chooseScreen(page)
  const base = page.getByLabel(/Dark garment \(needs a white underbase screen\)/)
  // Only one step is open at a time, so reopen the print settings to read the box.
  const expectBase = async (checked: boolean) => {
    if (!(await base.count())) await page.getByRole("button", { name: /Print location & size/ }).click()
    await expect(base).toBeChecked({ checked })
    // Locked on for a dark shirt: unticking showed less than the cart charged.
    await expect(base).toBeEnabled({ enabled: !checked })
  }
  await expectBase(false)
  await shirt("Black")
  await expectBase(true)
  await shirt("White")
  await expectBase(false)

  await page.getByRole("button", { name: /Quantity & checkout/ }).click()
  await page.getByRole("button", { name: /Order multiple colours/ }).click()
  await page.getByRole("button", { name: "+ Add colours" }).click()
  const picker = page.getByRole("dialog").filter({ hasText: "Add colours" })
  await picker.getByPlaceholder("Search colours…").fill("Black")
  await picker.locator("button", { has: page.getByText(/^black$/i) }).click()
  await picker.getByRole("button", { name: "Close colour picker" }).click()
  await page.getByLabel(/^white size L quantity$/i).first().fill("15")
  await page.getByLabel(/^black size L quantity$/i).first().fill("10")
  // Two inks and the white base: three screens at $99.
  await expect(page.getByText(/Includes \$297\.00 one-off setup/)).toBeVisible()
  const totals = await page.getByText(/Includes \$297\.00 one-off setup/).locator("xpath=../..").innerText()
  const shown = Number(totals.match(/\$[\d,]+\.\d\d/g)!.pop()!.replace(/[$,]/g, ""))
  await page.getByRole("button", { name: "Add 25 items to cart" }).click()

  // Each line carries its own shirt's setting: only the black one has the base.
  await expect
    .poll(
      async () => {
        const id = await cartId(context)
        const cart = id ? await fetchCart(id).catch(() => null) : null
        return (cart?.items ?? [])
          .map((i: any) => i.metadata?.customizerDesign?.sideScreenConfigs?.front?.darkGarment)
          .filter((dark: unknown) => dark !== undefined)
          .sort()
      },
      { timeout: 120_000, intervals: [2_000] }
    )
    .toEqual([false, true])
  // And the cart charges what the grid showed, all three screens included.
  await expect
    .poll(
      async () => {
        const cart = await fetchCart((await cartId(context))!)
        return cart.items.reduce((sum: number, i: any) => sum + i.unit_price * i.quantity, 0)
      },
      { timeout: 60_000 }
    )
    // Preview sites have no setup-fee product, so only the live site's cart can hold it.
    .toBeCloseTo(new URL(page.url()).hostname.endsWith("scprints.com.au") ? shown : shown - 297, 2)
})
