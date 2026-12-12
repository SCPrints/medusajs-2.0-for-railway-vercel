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

// Tracker 14-2: 'Update order' on an order that is already paid must leave the
// difference owing, on the invoice and on the job, not mark the job paid.
describe("Update order on a paid order")
r = await A("POST", "/admin/quotes", {
  email: "sync-paid@e2e.test",
  contact_name: "Sync Paid",
  line_items: [
    { id: "lp_tee", title: "Printed tees", quantity: 10, unit_price: 10 },
    { id: "lp_setup", title: "Setup", quantity: 1, unit_price: 20 },
  ],
})
const paidQuoteId = r.body.quote?.id
r = await A("POST", `/admin/quotes/${paidQuoteId}/convert-to-order`, { pickup: true })
const paidOrderId = r.body.order_id
check("paid-case quote converted ($120)", r.status === 200 && paidOrderId, r.body)

r = await A("POST", `/admin/orders/${paidOrderId}/record-payment`, { method: "bank_transfer", reference: "e2e" })
check("full balance recorded as paid", r.status === 200 && r.body.balance_due === 0, r.body)
let job = (await A("GET", `/admin/jobs/${paidOrderId}`)).body.job
check("job owes nothing before the edit", job?.money?.outstanding === 0, job?.money)

const paidQuote = (await A("GET", `/admin/quotes/${paidQuoteId}`)).body.quote
r = await A("POST", `/admin/quotes/${paidQuoteId}`, {
  expected_updated_at: paidQuote.updated_at,
  line_items: [
    { id: "lp_tee", title: "Printed tees", quantity: 10, unit_price: 11 },
    { id: "lp_setup", title: "Setup", quantity: 1, unit_price: 20 },
    { id: "lp_late", title: "Rush fee", quantity: 1, unit_price: 15 },
  ],
})
r = await A("GET", `/admin/quotes/${paidQuoteId}/order-lines`)
r = await A("POST", `/admin/quotes/${paidQuoteId}/order-lines`, {
  line_ids: (r.body.lines ?? []).map((l) => l.id),
  item_ids: (r.body.changed ?? []).map((c) => c.item_id),
})
check("Update order on the paid order: adds 1, changes 1", r.status === 200 && r.body.added === 1 && r.body.changed === 1, r.body)

r = await A("GET", `/admin/orders/${paidOrderId}/record-payment`)
check("invoice: total $145, paid $120, $25 owing", r.body.total === 145 && r.body.paid_total === 120 && r.body.balance_due === 25, r.body)
job = (await A("GET", `/admin/jobs/${paidOrderId}`)).body.job
check("job: $25 outstanding", job?.money?.outstanding === 25, job?.money)
check("job: not shown as paid", job?.order?.payment_status !== "captured", job?.order?.payment_status)

// Conversion makes a postage line the order's shipping, not an item. It must
// not then show as 'Not on order yet', or 'Add to order' charges postage twice.
describe("Postage converted to shipping is not offered again")
r = await A("POST", "/admin/quotes", {
  email: "sync-post@e2e.test",
  contact_name: "Sync Post",
  line_items: [
    { id: "lf_tee", title: "Printed tees", quantity: 10, unit_price: 10 },
    { id: "lf_post", title: "Postage", quantity: 1, unit_price: 28 },
  ],
})
const postQuoteId = r.body.quote?.id
r = await A("POST", `/admin/quotes/${postQuoteId}/convert-to-order`, { pickup: true })
const postOrderId = r.body.order_id
check("postage quote converted", r.status === 200 && postOrderId, r.body)
r = await A("GET", `/admin/orders/${postOrderId}?fields=total,shipping_total,*items`)
check("postage is the order's shipping ($28), not an item", Number(r.body.order?.shipping_total) === 28 && !(r.body.order?.items ?? []).some((i) => i.title === "Postage"), r.body.order)
r = await A("GET", `/admin/quotes/${postQuoteId}/order-lines`)
check("nothing listed as not on the order", r.body.lines?.length === 0 && r.body.changed?.length === 0, r.body)

process.exit(summary(new URL("./t22.json", import.meta.url).pathname) ? 1 : 0)
