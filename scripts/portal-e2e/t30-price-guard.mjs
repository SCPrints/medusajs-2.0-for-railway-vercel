// 28 Dec 2026: two ways to pay less than the price. Cut a 200-piece line to 1 through
// Medusa's own quantity address (the 200 price stayed), or add a printed garment through
// its own add address (the print was free). Stripe charges at payment, so the payment
// step now refuses both.
import { adminToken, api, check, checkout, customer, db, describe, getCart, newCart, summary } from "./lib.mjs"

const v = (await db.query("select v.id from product_variant v join product p on p.id=v.product_id where p.handle='test-polo' order by v.sku limit 1")).rows[0].id
const admin = await adminToken()
const buyer = await customer("price-guard@club.example.com")
const A = (m, path, body) => api(m, path, { token: admin, body, store: false })
const org = (await A("POST", "/admin/organisations", { handle: "price-guard-org", name: "Price Guard Org", contact_email: "price-guard@club.example.com" })).body.organisation
await A("POST", `/admin/organisations/${org.id}/members`, { customer_id: buyer.id, role: "owner" })
await db.query("update organisation set account_terms_enabled = true where id = $1", [org.id])
const t = buyer.token
const design = { printPlacement: { side: "front" } }
const pay = (id) => checkout(id, t, { email: buyer.email, metadata: { organisation_id: org.id } })
const refused = (r) => r.step === "payment-session" && r.status === 409 && r.body?.code === "pricing_verification_failed"
const item = async (id) => (await getCart(id, t)).items[0]

const priced = async (quantity) => {
  const c = await newCart(t)
  const r = await api("POST", `/store/carts/${c.id}/scp-line-items`, { token: t, body: { variant_id: v, quantity, metadata: design, scp_print: { print_size_id: "up_to_a4" } } })
  check(`${quantity} printed polo(s) added`, r.status === 200, r.body)
  return { id: c.id, line: await item(c.id) }
}

describe("An honest printed order pays")
const one = await priced(1)
let r = await pay(one.id)
check("order placed", r.body?.type === "order", r)

describe("200 cut to 1 through the plain quantity address")
const many = await priced(200)
await api("POST", `/store/carts/${many.id}/line-items/${many.line.id}`, { token: t, body: { quantity: 1 } })
check("the line still carries the 200 price", (await item(many.id)).unit_price < one.line.unit_price)
r = await pay(many.id)
check("payment refused", refused(r), r)
check("and the cart is repriced for one", (await item(many.id)).unit_price === one.line.unit_price, await item(many.id))
r = await pay(many.id)
check("then it pays at the right price", r.body?.type === "order", r)

describe("A printed garment added without print pricing")
for (const [name, metadata] of [
  ["plain add", design],
  ["plain add claiming a locked price", { ...design, quote_locked_price: true, decorationDesign: true }],
]) {
  const c = await newCart(t)
  await api("POST", `/store/carts/${c.id}/line-items`, { token: t, body: { variant_id: v, quantity: 1, metadata } })
  r = await pay(c.id)
  check(`${name}: payment refused`, refused(r), r)
}
const made = await api("POST", "/store/carts", { token: t, body: { region_id: (await getCart(one.id, t)).region_id, items: [{ variant_id: v, quantity: 1, metadata: { ...design, team_store_locked_price: true } }] } })
r = await pay(made.body.cart.id)
check("cart created with the line already in it: payment refused", refused(r), r)

describe("A plain garment")
const plain = await newCart(t)
await api("POST", `/store/carts/${plain.id}/line-items`, { token: t, body: { variant_id: v, quantity: 1 } })
r = await pay(plain.id)
check("pays as before", r.body?.type === "order", r)

process.exit(summary() ? 1 : 0)
