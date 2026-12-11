// Big Studio designs (11 Dec 2026): the browser posts heavy layouts straight to the
// backend (Vercel takes 4.5 MB a request) and loads them back the same way to edit;
// "Save changes" on a cart design took only ~100 KB before (Medusa's default body limit).
import fs from "fs"
import { isDeepStrictEqual } from "util"
import { api, check, customer, db, describe, newCart, summary } from "./lib.mjs"

const st = JSON.parse(fs.readFileSync(new URL("./state.json", import.meta.url)))
const variant = st.V["test-polo|Navy / M"]
const shopper = await customer(`big-design-${Date.now()}@shop.example.com`)
const cart = await newCart(shopper.token)
const other = await newCart(shopper.token)
const layouts = (pathChars) => [{ side: "front", objects: [{ type: "Path", path: "M0 0 L".repeat(pathChars / 6), left: 10, top: 20 }, { type: "Textbox", text: "CREW" }] }]

describe("Layouts posted straight to the backend")
let r = await api("POST", `/store/carts/${cart.id}/design-layouts`, { body: { side_layouts: layouts(600_000) } })
const light = r.body.side_layouts
check("a 600 KB design is stored and a light copy comes back", r.status === 200 && typeof r.body.side_layouts_archived_url === "string" && JSON.stringify(light).length < 10_000, { status: r.status, url: r.body.side_layouts_archived_url })
check("the light copy keeps every object, its box and its text", light?.[0]?.objects?.length === 2 && light[0].objects[0].left === 10 && light[0].objects[1].text === "CREW", light)
r = await api("POST", `/store/carts/${cart.id}/design-layouts`, { body: { side_layouts: layouts(600) } })
check("a small design comes back as is, nothing stored", r.status === 200 && r.body.side_layouts_archived_url === null && r.body.side_layouts?.[0]?.objects?.[0]?.path?.length > 500, r.body)
r = await api("POST", `/store/carts/cart_nope/design-layouts`, { body: { side_layouts: layouts(600) } })
check("an unknown cart is refused", r.status === 404, r.status)

describe("Edit from cart loads the line's design from the backend")
const design = { version: 2, type: "fabric_customizer", variantId: variant, sideLayouts: layouts(600) }
r = await api("POST", `/store/carts/${cart.id}/line-items`, { token: shopper.token, body: { variant_id: variant, quantity: 1, metadata: { customizerDesign: design } } })
const lineId = r.body.cart?.items?.[0]?.id
check("set up: a line with a design", r.status === 200 && !!lineId, r.body)
r = await api("GET", `/store/carts/${cart.id}/design-layouts?line_id=${lineId}`)
check("its design comes back whole", r.status === 200 && isDeepStrictEqual(r.body.customizer_design?.sideLayouts, design.sideLayouts), JSON.stringify(r.body).slice(0, 300))
r = await api("GET", `/store/carts/${other.id}/design-layouts?line_id=${lineId}`)
check("another cart can't read it", r.status === 404, r.status)

describe("Save changes takes a big design")
r = await api("POST", `/store/carts/${cart.id}/scp-update-design`, { body: { line_ids: ["cali_none"], customizer_design: { ...design, sideLayouts: layouts(1_500_000) }, scp_print: { print_size_id: "up_to_a4" } } })
check("a 1.5 MB design isn't refused as too large (was 413 over ~100 KB)", r.status !== 413 && r.status < 500, r.status)

// 12 Dec 2026: these routes kept Medusa's ~100 KB default too.
describe("My designs and group orders take a big design")
const { product_id: productId } = (await db.query(`select product_id from product_variant where id = $1`, [variant])).rows[0]
const big = { ...design, sideLayouts: layouts(600_000) }
r = await api("POST", "/store/customers/me/designs", { token: shopper.token, body: { name: "Big crest", base_product_id: productId, base_variant_id: variant, customizer_metadata: big } })
const savedId = r.body.design?.id
check("Save to My designs takes a 600 KB design", r.status === 201 && !!savedId && JSON.stringify(r.body.design.customizer_metadata).length > 600_000, r.status)
r = await api("POST", `/store/customers/me/designs/${savedId}`, { token: shopper.token, body: { customizer_metadata: { ...big, sideLayouts: layouts(700_000) } } })
check("updating it with a 700 KB design works", r.status === 200 && JSON.stringify(r.body.design?.customizer_metadata).length > 700_000, r.status)
r = await api("POST", "/store/group-orders", { token: shopper.token, body: { title: "Big crest run", owner_email: shopper.email, base_product_id: productId, base_variant_id: variant, base_design_id: savedId, customizer_metadata: big } })
check("a group order from that design is made", r.status < 300 && !!r.body.group_order?.id, r.status)

describe("BYO enquiry takes its photos")
const photo = "data:image/jpeg;base64," + Buffer.alloc(900_000, 7).toString("base64")
r = await api("POST", "/store/quotes", { body: { email: `byo-${Date.now()}@shop.example.com`, message: "Printing: Screen print\n\n40 tees of ours", source: "byo", mood_board: [{ filename: "shirt.jpg", mime_type: "image/jpeg", data_base64: photo }] } })
check("an enquiry with a 900 KB photo goes through (was 413 over ~75 KB)", r.status === 201 && !!r.body.quote_id, r.status)
const saved = r.body.quote_id && (await db.query(`select metadata from quote where id = $1`, [r.body.quote_id])).rows[0]
check("the photo is kept on the enquiry", saved?.metadata?.mood_board_urls?.length === 1, saved?.metadata)

process.exit(summary(new URL("./t23.json", import.meta.url).pathname) ? 1 : 0)
