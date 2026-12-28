/**
 * Supplier price rises. The importers only create, so a product keeps the cost
 * it was imported at. This compares that with the supplier's price today and
 * only reports: nothing is repriced.
 */

/** One of our variants: `cost` is the stored ex-GST cost in cents. */
export type CostRow = { product_id: string; handle: string; title: string; code: string | null; sku: string; cost: number }

/** `from` / `to` are dollars ex GST, for the variant that rose most. */
export type PriceRise = { product_id: string; handle: string; title: string; code: string; from: number; to: number; variants: number }

/** Pure: one line per product, biggest rise first. `now` = today's dollars ex GST by SKU. */
export function priceRises(rows: CostRow[], now: Map<string, number>): PriceRise[] {
  const byProduct = new Map<string, PriceRise>()
  for (const r of rows) {
    const cents = Math.round(Number(now.get(r.sku)) * 100)
    if (!(r.cost > 0) || !(cents > r.cost)) continue
    const rise = { product_id: r.product_id, handle: r.handle, title: r.title, code: r.code ?? r.handle, from: r.cost / 100, to: cents / 100, variants: 1 }
    const seen = byProduct.get(r.product_id)
    const biggest = seen && seen.to - seen.from >= rise.to - rise.from ? seen : rise
    byProduct.set(r.product_id, { ...biggest, variants: (seen?.variants ?? 0) + 1 })
  }
  return [...byProduct.values()].sort((a, b) => b.to - b.from - (a.to - a.from))
}
