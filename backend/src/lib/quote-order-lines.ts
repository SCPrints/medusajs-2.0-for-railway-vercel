/**
 * Which quote lines are not on the quote's order yet — lines staff added to
 * the quote after it converted (shipping, an extra fee, another garment).
 *
 * Exact link: since 2026-11-06 every order line made from a quote line carries
 * `metadata.quote_line_id` (convert + "Add to order"), and Enter sizes copies
 * it onto the size lines. Older orders have no link, so their lines are
 * matched one-to-one by group, variant, title, then same price + qty. When in
 * doubt a line counts as on the order: missing an extra is fixable, billing
 * a line twice is not.
 *
 * Pure (no framework imports) so the admin can share the types and it tests
 * without a DB.
 */

import { isFreightLine } from "./quote-freight"

export type QuoteLineLike = {
  id?: string | null
  title?: string | null
  description?: string | null
  quantity?: number | null
  unit_price?: number | null
  variant_id?: string | null
  group_id?: string | null
}

export type OrderItemLike = {
  id?: string | null
  title?: string | null
  variant_id?: string | null
  quantity?: unknown
  unit_price?: unknown
  metadata?: Record<string, unknown> | null
}

/** Medusa money/quantity arrives as a number, a string, or a BigNumber object. */
export const num = (v: unknown): number => {
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>
    return Number(o.numeric ?? o.value ?? NaN)
  }
  return Number(v)
}

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase()

export function quoteLinesMissingFromOrder<T extends QuoteLineLike>(
  lines: T[],
  items: OrderItemLike[],
  // Conversion turns postage lines into the order's shipping (data.quote_line_id), not items.
  shippingMethods: Array<{ data?: Record<string, unknown> | null }> = [],
  // A pickup order owes no postage: its postage lines aren't missing (order #184).
  opts: { pickup?: boolean } = {}
): T[] {
  const linked = new Set(
    [...items.map((i) => i.metadata?.quote_line_id), ...shippingMethods.map((m) => m.data?.quote_line_id)].filter(
      (v): v is string => typeof v === "string"
    )
  )
  const legacy = items.filter((i) => typeof i.metadata?.quote_line_id !== "string")
  const legacyGroups = new Set(legacy.map((i) => i.metadata?.group_id).filter((v): v is string => typeof v === "string"))
  const pool = [...legacy]

  const tests: Array<(l: T, i: OrderItemLike) => boolean> = [
    (l, i) => !!l.variant_id && i.variant_id === l.variant_id,
    (l, i) => !!norm(l.title) && norm(i.title) === norm(l.title),
    (l, i) => !l.variant_id && !i.variant_id && num(i.unit_price) === Number(l.unit_price) && num(i.quantity) === Number(l.quantity),
  ]

  return lines.filter((l) => {
    if (!(Number(l.quantity ?? 0) > 0) || !norm(l.title)) return false
    if (opts.pickup && isFreightLine(l)) return false
    if (l.id && linked.has(l.id)) return false
    // A design's lines share a group; Enter sizes splits them, so any match counts.
    if (l.group_id && legacyGroups.has(l.group_id)) return false
    for (const test of tests) {
      const at = pool.findIndex((i) => test(l, i))
      if (at >= 0) {
        pool.splice(at, 1)
        return false
      }
    }
    return true
  })
}

/**
 * An order line whose quote line was repriced, requantified, reworded or
 * deleted after conversion. quantity 0 = take it off. to_title /
 * to_description: the wording changed (no money moves).
 */
export type OrderLineChange = {
  item_id: string
  title: string
  from_quantity: number
  from_unit_price: number
  quantity: number
  unit_price: number
  /** Why it comes off, when quantity is 0. */
  reason?: string
  to_title?: string
  to_description?: string
}

const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/**
 * The other direction of quoteLinesMissingFromOrder: quote edits made after
 * conversion that the order hasn't taken (order #180: 4 × $44.99 changed to
 * $45 on the quote, the order kept $44.99). Only lines linked by
 * quote_line_id. A quote line Enter sizes split into several order lines is
 * only ever taken off whole, never repriced: each size can carry its own price.
 */
