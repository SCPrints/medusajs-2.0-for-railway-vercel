/**
 * Apply a supplier review list that Sean approved.
 *   - `draft`: product handles → set to draft (never deleted), stamped metadata.supplier_sync.
 *   - `colours`: { handle, colour } → that colour's variants are soft-deleted (past orders keep
 *     their snapshot) and the colour's swatch comes off the product. A product is never emptied.
 *   - `publish_ids`: draft product ids → published; any with no sales channel get the store's default.
 *   - `skus`: single sizes → soft-deleted; an option value (size or colour) none of the product's
 *     remaining variants uses comes off too. A product is never emptied.
 * Images are not touched (CLAUDE.md image rules).
 *
 * Input: REVIEW_FILE=/path/to.json  {"draft": [...], "colours": [{"handle", "colour"}], "publish_ids": [...], "skus": [...]}
 * Dry run by default; APPLY=1 writes. Ends by re-sending product.updated and staying until Meilisearch matches, because
 * `medusa exec` exits before workflow events reach Meilisearch, then purges the storefront cache.
 *
 * Fly: cd /app/.medusa/server && REVIEW_FILE=/tmp/x.json APPLY=1 npx medusa exec src/scripts/apply-supplier-review.js
 */
import fs from "node:fs"
import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  deleteProductVariantsWorkflow,
  setProductProductOptionsWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import { activeSearchIndexName } from "../lib/search-index"

type Input = { draft?: string[]; colours?: Array<{ handle: string; colour: string }>; publish_ids?: string[]; skus?: string[] }
const COLOUR = /colou?r/i
const REASON = "manual take-down: supplier clearance / discontinued (review 12 Dec 2026)"

