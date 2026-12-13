import { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import {
  createInventoryLevelsWorkflow,
  createProductOptionsWorkflow,
  createProductVariantsWorkflow,
  setProductProductOptionsWorkflow,
} from "@medusajs/medusa/core-flows"

import { ASCOLOUR_MODULE } from "../modules/ascolour"
import { writeInventoryLevels } from "../lib/inventory-level-writes"
import AsColourService from "../modules/ascolour/service"
import { buildPriceLadder, type PriceLadder } from "../modules/ascolour/pricing"
import {
  AsColourProduct,
  AsColourVariant,
} from "../modules/ascolour/types"
import {
  ladderToTierMinor,
  tierMinorToPriceSetRows,
  tierMinorToBulkPricingMetadata,
} from "../utils/bulk-tier-prices"

/**
 * Backfill missing colour/size variants on existing AS Colour products.
 *
 * The original importer (`import-as-colour-from-api.ts`) is create-only by
 * product handle — if the Staple Tee already exists in our DB and AS Colour
 * has added 46 new colours since the last import, re-running the importer
 * skips the product entirely and the new colours never land.
 *
 * This script walks each existing AS Colour product, fetches the live
 * variant list from the API, computes which SKUs are missing, and creates
 * just those — leaving existing variant IDs untouched so cart lines, order
 * history, bundles, and lookbook entries that reference them keep working.
 *
 * Env vars (all optional):
 *   BACKFILL_DRY_RUN=1       — log what would change, don't write
 *   BACKFILL_HANDLES=h1,h2   — only process these handles (for testing)
 *   BACKFILL_LIMIT=N         — stop after N products
 *
 * Run locally:
 *   pnpm --filter backend medusa exec backfill-ascolour-variants
 * Run on Fly:
 *   fly ssh console --app sc-prints-backend
 *   cd /app/.medusa/server && npx medusa exec src/scripts/backfill-ascolour-variants.js
 */

const PRICE_CURRENCY_CODE = "aud"
const AS_COLOUR_LOCATION_NAME = "AS Colour Warehouse"
const PRODUCT_PAGE = 50

type ExistingProduct = {
  id: string
  handle: string
  metadata: { ascolour?: { styleCode?: string } } | null
  options: Array<{ id: string; title: string; values: Array<{ value: string }> }>
  variants: Array<{ id: string; sku: string | null }>
}

/**
 * Sizes AS Colour lists that we don't have yet, split by whether they're on the price list.
 * Only priced ones are added: an unpriced one was added at $0 with stock and could be bought
 * free (review 2-16). It lands on a later run, once AS Colour prices it.
 */
export function newSizesToAdd<V extends { sku?: string | null }>(
  apiVariants: V[],
  dbSkus: ReadonlySet<string>,
  costBySku: ReadonlyMap<string, number>
): { add: V[]; unpriced: V[] } {
  const fresh = apiVariants.filter((v) => v.sku && !dbSkus.has(v.sku))
  return {
    add: fresh.filter((v) => (costBySku.get(v.sku!) ?? 0) > 0),
    unpriced: fresh.filter((v) => !((costBySku.get(v.sku!) ?? 0) > 0)),
  }
}

export default async function backfillAsColourVariants({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any
  const ascolour = container.resolve(ASCOLOUR_MODULE) as AsColourService
  const stockLocationService = container.resolve(Modules.STOCK_LOCATION) as any

  const dryRun =
    process.env.BACKFILL_DRY_RUN === "1" || process.env.BACKFILL_DRY_RUN === "true"
  const handlesFilter = (process.env.BACKFILL_HANDLES ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean)
  const limit = process.env.BACKFILL_LIMIT
    ? Math.max(0, Number.parseInt(process.env.BACKFILL_LIMIT, 10) || 0)
    : undefined

  logger.info(`Mode: ${dryRun ? "DRY RUN (no DB writes)" : "APPLY"}`)
  if (handlesFilter.length) {
    logger.info(`Restricted to handles: ${handlesFilter.join(", ")}`)
  }
  if (limit) {
    logger.info(`Limit: ${limit} products`)
  }

  // 1. Resolve AS Colour warehouse stock location (needed for inventory seed)
  const existingLocations = await stockLocationService.listStockLocations({
    name: AS_COLOUR_LOCATION_NAME,
  })
  const asColourLocationId: string | null = existingLocations[0]?.id ?? null
  if (!asColourLocationId) {
    logger.warn(
      `${AS_COLOUR_LOCATION_NAME} not found — new variants will be created without inventory levels. Re-run the importer once to bootstrap the location.`
    )
  }

  // 2. List existing AS Colour products in our DB. Filter by handle prefix —
  // the importer's `handleForStyle` always yields "as-colour-..." so this is
  // a reliable scope.
  // A page at a time: one query for every AS Colour product with all its sizes held the
  // shop's server process (same pattern as the Nov 2026 freezes; review 2-25).
  const existingProducts: ExistingProduct[] = []
  for (let skip = 0; ; skip += PRODUCT_PAGE) {
    const { data: page } = await query.graph({
      entity: "product",
      fields: [
        "id",
        "handle",
        "metadata",
        "options.id",
        "options.title",
        "options.values.value",
        "variants.id",
        "variants.sku",
      ],
      filters: { handle: { $like: "as-colour-%" } },
      pagination: { skip, take: PRODUCT_PAGE, order: { id: "ASC" } },
    })
    existingProducts.push(...((page ?? []) as ExistingProduct[]))
    if ((page ?? []).length < PRODUCT_PAGE) break
  }
  logger.info(`Found ${existingProducts.length} AS Colour products in DB.`)

  // 3. Fetch the live AS Colour catalogue + pricelist
  logger.info("Fetching AS Colour catalogue + pricelist...")
  const apiProducts = await ascolour.fetchAllProducts()
  const priceList = await ascolour.fetchAllPriceList()
  const costBySku = new Map<string, number>()
  for (const entry of priceList) {
    const price = Number(entry.price)
    // A $0 row would price the garment as freight only ($0.15 each at 100+).
    if (!entry.sku || !Number.isFinite(price) || price <= 0) continue
    const prev = costBySku.get(entry.sku)
    if (prev === undefined || price > prev) {
      costBySku.set(entry.sku, price)
    }
  }
  logger.info(
    `Got ${apiProducts.length} products + ${costBySku.size} pricelist entries from API.`
  )

  // Index API products by styleCode so we can pair them with DB products via
  // metadata.ascolour.styleCode.
  const apiByStyleCode = new Map<string, AsColourProduct>()
  for (const p of apiProducts) {
    if (p?.styleCode) apiByStyleCode.set(String(p.styleCode), p)
  }

  // 4. Walk each DB product, diff against API, create missing variants
  let processed = 0
  let totalMissing = 0
  let totalCreated = 0
  const createdSkus: string[] = []
  const goneByProduct = new Map<string, string[]>()
  // Same quantity shapes the daily stock sync reads (flat, per-warehouse, legacy).
  const itemQty = (it: any): number =>
    typeof it.quantity === "number"
      ? it.quantity
      : it.warehouses?.length
        ? it.warehouses.reduce((a: number, w: any) => a + (w.available ?? 0), 0)
        : (it.available ?? 0)
  let productsWithChanges = 0
  let productsSkipped = 0

  for (const dbProduct of existingProducts) {
    if (limit && processed >= limit) break
    if (handlesFilter.length && !handlesFilter.includes(dbProduct.handle)) continue

    processed++

    const styleCode = dbProduct.metadata?.ascolour?.styleCode
    if (!styleCode) {
      logger.warn(
        `[${dbProduct.handle}] no metadata.ascolour.styleCode — can't pair with API. Skipping.`
      )
      productsSkipped++
      continue
    }

    const apiProduct = apiByStyleCode.get(String(styleCode))
    if (!apiProduct) {
      logger.warn(
        `[${dbProduct.handle}] styleCode ${styleCode} not in API response. Skipping (may have been discontinued).`
      )
      productsSkipped++
      continue
    }

    // Walk EVERY page of /catalog/products/{styleCode}/variants. The endpoint
    // paginates with a default page size of 250 — a single request silently
    // truncates products with more variants (Staple Tee 5001 has 570+ across
    // 76 colours). The catalog endpoint also returns truncated inline arrays,
    // so don't trust those either.
    let apiVariants: AsColourVariant[]
    try {
      apiVariants = await ascolour.fetchAllProductVariants(String(styleCode))
    } catch (err: any) {
      logger.warn(
        `[${dbProduct.handle}] failed to fetch variants for styleCode ${styleCode}: ${err?.message ?? err}`
      )
      productsSkipped++
      continue
    }

    const dbSkus = new Set(
      (dbProduct.variants ?? [])
        .map((v) => v.sku)
        .filter((sku): sku is string => typeof sku === "string" && sku.length > 0)
    )
    const { add: missingVariants, unpriced } = newSizesToAdd(apiVariants, dbSkus, costBySku)
    if (unpriced.length) {
      logger.info(`[${dbProduct.handle}] ${unpriced.length} new size(s) not on AS Colour's price list yet — left out`)
    }

    // Sizes AS Colour no longer lists: settled against its stock feed at the end of the run.
    // Most of a style missing means a bad response, not a dropped colour.
    const apiSkus = new Set(apiVariants.map((v) => v.sku).filter(Boolean))
    const gone = [...dbSkus].filter((sku) => !apiSkus.has(sku))
    if (gone.length && gone.length <= dbSkus.size / 2) goneByProduct.set(dbProduct.handle, gone)

    // One-line diagnostic per product so the run output shows which products
    // are in-sync vs which need backfill — without this you can't tell apart
    // "nothing to do" from "comparison broken".
    logger.info(
      `[${dbProduct.handle}] db=${dbSkus.size} api=${apiVariants.length} missing=${missingVariants.length}`
    )

    if (!missingVariants.length) {
      continue
    }

    totalMissing += missingVariants.length
    productsWithChanges++

    // Detect colour/size option ids on the DB product
    let colourOption = dbProduct.options.find((o) =>
      /colou?r/i.test(o.title ?? "")
    )
    let sizeOption = dbProduct.options.find((o) =>
      /size/i.test(o.title ?? "")
    )

    // Imported before AS Colour listed any sizes, the product got only a placeholder
    // "Default" option, and every variant create failed against it. Swap it for
    // Colour + Size, built the way the importer builds them.
    if (!colourOption && !sizeOption && !(dbProduct.variants ?? []).length) {
      const colours = [...new Set(missingVariants.map((v) => v.colour).filter(Boolean))] as string[]
      const sizes = [...new Set(missingVariants.map((v) => v.sizeCode).filter(Boolean))] as string[]
      const wanted: { title: string; values: string[] }[] = []
      if (colours.length) wanted.push({ title: "Colour", values: colours })
      if (sizes.length > 1 || (sizes.length === 1 && sizes[0] !== "OS")) wanted.push({ title: "Size", values: sizes })
      if (wanted.length) {
        logger.info(
          `[${dbProduct.handle}] replacing placeholder option(s) ${dbProduct.options.map((o) => o.title).join(", ") || "(none)"} with ${wanted.map((o) => o.title).join(" + ")}`
        )
        let ids: Record<string, string> = {}
        if (!dryRun) {
          const { result: created } = await createProductOptionsWorkflow(container).run({
            input: { product_options: wanted.map((o) => ({ ...o, is_exclusive: true })) },
          })
          ids = Object.fromEntries(created.map((o: any) => [o.title, o.id]))
          await setProductProductOptionsWorkflow(container).run({
            input: {
              product_id: dbProduct.id,
              add: Object.values(ids),
              remove: dbProduct.options.map((o) => o.id),
            },
          })
        }
        const asOption = (o: { title: string; values: string[] }) => ({
          id: ids[o.title] ?? "(dry-run)",
          title: o.title,
          values: o.values.map((value) => ({ value })),
        })
        const c = wanted.find((o) => o.title === "Colour")
        const z = wanted.find((o) => o.title === "Size")
        colourOption = c ? asOption(c) : undefined
        sizeOption = z ? asOption(z) : undefined
      }
    }

    // Compute new option values (colours, sizes) we need to add to product
    // options before variant creation. Medusa rejects variants that reference
    // option values not yet on the parent product.
    const newColours = new Set<string>()
    const newSizes = new Set<string>()
    const existingColours = new Set(
      (colourOption?.values ?? []).map((v) => v.value)
    )
    const existingSizes = new Set(
      (sizeOption?.values ?? []).map((v) => v.value)
    )
    for (const v of missingVariants) {
      if (v.colour && colourOption && !existingColours.has(v.colour)) {
        newColours.add(v.colour)
      }
      if (v.sizeCode && sizeOption && !existingSizes.has(v.sizeCode)) {
        newSizes.add(v.sizeCode)
      }
    }

    if (newColours.size && colourOption) {
      logger.info(
        `[${dbProduct.handle}] adding ${newColours.size} new colour values: ${Array.from(newColours).join(", ")}`
      )
      if (!dryRun) {
        // Medusa 2.17+ links option values per product: updating the option's
        // own values (updateProductOptionsWorkflow) no longer reaches the
        // product. This creates the new values and links them to it.
        await setProductProductOptionsWorkflow(container).run({
          input: {
            product_id: dbProduct.id,
            update: [
              {
                product_option_id: colourOption.id,
                add: Array.from(newColours).map((value) => ({ value })),
              },
            ],
          },
        })
      }
    }
    if (newSizes.size && sizeOption) {
      logger.info(
        `[${dbProduct.handle}] adding ${newSizes.size} new size values: ${Array.from(newSizes).join(", ")}`
      )
      if (!dryRun) {
        await setProductProductOptionsWorkflow(container).run({
          input: {
            product_id: dbProduct.id,
            update: [
              {
                product_option_id: sizeOption.id,
                add: Array.from(newSizes).map((value) => ({ value })),
              },
            ],
          },
        })
      }
    }

    // Build variant create payloads — same shape as the importer so price
    // ladders, bulk_pricing metadata, and the cost_price_ex_gst_minor field
    // are consistent with everything the importer created previously.
    const variantPayloads: any[] = []
    const skuToSeed: string[] = []
    for (const v of missingVariants) {
      if (!v.sku) continue
      const variantOptions: Record<string, string> = {}
      if (colourOption && v.colour) variantOptions[colourOption.title] = v.colour
      if (sizeOption && v.sizeCode) variantOptions[sizeOption.title] = v.sizeCode

      const cost = costBySku.get(v.sku)!
      const tierMinor = ladderToTierMinor(buildPriceLadder(cost))
      const prices = tierMinorToPriceSetRows(tierMinor, PRICE_CURRENCY_CODE)

      const titleParts = [v.colour, v.sizeCode].filter(Boolean)
      const variantTitle = titleParts.join(" / ") || v.name || v.sku

      variantPayloads.push({
        product_id: dbProduct.id,
        title: variantTitle,
        sku: v.sku,
        barcode: v.GTIN12 || undefined, // "" is not "no barcode": a second "" breaks the unique barcode index
        manage_inventory: true,
        allow_backorder: false,
        options: variantOptions,
        prices,
        metadata: {
          ascolour: {
            styleCode: apiProduct.styleCode,
            sku: v.sku,
            colour: v.colour,
            sizeCode: v.sizeCode,
          },
          bulk_pricing: tierMinorToBulkPricingMetadata(tierMinor, "ascolour-api-backfill"),
          cost_price_ex_gst_minor: Math.round(cost * 100),
          backfilled_at: new Date().toISOString(),
        },
      })
      skuToSeed.push(v.sku)
    }

    // One code another record already holds fails the product's whole batch, every night
    // (Dec 2026: one marle barcode blocked 24 new Staple Tee colours). Skip a size whose SKU is
    // live on another product (AS Colour moved it, e.g. to an outlet style) or whose stock record
    // survived a staff removal; drop a barcode another variant holds. Add the rest.
    if (variantPayloads.length) {
      const skus = variantPayloads.map((p) => p.sku)
      const barcodes = variantPayloads.map((p) => p.barcode).filter(Boolean)
      const taken = new Set<string>([
        ...(await pg("product_variant").whereIn("sku", skus).whereNull("deleted_at").pluck("sku")),
        ...(await pg("inventory_item").whereIn("sku", skus).whereNull("deleted_at").pluck("sku")),
      ])
      const takenBarcodes = new Set<string>(
        barcodes.length ? await pg("product_variant").whereIn("barcode", barcodes).whereNull("deleted_at").pluck("barcode") : []
      )
      if (taken.size || takenBarcodes.size) {
        logger.info(
          `[${dbProduct.handle}] skipping ${taken.size} size(s) whose code is already used (${[...taken].slice(0, 3).join(", ")}${taken.size > 3 ? ", …" : ""}); ${takenBarcodes.size} barcode(s) dropped`
        )
      }
      for (let i = variantPayloads.length - 1; i >= 0; i--) {
        if (taken.has(variantPayloads[i].sku)) {
          variantPayloads.splice(i, 1)
          skuToSeed.splice(i, 1)
        } else if (takenBarcodes.has(variantPayloads[i].barcode)) {
          delete variantPayloads[i].barcode
        }
      }
    }
    if (!variantPayloads.length) continue

    if (dryRun) {
      logger.info(
        `[${dbProduct.handle}] DRY RUN — would create ${variantPayloads.length} variants`
      )
      totalCreated += variantPayloads.length
      continue
    }

    try {
      await createProductVariantsWorkflow(container).run({
        input: { product_variants: variantPayloads },
      })
      totalCreated += variantPayloads.length
      createdSkus.push(...skuToSeed)
      logger.info(
        `[${dbProduct.handle}] created ${variantPayloads.length} variants`
      )
    } catch (err: any) {
      logger.warn(
        `[${dbProduct.handle}] variant creation failed: ${err?.message ?? err}`
      )
      continue
    }

    // Seed inventory at AS Colour warehouse for the SKUs we just created.
    if (!asColourLocationId || !skuToSeed.length) continue
    try {
      const { data: newInventoryItems } = await query.graph({
        entity: "inventory_item",
        fields: ["id", "sku"],
        filters: { sku: skuToSeed },
      })
      const itemsByLocationKey = new Set<string>()
      const { data: existingLevels } = await query.graph({
        entity: "inventory_level",
        fields: ["inventory_item_id", "location_id"],
        filters: {
          inventory_item_id: (newInventoryItems ?? []).map((i: any) => i.id),
        },
      })
      for (const lvl of existingLevels ?? []) {
        itemsByLocationKey.add(
          `${(lvl as any).inventory_item_id}:${(lvl as any).location_id}`
        )
      }

      const creates: {
        inventory_item_id: string
        location_id: string
        stocked_quantity: number
      }[] = []
      for (const item of newInventoryItems ?? []) {
        const inventoryItemId = (item as any).id
        const key = `${inventoryItemId}:${asColourLocationId}`
        if (itemsByLocationKey.has(key)) continue
        creates.push({
          inventory_item_id: inventoryItemId,
          location_id: asColourLocationId,
          stocked_quantity: 0,
        })
      }
      if (creates.length) {
        await createInventoryLevelsWorkflow(container).run({
          input: { inventory_levels: creates },
        })
        logger.info(
          `[${dbProduct.handle}] seeded ${creates.length} inventory levels (0 qty — filled from AS Colour's stock at the end of this run).`
        )
      }
    } catch (err: any) {
      logger.warn(
        `[${dbProduct.handle}] inventory seed failed: ${err?.message ?? err}. Variants exist; the hourly sync will fill stock once it picks them up.`
      )
    }
  }

  // The stock sync is a delta: it only reports a SKU when its stock changes. So a new size sat
  // at 0 while AS Colour had plenty, and a dropped colour kept its last figure and stayed
  // buyable (Dec 2026: Surf Cap Slate showed 91). Settle both from the full stock feed. A
  // dropped colour still in the feed is selling through and keeps its real stock.
  if (asColourLocationId && (createdSkus.length || goneByProduct.size)) {
    try {
      const feed = new Map<string, number>()
      for (const it of (await ascolour.fetchInventoryDelta(undefined)) as any[]) {
        if (it?.sku) feed.set(it.sku, (feed.get(it.sku) ?? 0) + itemQty(it))
      }
      // shortcut: an empty feed means the call failed quietly; settle nothing rather than zero everything.
      if (!feed.size) throw new Error("AS Colour stock feed came back empty")
      const write = (stockBySku: Map<string, number>, allowZeroing = false) =>
        dryRun
          ? Promise.resolve(null)
          : writeInventoryLevels(container as any, { stockBySku, locationId: asColourLocationId, logger, allowZeroing })
      for (const [handle, skus] of goneByProduct) {
        const dropped = skus.filter((sku) => !feed.has(sku))
        if (!dropped.length) continue
        // Zeroing on purpose: the drift guard refused 20+ dropped sizes as "a bad feed" and
        // they stayed buyable (review 2-22). goneByProduct already skips a style mostly missing.
        const res = await write(new Map(dropped.map((sku) => [sku, 0])), true)
        logger.info(
          `[${handle}] ${dropped.length} size(s) gone from AS Colour's list and stock feed → ${res?.aborted ? `NOT zeroed: ${res.reason}` : "0 stock"}${dryRun ? " (DRY RUN)" : ""}`
        )
      }
      if (createdSkus.length) {
        await write(new Map(createdSkus.filter((sku) => feed.has(sku)).map((sku) => [sku, feed.get(sku)!])))
        logger.info(`Stock filled for ${createdSkus.filter((sku) => feed.has(sku)).length} of ${createdSkus.length} new size(s).`)
      }
    } catch (err: any) {
      logger.warn(`Settling stock failed: ${err?.message ?? err}. The daily sync fills sizes once their stock changes.`)
    }
  }

  logger.info(
    `Done. Processed ${processed} products, ${productsWithChanges} had drift, ${productsSkipped} skipped. ${totalCreated}/${totalMissing} variants ${dryRun ? "would be created" : "created"}.`
  )
}
