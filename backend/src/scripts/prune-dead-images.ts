/**
 * Drop confirmed-dead photos from products the image audit flagged (suppliers
 * with no repair source). Same step the weekly repair-supplier-images job runs.
 *
 *   cd /app/.medusa/server && DRY_RUN=1 npx medusa exec src/scripts/prune-dead-images.js
 *   cd /app/.medusa/server && npx medusa exec src/scripts/prune-dead-images.js
 */
import { ExecArgs } from "@medusajs/framework/types"
import { pruneDeadImages } from "../services/image-audit/prune"
import { revalidateStorefrontTags } from "../lib/storefront-revalidate"

export default async function pruneDeadImagesScript({ container }: ExecArgs) {
  const logger = container.resolve("logger")
  const dryRun = process.env.DRY_RUN === "1" || process.env.DRY_RUN === "true"
  const r = await pruneDeadImages(container, { dryRun, logger })
  logger.info(
    `[prune-dead-images] checked ${r.checked}, ${dryRun ? "would prune" : "pruned"} ${r.pruned}; every photo dead (left for staff): ${r.allDead.join(", ") || "none"}`
  )
  if (!dryRun && r.pruned) await revalidateStorefrontTags(["products"], logger)
}
