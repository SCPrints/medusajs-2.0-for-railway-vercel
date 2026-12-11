// Exports the 20 saved-design fixtures (storefront/e2e-studio/fixtures/past-designs.json) through real
// Fabric 7.4 in headless Chrome, the way the Studio's exportSideSvgs builds the print SVG, at mockup
// scales 1, 1.25 and 0.85. Output: one SVG per design side and scale, plus meta.json ({ name, canvas, types }).
//
// Use it to test a change to backend/src/services/customizer-render on what the Studio really sends:
//   node scripts/print-render/export-studio-svgs.mjs <out-dir>
// then render each SVG with the old and new renderPrintAsset (payload: side "front", garmentImageUrl null,
// canvas = meta canvas, placement = the whole canvas) and compare sizes and pixels. Done this way for the
// 11 Dec 2026 print-size fix: a temporary Jest spec importing `git show HEAD:…/service.ts` saved beside it.
// Fixture pictures are made-up blue | red blocks (the fixtures hold no customer art).
import { createRequire } from "node:module"
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = join(dirname(fileURLToPath(import.meta.url)), "../..")
const req = createRequire(join(repo, "storefront/package.json"))
const { chromium } = req("@playwright/test")
const designs = req("./e2e-studio/fixtures/past-designs.json")
const out = process.argv[2]
if (!out) throw new Error("usage: export-studio-svgs.mjs <out-dir>")
mkdirSync(out, { recursive: true })

const browser = await chromium.launch({ channel: "chrome" }) // Playwright's own Chromium isn't installed
const page = await browser.newPage()
await page.goto("about:blank")
await page.addScriptTag({ path: join(repo, "storefront/node_modules/fabric/dist/index.min.js") })
const jobs = []
designs.forEach((d, i) => (d.design.sideLayouts || []).forEach((l) => l.objects?.length && jobs.push({ i, side: l.side, objects: l.objects })))
const meta = []
for (const j of jobs) for (const s of [1, 1.25, 0.85]) {
  const r = await page.evaluate(async ({ objects, s }) => {
    const img = async (w, h) => {
      const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d")
      g.fillStyle = "#0000ff"; g.fillRect(0, 0, w / 2, h); g.fillStyle = "#ff0000"; g.fillRect(w / 2, 0, w / 2, h)
      return c.toDataURL("image/png")
    }
    objects = JSON.parse(JSON.stringify(objects))
    for (const o of objects) if (typeof o.src === "string" && o.src.startsWith("fixture:")) { const [w, h] = o.src.slice(8).split("x").map(Number); o.src = await img(w, h) }
    // Same maths as mockupVisibleRect (print-geometry.ts, origin 50% / 13%) on a 200 x 250 editor canvas.
    const width = 200, height = 250, ox = width * 0.5, oy = height * 0.13
    const rect = { x: ox - ox / s, y: oy - oy / s, width: width / s, height: height / s }
    const printCanvas = { width: Math.round(rect.width), height: Math.round(rect.height) }
    const sc = new fabric.StaticCanvas(null, { width, height })
    await sc.loadFromJSON({ version: "7.0.0", objects })
    const svg = sc.toSVG({ viewBox: { x: rect.x, y: rect.y, ...printCanvas }, ...printCanvas })
    const types = sc.getObjects().map((o) => o.type)
    sc.dispose()
    return { svg, printCanvas, types }
  }, { objects: j.objects, s })
  const name = `d${j.i}-${j.side}-s${s}`
  writeFileSync(join(out, `${name}.svg`), r.svg)
  meta.push({ name, canvas: r.printCanvas, types: r.types })
}
writeFileSync(join(out, "meta.json"), JSON.stringify(meta, null, 1))
await browser.close()
console.log(`ok: ${meta.length} Studio exports in ${out} (${[...new Set(meta.flatMap((m) => m.types))].join(", ")})`)
