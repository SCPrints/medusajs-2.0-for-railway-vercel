/**
 * Shop destination: what "Add to cart" does with a finished Studio design.
 * The Studio core builds the design (sides, renders, metadataBase); this file
 * turns it into cart lines, sends them, and swaps out the lines being edited.
 * Quote / POS / proof keep their own branches in templates/index.tsx for now.
 */
import { addScpLineItemsBatchSafe, addScpLineItemToCartSafe, deleteLineItem, getOrSetCartId } from "@lib/data/cart"

import { sanitizeCustomizerDesignForCart } from "../sanitize-cart-metadata"
import type { ScpPrintSizeId } from "../scp-dtf-print-pricing"
import type { CustomizerMetadata, GarmentSide } from "../types"

export type CartCell = {
  variant: { id: string }
  quantity: number
  /** Bulk-grid colour mockup for the front (older cells). */
  mockupDataUrl?: string | null
  /** Bulk-grid colour mockups per side; sides without one keep the base mockup. */
  mockupDataUrlsBySide?: Partial<Record<GarmentSide, string>>
  /** Screen settings for this line's shirt colour; replaces the design's. */
  sideScreenConfigs?: CustomizerMetadata["sideScreenConfigs"]
}

export type CartBatchItem = {
  variantId: string
  quantity: number
  printSizeId: ScpPrintSizeId
  metadata: Record<string, unknown>
}

/** One cart line per (variant × quantity) cell, carrying the full design. */
export function buildCartBatchItems(input: {
  cells: CartCell[]
  metadataBase: Omit<CustomizerMetadata, "variantId">
  /** data: URL → hosted R2 URL for every upload, so lines never carry raw images. */
  hostedByDataUrl: Record<string, string>
  printSizeId: ScpPrintSizeId
  /** `?design=<id>` the customer started from (saved-design conversion reporting). */
  designId?: string | null
  product: { handle?: string | null; title?: string | null }
}): CartBatchItem[] {
  return input.cells.map((cell) => {
    // Bulk-grid cells carry colour-specific mockups so the cart shows the
    // colour actually ordered, not the design-reference colour.
    const overrides =
      cell.mockupDataUrlsBySide ?? (cell.mockupDataUrl ? { front: cell.mockupDataUrl } : null)
    const artifacts =
      overrides && Object.keys(overrides).length > 0
        ? (input.metadataBase.artifacts ?? []).map((artifact) => {
            const override = overrides[artifact.side as GarmentSide]
            return override ? { ...artifact, mockupUrl: override } : artifact
          })
        : input.metadataBase.artifacts
    // Keep sideLayouts: ?reorder= replays them onto the canvas (emptying them
    // once broke re-order). The sanitizer already strips big data: images.
    const design: CustomizerMetadata = {
      ...input.metadataBase,
      ...(cell.sideScreenConfigs && { sideScreenConfigs: cell.sideScreenConfigs }),
      variantId: cell.variant.id,
      artifacts,
    }
    // Identity entries keep the per-cell mockup data URLs through the sanitizer.
    const keep: Record<string, string> = { ...input.hostedByDataUrl }
    for (const value of Object.values(overrides ?? {})) {
      if (typeof value === "string" && value) keep[value] = value
    }
    return {
      variantId: cell.variant.id,
      quantity: cell.quantity,
      printSizeId: input.printSizeId,
      metadata: {
        customizerDesign: sanitizeCustomizerDesignForCart(design, keep),
        // Saved-design attribution: `source_design_id` (current) + `designId` (legacy reports).
        ...(input.designId ? { source_design_id: input.designId, designId: input.designId } : {}),
        // Fallback display fields if the cart loses the variant → product join.
        product_handle: input.product.handle ?? undefined,
        product_title: input.product.title ?? undefined,
      },
    }
  })
}

/**
 * Add the lines: one line goes through the single-line endpoint (unchanged
 * path for normal adds); a bulk grid goes in ONE batch request so the backend
 * re-prices the cart once, not once per cell. Throws with the server message.
 */
export async function addCartBatch(items: CartBatchItem[], countryCode: string): Promise<void> {
  if (items.length === 0) return
  items = await offloadItemsLayouts(items, countryCode)
  if (items.length === 1) {
    const [only] = items
    const result = await addScpLineItemToCartSafe({ ...only, countryCode })
    if (!result.ok) throw new Error(result.error)
    return
  }
  const result = await addScpLineItemsBatchSafe({ countryCode, ...shareSideLayouts(items) })
  if (!result.ok) throw new Error(result.error)
}

/** Layouts over this go to the backend direct: Vercel takes 4.5 MB a request, the batch carries more than the layouts. */
export const DIRECT_LAYOUTS_CHARS = 1_000_000

