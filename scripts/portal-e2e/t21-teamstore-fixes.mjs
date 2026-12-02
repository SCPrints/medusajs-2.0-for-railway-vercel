// Team store fixes (3 Dec 2026): design picture required, colours of one design grouped,
// names on garments (to the production run), right picture and price on the cart line,
// club address for delivery AND billing from name/email/phone only.
import fs from "fs"
import { api, adminToken, check, customer, db, describe, getCart, newCart, summary } from "./lib.mjs"

const st = JSON.parse(fs.readFileSync(new URL("./state.json", import.meta.url)))
const { org, d1 } = st
const admin = await adminToken()
const A = (m, p, body) => api(m, p, { token: admin, body, store: false })
const design = (colour, mockup) => ({
  version: 2, type: "fabric_customizer", method: "print", variantId: st.V[`test-polo|${colour} / M`],
  prints: [{ side: "front", sizeId: "up_to_a6" }],
  // The Studio's own price: must never reach the cart.
  pricing: { discountedUnitPriceCents: 99.99 },
  artifacts: mockup ? [{ side: "front", printFileUrl: "https://example.com/p.png", mockupUrl: mockup, print_size_id: "up_to_a6" }] : [],
})
const handle = `fixes-${Date.now().toString(36)}`

describe("Set up: two colours of one design, names asked")
let r = await A("POST", "/admin/team-stores", { organisation_id: org.id, title: "Fixes Store", handle, closes_at: new Date(Date.now() + 7 * 86400000).toISOString(), delivery_mode: "bulk", delivery_destination_id: d1.id })
const sid = (r.body.store ?? r.body).id
const add = (body) => A("POST", `/admin/team-stores/${sid}/items`, body)
await add({ product_handle: "test-polo", colour: "Navy", customizer_design: design("Navy", "https://example.com/navy-mock.png"), unit_price: 35, group_label: "Crest polo", ask_name: true })
await add({ product_handle: "test-polo", colour: "White", customizer_design: design("White", "https://example.com/white-mock.png"), unit_price: 35, group_label: "Crest polo", ask_name: true })
r = await add({ product_handle: "test-polo", colour: "Navy", customizer_design: design("Navy", null), unit_price: 35 })
const items = (await db.query(`select id, colour, group_label, ask_name, customizer_design->'artifacts' a from team_store_item where team_store_id=$1 order by created_at`, [sid])).rows
check("group name and ask-for-name saved on the items", items[0]?.group_label === "Crest polo" && items[0]?.ask_name === true && items[2]?.ask_name === false, items)
r = await A("POST", `/admin/team-stores/${sid}/send-approval`, { email: "o@club.example.com", send_email: false })
check("an item with no picture of the design blocks approval", r.status >= 400 && /Studio/.test(JSON.stringify(r.body)), r.body)
await A("POST", `/admin/team-stores/${sid}/items/${items[2].id}`, { is_active: false })
r = await A("POST", `/admin/team-stores/${sid}/send-approval`, { email: "o@club.example.com", send_email: false })
check("with it taken off sale, approval goes out", r.status === 200, r.body)
const sig = new URL(r.body.approval_url).searchParams.get("sig")
await api("POST", `/store/team-stores/${handle}/approve`, { body: { sig, name: "Org" } })
r = await A("POST", `/admin/team-stores/${sid}/open`)
check("opened", r.status === 200, r.body)

describe("Store page")
r = await api("GET", `/store/team-stores/${handle}`, {})
const pub = r.body.items ?? []
check("both colours carry the shared label and ask for a name", pub.length === 2 && pub.every((i) => i.group_label === "Crest polo" && i.ask_name === true), pub.map((i) => [i.colour, i.group_label, i.ask_name]))
check("each shows its own design picture", pub.find((i) => i.colour === "White")?.thumbnail === "https://example.com/white-mock.png", pub.map((i) => i.thumbnail))

describe("Cart: names, picture, price")
const buyer = await customer(`member+${Date.now()}@club.example.com`, { first: "Mia", last: "Member" })
const c = await newCart(buyer.token)
const navy = items[0].id
r = await api("POST", `/store/carts/${c.id}/team-store-items`, { token: buyer.token, body: { team_store_id: sid, lines: [{ item_id: navy, variant_id: st.V["test-polo|Navy / M"], quantity: 3, names: ["  J.  SMITH ", "", "K. LEE"] }] } })
check("added", r.status === 200, r.body)
const lines = (await getCart(c.id, buyer.token)).items.filter((i) => i.metadata?.team_store_id === sid)
const named = lines.filter((l) => l.metadata.team_store_name).map((l) => [l.metadata.team_store_name, l.quantity]).sort()
check("each named garment is its own line, the unnamed one apart", JSON.stringify(named) === JSON.stringify([["J. SMITH", 1], ["K. LEE", 1]]) && lines.reduce((n, l) => n + l.quantity, 0) === 3, lines.map((l) => [l.metadata.team_store_name, l.quantity]))
check("lines show the design picture, not the product's default colour", lines.every((l) => l.thumbnail === "https://example.com/navy-mock.png" && l.metadata.colour_thumbnail === true), lines.map((l) => l.thumbnail))
check("the Studio's own price is gone from the line (the cart showed it)", lines.every((l) => l.metadata.customizerDesign && !("pricing" in l.metadata.customizerDesign)) && lines.every((l) => l.unit_price === 35), lines.map((l) => l.unit_price))

describe("Checkout: name, email and phone only")
r = await api("POST", `/store/carts/${c.id}`, { token: buyer.token, body: { email: buyer.email, shipping_address: { first_name: "Mia", last_name: "Member", phone: "0400000001", country_code: "au" }, billing_address: { first_name: "Mia", last_name: "Member", phone: "0400000001", country_code: "au" } } })
check("accepted with no street address", r.status === 200, r.body)
const a = (await db.query(`select s.address_1 sa, s.first_name sf, b.address_1 ba, b.first_name bf from cart c left join cart_address s on s.id=c.shipping_address_id left join cart_address b on b.id=c.billing_address_id where c.id=$1`, [c.id])).rows[0]
check("delivery AND billing are the club's address, with the buyer's name", a?.sa === "Percival Rd" && a?.ba === "Percival Rd" && a?.sf === "Mia" && a?.bf === "Mia", a)

process.exit(summary(new URL("./t21.json", import.meta.url).pathname) ? 1 : 0)
