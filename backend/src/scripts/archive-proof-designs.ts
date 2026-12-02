import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { archiveProofDesign } from "../lib/side-layouts-archive"

/**
 * One-off: move large revised-proof designs already stored inline on orders
 * into R2 (`design_url`), the same way the revised-proof route now saves new
 * ones. Order #150's 1.36 MB of proof designs stalled the backend whenever its
 * job window opened (2 Dec 2026). Idempotent: small designs stay inline.
 *
 *   cd /app/.medusa/server && DRY_RUN=1 npx medusa exec src/scripts/archive-proof-designs.js
 */
export default async function archiveProofDesigns({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any
  const orders = container.resolve(Modules.ORDER) as any
  const dryRun = process.env.DRY_RUN === "1"

  const { rows } = await pg.raw(
    `select id, display_id from "order"
      where deleted_at is null and length(metadata->>'revised_proofs') > 32768`
  )
  logger.info(`archive-proof-designs: ${rows.length} order(s) with large proof data${dryRun ? " (dry run)" : ""}`)

  for (const { id, display_id } of rows) {
    const order = await orders.retrieveOrder(id)
    const proofs: Array<Record<string, any>> = order.metadata?.revised_proofs ?? []
    let moved = 0
    const next = []
    for (const proof of proofs) {
      if (!proof?.design || dryRun) {
        next.push(proof)
        continue
      }
      const stored = await archiveProofDesign(container, proof.design, id)
      if ("design_url" in stored) {
        const { design: _drop, ...rest } = proof
        next.push({ ...rest, design_url: stored.design_url })
        moved++
      } else next.push(proof)
    }
    const before = JSON.stringify(proofs).length
    if (!dryRun && moved > 0) {
      // Medusa 2.22 merges metadata, so this replaces only revised_proofs.
      await orders.updateOrders(id, { metadata: { revised_proofs: next } })
    }
    logger.info(
      `#${display_id}: ${proofs.length} proof(s), ${(before / 1024).toFixed(0)} KB` +
        (dryRun ? "" : ` → ${(JSON.stringify(next).length / 1024).toFixed(0)} KB, ${moved} moved to storage`)
    )
  }
}
