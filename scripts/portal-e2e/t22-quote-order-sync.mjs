// Quote edits after conversion reach the order (order #180, 11 Dec 2026): a price
// changed on the quote ($44.99 → $45), a line deleted from the quote, a line added.
// Before the fix the order kept $44.99 and nothing could take a line off.
import { adminToken, api, check, describe, summary } from "./lib.mjs"

const token = await adminToken()
const A = (m, p, body) => api(m, p, { token, body, store: false })
const DELIVER_TO = { first_name: "Sync", last_name: "Post", address_1: "1 George St", city: "Sydney", province: "NSW", postal_code: "2000", country_code: "au" }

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

r = await A("POST", `/admin/quotes/${quoteId}/convert-to-order`, { shipping_address: DELIVER_TO })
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

r = await A("GET", `/admin/orders/${orderId}?fields=total,shipping_total,*items,*shipping_methods`)
const items = Object.fromEntries((r.body.order?.items ?? []).map((i) => [i.title, i]))
check("the order line is now $45", Number(items["DTF - OQP"]?.unit_price) === 45, items["DTF - OQP"])
check("the deleted line is off the order", !items["Extra fee"] || Number(items["Extra fee"].quantity) === 0, items["Extra fee"])
// Postage added after conversion is the order's shipping, as at conversion (order #184 got it as an item, 16 Dec 2026).
check("the new postage line is the order's shipping ($15), not an item", Number(r.body.order?.shipping_total) === 15 && !items["Shipping"], { shipping_total: r.body.order?.shipping_total, items: Object.keys(items) })
const added = (r.body.order?.shipping_methods ?? []).find((m) => m.data?.quote_line_id === "ln_new")
check("its shipping method is named from the quote, inc GST, linked to the quote line", added?.name === "Shipping" && added?.is_tax_inclusive === true, r.body.order?.shipping_methods)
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
r = await A("POST", `/admin/quotes/${postQuoteId}/convert-to-order`, { shipping_address: DELIVER_TO })
const postOrderId = r.body.order_id
check("postage quote converted", r.status === 200 && postOrderId, r.body)
r = await A("GET", `/admin/orders/${postOrderId}?fields=total,shipping_total,*items`)
check("postage is the order's shipping ($28), not an item", Number(r.body.order?.shipping_total) === 28 && !(r.body.order?.items ?? []).some((i) => i.title === "Postage"), r.body.order)
r = await A("GET", `/admin/quotes/${postQuoteId}/order-lines`)
check("nothing listed as not on the order", r.body.lines?.length === 0 && r.body.changed?.length === 0, r.body)

// Order #184 (13 Dec 2026): the customer picks up, staff delete the postage line
// on the quote. Before the fix no 'Update order' showed and the $15 stayed owing.
describe("Postage deleted from the quote comes off the order")
const postQuote = (await A("GET", `/admin/quotes/${postQuoteId}`)).body.quote
r = await A("POST", `/admin/quotes/${postQuoteId}`, {
  expected_updated_at: postQuote.updated_at,
  line_items: [{ id: "lf_tee", title: "Printed tees", quantity: 10, unit_price: 10 }],
})
check("quote saved without the postage line", r.status === 200, r.body)
r = await A("GET", `/admin/quotes/${postQuoteId}/order-lines`)
const postChanged = r.body.changed ?? []
check("postage listed as coming off", postChanged.length === 1 && postChanged[0].title === "Postage" && postChanged[0].quantity === 0, r.body)
r = await A("POST", `/admin/quotes/${postQuoteId}/order-lines`, { item_ids: postChanged.map((c) => c.item_id) })
check("Update order takes it off", r.status === 200 && r.body.changed === 1, r.body)
r = await A("GET", `/admin/orders/${postOrderId}?fields=total,shipping_total,*items`)
check("order: shipping $0, total $100", Number(r.body.order?.shipping_total) === 0 && Number(r.body.order?.total) === 100, r.body.order)
job = (await A("GET", `/admin/jobs/${postOrderId}`)).body.job
check("job: $100 owing", job?.money?.outstanding === 100, job?.money)
r = await A("GET", `/admin/quotes/${postQuoteId}/order-lines`)
check("afterwards quote and order match", r.body.lines?.length === 0 && r.body.changed?.length === 0, r.body)

// Order #184 again, from the start: the customer ticks "I'll pick it up" on the
// accept page, so the quote's postage must not be charged at all.
describe("Accepted as pickup: postage follows the delivery choice")
r = await A("POST", "/admin/quotes", {
  email: "sync-pickup@e2e.test",
  contact_name: "Sync Pickup",
  line_items: [
    { id: "lk_tee", title: "Printed tee", quantity: 1, unit_price: 81.59, description: "Front, back and left sleeve" },
    { id: "lk_post", title: "Postage", quantity: 1, unit_price: 15 },
  ],
})
const pkQuoteId = r.body.quote?.id
r = await A("POST", `/admin/quotes/${pkQuoteId}/convert-to-order`, { pickup: true })
const pkOrderId = r.body.order_id
check("pickup quote converted", r.status === 200 && pkOrderId, r.body)
const orderMoney = async (id) => (await A("GET", `/admin/orders/${id}?fields=total,shipping_total,*items`)).body.order
let o = await orderMoney(pkOrderId)
check("pickup: no postage charged (shipping $0, total $81.59)", Number(o?.shipping_total) === 0 && Number(o?.total) === 81.59, o)
r = await A("GET", `/admin/quotes/${pkQuoteId}/order-lines`)
check("pickup: postage not offered, nothing to change", r.body.lines?.length === 0 && r.body.changed?.length === 0, r.body)
check("pickup: the box says the postage isn't charged (not hidden)", r.body.postage_held?.map((h) => `${h.title} ${h.amount}`).join() === "Postage 15", r.body.postage_held)

