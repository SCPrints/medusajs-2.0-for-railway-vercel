import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createProductsWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
} from "@medusajs/medusa/core-flows"
import FashionBizService from "../../modules/fashionbiz/service"
import {
  FashionBizBrandSlug,
  FashionBizColour,
  FashionBizProduct,
} from "../../modules/fashionbiz/types"
import { priceLadderFromFashionBiz, resolveFashionBizCost } from "../../modules/fashionbiz/pricing"
import {
  brandHandleForStyle,
  buildGarmentImagesForColour,
  collectImageUrls,
  handleForProduct,
  renderDescription,
  titleCase,
  isFashionBizClearance,
} from "../../modules/fashionbiz/mapping"
import {
  ladderToTierMinor,
  tierMinorToPriceSetRows,
  tierMinorToBulkPricingMetadata,
} from "../../utils/bulk-tier-prices"
import { BRAND_MODULE } from "../../modules/brand"
import { classifyFashionBizProduct } from "../../lib/product-taxonomy"
import {
  applyShopCategoriesToProducts,
  applyTaxonomyToProducts,
  linkProductsToBrand,
  seedInventoryLevels,
  createKeepingGood,
} from "../../lib/supplier-import-pipeline"

const PRICE_CURRENCY_CODE = "aud"
const FASHIONBIZ_LOCATION_NAME = "FashionBiz Warehouse"

