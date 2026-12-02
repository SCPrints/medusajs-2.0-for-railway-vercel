// Several members order from the range on account; the organisation sees every order on
// its invoices list and one statement (the "one bill for everyone" promise to an org).
import fs from "fs"
import { api, adminToken, check, checkout, customer, describe, getCart, newCart, summary } from "./lib.mjs"

const st = JSON.parse(fs.readFileSync(new URL("./state.json", import.meta.url)))
const { org, owner, buyer, viewer, poloDesign } = st
const admin = await adminToken()
const A = (m, p, body) => api(m, p, { token: admin, body, store: false })
const S = (m, p, who, body) => api(m, p, { token: who.token, body })
const base = `/store/customers/me/organisations/${org.id}`

// Earlier checks leave limits/credit in place; give this run clean account terms.
await A("POST", `/admin/organisations/${org.id}`, { account_terms_enabled: true, account_terms_days: 30, credit_limit: 100000 })
for (const m of (await S("GET", `${base}/account/limits`, owner)).body.members ?? []) {
  await S("POST", `${base}/account/limits`, owner, { member_id: m.member_id, order_limit: null, monthly_limit: null })
}

describe("A new member joins with the default role")
const newbie = await customer(`newbie+${Date.now()}@club.example.com`, { first: "New", last: "Member" })
let r = await A("POST", `/admin/organisations/${org.id}/members`, { customer_id: newbie.id })
check("staff add a member without naming a role", r.status < 300, r.body)
r = await S("GET", `${base}/range`, newbie)
check("the new member can order from the range", r.status === 200 && r.body.can_order === true, r.body?.can_order)

describe("Three people order on account")
const placed = []
for (const [who, qty, name] of [[buyer, 3, "purchaser"], [newbie, 2, "new member"], [owner, 1, "owner"]]) {
  const c = await newCart(who.token)
  r = await S("POST", `${base}/range/add-to-cart`, who, { cart_id: c.id, items: [{ design_id: poloDesign.id, variant_id: st.V["test-polo|Navy / M"], quantity: qty }] })
  check(`${name}: range adds to cart`, r.status === 200, r.body)
  r = await checkout(c.id, who.token, { email: who.email, metadata: { cost_centre: "SQN-101" } })
  const orderId = r.body?.order?.id
  check(`${name}: placed on account`, r.status === 200 && !!orderId, { step: r.step, status: r.status, body: r.body })
  placed.push({ orderId, who, total: Number(r.body?.order?.total ?? 0) })
}
const ids = placed.map((p) => p.orderId).filter(Boolean)

describe("The organisation sees every order")
r = await S("GET", `${base}/invoices`, viewer)
const mine = (r.body.invoices ?? []).filter((i) => ids.includes(i.order_id))
check("the accounts person (viewer) sees all three invoices", mine.length === 3, mine.length)
check("each is on account, outstanding, with a due date", mine.every((i) => i.on_account && i.status === "outstanding" && i.due_at), mine.map((i) => [i.on_account, i.status, i.due_at]))
check("each says who placed it", new Set(mine.map((i) => i.placed_by)).size === 3, mine.map((i) => i.placed_by))

r = await S("GET", `/store/customers/me/spend?organisation_id=${org.id}`, owner)
const rows = (r.body.report?.statement ?? []).filter((s) => ids.includes(s.order_id))
check("one statement lists all three orders", r.status === 200 && rows.length === 3, rows.length)
const sum = Math.round(placed.reduce((s, p) => s + p.total, 0) * 100) / 100
const rowSum = Math.round(rows.reduce((s, x) => s + x.outstanding, 0) * 100) / 100
check("statement outstanding = what the three orders cost", Math.abs(rowSum - sum) < 0.02, { rowSum, sum })

r = await api("GET", `/store/customers/me/spend?organisation_id=${org.id}&format=pdf`, { token: owner.token })
check("statement downloads as a PDF", r.status === 200 && (r.headers.get("content-type") ?? "").includes("pdf"), r.status)
r = await S("GET", `/store/customers/me/spend?organisation_id=${org.id}`, viewer)
check("a viewer cannot open the spend statement (owner/purchaser only)", r.status >= 400 && r.status < 500, r.status)

r = await api("GET", `/store/customers/me/orders/${placed[1].orderId}/invoice`, { token: owner.token })
check("the owner can open another member's invoice", r.status === 200, r.status)

process.exit(summary(new URL("./t19.json", import.meta.url).pathname) ? 1 : 0)
