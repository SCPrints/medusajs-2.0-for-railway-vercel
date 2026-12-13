/**
 * Sizes a supplier stopped listing keep their last stock figure for ever unless
 * the stock sync writes them as 0 (review 2-23: Aussie Pacific, Legend Life).
 * FashionBiz (`skusGoneFrom`) and AS Colour (the variant backfill) do their own.
 */

/** Our SKUs per supplier style code (upper case), from products the importer tagged. */
export async function loadOurSkusByStyle(pg: any, source: string): Promise<Map<string, string[]>> {
  const rows: Array<{ style: string | null; sku: string | null }> = await pg
    .select(pg.raw(`p.metadata->'${source}'->>'style_code' as style`), "v.sku")
    .from("product as p")
    .join("product_variant as v", "v.product_id", "p.id")
    .whereNull("p.deleted_at")
    .whereNull("v.deleted_at")
    .whereNotNull("v.sku")
    .whereRaw("p.metadata->>'source' = ?", [source])
  const out = new Map<string, string[]>()
  for (const r of rows) {
    if (!r.style || !r.sku) continue
    const key = r.style.toUpperCase()
    out.set(key, [...(out.get(key) ?? []), r.sku])
  }
  return out
}

/**
 * Pure: add a 0 for each of our SKUs of a style the supplier answered for that the
 * answer left out. A style the supplier didn't answer for (fetch failed, style gone)
 * is left alone: the catalogue sync deals with whole styles. `answeredStyles` should
 * hold only styles whose answer had at least one SKU, so an empty answer zeroes nothing.
 */
export function withDroppedSkusZeroed(
  stockBySku: ReadonlyMap<string, number>,
  ourSkusByStyle: ReadonlyMap<string, string[]>,
  answeredStyles: ReadonlySet<string>
): { stockBySku: Map<string, number>; zeroed: string[] } {
  const out = new Map(stockBySku)
  const zeroed: string[] = []
  for (const style of answeredStyles) {
    for (const sku of ourSkusByStyle.get(style.toUpperCase()) ?? []) {
      if (out.has(sku)) continue
      out.set(sku, 0)
      zeroed.push(sku)
    }
  }
  return { stockBySku: out, zeroed }
}
