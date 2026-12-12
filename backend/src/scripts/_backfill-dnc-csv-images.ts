/**
 * Backfill colour-specific images for DNC products by hitting DNC's
 * predictable CDN URL pattern. DNC variant SKUs encode the image:
 *
 *   ProductCode 110110061 (Trad Chef Jacket S/S Black XXS)
 *     SKU minus last 2 chars = 1101100
 *     → https://www.dncworkwear.com.au/images/hires/1101100.jpg
 *
 *   ProductCode 110134961 (Trad Chef Jacket S/S White XXS)
 *     SKU minus last 2 chars = 1101349
 *     → https://www.dncworkwear.com.au/images/hires/1101349.jpg
 *
 * Last 2 chars = size code (61=XXS, 62=XS, ...); the remainder = style +
 * 3-digit colour code. Many variants per product share the same colour
 * code, so we deduplicate before probing.
 *
 * Strategy (same shape as _backfill-ramo-cdn-images.ts):
 *   1. Walk every dnc-* product with its variants (id, sku).
 *   2. Build candidate URL set per product: distinct codes derived from
 *      each variant's SKU.
 *   3. Add DNC's style photo (/images/ProductImages/<STYLE>.jpg) as a candidate too.
 *   4. Write through writeProductImages: only 200s are added, only confirmed-dead
 *      images are removed, the gallery is never emptied (CLAUDE.md image rules).
 *
 * Throttled ~10 req/sec, 8s per-URL timeout.
 *
 * Run locally:
 *   pnpm --filter backend exec medusa exec src/scripts/_backfill-dnc-csv-images.ts
 *   pnpm --filter backend exec medusa exec src/scripts/_backfill-dnc-csv-images.ts -- --apply
 *
 * Run on production:
 *   fly ssh console --app sc-prints-backend
 *   cd /app/.medusa/server && npx medusa exec src/scripts/_backfill-dnc-csv-images.js -- --apply
 *
 * Env:
 *   DNC_CDN_LIMIT=N    cap how many products to process (testing)
 *   DNC_CDN_APPLY=1    same as passing --apply
 *   ONLY_HANDLES=a,b   only these products (e.g. drafts being fixed before publishing)
 */

import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { writeProductImages } from "../lib/safe-product-images"

const CDN_BASE = "https://www.dncworkwear.com.au/images/hires/"
const FETCH_TIMEOUT_MS = 8000
const DELAY_MS = 100 // ~10 req/sec
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36"

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

const getApplyFlag = (args: string[] | undefined): boolean =>
  (args ?? []).includes("--apply") ||
  process.argv.includes("--apply") ||
  process.env.DNC_CDN_APPLY === "1" ||
  process.env.DNC_CDN_APPLY === "true"

/**
 * Strip the last 2 chars (size code) off the SKU. Returns null for SKUs
 * too short or with non-alphanumeric chars.
 *
 *   "110110061" → "1101100"
 *   "B00010004" → "B000100"
 *   "abc"        → null (no size suffix to drop confidently)
 */
const skuToImageCode = (sku: string): string | null => {
  const s = sku.trim()
  if (s.length < 4) return null
  if (!/^[A-Za-z0-9]+$/.test(s)) return null
  return s.slice(0, -2)
}

type DncProduct = {
  id: string
  handle: string
  thumbnail: string | null
  images: Array<{ url: string }>
  variants: Array<{ id: string; sku: string | null }>
}

export default async function backfillDncCdnImages({
  container,
  args,
}: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY) as any
  const onlyHandles = new Set((process.env.ONLY_HANDLES ?? "").split(",").map((h) => h.trim()).filter(Boolean))

  const apply = getApplyFlag(args)
  const limitEnv = Number.parseInt(process.env.DNC_CDN_LIMIT ?? "", 10)
  const limit = Number.isFinite(limitEnv) && limitEnv > 0 ? limitEnv : Infinity

  logger.info(`DNC CDN image backfill — ${apply ? "APPLY" : "DRY RUN"}`)
  if (limit !== Infinity) logger.info(`Cap: DNC_CDN_LIMIT=${limit}`)

  const { data: all } = await query.graph({
    entity: "product",
    fields: ["id", "handle", "thumbnail", "images.url", "variants.id", "variants.sku"],
    filters: onlyHandles.size ? { handle: [...onlyHandles] } : { handle: { $like: "dnc-%" } },
    pagination: { take: 5000 },
  })
  const products = (all ?? []) as DncProduct[]
  logger.info(`Found ${products.length} dnc-* products.`)

  let processed = 0
  let noCodes = 0
  let removedTotal = 0
  let addedTotal = 0
  let missedTotal = 0
  let updatedProducts = 0

  for (const p of products) {
    if (processed >= limit) break
    processed++

    const codes = new Set<string>()
    for (const v of p.variants ?? []) {
      const code = skuToImageCode(v.sku ?? "")
      if (code) codes.add(code)
    }

    if (codes.size === 0) {
      noCodes++
      logger.warn(`  [${processed}] ${p.handle}: no derivable codes, skip`)
      continue
    }

    const candidates = [
      ...Array.from(codes).map((c) => `${CDN_BASE}${c}.jpg`),
      `https://www.dncworkwear.com.au/images/ProductImages/${p.handle.slice(4).toUpperCase()}.jpg`,
    ]
    try {
      const res = await writeProductImages(container, p.id, candidates, {
        allowRepairRemovals: true,
        dryRun: !apply,
        logger,
      })
      if (!res.abortReason) {
        addedTotal += res.added.length
        removedTotal += res.removed.length
      }
      missedTotal += res.rejected.length
      if (res.wrote) updatedProducts++
      logger.info(`  [${processed}] ${p.handle}: ${res.before} → ${res.after} image(s)${res.abortReason ? ` (${res.abortReason})` : ""}`)
    } catch (e: any) {
      logger.warn(`  [${processed}] ${p.handle}: update failed — ${e?.message ?? e}`)
    }
    await sleep(DELAY_MS)
  }

  logger.info("=== Summary ===")
  logger.info(`Processed:              ${processed}`)
  logger.info(`No derivable codes:     ${noCodes}`)
  logger.info(`Dead URLs removed:      ${removedTotal}`)
  logger.info(`URLs added:             ${addedTotal}`)
  logger.info(`URLs not live (skipped): ${missedTotal}`)
  logger.info(
    `Products updated:       ${updatedProducts}${apply ? "" : " (dry run — no writes)"}`
  )
}
