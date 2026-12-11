// Big Studio designs (11 Dec 2026): the browser posts heavy layouts straight to the
// backend (Vercel takes 4.5 MB a request) and loads them back the same way to edit;
// "Save changes" on a cart design took only ~100 KB before (Medusa's default body limit).
import fs from "fs"
import { isDeepStrictEqual } from "util"
import { api, check, customer, describe, newCart, summary } from "./lib.mjs"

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

process.exit(summary(new URL("./t23.json", import.meta.url).pathname) ? 1 : 0)
