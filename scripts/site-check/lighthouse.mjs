#!/usr/bin/env node
// Lighthouse (mobile) performance check on the key pages of the live storefront.
//
//   node scripts/site-check/lighthouse.mjs [baseUrl]   (default https://www.scprints.com.au)
//
// Flags a page when it lands in Google's "poor" band for LCP or CLS. LCP is
// judged on real shoppers (PostHog $web_vitals, real-vitals.mjs) when a page
// type has enough visits: this runs on GitHub's US machines, which pay the trip
// to our Sydney servers, so its own LCP flagged pages customers found fast. The
// overall score is reported but never fails the run — it swings ±10 between
// runs on shared CI machines. Writes site-check-lighthouse.md (+ job summary).
// Slow pages are warnings (listed in the summary); the run fails only when
// Lighthouse itself could not run, so a red run means the check broke (review 10-36).

import { execFileSync } from "node:child_process"
import { appendFileSync, writeFileSync } from "node:fs"

import { DAYS, fetchRealLcp, judgeLcp, pageType, realFor } from "./real-vitals.mjs"

const BASE = (process.argv[2] || "https://www.scprints.com.au").replace(/\/$/, "")
const PAGES = {
  Home: "/au",
  Store: "/au/store",
  Category: "/au/categories/mens-t-shirts",
  "Product (Studio)": "/au/products/as-colour-staple-tee-5001",
  Contact: "/au/contact",
}
// Google's "poor" thresholds.
const POOR_LCP_MS = 4000
const POOR_CLS = 0.25

function lighthouse(url) {
  const out = execFileSync(
    "npx",
    [
      "--yes",
      "lighthouse@12.6.0",
      url,
      "--only-categories=performance",
      "--output=json",
      "--output-path=stdout",
      "--quiet",
      "--chrome-flags=--headless=new --no-sandbox",
    ],
    { maxBuffer: 64 * 1024 * 1024, encoding: "utf8" }
  )
  const lhr = JSON.parse(out)
  const a = lhr.audits
  return {
    score: Math.round((lhr.categories.performance.score ?? 0) * 100),
    lcp: a["largest-contentful-paint"].numericValue,
    cls: a["cumulative-layout-shift"].numericValue,
    tbt: a["total-blocking-time"].numericValue,
    lcpElement: a["largest-contentful-paint-element"]?.details?.items?.[0]?.items?.[0]?.node?.snippet,
  }
}

const rows = []
const problems = []
const labOnly = []
const broken = []
// Real shoppers' figures; without them the lab number decides, as before.
let realRows = []
let realNote = ""
if (!process.env.POSTHOG_PERSONAL_API_KEY || !process.env.POSTHOG_PROJECT_ID) {
  realNote = "Real-shopper figures skipped: POSTHOG_PERSONAL_API_KEY / POSTHOG_PROJECT_ID not set, so slow pages are judged on the US test machine."
} else {
  try {
    realRows = await fetchRealLcp()
  } catch (err) {
    realNote = `Could not read real-shopper figures (${String(err.message).split("\n")[0]}), so slow pages are judged on the US test machine.`
  }
}
for (const [name, path] of Object.entries(PAGES)) {
  console.log(`Lighthouse: ${name} (${path})…`)
  try {
    const r = lighthouse(BASE + path)
    const real = realFor(realRows, pageType(path))
    rows.push({ name, path, ...r, real })
    const verdict = judgeLcp(name, r.lcp, real)
    if (verdict.problem) problems.push(verdict.problem)
    if (verdict.labOnly) labOnly.push(verdict.labOnly)
    if (r.cls > POOR_CLS) problems.push(`${name}: layout jumps around while loading (CLS ${r.cls.toFixed(2)}, poor is over 0.25)`)
  } catch (err) {
    broken.push(`${name}: Lighthouse could not run (${String(err.message).split("\n")[0]})`)
  }
}

let md = `## Performance (Lighthouse, mobile) — ${BASE}\n\nLighthouse runs on a US machine, so its times include the trip to our Sydney servers. "Real shoppers" is what 3 in 4 real visits got over the last ${DAYS} days (PostHog; category and product pages pooled by type); a page is flagged slow on that when it has enough visits.\n\n| Page | Score | Main content shown (LCP) | Real shoppers (LCP) | Layout shift (CLS) | Blocking time |\n| --- | --- | --- | --- | --- | --- |\n`
for (const r of rows) {
  const real = r.real ? `${(r.real.p75 / 1000).toFixed(1)}s (${r.real.who}, ${r.real.n})` : "too few visits"
  md += `| [${r.name}](${BASE + r.path}) | ${r.score} | ${(r.lcp / 1000).toFixed(1)}s | ${real} | ${r.cls.toFixed(2)} | ${Math.round(r.tbt)}ms |\n`
}
if (realNote) md += `\n${realNote}\n`
if (broken.length) md += `\n**Check failed:**\n\n${broken.map((p) => `- ${p}`).join("\n")}\n`
md += problems.length ? `\n**⚠️ ${problems.length} slow page(s):**\n\n${problems.map((p) => `- ${p}`).join("\n")}\n` : "\nNo pages in the poor band.\n"
if (labOnly.length) md += `\nSlow on the test machine only:\n\n${labOnly.map((p) => `- ${p}`).join("\n")}\n`

writeFileSync("site-check-lighthouse.md", md)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n")
console.log("\n" + md)
process.exit(broken.length ? 1 : 0)
