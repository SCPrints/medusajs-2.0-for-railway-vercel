import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import type { ICartModuleService } from "@medusajs/framework/types"
import { refreshCartItemsWorkflow } from "@medusajs/medusa/core-flows"
import { z } from "zod"

import {
  SCP_PRINT_PRICING_VERSION,
  SCP_BLANK_ALIGNED_QUANTITY_TIERS,
  decoratedLocationsFromLineMetadata,
  decoratedSidesFromLineMetadata,
  isScpPrintSizeId,
  resolveScpTierIndexForQuantity,
  type ScpPrintSizeId,
} from "../../../../../lib/scp-dtf-print-pricing"
import {
  EMBROIDERY_PRICING_VERSION,
  MAX_AUTO_PRICED_STITCHES,
} from "../../../../../lib/embroidery-pricing"
import { SCP_SCREEN_PRICING_VERSION } from "../../../../../lib/scp-screen-print-pricing"
import { SCP_SUPACOLOUR_PRICING_VERSION } from "../../../../../lib/scp-supacolour-pricing"
import { applyDigitizingWaivers } from "../../../../../lib/digitizing-waiver"
import { isFixedPriceLine } from "../../../../../lib/client-line-metadata"
import {
  computeDecorationTotals,
  resolveDecorationProductFlags,
  type DecorationProductFlags,
} from "../../../../../lib/scp-decoration-pricing"
import {
  RemoteJoinerGraphLike,
  garmentMajorWithTier,
  resolveGarmentUnitAmountMajor,
  resolveTierForCartCustomer,
} from "../../../../../lib/scp-resolve-garment-unit-price"
import { recomputeScpCartPricing } from "../../../../../lib/recompute-scp-cart-pricing"
import { getPostHog } from "../../../../../lib/posthog"
import { archiveSideLayoutsIfLarge } from "../../../../../lib/side-layouts-archive"

const cartParamsSchema = z.object({
  id: z.string().min(1),
})

const scpPrintSchema = z.object({
  version: z.number().int().optional(),
  print_size_id: z.string().min(1).transform((v) => v.trim()),
})

const bodySchema = z.object({
  line_ids: z.array(z.string().min(1)).min(1).max(200),
  // Full new CustomizerMetadata (excluding variantId — variantId stays on
  // the cart line itself). Same shape the customizer sends to scp-line-items
  // under `metadata.customizerDesign`, minted by buildCustomizerMetadataBase.
  customizer_design: z.record(z.string(), z.unknown()),
  scp_print: scpPrintSchema,
  // Optional carry-overs. When present, written onto each line's top-level
  // metadata alongside customizerDesign. Same fields the scp-line-items
  // route stamps so cart UI fallback paths keep working.
  product_handle: z.string().optional(),
  product_title: z.string().optional(),
})

