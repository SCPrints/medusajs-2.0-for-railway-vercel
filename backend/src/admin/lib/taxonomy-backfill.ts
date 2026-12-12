import { adminUrl } from "./sdk"

export type BackfillTotals = { type_filled: number; tag_filled: number; categories_updated: number; failures: number }

/** The route takes at most 500 ids a call: send them all, 500 at a time (a 1,200-row import skipped 700). */
export async function runTaxonomyBackfill(ids: string[]): Promise<BackfillTotals> {
  const sum: BackfillTotals = { type_filled: 0, tag_filled: 0, categories_updated: 0, failures: 0 }
  for (let i = 0; i < ids.length; i += 500) {
    const r = await fetch(adminUrl("/admin/taxonomy-audit/backfill"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product_ids: ids.slice(i, i + 500) }),
    })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const body = (await r.json()) as Partial<BackfillTotals>
    for (const k of Object.keys(sum) as (keyof BackfillTotals)[]) sum[k] += Number(body[k] ?? 0)
  }
  return sum
}
