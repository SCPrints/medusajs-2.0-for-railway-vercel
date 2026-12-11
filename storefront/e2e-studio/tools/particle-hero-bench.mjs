#!/usr/bin/env node
/**
 * Measures the particle-logo hero (/contact) on its own, without the shop's dev
 * server (which must not be run on Sean's Mac): bundles the component with the
 * backend's esbuild, server-renders it, hydrates it in Chromium with the live
 * site's CSS, and reports what a desktop visitor's browser goes through.
 *
 *   node e2e-studio/tools/particle-hero-bench.mjs [git-ref]
 *
 * With a git ref (e.g. HEAD), that version of the component is measured instead
 * of the working copy, for a before/after.
 */
import { execFileSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs"
import http from "node:http"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const SF = path.resolve(fileURLToPath(import.meta.url), "../../..")
const require = createRequire(path.join(SF, "package.json"))
const esbuildDir = path.join(SF, "../backend/node_modules/.pnpm")
const esbuildPkg = readFileSync(path.join(SF, "../backend/node_modules/.pnpm/lock.yaml"), "utf8").match(/^ {2}esbuild@([\d.]+):/m)?.[1]
const esbuild = createRequire(path.join(esbuildDir, `esbuild@${esbuildPkg}/node_modules/esbuild/package.json`))("esbuild")
const { chromium } = require("@playwright/test")

const ref = process.argv[2]
const work = mkdtempSync(path.join(tmpdir(), "hero-bench-"))
const HERO = "src/modules/home/components/home-particle-logo-hero"
let heroDir = path.join(SF, HERO)
if (ref) {
  heroDir = path.join(work, "hero")
  mkdirSync(heroDir)
  const files = execFileSync("git", ["ls-tree", "--name-only", ref, `${HERO}/`], { cwd: SF, encoding: "utf8" }).split("\n").filter(Boolean)
  for (const f of files) writeFileSync(path.join(heroDir, path.basename(f)), execFileSync("git", ["show", `${ref}:./${f}`], { cwd: SF }))
}

writeFileSync(path.join(work, "entry.tsx"), `
import React from "react"
import { renderToString } from "react-dom/server"
import { hydrateRoot } from "react-dom/client"
import Hero from "${heroDir}"
import { NEWMIX_V3_TUNING } from "${heroDir}/newmix-v3-preset"
import { WORDMARK_GRADIENT } from "@modules/common/lib/wordmark-gradient"
// The same props as /contact (src/app/[countryCode]/(main)/contact/page.tsx).
const el = <Hero interactionMode="newmix" animatedParticleCap={55000} newmixLiveTuning={NEWMIX_V3_TUNING}
  bgClassName="bg-ui-fg-base" wordmarkGradient={WORDMARK_GRADIENT} sectionAriaLabel="SC Prints" />
const root = document.getElementById("root")!
root.innerHTML = renderToString(el)
;(window as any).__ssrHasLogo = !!root.querySelector("img[src*='logo']")
;(window as any).__ssrImgPaint = root.querySelector("img") ? 1 : 0
hydrateRoot(root, el)
`)
await esbuild.build({
  entryPoints: [path.join(work, "entry.tsx")],
  bundle: true,
  outfile: path.join(work, "bundle.js"),
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  minify: true,
  nodePaths: [path.join(SF, "node_modules")],
  alias: { "@modules": path.join(SF, "src/modules"), "@lib": path.join(SF, "src/lib") },
  plugins: [{
    name: "next-image",
    setup(b) {
      b.onResolve({ filter: /^next\/image$/ }, () => ({ path: "next-image", namespace: "stub" }))
      b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
        contents: `import React from "react"; export default function I({ src, alt, fill, priority, sizes, ...r }) { return React.createElement("img", { src: typeof src === "string" ? src : src.src, alt, ...r }) }`,
        loader: "jsx",
        resolveDir: SF,
      }))
    },
  }],
  logLevel: "error",
})

