// Edge Cleaner page check: runs the real page in headless Chrome, start to finish, with Finishing on.
// Run: node scripts/edge-cleaner/edge-clean.page.check.mjs [screenshot.png]
// (edge-clean.check.js tests the library; this one tests the page that staff use.)
// Uses the storefront's Playwright with the installed Chrome (Playwright's own Chromium isn't installed).
import { createRequire } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import { dirname, join } from "node:path"
import { readFileSync } from "node:fs"
import assert from "node:assert/strict"

const here = dirname(fileURLToPath(import.meta.url))
const { chromium } = createRequire(join(here, "../../storefront/package.json"))("@playwright/test")

const browser = await chromium.launch({ channel: "chrome" })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
page.on("console", (m) => m.type() === "error" && errors.push(m.text()))
await page.goto(pathToFileURL(join(here, "index.html")).href)

// Test art on white: a thick ring, a 1 px line (too thin to print), Illustrator-style near-black text.
const png = await page.evaluate(() => {
  const c = Object.assign(document.createElement("canvas"), { width: 800, height: 500 }), g = c.getContext("2d")
  g.fillStyle = "#fff"; g.fillRect(0, 0, 800, 500)
  g.lineWidth = 30; g.strokeStyle = "#e0245e"; g.beginPath(); g.arc(250, 250, 150, 0, 7); g.stroke()
  g.lineWidth = 1; g.strokeStyle = "#000"; g.beginPath(); g.moveTo(450, 120); g.lineTo(750, 380); g.stroke()
  g.fillStyle = "rgb(35,31,32)"; g.font = "bold 90px sans-serif"; g.fillText("SC", 470, 300)
  return c.toDataURL("image/png").split(",")[1]
})
await page.setInputFiles("#file", { name: "page-check.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") })

// Flat art stops at "Check the gaps" when it finds any; Apply takes the suggested picks.
await page.waitForFunction(() => !document.getElementById("download").disabled || document.getElementById("gapApply").offsetParent)
if (await page.locator("#gapApply").isVisible()) await page.click("#gapApply")
await page.check("#thicken")
await page.check("#outlineOn")
await page.fill("#printW", "20")
await page.locator("#printW").dispatchEvent("change")
await page.waitForTimeout(300) // let the page pick up the new settings before waiting for the result
await page.waitForFunction(() => !document.getElementById("download").disabled, null, { timeout: 60000 })
assert.ok(await page.isChecked("#pure"), "Pure black and white is on by default")

const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#download")])
assert.match(dl.suggestedFilename(), /^page-check-clean-20cm\.png$/)
const file = readFileSync(await dl.path())
const width = file.readUInt32BE(16), at = file.indexOf("pHYs")
assert.ok(at > 0, "the PNG carries its print size")
const cm = (width / file.readUInt32BE(at + 4)) * 100
assert.ok(Math.abs(cm - 20) < 0.2, `opens at 20 cm wide (got ${cm.toFixed(2)})`)
assert.deepEqual(errors, [], "no errors on the page")

if (process.argv[2]) await page.screenshot({ path: process.argv[2] })
await browser.close()
console.log(`ok: page runs start to finish with Finishing on (${dl.suggestedFilename()}, ${width} px, ${cm.toFixed(2)} cm wide)`)
