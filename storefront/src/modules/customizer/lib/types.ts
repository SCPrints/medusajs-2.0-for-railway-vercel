export type GarmentSide =
  | "front"
  | "back"
  | "left_sleeve"
  | "right_sleeve"
  | "printed_tag"
  | "bottle_label"
  | "bottle_back_label"

export type SideLayout = {
  side: GarmentSide
  objects: Record<string, unknown>[]
}

export type SizeQuantity = {
  size: string
  quantity: number
}

import type { ScpPrintSizeId } from "@modules/customizer/lib/scp-dtf-print-pricing"

export type PricingInput = {
  basePriceCents: number
  decoratedSidesCount: number
  decoratedSides?: GarmentSide[]
  totalQuantity: number
  bulkPricingTiers?: BulkPricingTier[]
  /**
   * Logged-in tier customer's flat garment unit price (major units = dollars),
   * i.e. `cost × multiplier`. When set, it REPLACES the bulk ladder entirely
   * (it's cheaper than any quantity band) — no bulk tiers, no quantity discount.
   * Mirrors the backend SCP charge so the customizer shows what it charges.
   */
  tierUnitCents?: number | null
  /** When set, garment-side pricing adds SCP tiered print dollars instead of the flat per-side surcharge. */
  scpPrint?: {
    printSizeId: ScpPrintSizeId
  }
  /**
   * Phase-2 per-image pricing model. When supplied, the price per garment is
   * the sum of `unitMatrix[print.sizeId][quantityTier]` over every print —
   * one entry per top-level Fabric object that the customer placed. Passing
   * this overrides the legacy `decoratedSides` × `scpPrint.printSizeId`
   * calculation; orders that pre-date this rollout still go through the
   * legacy path because they don't carry `prints`.
   */
  prints?: PrintPricingSpec[]
  /**
   * Sides decorated with EMBROIDERY instead of print. Their artwork must NOT
   * be priced through the DTF print matrix — calculatePricing excludes these
   * sides from `prints`/`decoratedSides` and adds a stitch-priced embroidery
   * unit (incl. digitizing amortised over quantity) instead, mirroring the
   * backend `computeScpLineDescriptor` charge.
   */
  embroidery?: EmbroideryPricingSpec[]
  /**
   * Sides decorated with SCREEN PRINT. Priced by colour count × quantity band
   * (scp-screen-print-pricing matrix), never the DTF matrix — excluded from
   * `prints`/`decoratedSides` like embroidery. Setup fees are NOT part of the
   * unit price; they land as a separate cart line (one per screen), and are
   * counted in the breakdown's checkoutTotalCents.
   */
  screen?: ScreenPricingSpec[]
  /** Product-level metadata.screen_heavy — hoodies/fleece/poly add $1/print on screen sides. */
  screenHeavyGarment?: boolean
  /**
   * Which full-colour rate card prices the print sides. "supacolour" for
   * garments flagged metadata.decoration_pricing_class = "supacolour"
   * (≥65% poly — dye-blocking premium transfer); absent/"dtf" = standard
   * DTF matrix. Embroidery/screen sides are unaffected.
   */
  fullColourCard?: "dtf" | "supacolour"
}

/** Pricing-only view of one screen-printed side. */
export type ScreenPricingSpec = {
  side: GarmentSide
  /** Design colours 1..6 (underbase added automatically for dark garments). */
  colours: number
  darkGarment?: boolean
}

/** Pricing-only view of one embroidered side. */
export type EmbroideryPricingSpec = {
  side: GarmentSide
  stitchCount: number
  includeDigitizingFee?: boolean
  /** Embroidery dimensions — drive the per-FILE digitizing dedup (±5% resize tolerance). */
  widthMm?: number
  heightMm?: number
  /**
   * Artwork identity (sorted image sources on the side). Sides sharing the
   * same key + size reuse one digitized file → one setup fee. Absent = not
   * fingerprintable → the side is its own file (never undercharges).
   */
  artworkKey?: string
}

/** Pricing-only view of a single logical print (one heat-press transfer). */
export type PrintPricingSpec = {
  side: GarmentSide
  sizeId: ScpPrintSizeId
}

export type BulkPricingTier = {
  minQuantity: number
  maxQuantity?: number
  amountCents: number
}

