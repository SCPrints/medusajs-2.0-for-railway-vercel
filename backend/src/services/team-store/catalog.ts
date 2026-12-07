import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { computeScpLineDescriptor } from "../../lib/scp-line-descriptor"
import { costExGstMinorFromMetadata } from "../../lib/safe-tier-pricing"
import { printSizeIdForDesign } from "../../lib/group-order-lines"
import { designPrintAreas, itemVariants, variantColour, type VariantLike } from "../../lib/team-store"
import { decorationCosts, type DecorationCost } from "../../lib/team-store-cost"
import { TEAM_STORE_MODULE } from "../../modules/team-store"

export type CatalogProduct = {
  id: string
  handle: string
  title: string
  thumbnail: string | null
  /** Gallery URLs, for each colour's own front photo. */
  images: string[]
  /** `metadata.size_guide` (measurements table, tips, chart pictures), when the product has one. */
  size_guide: unknown
  variants: Array<VariantLike & { metadata?: Record<string, unknown> | null }>
}

/** Products by handle with variants + options (handle pointer, like bundles). */
export async function loadProductsByHandle(
  container: MedusaContainer,
  handles: string[]
): Promise<Map<string, CatalogProduct>> {
  const unique = [...new Set(handles.filter(Boolean))]
  if (!unique.length) return new Map()
  const query = container.resolve(ContainerRegistrationKeys.QUERY) as any
  const { data } = await query.graph({
    entity: "product",
    filters: { handle: unique },
    fields: [
      "id",
      "handle",
      "title",
      "thumbnail",
      "metadata",
      "images.url",
      "variants.id",
      "variants.title",
      "variants.metadata",
      "variants.options.value",
      "variants.options.option.title",
    ],
  })
  const map = new Map<string, CatalogProduct>()
  for (const p of (data ?? []) as any[]) {
    map.set(p.handle, {
      id: p.id,
      handle: p.handle,
      title: p.title,
      thumbnail: p.thumbnail ?? null,
      images: ((p.images ?? []) as any[]).map((i) => i?.url).filter(Boolean),
      size_guide: p.metadata?.size_guide ?? null,
      variants: (p.variants ?? []).map((v: any) => ({ ...v, product: { handle: p.handle } })),
    })
  }
  return map
}

/** Each variant's base AUD shop price (quantity 1, no price list): its cost through the usual markup. */
export async function loadVariantBasePrices(container: MedusaContainer, variantIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  if (!variantIds.length) return out
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any
  const { rows } = await pg.raw(
    `select l.variant_id, min(pr.amount) as amount
       from product_variant_price_set l
       join price pr on pr.price_set_id = l.price_set_id and pr.deleted_at is null
      where l.variant_id = any(?) and l.deleted_at is null and pr.price_list_id is null
        and pr.currency_code = 'aud' and pr.rules_count = 0 and coalesce(pr.min_quantity, 1) <= 1
      group by l.variant_id`,
    [variantIds]
  )
  for (const r of rows ?? []) out.set(r.variant_id, Number(r.amount))
  return out
}

/** Colour names a garment comes in (for the admin colour picker). */
export const productColours = (p: CatalogProduct): string[] =>
  [...new Set(p.variants.map((v) => variantColour(v)).filter((c): c is string => !!c))]

/**
 * The pricing engine's price for one item at the store's expected quantity
 * (garment + decoration, same descriptor the Studio uses), plus the garment's
 * cash cost. Decoration cost isn't modelled, so margin here is over garment
 * cost only — staff can type a fuller cost on the item.
 */
export async function suggestItemPrice(
  container: MedusaContainer,
  itemId: string
): Promise<{
  suggested_price: number
  garment_cost: number | null
  decoration: DecorationCost[]
  /** Garment + every position we could cost; null when the garment cost is unknown. */
  total_cost: number | null
  quantity: number
  variant_id: string
}> {
  const service = container.resolve(TEAM_STORE_MODULE) as any
  const item = await service.retrieveTeamStoreItem(itemId)
  const store = await service.retrieveTeamStore(item.team_store_id)
  const product = (await loadProductsByHandle(container, [item.product_handle])).get(item.product_handle)
  if (!product) throw new MedusaError(MedusaError.Types.NOT_FOUND, `No product with handle "${item.product_handle}".`)
  const variant = itemVariants(item, product.variants)[0]
  if (!variant) throw new MedusaError(MedusaError.Types.INVALID_DATA, `No ${item.colour} variants on ${product.title}.`)
  const design = (item.customizer_design ?? null) as Record<string, unknown> | null
  if (!design) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Design the item in the Studio first.")

  const quantity = Math.max(1, Number(store.expected_quantity) || 1)
  const query = container.resolve(ContainerRegistrationKeys.QUERY) as any
  const descriptor = await computeScpLineDescriptor({
    variantId: variant.id,
    quantity,
    metadata: { customizerDesign: { ...design, variantId: variant.id } },
    printSizeIdRaw: printSizeIdForDesign(design),
    cart: { currency_code: "aud" },
    query,
    tier: null,
  })
  const costMinor = costExGstMinorFromMetadata((variant.metadata ?? null) as any)
  // Supplier cost is ex GST; the cash SC Prints pays includes it (×1.1).
  const garmentCost = costMinor === null ? null : Math.round(costMinor * 1.1) / 100
  const decoration = decorationCosts(designPrintAreas(design), quantity)
  return {
    suggested_price: descriptor.unitPriceMajor,
    garment_cost: garmentCost,
    decoration,
    total_cost: garmentCost === null ? null : Math.round((garmentCost + decoration.reduce((s, d) => s + (d.cost ?? 0), 0)) * 100) / 100,
    quantity,
    variant_id: variant.id,
  }
}
