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
r = await api("POST", `/store/team-stores/${handle}/request-changes`, { body: { sig: "nope-nope-nope", name: "Org", message: "Smaller logo" } })
check("asking for changes needs the signed link", r.status === 404, r.status)
r = await api("POST", `/store/team-stores/${handle}/request-changes`, { body: { sig, name: "Org", message: "Crest polo: smaller logo please" } })
const asked = (await db.query(`select status, approved_at, metadata->'change_requests' cr from team_store where id=$1`, [sid])).rows[0]
check("organiser can ask for changes: kept on the store, still waiting for approval", r.status === 200 && asked.status === "awaiting_approval" && !asked.approved_at && asked.cr?.[0]?.message === "Crest polo: smaller logo please", asked)
await api("POST", `/store/team-stores/${handle}/approve`, { body: { sig, name: "Org" } })
r = await api("POST", `/store/team-stores/${handle}/request-changes`, { body: { sig, name: "Org", message: "One more thing" } })
check("no change requests once approved", r.status === 409, r.status)
r = await A("POST", `/admin/team-stores/${sid}/open`)
check("opened", r.status === 200, r.body)

describe("Store page")
await db.query(`update product set metadata = coalesce(metadata, '{}'::jsonb) || $1::jsonb where handle = 'test-polo'`, [JSON.stringify({ size_guide: { table: { header: ["Size", "Chest"], rows: [["M", "56"]] } } })])
r = await api("GET", `/store/team-stores/${handle}`, {})
const pub = r.body.items ?? []
check("an item carries its product's measurements", pub[0]?.size_guide?.table?.rows?.[0]?.[1] === "56", pub[0]?.size_guide)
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
const closes = (await db.query(`select closes_at from team_store where id=$1`, [sid])).rows[0].closes_at.toISOString()
const cartMeta = (await getCart(c.id, buyer.token)).metadata ?? {}
check("the cart's delivery note has what it needs: the store's close date on every line, store and delivery on the cart", lines.every((l) => l.metadata.team_store_closes_at === closes) && cartMeta.team_store_id === sid && cartMeta.team_store_delivery === "bulk", [closes, lines.map((l) => l.metadata.team_store_closes_at), cartMeta])
check("the Studio's own price is gone from the line (the cart showed it)", lines.every((l) => l.metadata.customizerDesign && !("pricing" in l.metadata.customizerDesign)) && lines.every((l) => l.unit_price === 35), lines.map((l) => l.unit_price))

describe("Checkout: name, email and phone only")
r = await api("POST", `/store/carts/${c.id}`, { token: buyer.token, body: { email: buyer.email, shipping_address: { first_name: "Mia", last_name: "Member", phone: "0400000001", country_code: "au" }, billing_address: { first_name: "Mia", last_name: "Member", phone: "0400000001", country_code: "au" } } })
check("accepted with no street address", r.status === 200, r.body)
const a = (await db.query(`select s.address_1 sa, s.first_name sf, b.address_1 ba, b.first_name bf from cart c left join cart_address s on s.id=c.shipping_address_id left join cart_address b on b.id=c.billing_address_id where c.id=$1`, [c.id])).rows[0]
check("delivery AND billing are the club's address, with the buyer's name", a?.sa === "Percival Rd" && a?.ba === "Percival Rd" && a?.sf === "Mia" && a?.bf === "Mia", a)

describe("Bigger sizes priced from their cost markup")
// Make Navy XL's shop price $4.50 more than the other Navy sizes (as a dearer 4XL's cost would).
const xl = st.V["test-polo|Navy / XL"]
const base = (await db.query(`select min(pr.amount)::float a from product_variant_price_set l join price pr on pr.price_set_id=l.price_set_id and pr.deleted_at is null and pr.price_list_id is null and pr.currency_code='aud' and pr.rules_count=0 and coalesce(pr.min_quantity,1)<=1 where l.variant_id=$1`, [st.V["test-polo|Navy / M"]])).rows[0].a
await db.query(`update price set amount = $2::numeric, raw_amount = jsonb_build_object('value', $3::text, 'precision', 20) where price_set_id = (select price_set_id from product_variant_price_set where variant_id=$1 and deleted_at is null) and price_list_id is null and currency_code='aud' and rules_count=0 and coalesce(min_quantity,1)<=1`, [xl, base + 4.5, String(base + 4.5)])
r = await api("GET", `/store/team-stores/${handle}`, {})
const navySizes = (r.body.items ?? []).find((i) => i.colour === "Navy")?.sizes ?? []
check("store page: XL costs $4.50 more, M stays the store price", navySizes.find((s) => s.size === "XL")?.price === 39.5 && navySizes.find((s) => s.size === "M")?.price === 35, navySizes)
const c2 = await newCart(buyer.token)
await api("POST", `/store/carts/${c2.id}/team-store-items`, { token: buyer.token, body: { team_store_id: sid, lines: [{ item_id: navy, variant_id: xl, quantity: 1 }] } })
const xlLine = (await getCart(c2.id, buyer.token)).items.find((i) => i.variant_id === xl)
check("cart charges the XL its own price", xlLine?.unit_price === 39.5, xlLine?.unit_price)

describe("A partial edit leaves the other settings alone")
// zod 4 filled schema defaults into partial edits: "Remove password" reset a
// ship-to-each-buyer store to bulk with 0 expected units (13 Dec 2026).
r = await A("POST", "/admin/team-stores", { organisation_id: org.id, title: "Partial Edit Store", handle: `${handle}-partial`, closes_at: new Date(Date.now() + 7 * 86400000).toISOString(), delivery_mode: "individual", expected_quantity: 40 })
const pid = r.body?.store?.id ?? r.body?.id
r = await A("POST", `/admin/team-stores/${pid}`, { password: "" })
r = await A("POST", `/admin/team-stores/${pid}`, { status: "cancelled" })
const kept = (await db.query(`select delivery_mode, expected_quantity, status from team_store where id=$1`, [pid])).rows[0]
check("removing the password and cancelling keep delivery per buyer and 40 expected", kept?.delivery_mode === "individual" && Number(kept?.expected_quantity) === 40 && kept?.status === "cancelled", kept)

process.exit(summary(new URL("./t21.json", import.meta.url).pathname) ? 1 : 0)