const live = await fetch("https://www.scprints.com.au/au/contact").then((r) => r.text())
const css = [...new Set(live.match(/\/_next\/static\/[^"]+\.css/g))].map((h) => `<link rel="stylesheet" href="https://www.scprints.com.au${h}">`).join("")
writeFileSync(path.join(work, "index.html"), `<!doctype html><html><head>${css}</head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`)

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname)
  const f = u === "/" ? path.join(work, "index.html") : existsSync(path.join(work, u)) ? path.join(work, u) : path.join(SF, "public", u)
  if (!existsSync(f)) { res.statusCode = 404; return res.end() }
  res.setHeader("content-type", f.endsWith(".html") ? "text/html" : f.endsWith(".js") ? "text/javascript" : f.endsWith(".png") ? "image/png" : "application/octet-stream")
  res.end(readFileSync(f))
})
await new Promise((r) => server.listen(0, "127.0.0.1", r))
const base = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.addInitScript(() => {
  window.__long = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push({ t: e.startTime, d: e.duration }) }).observe({ type: "longtask", buffered: true })
})
const cdp = await page.context().newCDPSession(page)
await cdp.send("Performance.enable")
// Chrome's own count of main-thread work (seconds), sampled at each checkpoint.
const taskSecs = async () => (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "TaskDuration").value
const marks = []
const mark = async () => marks.push({ wall: Date.now(), task: await taskSecs() })
await page.goto(base, { waitUntil: "load" })
await page.mouse.move(1430, 890) // parked, away from the logo
// Share of the time the main thread was working since the last mark.
const busy = async () => {
  const prev = marks.at(-1)
  await mark()
  const now = marks.at(-1)
  return `main thread busy ${Math.round(((now.task - prev.task) * 1000 * 100) / (now.wall - prev.wall))}% of the time`
}
const canvasSig = () => page.evaluate(() => {
  let h = 0
  for (const c of document.querySelectorAll("canvas")) {
    if (!c.width || !c.height) continue
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data
    for (let i = 3; i < d.length; i += 97) h = (h * 31 + d[i]) | 0
  }
  return String(h)
})
const clickDelay = async () => {
  // how long a click waits before its handler runs, like INP's input delay
  return page.evaluate(() => new Promise((r) => {
    const b = document.createElement("button"); b.textContent = "x"; b.style.cssText = "position:fixed;right:0;bottom:0"
    document.body.append(b)
    let t0 = 0
    b.addEventListener("click", () => { const d = performance.now() - t0; requestAnimationFrame(() => { r(Math.round(performance.now() - t0)); b.remove() }); void d })
    setTimeout(() => { t0 = performance.now(); b.click() }, 0)
  }))
}
const out = { version: ref ?? "working copy", serverHtmlHasLogo: await page.evaluate(() => window.__ssrHasLogo) }
await mark()
await page.waitForTimeout(10_000)
out["first 10 s (entrance, then still)"] = await busy()
const a = await canvasSig(); await page.waitForTimeout(4000); const b = await canvasSig()
out["next 4 s, nobody touching it"] = `${await busy()}; picture ${a === b ? "unchanged" : "changed"}`
const delays = []
await mark()
for (let i = 0; i < 5; i++) { delays.push(await clickDelay()); await page.waitForTimeout(200) }
out["click to next paint, at rest (ms)"] = delays.join(", ")
const before = await canvasSig()
await mark()
for (let i = 0; i < 30; i++) { await page.mouse.move(560 + i * 12, 300 + (i % 6) * 20); await page.waitForTimeout(30) }
out["mouse over the logo"] = `${await busy()}; dots ${before !== (await canvasSig()) ? "react" : "DO NOT react"}`
await page.mouse.move(1430, 890)
const left = await canvasSig()
await page.waitForTimeout(1500)
out["1.5 s after the mouse left"] = `dots ${left !== (await canvasSig()) ? "spring back" : "DO NOT move"}`
await page.waitForTimeout(7500)
await mark()
const c1 = await canvasSig(); await page.waitForTimeout(3000); const c2 = await canvasSig()
out["9-12 s after the mouse left"] = `${await busy()}; picture ${c1 === c2 ? "unchanged" : "changed"}`
await page.screenshot({ path: path.join(work, "hero.png"), clip: { x: 0, y: 0, width: 1440, height: 700 } })
out.screenshot = path.join(work, "hero.png")
console.log(JSON.stringify(out, null, 1))
await browser.close()
server.close()