const BRAND_HANDLE_BY_SLUG: Record<FashionBizBrandSlug, string> = {
  "biz-collection": "biz-collection",
  "biz-care": "biz-care",
  "biz-corporates": "biz-corporates",
  syzmik: "syzmik",
  "good-mates": "good-mates",
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export type FashionBizImportResult = {
  imported: string[]
  skipped: string[]
  errors: Array<{ slug: string; error: string }>
}

export async function importFashionBizStyles(
  scope: MedusaContainer,
  fashionbiz: FashionBizService,
  brand: FashionBizBrandSlug,
  slugs: string[],
  /** Admin Import buttons publish; the nightly sync adds drafts for review. */
  status: ProductStatus = ProductStatus.PUBLISHED
): Promise<FashionBizImportResult> {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const costAdjustment = fashionbiz.getCostAdjustment()

  const salesChannelService = scope.resolve(Modules.SALES_CHANNEL) as any
  const fulfillmentService = scope.resolve(Modules.FULFILLMENT) as any
  const stockLocationService = scope.resolve(Modules.STOCK_LOCATION) as any
  const brandService = scope.resolve(BRAND_MODULE) as any
  const logger = scope.resolve(ContainerRegistrationKeys.LOGGER) as any

  const salesChannels = await salesChannelService.listSalesChannels({ name: "Default Sales Channel" })
  if (!salesChannels.length) throw new Error("Default Sales Channel not found")
  const defaultSalesChannelId = salesChannels[0].id

  const shippingProfiles = await fulfillmentService.listShippingProfiles({ type: "default" })
  if (!shippingProfiles.length) throw new Error("Default shipping profile not found")
  const shippingProfileId = shippingProfiles[0].id

  // Resolve or create the FashionBiz Warehouse stock location
  let locationId: string | null = null
  const existingLocations = await stockLocationService.listStockLocations({ name: FASHIONBIZ_LOCATION_NAME })
  if (existingLocations.length) {
    locationId = existingLocations[0].id
  } else {
    const created = await stockLocationService.createStockLocations({ name: FASHIONBIZ_LOCATION_NAME })
    locationId = Array.isArray(created) ? created[0].id : created.id
  }

  // Link the stock location to every sales channel — without this the
  // storefront returns variant.inventory_quantity = 0 for FashionBiz
  // variants (stock exists at the location, but the channel can't see it).
  // Idempotent; already-linked channels are fine.
  if (locationId) {
    const allChannels = (await salesChannelService.listSalesChannels(
      {},
      { take: 500 }
    )) as Array<{ id: string }>
    const channelIds = allChannels.map((c) => c.id)
    if (channelIds.length > 0) {
      try {
        await linkSalesChannelsToStockLocationWorkflow(scope).run({
          input: { id: locationId, add: channelIds },
        })
      } catch {
        // Idempotent — already-linked channels are fine.
      }
    }
  }

  // Resolve brand entity
  const allBrands = (await brandService.listBrands({})) as Array<{ id: string; handle: string }>
  // Per style, not per list: Biz Care styles arrive in the biz-collection list.
  const brandIdFor = (slug: string) => {
    const h = brandHandleForStyle(brand, slug)
    const target = BRAND_HANDLE_BY_SLUG[h as FashionBizBrandSlug] ?? h
    return allBrands.find((b) => (b.handle ?? "").toLowerCase() === target)?.id
  }

  const imported: string[] = []
  const skipped: string[] = []
  const errors: Array<{ slug: string; error: string }> = []

  // Fetch details for all requested slugs
  type ProductContext = {
    slug: string
    payload: any
    colourNames: string[]
    fbProduct: FashionBizProduct
  }
  const contexts: ProductContext[] = []

  for (const slug of slugs) {
    try {
      const product = await fashionbiz.fetchProductDetail(brand, slug)
      await sleep(200)

      // Refuse clearance items even if a stale UI ticks them — the supplier
      // has flagged the SKU as end-of-life and these were the source of the
      // 8 under-cost duplicates we cleaned up earlier. Server-side check so
      // it can't be bypassed by direct API calls. The catalog endpoint hides
      // them by default; surfacing via include_discontinued is for visibility
      // only, not for actually importing them.
      if (isFashionBizClearance(product)) {
        errors.push({
          slug,
          error: "Skipped: supplier has flagged this style as clearance (run-out stock)",
        })
        continue
      }

      const handle = handleForProduct(brand, slug)

      // Skip if already imported
      const { data: existing } = await query.graph({
        entity: "product",
        fields: ["id"],
        filters: { handle: [handle] },
      })
      if ((existing ?? []).length > 0) {
        skipped.push(slug)
        continue
      }

      const ladder = priceLadderFromFashionBiz(product.prices, costAdjustment)
      if (!ladder) {
        errors.push({ slug, error: "No usable prices from FashionBiz API" })
        continue
      }
      const tierMinor = ladderToTierMinor(ladder)
      const fbCost = resolveFashionBizCost(product.prices, costAdjustment)

      const colours = (product.colors ?? []).filter(
        (c): c is FashionBizColour => !!c && (c.sizes?.length ?? 0) > 0
      )
      if (!colours.length) {
        errors.push({ slug, error: "No colours with sizes" })
        continue
      }

      const sizes = new Set<string>()
      const colourNames = new Set<string>()
      for (const c of colours) {
        colourNames.add(c.name)
        for (const s of c.sizes ?? []) {
          if (s.size?.trim()) sizes.add(s.size)
        }
      }
      const hasSize = sizes.size > 0
      const hasColour = colourNames.size > 0

      const options: { title: string; values: string[] }[] = []
      if (hasColour) options.push({ title: "Colour", values: Array.from(colourNames) })
      if (hasSize) options.push({ title: "Size", values: Array.from(sizes) })
      if (!options.length) options.push({ title: "Default", values: ["Default"] })

      const productImages = collectImageUrls(product).map((url) => ({ url }))
      const thumbnail =
        productImages.find((img) => img.url.includes("_Talent_"))?.url ??
        productImages[0]?.url

      const productVariants: any[] = []
      const seenSkus = new Set<string>()
      for (const colour of colours) {
        for (const size of colour.sizes ?? []) {
          // A blank size (S522ML, Dec 2026) has no Size option value, so Medusa refuses the whole product.
          if (!size.sku || seenSkus.has(size.sku) || (hasSize && !size.size?.trim())) continue
          seenSkus.add(size.sku)

          const variantOptions: Record<string, string> = {}
          if (hasColour) variantOptions["Colour"] = colour.name
          if (hasSize) variantOptions["Size"] = size.size
          if (!hasColour && !hasSize) variantOptions["Default"] = "Default"

          productVariants.push({
            title: [colour.name, size.size].filter(Boolean).join(" / ") || size.sku,
            sku: size.sku,
            manage_inventory: true,
            allow_backorder: false,
            options: variantOptions,
            prices: tierMinorToPriceSetRows(tierMinor, PRICE_CURRENCY_CODE),
            metadata: {
              fashionbiz: {
                product_id: product.id,
                product_slug: product.slug,
                product_code: product.code,
                color_id: colour.id,
                color_name: colour.name,
                size_id: size.id,
                size: size.size,
                hex_value: colour.hex_value ?? colour.tag_value ?? null,
              },
              bulk_pricing: tierMinorToBulkPricingMetadata(tierMinor, "fashionbiz-api"),
              raw_prices: product.prices ?? [],
              cost_adjustment: costAdjustment,
              // Canonical ex-GST cost — the only input the tier price-list regen reads.
              ...(fbCost !== null ? { cost_price_ex_gst_minor: Math.round(fbCost * 100) } : {}),
              garment_images: buildGarmentImagesForColour(colour),
              garment_color: colour.name,
            },
          })
        }
      }

      if (!productVariants.length) {
        errors.push({ slug, error: "No variants after deduplication" })
        continue
      }

      const payload: any = {
        title: product.name ? titleCase(product.name) : `FashionBiz ${product.code}`,
        handle,
        status,
        description: renderDescription(product.description),
        thumbnail,
        material: product.fabric ?? undefined,
        images: productImages,
        options,
        variants: productVariants,
        shipping_profile_id: shippingProfileId,
        sales_channels: [{ id: defaultSalesChannelId }],
        metadata: {
          source: "fashionbiz",
          fashionbiz: {
            id: product.id,
            slug: product.slug,
            code: product.code,
            brand_slug: brand,
            sales_status: product.sales_status,
            tags: product.tags ?? [],
            fit: product.fit,
            gender: product.gender,
            sleeve: product.sleeve,
            last_sync: new Date().toISOString(),
          },
        },
      }

      contexts.push({
        slug,
        payload,
        colourNames: Array.from(colourNames),
        fbProduct: product,
      })
    } catch (err: any) {
      errors.push({ slug, error: err?.message ?? String(err) })
    }
  }

  if (!contexts.length) {
    return { imported, skipped, errors }
  }

  // Create products
  const { created: createdProducts, failed } = await createKeepingGood(
    contexts.map((c) => c.payload),
    async (batch) => {
      const { result } = await createProductsWorkflow(scope).run({ input: { products: batch } })
      return (result as any[]) ?? []
    }
  )
  const failedHandles = new Set(failed.map((f) => f.handle))
  for (const f of failed) errors.push({ slug: contexts.find((c) => c.payload.handle === f.handle)?.slug ?? f.handle, error: f.error })

  const slugByHandle = new Map(contexts.map((c) => [c.payload.handle, c.slug]))
  const productsByBrandId = new Map<string, typeof createdProducts>()
  for (const p of createdProducts) {
    const id = brandIdFor(slugByHandle.get((p as any).handle) ?? "")
    if (id) productsByBrandId.set(id, [...(productsByBrandId.get(id) ?? []), p])
  }
  for (const [id, ps] of productsByBrandId) {
    await linkProductsToBrand(scope, ps, id)
  }

  const fbByHandle = new Map(
    contexts.map((c) => [c.payload.handle, c.fbProduct])
  )
  await applyTaxonomyToProducts(scope, {
    products: createdProducts,
    sourceByHandle: fbByHandle,
    classify: classifyFashionBizProduct,
    logger,
  })

  await applyShopCategoriesToProducts(scope, createdProducts, logger)

  // Patch garment_images on any restored variants
  {
    const garmentImagesBySku = new Map<string, any>()
    for (const ctx of contexts) {
      for (const v of ctx.payload.variants ?? []) {
        if (v.sku && v.metadata?.garment_images) {
          garmentImagesBySku.set(v.sku, {
            garment_images: v.metadata.garment_images,
            garment_color: v.metadata.garment_color,
          })
        }
      }
    }
    if (garmentImagesBySku.size > 0) {
      const productModuleService = scope.resolve(Modules.PRODUCT) as any
      if (typeof productModuleService.updateProductVariants === "function") {
        const { data: dbVariants } = await query.graph({
          entity: "product_variant",
          fields: ["id", "sku", "metadata"],
          filters: { sku: Array.from(garmentImagesBySku.keys()) },
        })
        for (const dbv of dbVariants ?? []) {
          const patch = garmentImagesBySku.get((dbv as any).sku)
          if (!patch) continue
          const existing = ((dbv as any).metadata ?? {}) as Record<string, any>
          if (existing.garment_images?.front) continue
          await productModuleService.updateProductVariants((dbv as any).id, {
            metadata: { ...existing, ...patch },
          })
        }
      }
    }
  }

  // Seed inventory
  if (locationId) {
    const contextByHandle = new Map(contexts.map((c) => [c.payload.handle, c]))

    const stockBySku = new Map<string, number>()
    for (const p of createdProducts) {
      const ctx = contextByHandle.get(p.handle)
      if (!ctx) continue
      for (const colourName of ctx.colourNames) {
        try {
          const stockResp = await fashionbiz.fetchStock(brand, ctx.slug, colourName)
          for (const item of stockResp.items ?? []) {
            if (!item.sku) continue
            const total = (item.stock ?? []).reduce((a, s) => a + (s.qtyAvailable ?? 0), 0)
            stockBySku.set(item.sku, total)
          }
        } catch {
          // non-fatal
        }
        await sleep(200)
      }
    }

    await seedInventoryLevels(scope, { stockBySku, locationId, logger })
  }

  for (const ctx of contexts) {
    if (!failedHandles.has(ctx.payload.handle)) imported.push(ctx.slug)
  }

  return { imported, skipped, errors }
}