export type PricingBreakdown = {
  baseUnitPriceCents: number
  sideSurchargePerUnitCents: number
  sideSurchargeTotalCents: number
  quantityDiscountRate: number
  hasBulkPricing: boolean
  activeBulkTier?: BulkPricingTier
  bulkPricingTiers?: BulkPricingTier[]
  discountedUnitPriceCents: number
  /** Unit × quantity, without setup fees. */
  totalPriceCents: number
  /** One-off setup fees (screens, Supacolour), billed as their own cart lines. */
  setupFees?: Array<{ label: string; amountCents: number }>
  setupTotalCents?: number
  /** What the cart will total: totalPriceCents plus setup fees. */
  checkoutTotalCents?: number
  /** True when the flat customer-tier garment price replaced the bulk ladder. */
  tierPriceApplied?: boolean
  /** Per-garment embroidery add-on (stitch price + digitizing/qty), major units. */
  embroideryPerUnitCents: number
  /** Per-side embroidery rows for the price-breakdown display. */
  embroideryRows?: Array<{
    side: GarmentSide
    stitchCount: number
    unitPriceCents: number
    requiresQuote: boolean
  }>
  /** Per-garment screen-print add-on (colour-tier unit × screen sides), major units. Excludes setup fees. */
  screenPerUnitCents?: number
  /** Per-side screen rows for the price-breakdown display. */
  screenRows?: Array<{
    side: GarmentSide
    colours: number
    effectiveColours: number
    unitPriceCents: number
  }>
  /** True when screen sides exist but quantity is under the 25-piece minimum. */
  screenBelowMinimum?: boolean
  /** Which full-colour card priced the print sides ("supacolour" when the premium card applied). */
  fullColourCard?: "supacolour"
  /** True when a Supacolour garment carries an oversize print — no Supacolour size that big, quote-only. */
  supacolourQuoteRequired?: boolean
  /** True when a Supacolour garment's print sides are under the per-design minimum at this quantity. */
  supacolourBelowMinimum?: boolean
}

export type RenderPlacement = {
  x: number
  y: number
  width: number
  height: number
}

export type RenderSidePayload = {
  side: GarmentSide
  artworkSvg: string
  garmentImageUrl: string | null
  placement: RenderPlacement
}

export type RenderArtifact = {
  side: GarmentSide
  printUrl: string | null
  mockupUrl: string | null
}

/** Max length for `printNotes` on cart line metadata (keep payloads small for Medusa). */
export const CUSTOMIZER_PRINT_NOTES_MAX_LENGTH = 2000

export type CustomerOriginalFileRef = {
  /** Public object-storage URL; bytes match the customer’s upload (not the rendered print PNG). */
  url: string
  fileName: string
  mimeType: string
  /**
   * Garment sides whose canvas references this upload (e.g. ["back"]).
   * Lets the admin per-side artwork cards link the right original instead of
   * guessing. Absent on designs saved before this field existed.
   */
  sides?: string[]
}

/**
 * Decoration method per garment side. Default is "print" for backwards
 * compatibility with v2 metadata (no method specified).
 */
export type DecorationMethod = "print" | "embroidery" | "screen"

/**
 * Screen-print configuration for a single side. Captured when a side's
 * decoration method is "screen" — colour count drives per-unit pricing and
 * the number of setup screens (one screen per colour per position).
 */
export type ScreenConfig = {
  side: GarmentSide
  /** Design colours 1..6 (before any underbase). */
  colours: number
  /** Dark garment needs a white underbase — one extra screen + colour slot. */
  darkGarment?: boolean
  /** Whether the shirt was dark when `darkGarment` was last set from its colour. */
  darkFor?: boolean
  /**
   * True while `colours` tracks the automatic artwork estimate; flips false
   * the moment the customer picks a count manually (their choice then wins).
   */
  coloursAuto?: boolean
  /** Spot colours the artwork analyser detected — advisory, drives the mismatch check. */
  detectedColours?: number
  /**
   * Customer explicitly confirmed printing with FEWER colours than detected
   * ("collapse my art to N colours"). Cleared whenever detection changes.
   * Lands in order metadata as the audit trail for invoice disputes.
   */
  mismatchConfirmed?: boolean
}

/**
 * Embroidery configuration for a single side. Captured when a side's
 * decoration method is "embroidery" — stitch count drives pricing, mm
 * dimensions drive the stitch estimate.
 */
export type EmbroideryConfig = {
  side: GarmentSide
  widthMm: number
  heightMm: number
  stitchCount: number
  digitizingFee: number
  /** Optional notes from AI estimator (e.g. complexity, range, hints). */
  aiNotes?: string
  /** Whether the customer accepted the digitizing fee for this side. */
  includeDigitizingFee?: boolean
}