/**
 * POST /store/carts/:id/scp-update-design
 *
 * Updates the customizerDesign metadata on a set of existing cart lines —
 * intended for the "Edit design from cart" flow where a customer changes the
 * artwork/text/position on lines they've already added, without touching
 * quantities, variants, or line identities. The original `cart_line_item.id`
 * values are preserved (no delete + recreate), so created_at, manual adjust-
 * ments, and downstream references stay intact.
 *
 * Pricing handling:
 *   1. Each line's `customizerDesign.pricing.server` block is rewritten with
 *      the new design's decorated sides + chosen print size.
 *   2. ONE `cartModule.updateLineItems` writes every line's price + metadata,
 *      then ONE `refreshCartItemsWorkflow` re-syncs shipping / promotions /
 *      payment collection — the same shape as the recompute. The old
 *      per-line `updateLineItemInCartWorkflow` took the per-cart lock and
 *      did a full refresh N times (up to 200 lines), the pattern behind the
 *      "Failed to acquire lock" incident (review 1-8).
 *   3. `recomputeScpCartPricing` runs once at the end so every line's
 *      `unit_price` is recalculated against the new design + aggregated
 *      cart-wide quantity. The recompute is the source of truth for prices.
 *
 * Idempotency: re-calling with the same body twice does no harm. The
 * second call writes identical metadata; recompute then no-ops because
 * unit_prices are already aligned.
 *
 * Auth: relies on the standard store-cart access (publishable key + cart id).
 * No customer auth is required — the cart id itself is the capability.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    return await scpUpdateDesignPostHandler(req, res)
  } catch (error) {
    if (error instanceof MedusaError) {
      throw error
    }
    const detail =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : typeof error === "string"
        ? error
        : "no detail"
    // eslint-disable-next-line no-console
    console.error("scp-update-design handler failed", error)
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `SCP design update failed: ${detail}`
    )
  }
}

async function scpUpdateDesignPostHandler(
  req: MedusaRequest,
  res: MedusaResponse
) {
  const parsedParams = cartParamsSchema.safeParse(req.params ?? {})
  if (!parsedParams.success) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid cart id: ${parsedParams.error.message}`
    )
  }

  const parsedBody = bodySchema.safeParse(req.body ?? {})
  if (!parsedBody.success) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid payload: ${parsedBody.error.issues
        .map((i) => i.message)
        .join(", ")}`
    )
  }

  const cartId = parsedParams.data.id
  const {
    line_ids: lineIds,
    customizer_design: newCustomizerDesign,
    scp_print,
    product_handle,
    product_title,
  } = parsedBody.data

  const printSizeRaw = scp_print.print_size_id
  if (!isScpPrintSizeId(printSizeRaw)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Unknown print_size_id "${printSizeRaw}". Expected one of: up_to_a6, up_to_a4, up_to_a3, oversize.`
    )
  }
  const printSizeId: ScpPrintSizeId = printSizeRaw

  const query = req.scope.resolve(
    ContainerRegistrationKeys.QUERY
  ) as RemoteJoinerGraphLike

  // Fetch the cart + every requested line in one round-trip. We need each
  // line's existing metadata so we can merge the new customizerDesign in
  // without losing other top-level keys (e.g. source_design_id, designId,
  // vectorization_for_order markers).
  const { data: carts } = await query.graph({
    entity: "cart",
    filters: { id: cartId },
    fields: [
      "id",
      "customer_id",
      "completed_at",
      "currency_code",
      "region_id",
      "sales_channel_id",
      "region.id",
      "region.currency_code",
      "items.id",
      "items.quantity",
      "items.variant_id",
      "items.metadata",
    ],
  })

  const cart = carts?.[0] as
    | {
        id?: string
        customer_id?: string | null
        completed_at?: unknown
        currency_code?: string | null
        region_id?: string | null
        sales_channel_id?: string | null
        region?: { currency_code?: string | null } | null
        items?: Array<{
          id?: string
          quantity?: number
          variant_id?: string | null
          metadata?: Record<string, unknown> | null
        }>
      }
    | undefined

  if (!cart || typeof cart !== "object") {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Cart "${cartId}" was not found.`
    )
  }
  if (cart.completed_at) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Cannot modify a completed cart."
    )
  }

  // Flat tier garment price (replaces the bulk ladder) for tier customers.
  const tier = await resolveTierForCartCustomer(
    query,
    typeof cart.customer_id === "string" ? cart.customer_id : null
  )

  const cartItems = Array.isArray(cart.items) ? cart.items : []
  const cartItemsById = new Map<
    string,
    {
      id: string
      quantity: number
      variant_id: string | null
      metadata: Record<string, unknown>
    }
  >()
  for (const it of cartItems) {
    if (!it?.id) continue
    cartItemsById.set(it.id, {
      id: it.id,
      quantity: typeof it.quantity === "number" ? it.quantity : 0,
      variant_id: typeof it.variant_id === "string" ? it.variant_id : null,
      metadata:
        it.metadata && typeof it.metadata === "object" ? it.metadata : {},
    })
  }

  // Targeted line ids must all exist on this cart. A stale page that lost
  // a sibling between page load and save would otherwise quietly drop the
  // edit — better to fail loudly so the customer can refetch the cart.
  const missing = lineIds.filter((id) => !cartItemsById.has(id))
  if (missing.length > 0) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Lines not found on cart: ${missing.slice(0, 5).join(", ")}${
        missing.length > 5 ? `, +${missing.length - 5} more` : ""
      }. Refresh the cart and try again.`
    )
  }

  // A fixed-price line (team store, quote, override) keeps its lock through the
  // metadata merge below, so a new price here would skip every later check.
  const fixed = lineIds.filter((id) => isFixedPriceLine(cartItemsById.get(id)?.metadata))
  if (fixed.length > 0) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This item's price is fixed, so its design can't be changed here. Contact us to change it."
    )
  }

  // Pull the decoration plan once from the new design metadata. These
  // are identical across every targeted line because the design is
  // shared — variants only differ in colour/size.
  // Digitizing waiver is decided server-side from this customer's prior
  // orders (review 1-3) — same rule as the add path.
  const designMetadataAsLine: Record<string, unknown> = await applyDigitizingWaivers(
    req.scope,
    typeof cart.customer_id === "string" ? cart.customer_id : null,
    { customizerDesign: newCustomizerDesign }
  )
  // Heavy vector layouts → R2 once for every line; the light copy keeps every pricing key.
  designMetadataAsLine.customizerDesign = await archiveSideLayoutsIfLarge(
    req.scope,
    designMetadataAsLine.customizerDesign as Record<string, unknown>,
    `cart-${cartId}`
  )
  const decoratedSides = decoratedSidesFromLineMetadata(designMetadataAsLine)
  if (decoratedSides.length < 1) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "SCP design update requires at least one decorated print location."
    )
  }
  const decoratedLocations =
    decoratedLocationsFromLineMetadata(designMetadataAsLine)

  // Number.EPSILON nudges binary x.xx5 (29.95 × 0.9 = 26.954999…) onto the cent it means (review 1-9).
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

  const updatedLineIds: string[] = []
  const skippedLineIds: string[] = []

  // One variant-metadata fetch for every targeted line (the bulk ladder
  // lives on variant.metadata). Only a variant with no ladder falls back to
  // the per-variant calculated_price lookup.
  const targetVariantIds = Array.from(
    new Set(
      lineIds
        .map((id) => cartItemsById.get(id)?.variant_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  )
  const variantMetaById = new Map<string, Record<string, unknown> | null>()
  if (targetVariantIds.length) {
    const { data: variantRows } = await query.graph({
      entity: "variants",
      filters: { id: targetVariantIds },
      fields: ["id", "metadata"],
    })
    for (const row of (variantRows ?? []) as Array<{
      id?: string
      metadata?: Record<string, unknown> | null
    }>) {
      if (row?.id) variantMetaById.set(row.id, row.metadata ?? null)
    }
  }

  // Per-line pricing: recompute unit_price from the line's own quantity +
  // the new design via the canonical decoration math (scp-decoration-pricing
  // — shared with the add descriptor and the cart-wide recompute; this route
  // previously carried its own copy, which missed screen printing entirely
  // when it shipped and dropped the heavy-garment surcharge on every design
  // edit). Prices + metadata are collected here and written in one batch
  // below; the recompute then re-tiers everything against the whole cart.
  // Product pricing-flag lookups (heavy garment + full-colour card) are
  // cached per variant — every targeted line usually shares one product.
  const flagsByVariant = new Map<string, DecorationProductFlags>()
  const pending: Array<{
    id: string
    unit_price: number
    metadata: Record<string, unknown>
  }> = []
  for (const lineId of lineIds) {
    const line = cartItemsById.get(lineId)
    if (!line || !line.variant_id || line.quantity <= 0) {
      skippedLineIds.push(lineId)
      continue
    }

    const tierIndex = resolveScpTierIndexForQuantity(line.quantity)

    let totals = computeDecorationTotals({
      metadata: designMetadataAsLine,
      printSizeId,
      printTierQuantity: line.quantity,
      embroideryQuantity: line.quantity,
      screenHeavyGarment: false,
    })
    let fullColourCard: "dtf" | "supacolour" = "dtf"
    if (totals.screenSides.length > 0 || totals.printSides.length > 0) {
      let flags = flagsByVariant.get(line.variant_id)
      if (flags === undefined) {
        flags = await resolveDecorationProductFlags(query, line.variant_id)
        flagsByVariant.set(line.variant_id, flags)
      }
      fullColourCard =
        flags.decorationPricingClass === "supacolour" ? "supacolour" : "dtf"
      if (flags.screenHeavy || flags.darkGarment || fullColourCard === "supacolour") {
        totals = computeDecorationTotals({
          metadata: designMetadataAsLine,
          printSizeId,
          printTierQuantity: line.quantity,
          embroideryQuantity: line.quantity,
          screenHeavyGarment: flags.screenHeavy,
          screenDarkGarment: flags.darkGarment,
          fullColourCard,
        })
      }
    }
    // Same guard as the add path: an oversize full-colour print on a
    // Supacolour garment has no auto-price.
    if (totals.supacolourQuoteSides.length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Oversize prints aren't available on this fabric — ${totals.supacolourQuoteSides
          .map((sd) => sd.replace(/_/g, " "))
          .join(", ")} needs a manual quote. Choose up to A3 or contact us.`
      )
    }
    const {
      printSides,
      embroiderySides,
      screenSides,
      printTotalMajor,
      embroideryTotalMajor,
      embroideryBreakdown,
      screenTotalMajor,
      screenBreakdown,
    } = totals

    // Same guard as the add path: never accept a design whose embroidery
    // sides have no confirmed stitch count ($0 decoration).
    if (totals.unconfiguredEmbroiderySides.length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Embroidery size not confirmed for: ${totals.unconfiguredEmbroiderySides.join(", ")}. ` +
          `Confirm the embroidery size for each embroidered position before saving.`
      )
    }

    // Same POA guard as the add path (scp-line-descriptor.ts) — an over-cap
    // embroidery side prices at $0 and must not be saved onto a cart line.
    const poaSides = embroideryBreakdown
      .filter((b) => b.requiresQuote)
      .map((b) => b.side.replace(/_/g, " "))
    if (poaSides.length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Embroidery on ${poaSides.join(", ")} is over ${MAX_AUTO_PRICED_STITCHES.toLocaleString()} stitches — ` +
          `priced on application. Request a quote instead.`
      )
    }

    const ladderMajor = garmentMajorWithTier(
      variantMetaById.get(line.variant_id) ?? null,
      line.quantity,
      tier
    )
    const garmentMajor =
      ladderMajor !== null && ladderMajor >= 0
        ? round2(ladderMajor)
        : await resolveGarmentUnitAmountMajor({
            query,
            variantId: line.variant_id,
            quantity: line.quantity,
            cart: cart as {
              id?: string
              currency_code?: string | null
              region_id?: string | null
              sales_channel_id?: string | null
              region?: { currency_code?: string | null } | null
            },
            tier,
          })

    const unitPriceMajor = round2(
      Math.max(0, garmentMajor) +
        printTotalMajor +
        embroideryTotalMajor +
        screenTotalMajor
    )

    const newPricingExisting =
      typeof (newCustomizerDesign as Record<string, unknown>).pricing ===
        "object" &&
      (newCustomizerDesign as Record<string, unknown>).pricing !== null
        ? ((newCustomizerDesign as Record<string, unknown>).pricing as Record<
            string,
            unknown
          >)
        : {}

    const mergedCustomizerDesign: Record<string, unknown> = {
      // The waiver-decided design, so the stored includeDigitizingFee is
      // the server's answer and the recompute/invariant reuse it.
      ...(designMetadataAsLine.customizerDesign as Record<string, unknown>),
      pricing: {
        ...newPricingExisting,
        server: {
          mode:
            embroiderySides.length > 0 || screenSides.length > 0
              ? "scp_dtf_mixed"
              : "scp_dtf",
          version: SCP_PRINT_PRICING_VERSION,
          embroidery_version:
            embroiderySides.length > 0
              ? EMBROIDERY_PRICING_VERSION
              : undefined,
          screen_version:
            screenSides.length > 0 ? SCP_SCREEN_PRICING_VERSION : undefined,
          full_colour_card:
            fullColourCard === "supacolour" ? "supacolour" : undefined,
          supacolour_version:
            fullColourCard === "supacolour"
              ? SCP_SUPACOLOUR_PRICING_VERSION
              : undefined,
          print_size_id: printSizeId,
          tier_index: tierIndex,
          quantity_tier_label:
            SCP_BLANK_ALIGNED_QUANTITY_TIERS[tierIndex]?.label ?? null,
          decorated_sides: decoratedSides.length,
          decorated_side_keys: decoratedSides,
          decorated_locations: decoratedLocations,
          print_side_keys: printSides,
          embroidery_side_keys: embroiderySides,
          screen_side_keys: screenSides,
          garment_unit_major: garmentMajor,
          print_total_major_per_garment: printTotalMajor,
          embroidery_total_major_per_garment: embroideryTotalMajor,
          embroidery_breakdown: embroideryBreakdown,
          screen_total_major_per_garment: screenTotalMajor,
          screen_breakdown: screenBreakdown,
          unit_price_major: unitPriceMajor,
        },
      },
    }

    // Preserve every other top-level key on the existing line metadata
    // (e.g. source_design_id, designId, vectorization_for_order). Only
    // customizerDesign + the optional product_handle/title carry-overs
    // are rewritten by this route.
    const mergedMetadata: Record<string, unknown> = {
      ...line.metadata,
      customizerDesign: mergedCustomizerDesign,
      ...(product_handle ? { product_handle } : {}),
      ...(product_title ? { product_title } : {}),
    }

    pending.push({ id: lineId, unit_price: unitPriceMajor, metadata: mergedMetadata })
    updatedLineIds.push(lineId)
  }

  // ONE batched write + ONE cart refresh (same shape as the recompute). A
  // non-forced refresh doesn't reprice items — it only re-syncs shipping,
  // promotions and the payment collection, which is all the per-line
  // workflow did after writing its price.
  if (pending.length) {
    const cartModule = req.scope.resolve(Modules.CART) as ICartModuleService
    await cartModule.updateLineItems(
      pending.map((p) => ({
        id: p.id,
        unit_price: p.unit_price,
        is_custom_price: true,
        metadata: p.metadata,
      }))
    )
    await refreshCartItemsWorkflow(req.scope as never).run({ input: { cart_id: cartId } })
  }

  // Cross-cart aggregation runs once after all per-line updates landed.
  // It re-reads the cart, picks up the new server-pricing blocks, and
  // re-tiers prices against the aggregated quantity. Idempotent — a noop
  // if no other lines need re-pricing.
  let aggregationSummary: {
    aggregated_quantity: number
    updates: number
  } | null = null
  try {
    const result = await recomputeScpCartPricing(cartId, req.scope)
    aggregationSummary = {
      aggregated_quantity: result.aggregated_quantity,
      updates: result.updates.length,
    }
  } catch (aggError) {
    // Aggregation is non-fatal — the per-line updates have already landed.
    // eslint-disable-next-line no-console
    console.error(
      "recomputeScpCartPricing failed after scp-update-design (non-fatal)",
      aggError
    )
  }

  const distinctId =
    (req as unknown as { auth_context?: { actor_id?: string } }).auth_context
      ?.actor_id ?? `cart_${cartId}`
  getPostHog()?.capture({
    distinctId,
    event: "scp design updated in place",
    properties: {
      cart_id: cartId,
      updated_line_ids: updatedLineIds,
      skipped_line_ids: skippedLineIds,
      print_size_id: printSizeId,
      decorated_sides: decoratedSides.length,
    },
  })

  return res.status(200).json({
    ok: true,
    cart_id: cartId,
    updated_line_ids: updatedLineIds,
    skipped_line_ids: skippedLineIds,
    aggregation: aggregationSummary,
  })
}