export default async function applySupplierReview({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const apply = process.env.APPLY === "1"
  const input: Input = JSON.parse(fs.readFileSync(process.env.REVIEW_FILE ?? "", "utf8"))
  const now = new Date().toISOString()
  const changed = new Map<string, string>() // id → handle
  const inSearch = new Map<string, boolean>() // id → should the product be in the search index

  // 0. Approved drafts → published
  if (input.publish_ids?.length) {
    const { data: [store] } = await query.graph({ entity: "store", fields: ["default_sales_channel_id"] })
    const wanted = new Set(input.publish_ids)
    const { data: found } = await query.graph({
      entity: "product",
      fields: ["id", "handle", "status", "sales_channels.id"],
      filters: { id: input.publish_ids } as any,
    })
    const listed = found.filter((p: any) => wanted.has(p.id))
    const drafts = listed.filter((p: any) => p.status === "draft")
    const noChannel = drafts.filter((p: any) => !p.sales_channels?.length)
    logger.info(`[review] publish: ${input.publish_ids.length} ids → ${drafts.length} still draft, ${noChannel.length} get the shop channel${apply ? "" : " (DRY RUN)"}`)
    if (apply) {
      if (!store?.default_sales_channel_id && noChannel.length) throw new Error("store has no default sales channel")
      for (let i = 0; i < drafts.length; i += 50) {
        await updateProductsWorkflow(container).run({
          input: {
            products: drafts.slice(i, i + 50).map((p: any) => ({
              id: p.id,
              status: "published" as any,
              ...(p.sales_channels?.length ? {} : { sales_channels: [{ id: store.default_sales_channel_id }] }),
            })),
          },
        })
      }
      // Already-published ones too, so a re-run re-sends their search update.
      for (const p of listed) { changed.set(p.id, p.handle); inSearch.set(p.id, true) }
    }
  }

  // 1. Whole products → draft. Empty lists skip the lookup: an empty filter must never mean "all products".
  const { data: toDraft } = input.draft?.length
    ? await query.graph({ entity: "product", fields: ["id", "handle", "title", "status", "metadata"], filters: { handle: input.draft } })
    : { data: [] as any[] }
  const live = toDraft.filter((p: any) => input.draft!.includes(p.handle) && p.status === "published")
  logger.info(`[review] ${input.draft?.length ?? 0} handles → ${live.length} published to draft${apply ? "" : " (DRY RUN)"}`)
  for (const p of live) logger.info(`  draft ${p.handle}  ${p.title}`)
  if (apply && live.length) {
    await updateProductsWorkflow(container).run({
      input: {
        products: live.map((p: any) => ({
          id: p.id,
          status: "draft" as any,
          metadata: { ...(p.metadata ?? {}), supplier_sync: { hidden_at: now, reason: REASON } },
        })),
      },
    })
    for (const p of live) { changed.set(p.id, p.handle); inSearch.set(p.id, false) }
  }

  // 2. Colours off products
  const byHandle = new Map<string, Set<string>>()
  for (const c of input.colours ?? []) {
    if (!byHandle.has(c.handle)) byHandle.set(c.handle, new Set())
    byHandle.get(c.handle)!.add(c.colour.trim().toLowerCase())
  }
  const { data: products } = byHandle.size
    ? await query.graph({
        entity: "product",
        fields: ["id", "handle", "options.id", "options.title", "options.values.id", "options.values.value",
          "variants.id", "variants.options.value", "variants.options.option.title"],
        filters: { handle: [...byHandle.keys()] },
      })
    : { data: [] as any[] }
  let colours = 0, variants = 0
  for (const p of products as any[]) {
    const drop = byHandle.get(p.handle)
    if (!drop) continue
    const colourOf = (v: any) => (v.options ?? []).find((o: any) => COLOUR.test(o.option?.title ?? ""))?.value?.trim().toLowerCase()
    const gone = p.variants.filter((v: any) => drop.has(colourOf(v)))
    const found = new Set(gone.map(colourOf))
    if (!gone.length) { logger.warn(`  ${p.handle}: none of [${[...drop]}] found, skipped`); continue }
    if (gone.length >= p.variants.length) { logger.warn(`  ${p.handle}: would remove every variant, skipped`); continue }
    const option = p.options.find((o: any) => COLOUR.test(o.title ?? ""))
    const valueIds = (option?.values ?? []).filter((v: any) => found.has((v.value ?? "").trim().toLowerCase())).map((v: any) => v.id)
    logger.info(`  ${p.handle}: remove ${[...found].join(", ")} → ${gone.length} variants, ${p.variants.length - gone.length} stay`)
    colours += found.size; variants += gone.length
    if (!apply) continue
    try {
      await deleteProductVariantsWorkflow(container).run({ input: { ids: gone.map((v: any) => v.id) } })
      if (option && valueIds.length) {
        await setProductProductOptionsWorkflow(container).run({
          input: { product_id: p.id, update: [{ product_option_id: option.id, remove: valueIds }] },
        })
      }
      changed.set(p.id, p.handle); inSearch.set(p.id, true)
    } catch (e: any) {
      logger.warn(`    failed for ${p.handle}: ${e?.message ?? e}`)
    }
  }
  logger.info(`[review] colours: ${colours} on ${products.length} products, ${variants} variants${apply ? "" : " (DRY RUN)"}`)

  // 2b. Single sizes off products, by SKU
  if (input.skus?.length) {
    const want = new Set(input.skus)
    const { data: hits } = await query.graph({ entity: "product_variant", fields: ["product_id"], filters: { sku: input.skus } })
    const productIds = [...new Set(hits.map((v: any) => v.product_id).filter(Boolean))]
    const { data: owners } = productIds.length
      ? await query.graph({
          entity: "product",
          fields: ["id", "handle", "options.id", "options.values.id", "variants.id", "variants.sku", "variants.options.id"],
          filters: { id: productIds },
        })
      : { data: [] as any[] }
    let sizes = 0
    for (const p of owners as any[]) {
      const gone = p.variants.filter((v: any) => want.has(v.sku))
      if (!gone.length) continue
      if (gone.length >= p.variants.length) { logger.warn(`  ${p.handle}: would remove every variant, skipped`); continue }
      const kept = new Set(p.variants.filter((v: any) => !want.has(v.sku)).flatMap((v: any) => (v.options ?? []).map((o: any) => o.id)))
      const freed = new Set(gone.flatMap((v: any) => (v.options ?? []).map((o: any) => o.id)).filter((id: string) => !kept.has(id)))
      const update = p.options
        .map((o: any) => ({ product_option_id: o.id, remove: (o.values ?? []).map((v: any) => v.id).filter((id: string) => freed.has(id)) }))
        .filter((u: any) => u.remove.length)
      sizes += gone.length
      if (!apply) continue
      try {
        await deleteProductVariantsWorkflow(container).run({ input: { ids: gone.map((v: any) => v.id) } })
        if (update.length) await setProductProductOptionsWorkflow(container).run({ input: { product_id: p.id, update } })
        changed.set(p.id, p.handle); inSearch.set(p.id, true)
      } catch (e: any) {
        logger.warn(`    failed for ${p.handle}: ${e?.message ?? e}`)
      }
    }
    logger.info(`[review] sizes: ${sizes} of ${input.skus.length} SKUs on ${owners.length} products${apply ? "" : " (DRY RUN)"}`)
  }
  if (!apply || !changed.size) return

  // 3. Search only hears while this process runs (~0.6 s a product), so stay until Meilisearch matches, max 15 min.
  const ids = [...changed.keys()]
  await container.resolve(Modules.EVENT_BUS).emit(ids.map((id) => ({ name: "product.updated", data: { id } })))
  const index = await activeSearchIndexName(container, "products")
  const headers = { Authorization: `Bearer ${process.env.MEILISEARCH_ADMIN_KEY}` }
  let pending = ids
  for (const until = Date.now() + 15 * 60_000; pending.length && Date.now() < until; ) {
    await new Promise((r) => setTimeout(r, 15_000))
    const still: string[] = []
    for (const id of pending) {
      const res = await fetch(`${process.env.MEILISEARCH_HOST}/indexes/${index}/documents/${id}`, { headers }).catch(() => null)
      if (!res || res.ok !== inSearch.get(id)) still.push(id)
    }
    pending = still
    logger.info(`[review] search: ${ids.length - pending.length} of ${ids.length} up to date`)
  }
  if (pending.length) logger.warn(`[review] search not caught up for ${pending.length}: re-run this file to re-send them`)
  const url = (process.env.STOREFRONT_URL ?? "https://www.scprints.com.au").replace(/\/$/, "")
  const tags = ["products", ...[...changed.values()].map((h) => `product-${h}`)]
  for (let i = 0; i < tags.length; i += 50) {
    const res = await fetch(`${url}/api/revalidate-products`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.REVALIDATE_SECRET}` },
      body: JSON.stringify({ tags: tags.slice(i, i + 50) }),
    }).catch((e) => ({ status: `error ${e.message}` }))
    logger.info(`[review] cache purge ${i / 50 + 1} → ${res.status}`)
  }
  logger.info(`[review] done: ${changed.size} products changed`)
}
