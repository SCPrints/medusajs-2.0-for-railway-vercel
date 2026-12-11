#!/usr/bin/env node
// What is the "main content" (LCP) element on a page, when does it appear, and
// what blocks the main thread? Phone emulation with Lighthouse's mobile
// throttling (4x CPU, 150 ms / 1.6 Mbps), so the times line up with the
// nightly Lighthouse check (lighthouse.mjs), which reports the time but not the element.
//
//   node scripts/site-check/lcp-element.mjs [path ...]   (default: the Lighthouse pages)
//   BASE=https://www.scprints.com.au  RUNS=2
//
// Read-only page loads. Uses the storefront's Playwright.
//
// Run it from Australia. The nightly Lighthouse runs on GitHub's US machines, so
// its LCP carries the trip to our Sydney servers (12 Dec 2026: category 6.3 s
// there, 1.1-1.3 s from Sydney). What real visitors get is PostHog's
// $web_vitals event (p75 by page and device).

import { createRequire } from "node:module"

const require = createRequire(new URL("../../storefront/package.json", import.meta.url))
const { chromium, devices } = require("@playwright/test")

const BASE = (process.env.BASE || "https://www.scprints.com.au").replace(/\/$/, "")
const RUNS = Number(process.env.RUNS || 2)
const paths = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["/au", "/au/store", "/au/categories/mens-t-shirts", "/au/products/as-colour-staple-tee-5001", "/au/contact"]

const browser = await chromium.launch()
for (const path of paths) {
  for (let run = 1; run <= RUNS; run++) {
    const ctx = await browser.newContext({ ...devices["Moto G4"] })
    const page = await ctx.newPage()
    const cdp = await ctx.newCDPSession(page)
    await cdp.send("Network.enable")
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8,
    })
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })
    await page.addInitScript(() => {
      window.__lcp = []
      window.__long = []
      const describe = (el) => {
        if (!el) return "(gone)"
        const cls = typeof el.className === "string" ? el.className : el.className?.baseVal ?? ""
        const src = el.currentSrc || el.src || el.getAttribute?.("href") || ""
        const text = (el.textContent || "").trim().slice(0, 40)
        return `<${el.tagName.toLowerCase()}${cls ? ` class="${cls.slice(0, 60)}"` : ""}>${src ? ` ${src.slice(0, 90)}` : ""}${!src && text ? ` "${text}"` : ""}`
      }
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__lcp.push({ t: Math.round(e.startTime), size: e.size, el: describe(e.element), url: e.url?.slice(0, 90) })
      }).observe({ type: "largest-contentful-paint", buffered: true })
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__long.push({ t: Math.round(e.startTime), d: Math.round(e.duration) })
      }).observe({ type: "longtask", buffered: true })
    })
    const bytes = new Map()
    page.on("response", async (r) => {
      const len = Number(r.headers()["content-length"] || 0)
      const host = new URL(r.url()).host
      const type = r.request().resourceType()
      const k = `${host} ${type}`
      bytes.set(k, (bytes.get(k) || 0) + len)
    })
    const t0 = Date.now()
    await page.goto(BASE + path, { waitUntil: "load", timeout: 90_000 })
    await page.waitForTimeout(8000) // idle-loaded extras (seasonal decor) land after load
    const { lcp, long } = await page.evaluate(() => ({ lcp: window.__lcp, long: window.__long }))
    const fcp = await page.evaluate(() => Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0))
    const tbt = long.reduce((s, x) => s + Math.max(0, x.d - 50), 0)
    console.log(`\n## ${path} (run ${run}, loaded in ${((Date.now() - t0) / 1000).toFixed(1)}s)  first paint ${fcp}ms, blocking ${tbt}ms over ${long.length} long tasks`)
    for (const e of lcp) console.log(`   main-content candidate at ${e.t}ms (${e.size}px²): ${e.el}`)
    const big = [...long].sort((a, b) => b.d - a.d).slice(0, 4).map((x) => `${x.d}ms@${x.t}`)
    console.log(`   longest tasks: ${big.join(", ")}`)
    if (run === 1) {
      const top = [...bytes].filter(([, b]) => b > 30_000).sort((a, b) => b[1] - a[1]).slice(0, 6)
      console.log(`   biggest downloads: ${top.map(([k, b]) => `${k} ${Math.round(b / 1024)}KB`).join(" · ")}`)
    }
    await ctx.close()
  }
}
await browser.close()