export function orderLinesChangedOnQuote(lines: QuoteLineLike[], items: OrderItemLike[], opts: { pickup?: boolean } = {}): OrderLineChange[] {
  const live = items.filter((i) => i.id && typeof i.metadata?.quote_line_id === "string" && num(i.quantity) > 0)
  const byId = new Map(lines.filter((l) => l.id).map((l) => [String(l.id), l]))
  const count = new Map<string, number>()
  for (const i of live) count.set(i.metadata!.quote_line_id as string, (count.get(i.metadata!.quote_line_id as string) ?? 0) + 1)

  const out: OrderLineChange[] = []
  for (const i of live) {
    const qid = i.metadata!.quote_line_id as string
    const from = { item_id: String(i.id), title: String(i.title ?? ""), from_quantity: num(i.quantity), from_unit_price: cents(num(i.unit_price)) }
    const l = byId.get(qid)
    // Quantity 0 on the quote means "off", same as deleting it (conversion skips it too).
    // Postage added as a line while the job was delivered comes off once it's pickup.
    const off = !l
      ? "deleted from the quote"
      : l.quantity != null && Number(l.quantity) === 0
        ? "quantity 0 on the quote"
        : opts.pickup && isFreightLine(l)
          ? "customer picks up"
          : null
    if (off) {
      out.push({ ...from, quantity: 0, unit_price: from.from_unit_price, reason: off })
      continue
    }
    // Enter sizes swapped the quoted line for size lines (own variant, title and prices): only deletion carries.
    if ((count.get(qid) ?? 0) > 1 || (l.variant_id ?? null) !== (i.variant_id ?? null)) continue
    const qty = Number(l.quantity)
    const quantity = Number.isInteger(qty) && qty > 0 ? qty : from.from_quantity
    const unit_price = l.unit_price == null || !Number.isFinite(Number(l.unit_price)) ? from.from_unit_price : cents(Number(l.unit_price))
    const title = String(l.title ?? "").trim()
    const description = String(l.description ?? "").trim()
    const words = {
      ...(title && title !== from.title ? { to_title: title } : {}),
      ...(description !== String(i.metadata?.description ?? "").trim() ? { to_description: description } : {}),
    }
    if (quantity !== from.from_quantity || unit_price !== from.from_unit_price || Object.keys(words).length)
      out.push({ ...from, quantity, unit_price, ...words })
  }
  return out
}

export type ShippingMethodLike = { id?: string | null; name?: string | null; amount?: unknown; data?: Record<string, unknown> | null }

/**
 * Postage that conversion made the order's shipping (data.quote_line_id), since
 * deleted from the quote, or on an order now marked pickup (order #184: the
 * customer picks up, the $15 stayed). Same shape as an item change with quantity 0, so the callout and
 * "Update order" take it with the rest; item_id is the shipping method id.
 * A repriced postage line is not carried: Medusa's order edit can't reprice
 * a shipping method (SHIPPING_UPDATE is a no-op).
 */
export function shippingRemovedFromQuote(lines: QuoteLineLike[], methods: ShippingMethodLike[], opts: { pickup?: boolean } = {}): OrderLineChange[] {
  const live = new Set(lines.filter((l) => l.id && Number(l.quantity ?? 0) > 0).map((l) => String(l.id)))
  return methods
    .filter((m) => m.id && typeof m.data?.quote_line_id === "string" && (opts.pickup || !live.has(m.data.quote_line_id)))
    .map((m) => {
      const amount = cents(num(m.amount))
      const reason = live.has(m.data!.quote_line_id as string) ? "customer picks up" : "deleted from the quote"
      return { item_id: String(m.id), title: String(m.name ?? "Postage"), from_quantity: 1, from_unit_price: amount, quantity: 0, unit_price: amount, reason }
    })
}
