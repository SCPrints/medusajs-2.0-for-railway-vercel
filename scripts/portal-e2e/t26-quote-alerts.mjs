// Staff quote alerts (12 Dec 2026): "customer approved the design / asked for changes /
// accepted" failed every send from 10 Oct to 9 Dec. The email had no subject block (the
// sender crashed on it) and went to the quote's assigned_to, a staff user id, not an address.
import { createHmac } from "crypto"
import { adminToken, api, check, db, describe, summary } from "./lib.mjs"

const token = await adminToken()
const A = (method, path, body) => api(method, path, { token, body })
// The kit runs without NPS_LINK_SECRET, so links are signed with the dev placeholder.
const sig = (id) => createHmac("sha256", "nps-dev-secret-do-not-use-in-prod").update(`quote-approval:${id}`).digest("hex").slice(0, 24)
const alerts = async (publicId) =>
  (await db.query(`select "to", status, data from notification where template = 'quote-customer-action' and data->'alert'->>'publicId' = $1 order by created_at`, [publicId])).rows

describe("Staff hear when a customer answers a design")
let r = await A("POST", "/admin/quotes", {
  email: `alerts-${Date.now()}@shop.example.com`,
  contact_name: "Alert Test",
  company: "Acme Rowing",
  line_items: [{ id: "ln_1", title: "Tees", quantity: 20, unit_price: 25 }],
})
const quoteId = r.body.quote?.id
check("set up: a quote", r.status === 201 && !!quoteId, r.body)
const staff = (await db.query(`select id, email from "user" where email = 'staff@e2e.test'`)).rows[0]
await db.query(`update quote set assigned_to = $1 where id = $2`, [staff.id, quoteId])
const { public_id: publicId } = (await db.query(`select public_id from quote where id = $1`, [quoteId])).rows[0]

r = await api("POST", "/store/quote-design-approval", { body: { quote: quoteId, sig: sig(quoteId), approved: false, comment: "Bigger logo please" } })
check("the customer asks for changes", r.status === 200, r.body)
let sent = await alerts(publicId)
check("the alert goes to the assigned staff member's address, not their user id", sent.some((n) => n.to === staff.email) && !sent.some((n) => n.to.startsWith("user_")), sent.map((n) => n.to))
check("and is sent", sent.length > 0 && sent.every((n) => n.status === "success"), sent.map((n) => n.status))
check("with a subject naming the action, quote and company", sent[0]?.data?.emailOptions?.subject === `Design changes requested: quote ${publicId} (Acme Rowing)`, sent[0]?.data?.emailOptions)
check("and the customer's note", sent[0]?.data?.alert?.comment === "Bigger logo please", sent[0]?.data?.alert)

r = await api("POST", "/store/quote-design-approval", { body: { quote: quoteId, sig: sig(quoteId), approved: true, approver_name: "Pat" } })
check("the customer approves", r.status === 200, r.body)
sent = await alerts(publicId)
check("staff get a Design approved alert", sent.some((n) => n.data?.emailOptions?.subject === `Design approved: quote ${publicId} (Acme Rowing)` && n.status === "success"), sent.map((n) => n.data?.emailOptions?.subject))

process.exit(summary(new URL("./t26.json", import.meta.url).pathname) ? 1 : 0)