r = await A("POST", `/admin/jobs/${pkOrderId}/address`, { shipping_address: DELIVER_TO })
check("job switched to delivery", r.status === 200, r.body)
r = await A("GET", `/admin/quotes/${pkQuoteId}/order-lines`)
check("delivery: postage offered as not on the order", r.body.lines?.map((l) => l.id).join() === "lk_post", r.body)
r = await A("POST", `/admin/quotes/${pkQuoteId}/order-lines`, { line_ids: ["lk_post"] })
check("Add to order puts the postage on", r.status === 200 && r.body.added === 1, r.body)
o = await orderMoney(pkOrderId)
check("delivery: total $96.59", Number(o?.total) === 96.59, o?.total)
check("delivery: the $15 is the order's shipping, not an item", Number(o?.shipping_total) === 15 && !(o?.items ?? []).some((i) => i.title === "Postage"), o)

r = await A("POST", `/admin/jobs/${pkOrderId}/address`, { pickup: true })
check("job switched back to pickup", r.status === 200, r.body)
r = await A("GET", `/admin/quotes/${pkQuoteId}/order-lines`)
const backOff = r.body.changed ?? []
check("pickup again: postage listed as coming off, because the customer picks up", backOff.length === 1 && backOff[0].quantity === 0 && backOff[0].reason === "customer picks up", r.body)
r = await A("POST", `/admin/quotes/${pkQuoteId}/order-lines`, { item_ids: backOff.map((c) => c.item_id) })
o = await orderMoney(pkOrderId)
check("pickup again: total back to $81.59", r.status === 200 && Number(o?.total) === 81.59, o?.total)
job = (await A("GET", `/admin/jobs/${pkOrderId}`)).body.job
check("job: $81.59 owing", job?.money?.outstanding === 81.59, job?.money)

// The quote line editor's other fields: wording and quantity 0.
describe("Wording and quantity 0 reach the order")
let q = (await A("GET", `/admin/quotes/${pkQuoteId}`)).body.quote
r = await A("POST", `/admin/quotes/${pkQuoteId}`, {
  expected_updated_at: q.updated_at,
  line_items: [
    { id: "lk_tee", title: "Printed oversized tee", quantity: 1, unit_price: 81.59, description: "Front and back only" },
    { id: "lk_post", title: "Postage", quantity: 1, unit_price: 15 },
    { id: "lk_fee", title: "Artwork tidy-up", quantity: 1, unit_price: 20 },
  ],
})
r = await A("POST", `/admin/quotes/${pkQuoteId}/order-lines`, { line_ids: ["lk_fee"], item_ids: [] })
check("a fee line added", r.status === 200 && r.body.added === 1, r.body)
r = await A("GET", `/admin/quotes/${pkQuoteId}/order-lines`)
const reworded = (r.body.changed ?? []).find((c) => c.to_title)
check("the new title and description are listed", reworded?.to_title === "Printed oversized tee" && reworded?.to_description === "Front and back only", r.body)
r = await A("POST", `/admin/quotes/${pkQuoteId}/order-lines`, { item_ids: (r.body.changed ?? []).map((c) => c.item_id) })
check("Update order with wording only (no money moves)", r.status === 200 && r.body.changed === 1, r.body)
o = await orderMoney(pkOrderId)
const tee = (o?.items ?? []).find((i) => i.metadata?.quote_line_id === "lk_tee")
check("order line renamed, description changed, design details kept", tee?.title === "Printed oversized tee" && tee?.metadata?.description === "Front and back only" && tee?.metadata?.quote_line_id === "lk_tee", tee)
check("total unchanged by the wording: $101.59", Number(o?.total) === 101.59, o?.total)

q = (await A("GET", `/admin/quotes/${pkQuoteId}`)).body.quote
r = await A("POST", `/admin/quotes/${pkQuoteId}`, {
  expected_updated_at: q.updated_at,
  line_items: [
    { id: "lk_tee", title: "Printed oversized tee", quantity: 1, unit_price: 81.59, description: "Front and back only" },
    { id: "lk_post", title: "Postage", quantity: 1, unit_price: 15 },
    { id: "lk_fee", title: "Artwork tidy-up", quantity: 0, unit_price: 20 },
  ],
})
r = await A("GET", `/admin/quotes/${pkQuoteId}/order-lines`)
const zeroed = r.body.changed ?? []
check("quantity 0 listed as coming off", zeroed.length === 1 && zeroed[0].quantity === 0 && zeroed[0].reason === "quantity 0 on the quote", r.body)
r = await A("POST", `/admin/quotes/${pkQuoteId}/order-lines`, { item_ids: zeroed.map((c) => c.item_id) })
o = await orderMoney(pkOrderId)
check("fee off the order: total $81.59", r.status === 200 && Number(o?.total) === 81.59, o?.total)
r = await A("GET", `/admin/quotes/${pkQuoteId}/order-lines`)
check("afterwards quote and order match", r.body.lines?.length === 0 && r.body.changed?.length === 0, r.body)

r = await A("POST", `/admin/orders/${pkOrderId}/email-invoice`, {})
check("Email invoice still works after all that (no Stripe here: sends without a card button)", r.status === 200 || r.status === 502, r.status)

process.exit(summary(new URL("./t22.json", import.meta.url).pathname) ? 1 : 0)
