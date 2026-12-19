// What real shoppers get: PostHog's $web_vitals (LCP), p75 per page type.
//
// The nightly Lighthouse runs on GitHub's US machines and pays the trip to our
// Sydney-only servers (category 6.3 s there vs 1.1-1.3 s from Sydney, 12 Dec
// 2026), so it flagged pages that were fast for customers. lighthouse.mjs now
// flags a slow page on these numbers when there are enough visits.

export async function hogql(query) {
  const host = process.env.POSTHOG_HOST || "https://us.i.posthog.com"
  const res = await fetch(`${host}/api/projects/${process.env.POSTHOG_PROJECT_ID}/query/`, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.POSTHOG_PERSONAL_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ query: { kind: "HogQLQuery", query } }),
  })
  if (!res.ok) throw new Error(`PostHog ${res.status}: ${(await res.text()).slice(0, 200)}`)
  return (await res.json()).results
}

export const DAYS = 28
/** Fewer visits than this and the p75 is noise: fall back to the lab number. */
export const MIN_VISITS = 10
const POOR_LCP_MS = 4000

/** Pure: the page type a path belongs to (category pages are pooled: one has too few visits). */
export const pageType = (path) =>
  path.startsWith("/au/categories/") ? "category"
    : path.startsWith("/au/products/") ? "product"
      : path === "/au" || path === "/au/" ? "home"
        : path.replace(/^\/au/, "")

/** Rows of [type, phone visits, phone p75 ms, all visits, all p75 ms] for the last DAYS days. */
export async function fetchRealLcp() {
  return hogql(`SELECT
      multiIf(properties.$pathname LIKE '/au/categories/%', 'category',
              properties.$pathname LIKE '/au/products/%', 'product',
              properties.$pathname IN ('/au', '/au/'), 'home',
              replaceRegexpOne(properties.$pathname, '^/au', '')) AS type,
      countIf(properties.$device_type = 'Mobile') AS phone_n,
      quantileIf(0.75)(toFloat(properties.$web_vitals_LCP_value), properties.$device_type = 'Mobile') AS phone_p75,
      count() AS all_n,
      quantile(0.75)(toFloat(properties.$web_vitals_LCP_value)) AS all_p75
    FROM events
    WHERE event = '$web_vitals' AND timestamp > now() - INTERVAL ${DAYS} DAY
      AND properties.$web_vitals_LCP_value IS NOT NULL
      AND properties.$host LIKE '%scprints.com.au'
    GROUP BY type`)
}

/** Pure: phones when there are enough phone visits, else every device, else null (too few to trust). */
export function realFor(rows, type) {
  const row = rows.find((r) => r[0] === type)
  if (!row) return null
  const [, phoneN, phoneP75, allN, allP75] = row
  if (phoneN >= MIN_VISITS) return { p75: phoneP75, n: phoneN, who: "phones" }
  if (allN >= MIN_VISITS) return { p75: allP75, n: allN, who: "all devices" }
  return null
}

/**
 * Pure: is the page slow? Real shoppers decide when there are enough visits;
 * the lab number only when there aren't. Returns { problem, labOnly }.
 */
export function judgeLcp(name, labMs, real) {
  const s = (ms) => `${(ms / 1000).toFixed(1)}s`
  if (real) {
    if (real.p75 > POOR_LCP_MS) return { problem: `${name}: real shoppers wait ${s(real.p75)} for the main content (${real.who}, 3 in 4 visits, ${real.n} visits in ${DAYS} days; poor is over 4s)`, labOnly: null }
    if (labMs > POOR_LCP_MS) return { problem: null, labOnly: `${name}: ${s(labMs)} on the US test machine, but real shoppers get ${s(real.p75)} (${real.who}, ${real.n} visits), so not flagged` }
    return { problem: null, labOnly: null }
  }
  if (labMs > POOR_LCP_MS) return { problem: `${name}: main content took ${s(labMs)} on the US test machine (poor is over 4s; too few real visits to check it against)`, labOnly: null }
  return { problem: null, labOnly: null }
}
