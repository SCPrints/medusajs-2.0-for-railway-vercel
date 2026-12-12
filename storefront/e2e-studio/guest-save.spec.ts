import { writeFileSync } from "node:fs"
import { expect, test } from "@playwright/test"

import { openArtworkStep, openStudio, prepareContext, studioObjects } from "./helpers"

/**
 * Signed out, "Save to my designs" asks for an email and sends the design to
 * /api/designs/guest. The request is caught here and never sent: a headless
 * browser is always flagged by the bot check, so the backend would quietly save
 * nothing anyway (12 Dec 2026). This checks the Studio side: the box, the body
 * it sends, and the "Sent" message.
 * To test the email itself, set GUEST_SAVE_BODY_OUT=<file> and send that file
 * from the server with scripts/guest-save/post-on-server.cjs.
 */
test("signed out: Save to my designs sends the design for emailing", async ({ page, context }) => {
  await prepareContext(context)
  let sent: Record<string, any> | null = null
  await context.route("**/api/designs/guest", async (route) => {
    sent = route.request().postDataJSON()
    await route.fulfill({ status: 201, contentType: "application/json", body: '{"ok":true}' })
  })

  await openStudio(page)
  await openArtworkStep(page)
  await page.getByPlaceholder("Your text").fill("GUEST SAVE TEST")
  await page.getByRole("button", { name: "Add text to design" }).click()
  await expect.poll(async () => (await studioObjects(page)).length).toBe(1)

  const save = page.getByRole("button", { name: "Save to my designs" })
  if (!(await save.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: /Quantity & checkout/ }).click()
  }
  await save.click()
  const to = "studio-tests@scprints.com.au"
  const box = page.getByRole("dialog", { name: "Email me this design" })
  await box.getByPlaceholder("you@example.com").fill(to)
  await box.getByRole("button", { name: "Email me my design" }).click()
  // The status shows in two places (panel and toast).
  await expect(page.getByText(`Sent to ${to}.`).first()).toBeVisible({ timeout: 90_000 })

  expect(sent, "the Studio sent the design").not.toBeNull()
  const body = sent as unknown as Record<string, any>
  expect(body.email).toBe(to)
  expect(body.base_product_id).toMatch(/^prod_/)
  expect(body.thumbnail_url, "the email's picture is on our storage").toMatch(/r2\.dev\/customizer\//)
  expect(JSON.stringify(body.customizer_metadata)).toContain("GUEST SAVE TEST")
  if (process.env.GUEST_SAVE_BODY_OUT) writeFileSync(process.env.GUEST_SAVE_BODY_OUT, JSON.stringify(body))
})
