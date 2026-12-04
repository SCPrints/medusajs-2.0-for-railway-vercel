import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { writeProductImages } from "../../lib/safe-product-images"

/**
 * Drops confirmed-dead (404/410) photos from products the weekly audit
 * flagged, for suppliers with no repair source of their own (DNC, Ramo,
 * spreadsheet imports…). AS Colour and Gildan have their own repairs.
 *
 * Passing an empty wanted list makes the safe writer check every current
 * photo: confirmed-dead ones go, everything else stays, the main picture moves
 * to a live photo, and a gallery is never emptied (an all-dead product is left
 * for staff).
 */
export async function pruneDeadImages(
  container: MedusaContainer,
  opts: { dryRun?: boolean; skipSources?: string[]; logger: { info: (m: string) => void; warn: (m: string) => void } }
): Promise<{ checked: number; pruned: number; allDead: string[] }> {
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any
  const skip = opts.skipSources ?? ["ascolour", "gildan"]
  const rows: Array<{ id: string; handle: string }> = await pg("product")
    .select("id", "handle")
    .whereNull("deleted_at")
    .whereRaw("metadata->'image_audit'->>'status' = 'broken'")
    .whereRaw("coalesce(metadata->>'source', '') <> all(?)", [skip])

  let pruned = 0
  const allDead: string[] = []
  for (const r of rows) {
    try {
      const res = await writeProductImages(container, r.id, [], {
        allowRepairRemovals: true,
        dryRun: opts.dryRun,
        logger: opts.logger,
      })
      if (res.abortReason) allDead.push(r.handle)
      else if (res.removed.length) {
        pruned++
        opts.logger.info(`prune-dead-images ${r.handle}: ${opts.dryRun ? "would drop" : "dropped"} ${res.removed.length} dead photo(s)`)
      }
    } catch (err: any) {
      opts.logger.warn(`prune-dead-images ${r.handle}: ${err?.message ?? err}`)
    }
  }
  return { checked: rows.length, pruned, allDead }
}
