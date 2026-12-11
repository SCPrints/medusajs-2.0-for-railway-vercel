// Quote edits after conversion reach the order (order #180, 11 Dec 2026): a price
// changed on the quote ($44.99 → $45), a line deleted from the quote, a line added.
// Before the fix the order kept $44.99 and nothing could take a line off.
import { adminToken, api, check, describe, summary } from "./lib.mjs"

const token = await adminToken()
const A = (m, p, body) => api(m, p, { token, body, store: false })

describe("Quote → order, then edit the quote")
let r = await A("POST", "/admin/quotes", {
  email: "sync@e2e.test",
  contact_name: "Sync Test",
  line_items: [
    { id: "ln_setup", title: "UV DTF setup", quantity: 1, unit_price: 50 },
    { id: "ln_oqp", title: "DTF - OQP", quantity: 4, unit_price: 44.99 },
    { id: "ln_gone", title: "Extra fee", quantity: 1, unit_price: 10 },
  ],
})
const quoteId = r.body.quote?.id
check("quote created", r.status === 201 && quoteId, r.body)

r = await A("POST", `/admin/quotes/${quoteId}/convert-to-order`, { pickup: true })
const orderId = r.body.order_id
check("quote converted to an order", r.status === 200 && orderId, r.body)

const quote = (await A("GET", `/admin/quotes/${quoteId}`)).body.quote
r = await A("POST", `/admin/quotes/${quoteId}`, {
  expected_updated_at: quote.updated_at,
  line_items: [
    { id: "ln_setup", title: "UV DTF setup", quantity: 1, unit_price: 50 },
    { id: "ln_oqp", title: "DTF - OQP", quantity: 4, unit_price: 45 },
    { id: "ln_new", title: "Shipping", quantity: 1, unit_price: 15 },
  ],
})
check("quote lines saved", r.status === 200, r.body)

r = await A("GET", `/admin/quotes/${quoteId}/order-lines`)
const changed = r.body.changed ?? []
const byTitle = Object.fromEntries(changed.map((c) => [c.title, c]))
check("the new line is listed as not on the order", r.body.lines?.map((l) => l.id).join() === "ln_new", r.body.lines)
check("the price change is listed (44.99 → 45)", byTitle["DTF - OQP"]?.from_unit_price === 44.99 && byTitle["DTF - OQP"]?.unit_price === 45, changed)
check("the deleted line is listed as coming off", byTitle["Extra fee"]?.quantity === 0, changed)
check("the unchanged line is not listed", !byTitle["UV DTF setup"], changed)

describe("Update order")
r = await A("POST", `/admin/quotes/${quoteId}/order-lines`, { line_ids: ["ln_new"], item_ids: changed.map((c) => c.item_id) })
check("one order edit adds 1 and changes 2", r.status === 200 && r.body.added === 1 && r.body.changed === 2, r.body)

r = await A("GET", `/admin/orders/${orderId}?fields=total,*items`)
const items = Object.fromEntries((r.body.order?.items ?? []).map((i) => [i.title, i]))
check("the order line is now $45", Number(items["DTF - OQP"]?.unit_price) === 45, items["DTF - OQP"])
check("the deleted line is off the order", !items["Extra fee"] || Number(items["Extra fee"].quantity) === 0, items["Extra fee"])
check("the new line is on the order", Number(items["Shipping"]?.unit_price) === 15, Object.keys(items))
check("order total = 50 + 4 × 45 + 15 (inc GST)", Number(r.body.order?.total) === 245, r.body.order?.total)

r = await A("GET", `/admin/quotes/${quoteId}/order-lines`)
check("afterwards quote and order match", r.body.lines?.length === 0 && r.body.changed?.length === 0, r.body)
r = await A("POST", `/admin/quotes/${quoteId}/order-lines`, { item_ids: ["nothing"] })
check("pressing again changes nothing (409)", r.status === 409, r.status)

process.exit(summary(new URL("./t22.json", import.meta.url).pathname) ? 1 : 0)
