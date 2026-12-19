import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { ASCOLOUR_MODULE } from "../modules/ascolour"
import AsColourService from "../modules/ascolour/service"
import { writeInventoryLevels } from "../lib/inventory-level-writes"
import { withJobContext, getContextLogger } from "../lib/job-context-wrapper"
import { withSupplierLock } from "../lib/supplier-sync-lock"

const AS_COLOUR_LOCATION_NAME = "AS Colour Warehouse"
const CHECKPOINT_KEY = "ascolour:inventory:lastSync"

/**
 * Daily delta sync of AS Colour stock levels into the AS Colour Medusa stock location.
 * Uses /inventory/items?updatedAt:min=<lastSync> so payloads stay small.
 *
 * Falls back to a full sync the first time it runs (no checkpoint yet).
 * Runs under the `supplier-sync:ascolour` lock — shared with the admin
 * import route and the variant backfill cron.
 */
const handler = (container: MedusaContainer) =>
  withSupplierLock(container, "ascolour", () => syncAsColourInventory(container))

async function syncAsColourInventory(container: MedusaContainer) {
  const logger = getContextLogger(container)

  let ascolour: AsColourService
  try {
    ascolour = container.resolve(ASCOLOUR_MODULE) as AsColourService
  } catch {
    logger.warn("AS Colour module not registered — skipping inventory sync.")
    return
  }

  const stockLocationService = container.resolve(Modules.STOCK_LOCATION) as any
  const locations = await stockLocationService.listStockLocations({
    name: AS_COLOUR_LOCATION_NAME,
  })
  if (!locations.length) {
    logger.warn(
      `Stock location "${AS_COLOUR_LOCATION_NAME}" not found — run import-as-colour-from-api first.`
    )
    return
  }
  const locationId = locations[0].id

  const checkpoint = await readCheckpoint(container)
  const startedAt = new Date()
  logger.info(
    `AS Colour inventory sync starting (since ${checkpoint ?? "<no checkpoint, full sync>"})`
  )

  const items = await ascolour.fetchInventoryDelta(checkpoint)
  if (!items.length) {
    logger.info("No AS Colour inventory changes since last sync.")
    await writeCheckpoint(container, startedAt.toISOString())
    return
  }

  // The delta holds only the warehouse rows that changed, so summing it wrote one
  // warehouse's figure as a size's whole stock (100 + 50, the 50 sells out → 0;
  // review 2-24). The delta says WHICH sizes changed; their totals come from the
  // full feed. A first run (no checkpoint) already has the full feed.
  const changed = new Set((items as any[]).map((it) => it?.sku).filter(Boolean) as string[])
  if (!changed.size) {
    // Rows came back but none has a sku: AS Colour changed its reply. Saying
    // "no changes" here would quietly stop every stock update.
    logger.error(`AS Colour stock reply has ${items.length} rows and no "sku" on any of them — nothing written, checkpoint not advanced.`)
    return
  }
  const full = checkpoint ? await ascolour.fetchInventoryDelta(undefined) : items
  if (!full.length) {
    logger.warn("AS Colour full stock feed came back empty — nothing written, checkpoint not advanced.")
    return
  }
  const stockBySku = sumStockBySku(full as any[], changed)
  // A changed size with no row left in the full feed has no stock anywhere.
  for (const sku of changed) if (!stockBySku.has(sku)) stockBySku.set(sku, 0)

  const skus = Array.from(stockBySku.keys())
  if (!skus.length) {
    await writeCheckpoint(container, startedAt.toISOString())
    return
  }

  // Change-only, chunked, sanity-guarded. On abort NOTHING is written and the
  // checkpoint stays put, so the next run re-fetches the same delta.
  const result = await writeInventoryLevels(container, { stockBySku, locationId, logger })
  if (result.aborted) {
    logger.warn(
      `AS Colour inventory sync ABORTED (checkpoint not advanced): ${result.reason}`
    )
    return
  }

  await writeCheckpoint(container, startedAt.toISOString())
  logger.info(
    `AS Colour inventory sync done — items processed: ${items.length}, levels created: ${result.created}, updated: ${result.updated}, unchanged: ${result.unchanged}.`
  )
}

/**
 * Pure: total stock per SKU across every warehouse row, for the SKUs in `only`.
 * AS Colour's /inventory/items is one row per (sku, warehouse) with the qty in
 * `quantity`; the nested `warehouses` / `available` shapes are older forms.
 */
export function sumStockBySku(rows: any[], only?: ReadonlySet<string>): Map<string, number> {
  const out = new Map<string, number>()
  for (const item of rows) {
    if (!item?.sku || (only && !only.has(item.sku))) continue
    const qty =
      typeof item.quantity === "number"
        ? item.quantity
        : item.warehouses?.length
          ? item.warehouses.reduce((a: number, w: any) => a + (w.available ?? 0), 0)
          : (item.available ?? 0)
    out.set(item.sku, (out.get(item.sku) ?? 0) + qty)
  }
  return out
}

async function readCheckpoint(container: MedusaContainer): Promise<string | undefined> {
  // Cache module store; key = ascolour:inventory:lastSync. Best-effort — if absent, return undefined.
  try {
    const cache = container.resolve(Modules.CACHE) as any
    const v = await cache.get(CHECKPOINT_KEY)
    return typeof v === "string" ? v : undefined
  } catch {
    return undefined
  }
}

async function writeCheckpoint(container: MedusaContainer, value: string) {
  try {
    const cache = container.resolve(Modules.CACHE) as any
    // Explicit TTL (review 2-4): a checkpoint that outlives a broken run would
    // skip rows forever; 48 h means a missed run self-heals into a full sync.
    await cache.set(CHECKPOINT_KEY, value, 48 * 3600)
  } catch {
    // Cache module not available — sync will fall back to full each run.
  }
}

export default withJobContext(handler)

export const config = {
  name: "sync-ascolour-inventory",
  schedule: "0 3 * * *", // daily at 03:00 UTC (13:00 AEST), ahead of FashionBiz + AP sweeps
}
