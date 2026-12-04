// Headless walk of the admin after a Medusa bump: logs in, reads the sidebar, opens every
// sidebar page plus EXTRA, and reports page errors, console errors and failed /admin calls.
// Run against a throwaway DB only (see CLAUDE.md "Upgrading Medusa"):
//   node scripts/medusa-upgrade/admin-smoke.cjs <path to a node_modules with @playwright/test> [outDir]
// env: ADMIN_URL (default http://localhost:9001), ADMIN_EMAIL, ADMIN_PASSWORD
const { chromium } = require(require("path").join(process.argv[2], "@playwright/test"))
const fs = require("fs")
const out = process.argv[3] || "."
const BASE = process.env.ADMIN_URL || "http://localhost:9001"
const EXTRA = ["/app/orders", "/app/products", "/app/customers", "/app/inventory", "/app/promotions", "/app/price-lists",
  "/app/settings/store", "/app/settings/regions", "/app/settings/locations", "/app/settings/users", "/app/settings/workflows",
  "/app/jobs", "/app/pos", "/app/tasks", "/app/reports", "/app/production", "/app/product-data", "/app/print-profiles",
  "/app/team-stores", "/app/organisations", "/app/open-carts", "/app/brands", "/app/home-sections", "/app/setup/help"]

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  let problems = []
  page.on("pageerror", (e) => problems.push("pageerror: " + String(e.message).slice(0, 200)))
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) problems.push("console: " + m.text().slice(0, 200)) })
  page.on("response", (r) => { const u = r.url(); if (r.status() >= 500 && /\/(admin|auth)\//.test(u)) problems.push(`${r.status()} ${u.replace(BASE, "").slice(0, 120)}`) })

  await page.goto(BASE + "/app/login")
  await page.fill('input[name="email"]', process.env.ADMIN_EMAIL || "staff@e2e.test")
  await page.fill('input[name="password"]', process.env.ADMIN_PASSWORD || "e2e-staff-pass")
  await page.click('button[type="submit"]')
  await page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 20000 })
  await page.waitForSelector("nav a[href^='/app/']", { timeout: 20000 })
  await page.waitForTimeout(1500)

  const sidebar = await page.$$eval("aside a[href^='/app/'], nav a[href^='/app/']", (as) =>
    [...new Map(as.map((a) => [a.getAttribute("href"), (a.textContent || "").trim()])).entries()].filter(([h]) => !h.includes("/settings")))
  console.log(`SIDEBAR (${sidebar.length} links):`)
  for (const [h, t] of sidebar) console.log(`  ${t.padEnd(28)} ${h}`)
  await page.screenshot({ path: `${out}/admin-sidebar.png` })

  const results = []
  for (const href of [...new Set([...sidebar.map(([h]) => h.split("?")[0]), ...EXTRA])]) {
    problems = []
    await page.goto(BASE + href, { waitUntil: "domcontentloaded" })
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(600)
    const text = await page.evaluate(() => document.body.innerText)
    const crashed = /Unexpected Application Error|An error occurred|Something went wrong|Invalid hook call|Minified React error/i.test(text)
    const blank = text.trim().length < 40
    const ok = !crashed && !blank && !problems.length
    results.push({ href, ok, crashed, blank, problems: [...new Set(problems)] })
    console.log(`${ok ? "ok  " : "FAIL"} ${href}${crashed ? " [error screen]" : ""}${blank ? " [blank]" : ""}${problems.length ? "\n       " + [...new Set(problems)].join("\n       ") : ""}`)
    if (!ok || ["/app/jobs", "/app/pos", "/app/reports", "/app/products", "/app/product-data"].includes(href))
      await page.screenshot({ path: `${out}/admin${href.replace(/\//g, "_")}.png` })
  }
  fs.writeFileSync(`${out}/admin-smoke.json`, JSON.stringify({ sidebar, results }, null, 2))
  const bad = results.filter((r) => !r.ok)
  console.log(`\n${results.length - bad.length}/${results.length} pages clean`)
  await browser.close()
  process.exit(bad.length ? 1 : 0)
})()
