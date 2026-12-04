/**
 * One-off: run every product title through `cleanProductTitle` (line breaks,
 * runs of spaces, "Cott on Sh irt" split words from the May 2026 DNC/Ramo
 * spreadsheet import). Titles only — handles (URLs) never change.
 * Writes through updateProductsWorkflow so search reindexes the titles.
 * Then run backfill-product-taxonomy so untyped products get their type.
 *
 * Usage (on Fly):
 *   cd /app/.medusa/server && DRY_RUN=1 npx medusa exec src/scripts/clean-product-titles.js
 *   # check the list, then run again without DRY_RUN.
 */
import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import { cleanProductTitle } from "../lib/product-title"

export default async function cleanProductTitles({ container }: ExecArgs) {
  const logger = container.resolve("logger")
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any
  const dryRun = process.env.DRY_RUN === "1" || process.env.DRY_RUN === "true"

  const rows: Array<{ id: string; handle: string; title: string }> = await pg
    .select("id", "handle", "title")
    .from("product")
    .whereNull("deleted_at")
  const changes = rows
    .map((r) => ({ ...r, cleaned: cleanProductTitle(r.title ?? "") }))
    .filter((r) => r.cleaned && r.cleaned !== r.title)

  for (const c of changes) logger.info(`[clean-titles] ${c.handle}: ${JSON.stringify(c.title)} -> ${JSON.stringify(c.cleaned)}`)
  logger.info(`[clean-titles] ${changes.length} of ${rows.length} titles to fix (dry_run=${dryRun})`)
  if (dryRun) return

  let failed = 0
  for (const c of changes) {
    try {
      await updateProductsWorkflow(container).run({ input: { products: [{ id: c.id, title: c.cleaned }] } })
    } catch (err: any) {
      failed++
      logger.warn(`[clean-titles] ${c.handle} failed: ${err?.message ?? err}`)
    }
  }
  logger.info(`[clean-titles] Done: ${changes.length - failed} fixed, ${failed} failed`)
}
