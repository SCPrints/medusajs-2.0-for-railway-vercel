// Read-only: asks Google (Search Console URL Inspection) whether each non-product page in the
// live sitemap is indexed, and why not. Runs ON the backend machine, which holds the Google key:
//
//   fly ssh console --app sc-prints-backend -C "sh -c 'cat > /tmp/gi.js && node /tmp/gi.js; rm -f /tmp/gi.js'" < scripts/site-check/google-index.js
//
// ~7 s a page (~200 pages, ~25 min: run it in the background). Google allows 2,000 inspections a day.
// Prints one JSON line per page, then a count per section. Changes nothing.
process.chdir("/app/.medusa/server")
const { google } = require("/app/.medusa/server/node_modules/googleapis")
const { buildGoogleJwt } = require("/app/.medusa/server/src/services/seo-analytics/google-auth.js")

const SITE = "https://www.scprints.com.au"

;(async () => {
  const xml = await (await fetch(`${SITE}/sitemap.xml`)).text()
  const pages = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => !u.includes("/products/"))
  const sc = google.searchconsole({ version: "v1", auth: buildGoogleJwt(["https://www.googleapis.com/auth/webmasters.readonly"]) })
  const tally = {}
  for (const url of pages) {
    const section = new URL(url).pathname.split("/")[2] || "home"
    let state = "error"
    try {
      const r = await sc.urlInspection.index.inspect({ requestBody: { inspectionUrl: url, siteUrl: process.env.GSC_SITE_URL } })
      const s = r.data.inspectionResult?.indexStatusResult ?? {}
      state = s.verdict === "PASS" ? "indexed" : s.coverageState
      console.log(JSON.stringify({ url, state, lastCrawl: (s.lastCrawlTime || "").slice(0, 10), googleCanonical: s.googleCanonical || "" }))
    } catch (e) {
      console.log(JSON.stringify({ url, error: e.message.slice(0, 160) }))
    }
    tally[section] = tally[section] || {}
    tally[section][state] = (tally[section][state] || 0) + 1
  }
  console.log(JSON.stringify({ pages: pages.length, bySection: tally }, null, 1))
})().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
