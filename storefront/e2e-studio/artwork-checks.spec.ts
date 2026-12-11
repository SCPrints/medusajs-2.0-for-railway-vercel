import { expect, test } from "@playwright/test"

import {
  artifactFor,
  emptyCart,
  makeImage,
  measureArtwork,
  openArtworkStep,
  openStudio,
  prepareContext,
  PUBLISHABLE_KEY,
  studioCanvas,
  studioObjects,
  submitDesign,
  uploadArtwork,
  waitForDesignLine,
} from "./helpers"

test.beforeEach(async ({ context }) => {
  await prepareContext(context)
})

test.afterEach(async ({ context }) => {
  await emptyCart(context)
})

// Current behaviour (2026-10-29): the pop-up opens once when artwork drops
// below 150 DPI and stays closed after "Close" — Add to cart does not ask again.
test("low-res artwork opens the DPI pop-up with both fixes", async ({ page }) => {
  await openStudio(page)
  await uploadArtwork(page, { name: "tiny.png", mimeType: "image/png", buffer: await makeImage(page, { width: 300, height: 225 }) })

  const dialog = page.getByTestId("low-resolution-modal")
  await expect(dialog).toContainText(/\d+ DPI/)
  await expect(dialog.getByRole("button", { name: /Upload a higher quality file/ })).toBeVisible()
  await expect(dialog.getByRole("button", { name: /Add vectorization/ })).toBeVisible()
  await dialog.getByRole("button", { name: "Close" }).click()
  await expect(dialog).toBeHidden()
})

// Bug 28 Nov 2026: at 916 px wide, new text came in wider than the garment and priced as Oversize.
test("new text fits inside the print area", async ({ page }) => {
  await page.setViewportSize({ width: 916, height: 1000 })
  await openStudio(page)
  await openArtworkStep(page)
  await page.getByPlaceholder("Your text").fill("PORTAL TEST LONG LINE OF TEXT")
  await page.getByRole("button", { name: "Add text to design" }).click()
  await expect.poll(async () => (await studioObjects(page)).length).toBe(1)
  const { width } = await studioCanvas(page)
  // The oversize area is 68% of the canvas width (print-geometry.ts); every smaller size is narrower.
  expect((await studioObjects(page))[0].scene.width).toBeLessThanOrEqual(width * 0.68)

  // The new text stays selected, so the box now edits it: a longer line must not grow it past the size.
  await page.getByPlaceholder("Your text").fill("PORTAL TEST AN EVEN LONGER LINE OF TEXT FOR THE FRONT")
  await expect.poll(async () => (await studioObjects(page))[0].scene.width).toBeLessThanOrEqual(width * 0.68)
})

// Bug 28 Nov 2026: text typed straight onto the garment changed the print, but the Studio
// kept the old size (and so the old price) until the text was clicked away ($24.25 shown,
// $33.75 saved and charged). The print size box and the price read the same saved layout.
test("the print size and price follow text typed straight onto the garment", async ({ page }) => {
  // Under 1024 px the price bar shows; a mouse can double-click into the text.
  await page.setViewportSize({ width: 916, height: 1000 })
  await openStudio(page)
  await openArtworkStep(page)
  await page.getByPlaceholder("Your text").fill("A")
  await page.getByRole("button", { name: "Add text to design" }).click()
  await expect.poll(async () => (await studioObjects(page)).length).toBe(1)
  const width = page.getByLabel("Print width in cm")
  const price = page.getByTestId("studio-phone-bar").locator("p").first()
  await expect(width).toBeVisible()
  await expect(price).toContainText(/\$\d+\.\d\d each/)
  const before = await width.inputValue()

  const [text] = await studioObjects(page)
  await page.mouse.dblclick(text.viewport.x + text.viewport.width / 2, text.viewport.y + text.viewport.height / 2)
  await page.keyboard.press("End")
  await page.keyboard.type(" PORTAL TEST LONG LINE")
  await expect.poll(async () => (await studioObjects(page))[0].scene.width).toBeGreaterThan(text.scene.width * 2)
  await page.waitForTimeout(500)
  const typing = { width: await width.inputValue(), price: await price.innerText() }
  // The Edit text box shows what was typed on the garment.
  await expect(page.getByRole("textbox", { name: "Text to edit" })).toHaveValue("A PORTAL TEST LONG LINE")

  await page.keyboard.press("Escape")
  await page.waitForTimeout(500)
  const after = { width: await width.inputValue(), price: await price.innerText() }
  expect(after.width, "the long line must measure differently, or this check proves nothing").not.toBe(before)
  expect(typing).toEqual(after)
})

test("text tool adds text that prints", async ({ page, context }) => {
  await openStudio(page)
  await openArtworkStep(page)
  await page.getByPlaceholder("Your text").fill("TEAM SC")
  await page.getByRole("button", { name: "Use #e11d48" }).click()
  await page.getByRole("button", { name: "Add text to design" }).click()
  await expect.poll(async () => (await studioObjects(page)).length).toBe(1)

  test.skip(!PUBLISHABLE_KEY, "needs STUDIO_PUBLISHABLE_KEY to read the cart back")
  await submitDesign(page)
  const line = await waitForDesignLine(context, ["front"])
  const print = await measureArtwork(page, artifactFor(line, "front").printUrl)
  expect(print.ok && print.hits, "text is in the print file").toBeGreaterThan(0)
})
