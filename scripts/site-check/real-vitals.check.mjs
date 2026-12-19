// node scripts/site-check/real-vitals.check.mjs — self-check of the pure parts.
import assert from "node:assert/strict"
import { judgeLcp, pageType, realFor } from "./real-vitals.mjs"

assert.equal(pageType("/au/categories/mens-t-shirts"), "category")
assert.equal(pageType("/au/products/as-colour-staple-tee-5001"), "product")
assert.equal(pageType("/au"), "home")
assert.equal(pageType("/au/store"), "/store")

const rows = [
  ["category", 4, 1660, 21, 1900],
  ["/store", 12, 1240, 18, 1100],
  ["/contact", 2, 900, 5, 950],
]
assert.deepEqual(realFor(rows, "/store"), { p75: 1240, n: 12, who: "phones" })
assert.deepEqual(realFor(rows, "category"), { p75: 1900, n: 21, who: "all devices" })
assert.equal(realFor(rows, "/contact"), null)
assert.equal(realFor(rows, "home"), null)

// Lab slow, shoppers fast: not a problem, listed as lab-only.
let v = judgeLcp("Category", 6500, { p75: 1900, n: 21, who: "all devices" })
assert.equal(v.problem, null)
assert.match(v.labOnly, /6\.5s on the US test machine, but real shoppers get 1\.9s/)
// Shoppers slow: a problem even when the lab looks fine.
v = judgeLcp("Store", 2000, { p75: 4600, n: 30, who: "phones" })
assert.match(v.problem, /real shoppers wait 4\.6s/)
// No real data: the lab decides, as before.
assert.match(judgeLcp("Contact", 4200, null).problem, /4\.2s on the US test machine/)
assert.deepEqual(judgeLcp("Contact", 3000, null), { problem: null, labOnly: null })
console.log("real-vitals: all checks passed")
