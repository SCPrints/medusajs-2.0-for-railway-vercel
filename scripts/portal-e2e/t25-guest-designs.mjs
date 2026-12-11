// "Save to my designs" while signed out (12 Dec 2026): the shopper gives an email, we keep
// the design and email a private link; a confirmed account with that email collects it.
import fs from "fs"
import { isDeepStrictEqual } from "util"
import { api, check, customer, db, describe, summary } from "./lib.mjs"

const st = JSON.parse(fs.readFileSync(new URL("./state.json", import.meta.url)))
const variant = st.V["test-polo|Navy / M"]
const { product_id: productId } = (await db.query(`select product_id from product_variant where id = $1`, [variant])).rows[0]
const { handle } = (await db.query(`select handle from product where id = $1`, [productId])).rows[0]
const design = { version: 2, type: "fabric_customizer", variantId: variant, sideLayouts: [{ side: "front", objects: [{ type: "Textbox", text: "CREW" }] }] }
const stamp = Date.now()
const save = (email, extra = {}, headers = {}) =>
  api("POST", "/store/designs/guest", {
    headers,
    body: { email, name: "Polo · 12 Dec 2026", base_product_id: productId, base_variant_id: variant, customizer_metadata: design, ...extra },
  })
const sentTo = async (email) =>
  (await db.query(`select data from notification where "to" = $1 and template = 'guest-design' order by created_at`, [email])).rows

describe("A signed-out shopper saves a design by email")
let r = await api("GET", "/store/designs/guest")
check("the Studio is told it's switched on", r.status === 200 && r.body.enabled === true, r.body)
const email = `guest-${stamp}@shop.example.com`
r = await save(`  Guest-${stamp}@Shop.Example.com `)
check("the save is accepted", r.status === 201 && r.body.ok === true, r.body)
const mails = await sentTo(email)
const url = mails[0]?.data?.design?.url ?? ""
check("one email goes to that address, lower-cased", mails.length === 1, mails.length)
check("it links the garment page with the design and a key", url.startsWith(`http://localhost:8000/au/products/${handle}?design=gdes_`) && /&key=[\w-]{20,}$/.test(url), url)
check("the subject names the garment", /^Your design on the /.test(mails[0]?.data?.emailOptions?.subject ?? ""), mails[0]?.data?.emailOptions)
const link = new URL(url || "http://x")
const id = link.searchParams.get("design")
const key = link.searchParams.get("key")
const row = id && (await db.query(`select key_hash, email from guest_design where id = $1`, [id])).rows[0]
check("the row keeps a hash of the key, not the key", !!row && row.key_hash !== key && row.key_hash.length === 64, row)

describe("The link opens the design")
r = await api("GET", `/store/designs/guest/${id}?key=${encodeURIComponent(key)}`)
check("with its key, the design comes back read-only", r.status === 200 && isDeepStrictEqual(r.body.design?.customizer_metadata, design) && r.body.design?.can_edit === false, r.body)
r = await api("GET", `/store/designs/guest/${id}?key=${encodeURIComponent(key)}x`)
check("a wrong key gets nothing", r.status === 404, r.status)
r = await api("GET", `/store/designs/guest/${id}`)
check("no key gets nothing", r.status === 404, r.status)

describe("Abuse limits")
for (let i = 0; i < 4; i++) await save(email)
r = await save(email)
check("a sixth design to one address in a day is refused", r.status === 429 && /this address today/.test(r.body.message), r.body)
check("and no sixth email goes", (await sentTo(email)).length === 5, (await sentTo(email)).length)
const ip = { "x-scp-client-ip": `203.0.113.${stamp % 200}` }
for (let i = 0; i < 10; i++) await save(`ip-${stamp}-${i}@shop.example.com`, {}, ip)
r = await save(`ip-${stamp}-x@shop.example.com`, {}, ip)
check("an eleventh from one IP in an hour is refused", r.status === 429 && /last hour/.test(r.body.message), r.body)
r = await save(`bot-${stamp}@shop.example.com`, {}, { "x-scp-bot": "1" })
check("a flagged bot is told it worked and nothing is sent", r.status === 201 && (await sentTo(`bot-${stamp}@shop.example.com`)).length === 0, r.status)
r = await save("not-an-email")
check("a bad address is refused", r.status === 400, r.status)
r = await save(`big-${stamp}@shop.example.com`, { customizer_metadata: { ...design, sideLayouts: [{ side: "front", objects: [{ type: "Path", path: "M0 0 L".repeat(100_000) }] }] } })
check("a 600 KB design is taken (needs its body limit)", r.status === 201, r.status)

describe("A confirmed account with that email collects the designs")
const shopper = await customer(email)
r = await api("GET", "/store/customers/me/designs", { token: shopper.token })
const mine = (r.body.designs ?? []).filter((d) => d.name === "Polo · 12 Dec 2026")
check("all five land in My designs", r.status === 200 && mine.length === 5, { status: r.status, n: mine.length })
check("with the design itself", isDeepStrictEqual(mine[0]?.customizer_metadata, design), mine[0]?.customizer_metadata)
r = await api("GET", "/store/customers/me/designs", { token: shopper.token })
check("loading My designs again copies nothing twice", (r.body.designs ?? []).filter((d) => d.name === "Polo · 12 Dec 2026").length === 5, r.body.count)
r = await api("GET", `/store/designs/guest/${id}?key=${encodeURIComponent(key)}`)
check("the emailed link still opens afterwards", r.status === 200, r.status)

describe("An unconfirmed account collects nothing")
const other = `unconfirmed-${stamp}@shop.example.com`
await save(other)
const stranger = await customer(other, { unconfirmed: true })
r = await api("GET", "/store/customers/me/designs", { token: stranger.token })
check("its My designs stays empty", r.status === 200 && (r.body.designs ?? []).length === 0, r.body.count)
const waiting = (await db.query(`select count(*)::int n from guest_design where email = $1 and claimed_design_id is null and deleted_at is null`, [other])).rows[0].n
check("the design waits for a confirmed account", waiting === 1, waiting)

process.exit(summary(new URL("./t25.json", import.meta.url).pathname) ? 1 : 0)