export type CustomizerMetadata = {
  /**
   * Schema version. v2 = print-only (legacy). v3 = supports per-side
   * decoration method (print or embroidery) via sideDecorationMethods.
   * v2 metadata reads as all-print on the new flow for backwards compat.
   */
  version: 2 | 3
  type: "fabric_customizer"
  productId: string
  variantId: string
  sideLayouts: SideLayout[]
  /**
   * When the serialized sideLayouts exceeded the backend's archive threshold
   * (heavy vector artwork), the backend strips them inline and stores the JSON
   * at this R2 URL instead. Rehydration paths re-inline from it server-side.
   */
  sideLayouts_archived_url?: string
  /** Set with the archive URL: inline `sideLayouts` is a light copy (no vector data), not the design. */
  sideLayouts_light?: boolean
  printArea: RenderPlacement
  /**
   * Canvas px the design was authored on (since 2026-10-29). Reopening rescales
   * from this; older designs fall back to savedCanvasSize's printArea rule.
   */
  canvas?: { width: number; height: number }
  sizes: SizeQuantity[]
  pricing: PricingBreakdown
  artifacts: RenderArtifact[]
  /** Customer instructions for production; omitted when empty. */
  printNotes?: string
  /** Hosted copies of uploaded source files (PNG/JPEG/SVG); omitted when storage unavailable. */
  customerOriginalFiles?: CustomerOriginalFileRef[]
  /** SCP digital print size for this line; persisted so an "edit from cart" flow can restore it. */
  scpPrintSizeId?: string
  /**
   * Customer opted in to a paid artwork vectorization / upscaling service after
   * the live DPI check flagged the artwork as too low-resolution for clean print.
   * Surfaced in the admin so the team can charge / process accordingly.
   */
  requiresVectorization?: boolean
  /**
   * Which garment side the customer was viewing when the design was saved /
   * cart-added. Re-hydration restores it so re-opening a back-of-hoodie design
   * doesn't dump the customer onto the front and make them hunt for their work.
   */
  activeSide?: GarmentSide
  /**
   * Per-image print specifications — one entry per top-level Fabric object
   * the customer placed. Drives per-print pricing and is the production-side
   * source of truth for which transfers to cut and how big each one is.
   * Absent on legacy orders (before per-print pricing rolled out); those keep
   * working through the side-level fallback in pricing/cart code.
   */
  prints?: PrintSpec[]
  /**
   * v3+: per-side decoration method. When absent (v2 metadata), all sides
   * default to "print". Each decorated side maps to either "print" or
   * "embroidery"; mixed orders carry both, e.g. front=embroidery, back=print.
   */
  sideDecorationMethods?: Partial<Record<GarmentSide, DecorationMethod>>
  /**
   * v3+: embroidery configuration for sides whose method is "embroidery".
   * Keyed by side. Absent when no side uses embroidery. The stitchCount +
   * dimensions on each entry drive backend pricing for embroidery costs.
   */
  sideEmbroideryConfigs?: Partial<Record<GarmentSide, EmbroideryConfig>>
  /**
   * v3+: screen-print configuration for sides whose method is "screen".
   * Keyed by side. Colour count drives backend pricing and the setup-fee
   * line quantity (one screen per colour per position).
   */
  sideScreenConfigs?: Partial<Record<GarmentSide, ScreenConfig>>
  /**
   * Stable identifier for a "design group" — the set of cart lines that
   * share this same design across multiple (colour × size) variants.
   * Generated once per addCustomizedToCart invocation and stamped on
   * every line produced by the call. The cart UI groups by this id; the
   * customizer fans out edits to all lines in the group. Single-line
   * adds also receive their own group_id so two separate cart adds of
   * the same product never collide visually.
   */
  group_id?: string
  /**
   * How many cart lines this design originally fanned out to (= bulk
   * grid cell count, or 1 for a single-line add). Cart UI uses this to
   * decide whether to render a group header. The "live" group size at
   * any given moment may differ (customer removed a line, etc.); use
   * this as the *original* count for analytics + UI hints, not as the
   * source of truth.
   */
  group_size?: number
}

/**
 * Logical "print" record. One per top-level Fabric object on a side; multiple
 * per side are allowed (capped in UI to keep the print room sane). The size
 * tier determines pricing; manualSize=false means we may auto-snap on the
 * next bounding-box change, true means the customer locked it explicitly.
 */
export type PrintSpec = {
  /** Stable customizer object id (matches `customizerId` on the Fabric object). */
  objectId: string
  side: GarmentSide
  sizeId: ScpPrintSizeId
  /** Size the artwork needs: the smallest the size menu offers. */
  minSizeId?: ScpPrintSizeId
  /** True when the customer has explicitly chosen a size for this print. */
  manualSize: boolean
  /** Approximate physical print size on the garment (cm). */
  approxCm: { width: number; height: number }
}