const backendUrl = () => (process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ?? "").trim().replace(/\/+$/, "")
const keyHeader = (): Record<string, string> => {
  const key = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY?.trim()
  return key ? { "x-publishable-api-key": key } : {}
}

/**
 * A design whose layouts are too big to pass through Vercel: post them
 * straight to the backend, which stores them in R2 and hands back the light
 * copy the cart line carries (it prices the same). Small designs come back as is.
 */
export async function offloadBigLayouts<T extends { sideLayouts?: unknown }>(design: T, countryCode: string): Promise<T> {
  const layouts = design.sideLayouts
  if (!Array.isArray(layouts) || JSON.stringify(layouts).length <= DIRECT_LAYOUTS_CHARS) return design
  const cartId = await getOrSetCartId(countryCode)
  const res = await fetch(`${backendUrl()}/store/carts/${cartId}/design-layouts`, {
    method: "POST",
    headers: { "content-type": "application/json", ...keyHeader() },
    body: JSON.stringify({ side_layouts: layouts }),
  })
  const body = (await res.json().catch(() => ({}))) as { side_layouts?: unknown[]; side_layouts_archived_url?: string; message?: string }
  if (!res.ok || !Array.isArray(body.side_layouts) || !body.side_layouts_archived_url) {
    throw new Error(body.message || "Couldn't save this design. Please try again.")
  }
  return { ...design, sideLayouts: body.side_layouts, sideLayouts_archived_url: body.side_layouts_archived_url, sideLayouts_light: true }
}

/** Every size line of one design has the same layouts: offload them once, in order (the first call may make the cart). */
async function offloadItemsLayouts(items: CartBatchItem[], countryCode: string): Promise<CartBatchItem[]> {
  const done = new Map<string, Record<string, unknown>>()
  const out: CartBatchItem[] = []
  for (const it of items) {
    const design = it.metadata.customizerDesign as Record<string, unknown> | undefined
    const key = JSON.stringify(design?.sideLayouts ?? null)
    if (!design || key.length <= DIRECT_LAYOUTS_CHARS) {
      out.push(it)
      continue
    }
    if (!done.has(key)) done.set(key, await offloadBigLayouts({ sideLayouts: design.sideLayouts }, countryCode))
    out.push({ ...it, metadata: { ...it.metadata, customizerDesign: { ...design, ...done.get(key) } } })
  }
  return out
}

/** Edit-from-cart: the line's design with its full layouts, straight from the backend (it can be over Vercel's limit). */
export async function loadCartLineDesign(cartId: string, lineId: string): Promise<CustomizerMetadata | null> {
  const res = await fetch(
    `${backendUrl()}/store/carts/${cartId}/design-layouts?line_id=${encodeURIComponent(lineId)}`,
    { headers: keyHeader() }
  ).catch(() => null)
  if (!res?.ok) return null
  return ((await res.json().catch(() => null)) as { customizer_design?: CustomizerMetadata } | null)?.customizer_design ?? null
}

/**
 * Every cell of one design carries the same sideLayouts: send them once, not
 * once per size. A big vector design (3.7 MB) in two sizes is over Vercel's
 * 4.5 MB request limit. The backend puts them back on each line.
 */
export function shareSideLayouts(items: CartBatchItem[]): { items: CartBatchItem[]; sharedSideLayouts?: unknown[] } {
  const layoutsOf = (it: CartBatchItem) => (it.metadata.customizerDesign as { sideLayouts?: unknown } | undefined)?.sideLayouts
  const first = layoutsOf(items[0])
  if (!Array.isArray(first) || first.length === 0) return { items }
  const json = JSON.stringify(first)
  if (!items.every((it) => JSON.stringify(layoutsOf(it)) === json)) return { items }
  return {
    sharedSideLayouts: first,
    items: items.map((it) => {
      const { sideLayouts: _omit, ...design } = it.metadata.customizerDesign as Record<string, unknown>
      return { ...it, metadata: { ...it.metadata, customizerDesign: design } }
    }),
  }
}

/**
 * Edit-from-cart: after the new lines are in, delete the ones being replaced
 * (the edited group, the edited line's group siblings, or just the edited
 * line). Returns the ids that couldn't be deleted.
 */
export async function removeReplacedLines(input: {
  editLineItemId?: string | null
  editGroupId?: string | null
  editGroupLineIds: string[]
  siblingLineIds: string[]
}): Promise<{ attempted: number; failed: string[] }> {
  const ids =
    input.editGroupId && input.editGroupLineIds.length > 0
      ? input.editGroupLineIds
      : input.siblingLineIds.length > 0
        ? input.siblingLineIds
        : input.editLineItemId
          ? [input.editLineItemId]
          : []
  const failed: string[] = []
  for (const id of ids) {
    try {
      await deleteLineItem(id)
    } catch {
      failed.push(id)
    }
  }
  return { attempted: ids.length, failed }
}
