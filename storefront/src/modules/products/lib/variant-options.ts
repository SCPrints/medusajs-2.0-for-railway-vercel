import type { HttpTypes } from "@medusajs/types"
import { isEqual } from "lodash"

import { remapStaleExternalGarmentUrl } from "@lib/util/remap-stale-supplier-images"
// Circular with garment-swatch-colors (it imports toTitleSlug); safe — both are only used inside functions.
import { resolveGarmentSwatchColor } from "@modules/products/lib/garment-swatch-colors"

/**
 * Same values as customizer `GarmentSide`; kept local to avoid importing
 * customizer from product lib. Bottle sides fall through to the primary
 * fallback image; the bottle-shop vertical renders its own canvas
 * backdrop separately.
 */
type PrintGarmentSide =
  | "front"
  | "back"
  | "left_sleeve"
  | "right_sleeve"
  | "printed_tag"
  | "bottle_label"
  | "bottle_back_label"

/** Short-sleeve side-view mockups (`public/placeholders/customizer/`). */
const SLEEVE_PLACEHOLDER_LEFT_SHORT = "/placeholders/customizer/left-sleeve-placeholder.svg"

/** Long-sleeve side-view mockups. */
const SLEEVE_PLACEHOLDER_LEFT_LONG = "/placeholders/customizer/left-sleeve-long-placeholder.svg"

/**
 * Generic BACK photo (4:5, transparent) for tops whose supplier has no back
 * photo: a white blank's back, recoloured by the backend
 * (`GET /garment-back/:kind?c=`, backend/src/lib/garment-back.ts).
 */
const genericBackUrl = (kind: string, colourHex: string | null) =>
  `${(process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ?? "").replace(/\/$/, "")}/garment-back/${kind}${
    colourHex ? `?c=${colourHex.replace("#", "").toLowerCase()}` : ""
  }`

/** True for the generic back photo — the Studio labels it so customers know it's not the exact garment. */
export const isGenericGarmentBackUrl = (url: string | null | undefined): boolean =>
  typeof url === "string" && url.includes("/garment-back/")

/** "#1f2a44" as is; "hsl(210 40% 62%)" (unknown colour names) → hex; otherwise null. */
function swatchToHex(css: string | null | undefined): string | null {
  if (!css) return null
  if (/^#[0-9a-f]{6}$/i.test(css)) return css
  const m = /^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)$/i.exec(css)
  if (!m) return null
  const [h, s, l] = [Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100]
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, "0")
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

// "(^|\s)t(\s|$)": Stedman titles tees "Men's Classic T".
const TOP_PATTERN =
  /(?:^|\s)t(?:\s|$)|\b(tees?|t-?shirts?|polos?|shirts?|hoods?|hoodies?|hoody|sweat\s*shirts?|sweats?|jumpers?|sweaters?|pullovers?|crew\s*necks?|crews?|fleeces?|jackets?|soft\s*shells?|shells?|vests?|gilets?|singlets?|tanks?|tops?|jerseys?|cardigans?|anoraks?|parkas?|windbreakers?|puffers?|long\s*sleeves?|tunics?|blouses?)\b/
const COLLAR_PATTERN = /\b(polos?|shirts?|jackets?|soft\s*shells?|shells?|parkas?|anoraks?|windbreakers?|puffers?|blazers?|zip)\b/

/**
 * Upper-body garments that get the generic back drawing when no back photo
 * exists. Headwear, bags, bottles, towels etc. keep reusing their front.
 * "T-shirt" / "polo shirt" etc. only count when the title isn't for pants/shorts.
 */
function isTopGarmentProduct(product: HttpTypes.StoreProduct | undefined): boolean {
  if (!product || isHatGarmentProduct(product) || isBeanieGarmentProduct(product)) return false
  const type = ((product as { type?: { value?: string | null } | null }).type?.value ?? "").toLowerCase()
  const blob = [product.title, product.handle, product.subtitle, type].filter(Boolean).join(" ").toLowerCase()
  if (/\b(pants?|shorts|trousers|skirts?|aprons?|bags?|totes?|socks?)\b/.test(blob) && !TOP_PATTERN.test(product.title?.toLowerCase() ?? "")) {
    return false
  }
  return TOP_PATTERN.test(blob)
}

/**
 * Which generic back suits this top, or null when none fits well enough
 * (vests / gilets: no sleeveless outerwear photo, so they keep their front).
 */
function genericBackKind(product: HttpTypes.StoreProduct): string | null {
  const title = [product.title, product.handle].filter(Boolean).join(" ").toLowerCase()
  if (/\b(hoods?|hoodies?|hoody|hooded)\b/.test(title)) return "hood"
  if (isSleevelessGarmentProduct(product)) {
    return /\b(singlets?|tanks?|camisoles?)\b/.test(title) ? "singlet" : null
  }
  if (/\b(jackets?|soft\s*shells?|shells?|parkas?|anoraks?|windbreakers?|puffers?|coats?|blazers?)\b/.test(title)) return "jacket"
  const collar = COLLAR_PATTERN.test(title) && !/\bt-?shirts?\b/.test(title)
  const long = isLongSleeveGarmentProduct(product)
  if (collar) return long ? "shirt" : "polo"
  return long ? "crew" : "tee"
}

/**
 * Whether sleeve print areas should use long-sleeve placeholder art.
 * Uses product metadata when set; otherwise title/handle/description heuristics
 * (e.g. hoodies vs tees). Override with `metadata.sleeve_length`: "long" | "short".
 */
export function isLongSleeveGarmentProduct(
  product: HttpTypes.StoreProduct | undefined | null
): boolean {
  if (!product) {
    return false
  }

  const meta = (product.metadata ?? {}) as Record<string, unknown>
  const metaString = (key: string): string | null => {
    const v = meta[key]
    return typeof v === "string" && v.trim() ? v.trim().toLowerCase() : null
  }

  for (const key of [
    "sleeve_length",
    "sleeve_type",
    "sleeves",
    "apparel_sleeve",
    "garment_sleeve",
  ] as const) {
    const s = metaString(key)
    if (s) {
      if (/\blong\b/.test(s)) {
        return true
      }
      if (/\bshort\b/.test(s)) {
        return false
      }
    }
  }

  const blob = [
    product.title,
    product.handle,
    product.subtitle,
    product.description,
    metaString("style"),
    metaString("product_type"),
  ]
    .filter(Boolean)
    .join(" ")

  const lower = blob.toLowerCase()

  if (/\b(short[\s-]*sleeve|shortsleeve|s\/s)\b/i.test(blob)) {
    return false
  }
  if (/\b(long[\s-]*sleeve|longsleeve|l\/s)\b/i.test(blob)) {
    return true
  }

  if (
    /\b(hoodie|hood\b|sweatshirt|sweat\s*shirt|fleece|pullover|jumper|sweater|rugby|jerseys?|crewneck|crew\s*neck|cardigan|cardigans)\b/i.test(
      lower
    )
  ) {
    return true
  }

  if (/\b(tee|t-?shirt|tank|singlet|polo)\b/i.test(lower)) {
    return false
  }

  return false
}

const HOODIE_META_KEYS = [
  "garment_type",
  "style",
  "product_type",
  "category",
  "apparel_category",
] as const

/** Hoodie / hooded fleece products — used for home “featured range” and similar rails. */
export function isHoodieGarmentProduct(
  product: HttpTypes.StoreProduct | undefined | null
): boolean {
  if (!product) {
    return false
  }

  const meta = (product.metadata ?? {}) as Record<string, unknown>
  const metaString = (key: string): string | null => {
    const v = meta[key]
    return typeof v === "string" && v.trim() ? v.trim().toLowerCase() : null
  }

  for (const key of HOODIE_META_KEYS) {
    const s = metaString(key)
    if (s && /\bhoodie\b/.test(s)) {
      return true
    }
  }

  const blob = [
    product.title,
    product.handle,
    product.subtitle,
    product.description,
    metaString("style"),
    metaString("product_type"),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()

  return /\b(hoodie|hoodies|hooded|hood\b|zip\s*hood|zip\s*hoodie|sweatshirt|sweat\s*shirt)\b/.test(
    blob
  )
}

const HEADWEAR_META_KEYS = [
  "garment_type",
  "style",
  "product_type",
  "category",
  "apparel_category",
  "headwear_type",
] as const

const readHeadwearMeta = (
  product: HttpTypes.StoreProduct | undefined | null
): { metaBlob: string; titleBlob: string } => {
  const meta = (product?.metadata ?? {}) as Record<string, unknown>
  const metaString = (key: string): string | null => {
    const v = meta[key]
    return typeof v === "string" && v.trim() ? v.trim().toLowerCase() : null
  }
  const metaBlob = HEADWEAR_META_KEYS.map(metaString).filter(Boolean).join(" ")
  const titleBlob = [
    product?.title,
    product?.handle,
    product?.subtitle,
    product?.description,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
  return { metaBlob, titleBlob }
}

/**
 * Beanie products — knit pull-on caps with no brim. Decoration is embroidery
 * only; the print customizer is suppressed in favour of the embroidery panel.
 *
 * Detection order: explicit metadata first (canonical, override-friendly) →
 * title/handle keyword fallback. The fallback intentionally requires the
 * word "beanie" rather than just "knit" or "fleece" so a fleece pullover
 * doesn't get misclassified.
 */
export function isBeanieGarmentProduct(
  product: HttpTypes.StoreProduct | undefined | null
): boolean {
  if (!product) return false
  const { metaBlob, titleBlob } = readHeadwearMeta(product)
  if (/\bbeanie(s)?\b/.test(metaBlob)) return true
  return /\bbeanie(s)?\b/.test(titleBlob)
}

/**
 * Hat / cap products with a brim — baseball caps, snapbacks, truckers,
 * buckets, etc. Print is allowed but locked to A6 (the only realistic
 * size on a curved crown). Embroidery is also allowed.
 *
 * Beanies are explicitly excluded so they don't double-classify; the
 * beanie path takes precedence.
 */
export function isHatGarmentProduct(
  product: HttpTypes.StoreProduct | undefined | null
): boolean {
  if (!product) return false
  if (isBeanieGarmentProduct(product)) return false
  const { metaBlob, titleBlob } = readHeadwearMeta(product)
  // Metadata wins. We accept "hat", "cap", or "headwear" as a generic
  // signal; "beanie" was already excluded above.
  if (/\b(hat|cap|caps|headwear)\b/.test(metaBlob)) return true
  // Title fallback. Caps/snapbacks/truckers/buckets/visors all use the
  // brimmed-headwear print restrictions. We anchor on whole words to
  // avoid false positives (e.g. "capacity", "thatched").
  return /\b(cap|caps|snapback(s)?|trucker(s)?|bucket\s*hat|visor(s)?|brim(med)?|hat(s)?)\b/.test(
    titleBlob
  )
}

const PUFFER_META_KEYS = [
  "garment_type",
  "style",
  "product_type",
  "category",
  "apparel_category",
] as const

/**
 * Puffer / insulated jackets — heat-applied decoration (DTF, screen) damages
 * the fill, so the customizer locks these to embroidery-only.
 *
 * Detection covers the obvious "puffer" naming plus the broader vocabulary
 * suppliers use for the same construction: "quilted", "down(-filled/jacket)",
 * "padded jacket/vest/gilet/bodywarmer", "insulated jacket/vest/...". Standalone
 * "padded" / "insulated" are excluded because they false-positive on shoulder
 * padding and thermal liners. Searches `product.description` too — many products
 * (e.g. "Womens Tailor Jacket" with a Quilted feature) hide the signal there.
 */
export function isPufferJacketProduct(
  product: HttpTypes.StoreProduct | undefined | null
): boolean {
  if (!product) return false
  const meta = (product.metadata ?? {}) as Record<string, unknown>
  const metaString = (key: string): string | null => {
    const v = meta[key]
    return typeof v === "string" && v.trim() ? v.trim().toLowerCase() : null
  }
  const PATTERN =
    /\b(puffer|quilted|down[\s-]?(?:jacket|filled|fill|vest)|(?:padded|insulated)[\s-]?(?:jacket|vest|gilet|bodywarmer|coat|parka))\b/
  const metaBlob = PUFFER_META_KEYS.map(metaString).filter(Boolean).join(" ")
  if (PATTERN.test(metaBlob)) return true
  const titleBlob = [product.title, product.handle, product.subtitle, product.description]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
  return PATTERN.test(titleBlob)
}

/**
 * Sleeveless garments — vests, singlets, tank tops, camisoles. No sleeve
 * sides should be offered for decoration on these. Detection mirrors the
 * puffer/beanie pattern: metadata first, then a title/handle keyword
 * fallback. Word boundaries (`\b…\b`) keep "investment" / "vested" /
 * "stank" / "tankini" out of the match, and "tank top" is handled by the
 * lone `\btank\b` already catching the first word.
 */
export function isSleevelessGarmentProduct(
  product: HttpTypes.StoreProduct | undefined | null
): boolean {
  if (!product) return false
  const meta = (product.metadata ?? {}) as Record<string, unknown>
  const metaString = (key: string): string | null => {
    const v = meta[key]
    return typeof v === "string" && v.trim() ? v.trim().toLowerCase() : null
  }
  const SLEEVELESS_PATTERN = /\b(?:vest|singlet|tank|camisole)s?\b/
  const metaBlob = PUFFER_META_KEYS.map(metaString).filter(Boolean).join(" ")
  if (SLEEVELESS_PATTERN.test(metaBlob)) return true
  const titleBlob = [product.title, product.handle, product.subtitle]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
  return SLEEVELESS_PATTERN.test(titleBlob)
}

function getSleevePlaceholderUrl(
  side: "left_sleeve" | "right_sleeve",
  product: HttpTypes.StoreProduct | undefined
): string {
  // Both sleeve sides resolve to the same source file — the right sleeve view
  // is rendered by mirroring (CSS scaleX(-1)) in the canvas stage. This keeps
  // a single source of truth so future placeholder updates only happen once.
  const long = isLongSleeveGarmentProduct(product)
  // `side` retained in the signature for callers that may key by side (e.g.
  // analytics, mockup naming) even though both branches return the left URL.
  void side
  return long ? SLEEVE_PLACEHOLDER_LEFT_LONG : SLEEVE_PLACEHOLDER_LEFT_SHORT
}

/** Normalizes option titles and colour labels for stable matching across UI and API. */
// Colour matching calls this on the same few hundred labels and photo URLs tens of thousands of
// times per product (70 colours × 93 photos × sibling checks on the Staple Tee), so results are kept.
// ponytail: cleared wholesale at 5,000 entries; an LRU only if a page ever cycles more strings than that.
const titleSlugs = new Map<string, string>()
export const toTitleSlug = (value: string) => {
  let slug = titleSlugs.get(value)
  if (slug === undefined) {
    slug = value
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
    if (titleSlugs.size >= 5000) titleSlugs.clear()
    titleSlugs.set(value, slug)
  }
  return slug
}

/** Shared matcher for color-like product option titles (Color/Colour/Shade). */
export const COLOR_OPTION_MATCHER = /(color|colour|shade)/i

export const isColorOptionTitle = (title: string | undefined | null): boolean =>
  typeof title === "string" && COLOR_OPTION_MATCHER.test(title)

export const normalizeImageUrl = (url: string) => url.split("?")[0].trim()

export const optionsAsKeymap = (
  variantOptions: unknown[] | undefined,
  product?: HttpTypes.StoreProduct
) => {
  return (variantOptions ?? []).reduce(
    (acc: Record<string, string | undefined>, varopt: any) => {
      if (varopt.value === null || varopt.value === undefined) {
        return acc
      }
      if (varopt.option?.title) {
        acc[varopt.option.title] = varopt.value
        return acc
      }
      if (product?.options?.length && varopt.option_id) {
        const def = product.options.find((o) => o.id === varopt.option_id)
        if (def?.title) {
          acc[def.title] = varopt.value
        }
      }
      return acc
    },
    {}
  )
}

/**
 * Resolves a variant’s value for a product option, including when the Store API
 * returns `options` entries with `option_id` but no nested `option.title`.
 */
export const getVariantOptionValue = (
  variant: HttpTypes.StoreProductVariant,
  optionTitle: string,
  product?: HttpTypes.StoreProduct
) => {
  const normalizedTitle = toTitleSlug(optionTitle)

  const fromEmbedded = (variant.options ?? []).find((variantOption: any) => {
    const title = variantOption?.option?.title
    return typeof title === "string" && toTitleSlug(title) === normalizedTitle
  })
  if (fromEmbedded) {
    return (fromEmbedded.value as string | undefined) ?? undefined
  }

  if (!product?.options?.length) {
    return undefined
  }
  const productOption = product.options.find(
    (o) => o.title && toTitleSlug(o.title) === normalizedTitle
  )
  if (!productOption?.id) {
    return undefined
  }
  const byId = (variant.options ?? []).find(
    (vo) => (vo as { option_id?: string })?.option_id === productOption.id
  )
  return (byId as { value?: string } | undefined)?.value
}

/** First variant whose colour option matches `colorValue` (slug-safe), for gallery/thumbnail previews. */
export function findFirstVariantForColorValue(
  product: HttpTypes.StoreProduct,
  colorValue: string
): HttpTypes.StoreProductVariant | undefined {
  const colorOption = product.options?.find((o) => isColorOptionTitle(o.title))
  const colorTitle = colorOption?.title
  if (!colorTitle) {
    return undefined
  }
  const want = toTitleSlug(colorValue)
  return (product.variants ?? []).find((v) => {
    const val = getVariantOptionValue(v, colorTitle, product)
    return typeof val === "string" && toTitleSlug(val) === want
  })
}

const parseGarmentImagesObject = (
  garmentImages: unknown
): { front?: string; back?: string; urls: string[] } => {
  if (!garmentImages) {
    return { urls: [] }
  }

  if (typeof garmentImages === "string") {
    try {
      const parsed = JSON.parse(garmentImages) as Record<string, unknown>
      const all = Array.isArray(parsed.all) ? parsed.all : []
      const modelImage =
        typeof parsed.model_image === "string" && parsed.model_image.length
          ? parsed.model_image
          : undefined
      const raw = [parsed.front, parsed.back, ...all, modelImage].filter(
        (value): value is string => typeof value === "string" && value.length > 0
      )
      return {
        front: typeof parsed.front === "string" && parsed.front.length ? parsed.front : undefined,
        back: typeof parsed.back === "string" && parsed.back.length ? parsed.back : undefined,
        urls: dedupeImageUrls(raw),
      }
    } catch {
      return { urls: [] }
    }
  }

  if (typeof garmentImages !== "object" || garmentImages === null) {
    return { urls: [] }
  }

  const obj = garmentImages as Record<string, unknown>
  const all = Array.isArray(obj.all) ? obj.all : []
  const modelImage =
    typeof obj.model_image === "string" && obj.model_image.length
      ? obj.model_image
      : undefined
  const raw = [obj.front, obj.back, ...all, modelImage].filter(
    (value): value is string => typeof value === "string" && value.length > 0
  )

  return {
    front: typeof obj.front === "string" && obj.front.length ? obj.front : undefined,
    back: typeof obj.back === "string" && obj.back.length ? obj.back : undefined,
    urls: dedupeImageUrls(raw),
  }
}

function dedupeImageUrls(urls: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const url of urls) {
    const key = normalizeImageUrl(url)
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    out.push(url)
  }
  return out
}

/** All garment image URLs for gallery (front, back, unique extras). */
export const getGarmentImageUrlsFromMetadata = (
  metadata: Record<string, unknown> | undefined
): string[] => {
  const garmentImages = metadata?.garment_images
  const { urls } = parseGarmentImagesObject(garmentImages)
  return urls
}

/** Single URL for swatches: prefer explicit front, else first gallery URL. */
export const getGarmentSwatchImageUrlFromMetadata = (
  metadata: Record<string, unknown> | undefined
): string | undefined => {
  const garmentImages = metadata?.garment_images
  const { front, urls } = parseGarmentImagesObject(garmentImages)
  if (front) {
    return front
  }
  return urls[0]
}

export const findProductImageByUrl = (
  url: string,
  validImages: Array<{ id: string; url: string }>
): { id: string; url: string } | undefined => {
  const target = normalizeImageUrl(url)
  return validImages.find(
    (image) => image.url === url || normalizeImageUrl(image.url) === target
  )
}

/** Minimum digit length in an image filename to treat as a SKU-mappable product code. */
const MIN_IMAGE_SKU_CODE_LEN = 5

/**
 * Extracts a numeric “style code” from an image path (DNC: `.../3335100.jpg` — no colour words in URL).
 * Prefers a basename that is all digits; otherwise the longest 5+ digit run in the filename.
 */
function extractImageBasenameNumericCode(url: string): string | null {
  const noQuery = url.split("?")[0] ?? url
  const lastSegment = (noQuery.split("/").pop() ?? "").split("?")[0] ?? ""
  if (!lastSegment) {
    return null
  }
  const nameOnly = lastSegment.split(".")[0] ?? lastSegment
  if (/^\d+$/.test(nameOnly) && nameOnly.length >= MIN_IMAGE_SKU_CODE_LEN) {
    return nameOnly
  }
  const m = nameOnly.match(/(\d{5,})/g)
  if (!m?.length) {
    return null
  }
  const best = m.reduce((a, b) => (b.length > a.length ? b : a))
  return best.length >= MIN_IMAGE_SKU_CODE_LEN ? best : null
}

/**
 * Picks the product image whose filename code is a prefix of `variant.sku` (longest match wins).
 * Used for suppliers that encode colour in SKU digits but not in image URL text.
 */
export function findProductImageByVariantSku(
  validImages: Array<{ id: string; url: string }>,
  variant: HttpTypes.StoreProductVariant
): { id: string; url: string } | undefined {
  const rawSku = (variant as { sku?: string | null }).sku
  const sku = typeof rawSku === "string" && rawSku.length > 0 ? rawSku.trim() : ""
  if (!sku || validImages.length <= 1) {
    return undefined
  }
  const pairs: { code: string; image: { id: string; url: string } }[] = []
  for (const image of validImages) {
    const code = extractImageBasenameNumericCode(image.url)
    if (code) {
      pairs.push({ code, image })
    }
  }
  if (pairs.length === 0) {
    return undefined
  }
  pairs.sort((a, b) => b.code.length - a.code.length)
  for (const { code, image } of pairs) {
    if (sku.startsWith(code)) {
      return image
    }
  }
  return undefined
}

/** Tokens derived from a colour label for matching inside image URLs/filenames. */
export const buildColorNeedles = (colorValue: string): string[] => {
  const normalized = toTitleSlug(colorValue)
  if (!normalized) {
    return []
  }
  const words = normalized.split(" ").filter(Boolean)
  const compact = words.join("")
  const joinedWithDash = words.join("-")
  const joinedWithUnderscore = words.join("_")
  return Array.from(new Set([normalized, compact, joinedWithDash, joinedWithUnderscore, ...words]))
}

export const urlMatchesColorNeedles = (url: string, needles: string[]): boolean => {
  if (!needles.length) {
    return true
  }
  const normalizedUrl = toTitleSlug(url)
  return needles.some((needle) => normalizedUrl.includes(needle))
}

/**
 * Stricter than {@link urlMatchesColorNeedles}: for multi-word colours, every significant word
 * must appear in the URL/filename. Prevents e.g. "Marle" alone matching both "White Marle" and "Grey Marle".
 */
export const urlMatchesColorLabelStrict = (url: string, colorLabel: string): boolean => {
  const normalizedUrl = toTitleSlug(url).replace(/\s/g, "")
  const slug = toTitleSlug(colorLabel)
  if (!slug) {
    return true
  }

  const compact = slug.replace(/\s/g, "")
  if (compact && normalizedUrl.includes(compact)) {
    return true
  }

  const words = slug.split(/\s+/).filter((w) => w.length >= 2)
  if (words.length >= 2) {
    return words.every((w) => normalizedUrl.includes(w))
  }

  if (words.length === 1) {
    return normalizedUrl.includes(words[0])
  }

  return Boolean(compact && normalizedUrl.includes(compact))
}

/**
 * All colour labels carried by a product — from the colour-like option's
 * values, falling back to variant option values when the option payload has
 * no `values` (depends on the fields the caller fetched). Used to make
 * colour→image matching sibling-aware.
 */
export function getProductColorLabels(
  product: HttpTypes.StoreProduct | undefined | null
): string[] {
  if (!product) {
    return []
  }
  const colorOption = product.options?.find((o) => isColorOptionTitle(o.title))
  if (!colorOption) {
    return []
  }
  const bySlug = new Map<string, string>()
  for (const optionValue of colorOption.values ?? []) {
    const value = (optionValue as { value?: string | null })?.value
    if (typeof value === "string" && value.trim()) {
      const slug = toTitleSlug(value)
      if (slug && !bySlug.has(slug)) {
        bySlug.set(slug, value)
      }
    }
  }
  if (bySlug.size === 0 && colorOption.title) {
    for (const variant of product.variants ?? []) {
      const value = getVariantOptionValue(variant, colorOption.title, product)
      if (typeof value === "string" && value.trim()) {
        const slug = toTitleSlug(value)
        if (slug && !bySlug.has(slug)) {
          bySlug.set(slug, value)
        }
      }
    }
  }
  return Array.from(bySlug.values())
}

/**
 * Sibling-aware colour match for product images. True when the URL
 * strict-matches `colorLabel` AND is not claimed by a MORE SPECIFIC sibling
 * colour of the same product — one whose compact slug contains this colour's
 * compact slug plus more, e.g. "Black Camo" vs "Camo", "Off White" vs "White",
 * "Grey Marle" vs "Grey".
 *
 * Without this, picking "Camo" on a product that also sells "Black Camo"
 * strict-matches the `_BLACK_CAMO_` files too, and whichever colour's front
 * sits earlier in `product.images` wins (2026-06-11 Staple Camo Tee: both
 * swatches rendered the black camo garment). With an empty `allColorLabels`
 * this degrades to plain {@link urlMatchesColorLabelStrict}.
 */
export function urlMatchesColorAmongSiblings(
  url: string,
  colorLabel: string,
  allColorLabels: string[]
): boolean {
  if (!urlMatchesColorLabelStrict(url, colorLabel)) {
    return false
  }
  const wantSlug = toTitleSlug(colorLabel)
  const wantCompact = wantSlug.replace(/\s/g, "")
  if (!wantCompact) {
    return true
  }
  for (const sibling of allColorLabels) {
    const sibSlug = toTitleSlug(sibling)
    if (!sibSlug || sibSlug === wantSlug) {
      continue
    }
    const sibCompact = sibSlug.replace(/\s/g, "")
    if (
      sibCompact.length > wantCompact.length &&
      sibCompact.includes(wantCompact) &&
      urlMatchesColorLabelStrict(url, sibling)
    ) {
      return false
    }
  }
  return true
}

/**
 * Wholesaler / filename tokens that often stand in for a colour (when the label
 * is "Tan" but the file only contains `KHK_` or `blk`).
 */
const APPAREL_COLOR_CODE_HINTS: Record<string, string[]> = {
  black: ["blk", "blck", "bkk", "bkg"],
  navy: ["navy", "nvy", "nav", "nvd"],
  tan: ["tan", "khk", "khc", "kaki", "oat", "sand", "bge"],
  khaki: ["khk", "khc", "tan", "sand", "bge"],
  stone: ["stone", "sto", "gry", "mrl"],
  natural: ["natural", "nat", "natur"],
  beige: ["beige", "bge", "bgr"],
  marle: ["marle", "mrl", "mrla"],
  grey: ["grey", "gry", "gray", "grye"],
  gray: ["grey", "gry", "gray"],
  white: ["white", "wht", "whte"],
  charcoal: ["charcoal", "char", "chc"],
  green: ["green", "grn", "kgn"],
  red: ["red", "crd", "bgrd"],
  orange: ["orange", "ong", "org", "gng"],
  yellow: ["yellow", "yel", "gld"],
  pink: ["pink", "pik", "pnk"],
  purple: ["purple", "ppl", "pur"],
  maroon: ["maroon", "mrn", "bgy"],
  brown: ["brown", "brn", "brwn"],
  rust: ["rust", "rts"],
  olive: ["olive", "olv", "oli"],
  bone: ["bone", "bne", "bwn"],
  silver: ["silver", "slv", "slvr"],
  gold: ["gold", "gld", "gol"],
}

/**
 * Broader than {@link buildColorNeedles} — adds common apparel abbreviations
 * for relaxed URL matching when strict matching fails.
 */
export function buildColorNeedlesForRelaxedMatch(colorLabel: string): string[] {
  const base = buildColorNeedles(colorLabel)
  const slug = toTitleSlug(colorLabel)
  if (!slug) {
    return base
  }
  const first = slug.split(/\s+/).find((w) => w.length >= 2) ?? slug
  const hint = APPAREL_COLOR_CODE_HINTS[first]
  if (!hint) {
    return base
  }
  return Array.from(new Set([...base, ...hint.map((h) => h.toLowerCase())]))
}

/**
 * `garment_images` on a variant already refers to that variant; URLs often have no
 * human-readable colour token. If strict name matching removes every URL, keep the
 * variant’s metadata URLs.
 */
export function filterGarmentImageUrlsForVariantColor(
  urls: string[],
  selectedColor: string | undefined,
  allColorLabels: string[] = []
): string[] {
  if (!selectedColor || urls.length === 0) {
    return urls
  }
  const narrowed = urls.filter((url) =>
    urlMatchesColorAmongSiblings(url, selectedColor, allColorLabels)
  )
  return narrowed.length > 0 ? narrowed : urls
}

function variantIsPurchasable(variant: HttpTypes.StoreProductVariant): boolean {
  if (!variant.manage_inventory) {
    return true
  }
  if (variant.allow_backorder) {
    return true
  }
  return (variant.inventory_quantity ?? 0) > 0
}

/** True for plain "Black" or colours that start with "Black " (e.g. Black Marle). */
function isBlackGarmentColor(colorValue: string): boolean {
  const n = toTitleSlug(colorValue)
  if (!n) {
    return false
  }
  return n === "black" || n.startsWith("black ")
}

function pickDefinedStringOptions(
  map: Record<string, string | undefined>
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  for (const [k, v] of Object.entries(map)) {
    if (typeof v === "string") {
      out[k] = v
    }
  }
  return out
}

/**
 * Single source of truth for PDP: which Medusa variant matches the current option selection
 * (ProductActions, ImageGallery, EmbeddedProductCustomizer).
 */
export function resolveVariantFromOptions(
  product: HttpTypes.StoreProduct,
  options: Record<string, string | undefined>
): HttpTypes.StoreProductVariant | undefined {
  const variants = product.variants ?? []
  if (!variants.length) {
    return undefined
  }

  const exact = variants.find((v) =>
    isEqual(optionsAsKeymap(v.options ?? undefined, product), options)
  )
  if (exact) {
    return exact
  }

  const selectedEntries = Object.entries(options).filter(
    (e): e is [string, string] => typeof e[1] === "string" && e[1].length > 0
  )

  if (!selectedEntries.length) {
    return variants[0]
  }

  const partial = variants.find((v) => {
    const vo = optionsAsKeymap(v.options ?? undefined, product)
    return selectedEntries.every(([title, value]) => value === vo[title])
  })
  if (partial) {
    return partial
  }

  const colorOption = product.options?.find((o) => isColorOptionTitle(o.title))
  const colorTitle = colorOption?.title
  const selectedColor =
    typeof colorTitle === "string" ? options[colorTitle] : undefined
  const sizeOption = product.options?.find(
    (o) => /size/i.test(o.title ?? "") && !isColorOptionTitle(o.title)
  )
  const sizeTitle = sizeOption?.title
  const selectedSize =
    typeof sizeTitle === "string" ? options[sizeTitle] : undefined

  let pool = variants
  if (typeof selectedColor === "string" && colorTitle) {
    const want = toTitleSlug(selectedColor)
    const colorFiltered = variants.filter((v) => {
      const val = getVariantOptionValue(v, colorTitle, product)
      return typeof val === "string" && toTitleSlug(val) === want
    })
    if (colorFiltered.length) {
      pool = colorFiltered
    }
  }

  if (typeof selectedSize === "string" && sizeTitle) {
    const wantSize = toTitleSlug(selectedSize)
    const sizeMatch = pool.find((v) => {
      const val = getVariantOptionValue(v, sizeTitle, product)
      return typeof val === "string" && toTitleSlug(val) === wantSize
    })
    if (sizeMatch) {
      return sizeMatch
    }
  }

  return pool.find(variantIsPurchasable) ?? pool[0]
}

/**
 * Initial option values for the PDP: full variant selection so the gallery can resolve one colour.
 * Prefers an in-stock Black garment when a Colour option exists; otherwise first purchasable variant.
 */
export function getDefaultProductOptions(
  product: HttpTypes.StoreProduct
): Record<string, string | undefined> {
  const variants = product.variants ?? []
  if (variants.length === 0) {
    return {}
  }

  if (variants.length === 1) {
    return pickDefinedStringOptions(
      optionsAsKeymap(variants[0].options ?? undefined, product)
    )
  }

  const colorOption = product.options?.find((o) => isColorOptionTitle(o.title))
  const colorTitle = colorOption?.title

  let chosen: HttpTypes.StoreProductVariant

  if (colorTitle) {
    const blackVariants = variants.filter((v) => {
      const c = getVariantOptionValue(v, colorTitle, product)
      return typeof c === "string" && isBlackGarmentColor(c)
    })
    // Plain Black ahead of "Black Marle" and friends: list order was putting
    // customers who wanted black into the marle (Staple Tee, 30 Dec 2026).
    const isPlain = (v: HttpTypes.StoreProductVariant) =>
      toTitleSlug(getVariantOptionValue(v, colorTitle, product) ?? "") === "black"
    blackVariants.sort((a, b) => Number(isPlain(b)) - Number(isPlain(a)))
    chosen =
      blackVariants.find(variantIsPurchasable) ??
      blackVariants[0] ??
      variants.find(variantIsPurchasable) ??
      variants[0]
  } else {
    chosen = variants.find(variantIsPurchasable) ?? variants[0]
  }

  return pickDefinedStringOptions(optionsAsKeymap(chosen.options ?? undefined, product))
}

/** Match product option by title (slug-safe). */
export const findProductOptionByTitle = (
  product: HttpTypes.StoreProduct,
  optionTitle: string
) => {
  const want = toTitleSlug(optionTitle)
  return product.options?.find((o) => o.title && toTitleSlug(o.title) === want)
}

/**
 * Primary garment mockup URL for the selected variant — same resolution rules as the PDP
 * image gallery (variant `garment_images` metadata, then colour-matched product images).
 */
export function getPrimaryGarmentImageUrl(
  product: HttpTypes.StoreProduct | undefined,
  variant: HttpTypes.StoreProductVariant | undefined
): string | null {
  if (!product) {
    return null
  }
  if (!variant) {
    return remapStaleExternalGarmentUrl(
      product.thumbnail ?? product.images?.find((i) => i.url)?.url ?? null
    )
  }

  const validImages = (product.images ?? [])
    .filter((image) => Boolean(image.url))
    .map((image) => ({
      id: image.id,
      url: image.url as string,
    }))

  const colorOption = product.options?.find((o) => isColorOptionTitle(o.title))
  const colorTitle = colorOption?.title
  const selectedColor = colorTitle
    ? getVariantOptionValue(variant, colorTitle, product)
    : undefined

  const allColorLabels = getProductColorLabels(product)

  const rawFromMetadata = getGarmentImageUrlsFromMetadata(
    (variant.metadata ?? {}) as Record<string, unknown>
  )
  const mappedVariantImages = filterGarmentImageUrlsForVariantColor(
    rawFromMetadata,
    selectedColor,
    allColorLabels
  )

  if (mappedVariantImages.length) {
    const firstUrl = mappedVariantImages[0]
    const fromProduct = findProductImageByUrl(firstUrl, validImages)
    return remapStaleExternalGarmentUrl(fromProduct?.url ?? firstUrl)
  }

  if (validImages.length <= 1) {
    return remapStaleExternalGarmentUrl(validImages[0]?.url ?? product.thumbnail ?? null)
  }

  if (selectedColor) {
    const strict = validImages.filter((image) =>
      urlMatchesColorAmongSiblings(image.url, selectedColor, allColorLabels)
    )
    if (strict.length) {
      // Front-ish pick, NOT strict[0] — array order is not a contract (see
      // pickFrontishGarmentUrl). strict[0] showed the BACK photo whenever a
      // repair/import left the colour's back earlier in the array.
      const frontish = pickFrontishGarmentUrl(strict.map((i) => i.url))
      return remapStaleExternalGarmentUrl(frontish ?? strict[0].url)
    }
  }

  const bySku = findProductImageByVariantSku(validImages, variant)
  if (bySku) {
    return remapStaleExternalGarmentUrl(bySku.url)
  }

  if (selectedColor) {
    const relaxedNeedles = buildColorNeedlesForRelaxedMatch(selectedColor)
    const relaxed = validImages.filter((image) =>
      urlMatchesColorNeedles(image.url, relaxedNeedles)
    )
    if (relaxed.length) {
      const frontish = pickFrontishGarmentUrl(relaxed.map((i) => i.url))
      return remapStaleExternalGarmentUrl(frontish ?? relaxed[0].url)
    }
  }

  return remapStaleExternalGarmentUrl(
    pickFrontishGarmentUrl(validImages.map((i) => i.url)) ??
      validImages[0]?.url ??
      product.thumbnail ??
      null
  )
}

const garmentUrlLooksLikeBack = (url: string) => {
  const slug = toTitleSlug(url)
  const lower = url.toLowerCase()
  return (
    /\bback\b/.test(slug) ||
    /[-/_.]back[-/_.]/i.test(lower) ||
    lower.includes("back.") ||
    lower.includes("_back") ||
    lower.includes("-back") ||
    // FashionBiz convention: *Product*_02_ = flat back (handles _Product_ and _bProduct_ CDN variants)
    (lower.includes("product") && (lower.includes("_02_") || lower.includes("_02.")))
  )
}

const garmentUrlLooksLikeFront = (url: string) => {
  const slug = toTitleSlug(url)
  const lower = url.toLowerCase()
  return (
    /\bfront\b/.test(slug) ||
    /[-/_.]front[-/_.]/i.test(lower) ||
    lower.includes("front.") ||
    lower.includes("_front") ||
    lower.includes("-front") ||
    // FashionBiz convention: *Product*_01_ = flat front (handles _Product_ and _bProduct_ CDN variants)
    (lower.includes("product") && (lower.includes("_01_") || lower.includes("_01.")))
  )
}

/** Side/turn/thumb/detail shots — real photos, but never the preferred front view. */
const garmentUrlLooksLikeAltView = (url: string) => {
  const file = (url.split("?")[0].split("/").pop() ?? "").toLowerCase()
  return /(^|[-_.])(side|turn|thumb|detail|swatch)([-_.]|$)/.test(file)
}

/**
 * Lifestyle/on-body MODEL shots — a person wearing the garment. Real photos but
 * unusable as the customizer canvas base (you can't place a print on a slouched
 * model). The customizer/proof was picking these because they carry no
 * front/back/side token, so they scored "neutral" and won the first-neutral
 * fallback. Gildan/Comfort-Colors lifestyle files are `_03/_04/_05` (adult) and
 * `_c1` (youth); other suppliers use explicit model/lifestyle/worn tokens.
 */
const garmentUrlLooksLikeModel = (url: string) => {
  const file = (url.split("?")[0].split("/").pop() ?? "").toLowerCase()
  return (
    /(^|[-_.])(model|lifestyle|worn|onbody|on-body)([-_.]|$)/.test(file) ||
    /[-_.]0[345]([-_.]|$)/.test(file) ||
    /[-_.]c1([-_.]|$)/.test(file)
  )
}

/**
 * Order-independent front pick from a set of candidate URLs. AS Colour colour
 * fronts carry NO "front" token (`_BLACK__` is the front, `_BLACK_BACK` the
 * back), so "front" here means: an explicit front marker if present, else the
 * first url that is neither a back nor a side/turn/thumb shot, else any
 * non-back. Selection MUST NOT depend on `product.images` array order — image
 * repair/scrape scripts and supplier re-imports append/reorder freely, and
 * order-dependent picks regress to showing backs (2026-06-10 incident: the
 * repair appended recovered colour fronts after the existing backs and every
 * repaired colour's canvas flipped to the back photo).
 */
const pickFrontishGarmentUrl = (urls: string[]): string | undefined =>
  urls.find((u) => garmentUrlLooksLikeFront(u) && !garmentUrlLooksLikeModel(u)) ??
  urls.find(garmentUrlLooksLikeFront) ??
  urls.find(
    (u) =>
      !garmentUrlLooksLikeBack(u) &&
      !garmentUrlLooksLikeAltView(u) &&
      !garmentUrlLooksLikeModel(u)
  ) ??
  urls.find((u) => !garmentUrlLooksLikeBack(u) && !garmentUrlLooksLikeAltView(u)) ??
  urls.find((u) => !garmentUrlLooksLikeBack(u))

/**
 * Display rank for ordering garment views: explicit front (0) → neutral, e.g.
 * an AS Colour `_COLOUR__` front (1) → side/turn/thumb (2) → back (3). Use with
 * a stable sort so a colour-filtered gallery leads with the front no matter
 * where imports/repair scripts left it in the `product.images` array.
 */
export const garmentUrlViewRank = (url: string): number =>
  garmentUrlLooksLikeFront(url)
    ? 0
    : garmentUrlLooksLikeBack(url)
    ? 3
    : garmentUrlLooksLikeAltView(url) || garmentUrlLooksLikeModel(url)
    ? 2
    : 1

/**
 * Cart-line thumbnail fallback chain used by the cart dropdown, cart line
 * component, and cart group template: primary garment image → product
 * thumbnail → line thumbnail. Centralised so the three render paths stay
 * in sync; the customizer mockup (which renders against a white placeholder
 * for sleeve / tag prints) is intentionally ignored here so the swatch
 * thumbnail in the cart always shows the actual garment colour.
 */
export function resolveCartLineImageUrl(
  line:
    | {
        variant?:
          | (HttpTypes.StoreProductVariant & {
              product?: HttpTypes.StoreProduct | null | undefined
            })
          | null
          | undefined
        thumbnail?: string | null
      }
    | null
    | undefined
): string | null {
  if (!line) return null
  const variant = line.variant ?? undefined
  const product = variant?.product as HttpTypes.StoreProduct | undefined
  return (
    getPrimaryGarmentImageUrl(product, variant) ??
    product?.thumbnail ??
    line.thumbnail ??
    null
  )
}

/**
 * Every product image of the variant's colour, best view for `side` first
 * (front side: fronts → neutral → side shots → backs; back side: backs first).
 * The customizer canvas tries these before generic shots when the chosen colour
 * photo is dead: AS Colour products often carry a dead copy of a colour's front
 * next to a live one, and skipping straight to the generic front showed staff a
 * white model tee for a Faded Brown job (2026-11-23).
 */
export function getColourGarmentImageUrls(
  product: HttpTypes.StoreProduct | undefined,
  variant: HttpTypes.StoreProductVariant | undefined,
  side: PrintGarmentSide
): string[] {
  const colorTitle = product?.options?.find((o) => isColorOptionTitle(o.title))?.title
  const colour =
    product && variant && colorTitle ? getVariantOptionValue(variant, colorTitle, product) : undefined
  if (!product || !colour) return []
  const labels = getProductColorLabels(product)
  const rank = (u: string) => {
    const r = garmentUrlViewRank(u)
    return side === "back" ? (r === 3 ? -1 : r) : r
  }
  return (product.images ?? [])
    .map((image) => image.url)
    .filter((u): u is string => Boolean(u) && urlMatchesColorAmongSiblings(u!, colour, labels))
    .sort((a, b) => rank(a) - rank(b))
}

/**
 * Garment mockup URL for the customizer canvas and mockup renders, matched to print side.
 * Front/back: variant `garment_images`, colour-matched product images, then filename heuristics.
 * Sleeves: static placeholders (no per-product sleeve photography in catalog).
 */
export function getGarmentImageUrlForPrintSide(
  product: HttpTypes.StoreProduct | undefined,
  variant: HttpTypes.StoreProductVariant | undefined,
  side: PrintGarmentSide,
  defaultGarmentImage: string | null
): string | null {
  if (side === "left_sleeve") {
    return getSleevePlaceholderUrl("left_sleeve", product)
  }
  if (side === "right_sleeve") {
    return getSleevePlaceholderUrl("right_sleeve", product)
  }

  const primaryFallback = getPrimaryGarmentImageUrl(product, variant) ?? defaultGarmentImage

  if (side === "printed_tag") {
    return primaryFallback
  }

  if (!product) {
    return primaryFallback
  }

  const validImages = (product.images ?? [])
    .filter((image) => Boolean(image.url))
    .map((image) => ({
      id: image.id,
      url: image.url as string,
    }))

  const resolveToStoreUrl = (u: string | undefined | null): string | null => {
    if (!u?.trim()) {
      return null
    }
    const trimmed = u.trim()
    const fromProduct = findProductImageByUrl(trimmed, validImages)
    return fromProduct?.url ?? trimmed
  }

  const colorOption = product.options?.find((o) => isColorOptionTitle(o.title))
  const colorTitle = colorOption?.title
  const selectedColor =
    variant && colorTitle
      ? getVariantOptionValue(variant, colorTitle, product)
      : undefined

  const allColorLabels = getProductColorLabels(product)
  const matchesColor = (url: string) =>
    !selectedColor || urlMatchesColorAmongSiblings(url, selectedColor, allColorLabels)

  const meta = variant ? ((variant.metadata ?? {}) as Record<string, unknown>) : {}
  const parsed = parseGarmentImagesObject(meta.garment_images)

  if (side === "front") {
    const ordered = [parsed.front, ...parsed.urls].filter(
      (u): u is string => typeof u === "string" && u.length > 0
    )
    const colorFiltered = selectedColor ? ordered.filter(matchesColor) : ordered
    const pool =
      selectedColor && colorFiltered.length === 0 ? [] : colorFiltered.length ? colorFiltered : ordered
    if (selectedColor && !pool.length) {
      return primaryFallback
    }
    // Use the order-independent, model-aware picker so the flat front wins over
    // any lifestyle/on-body shot (which otherwise scored "neutral" and could be
    // returned by a bare pool[0]). Final pool[0]/ordered[0] keep a result even
    // for a product whose colourway only has model photos.
    const preferred =
      pickFrontishGarmentUrl(pool) ??
      pickFrontishGarmentUrl(ordered) ??
      pool[0] ??
      ordered[0]
    return resolveToStoreUrl(preferred) ?? primaryFallback
  }

  const backOrdered = [
    parsed.back,
    ...parsed.urls.filter(garmentUrlLooksLikeBack),
    ...parsed.urls,
  ].filter((u): u is string => typeof u === "string" && u.length > 0)

  const colorFilteredBack = selectedColor ? backOrdered.filter(matchesColor) : backOrdered
  // Variant images are already colour-scoped via garment_images metadata; fall back to the
  // full unfiltered pool when strict URL colour matching finds nothing (e.g. AP images whose
  // filenames don't embed the colour name).
  const poolBack = colorFilteredBack.length > 0 ? colorFilteredBack : backOrdered
  // Prefer an explicitly back-patterned URL. If none is identifiable, use positional
  // detection: exclude the declared front URL and take the next variant image (AP stores
  // flat images in index order, so the second flat is typically the back).
  const nonFront = poolBack.filter((u) => u !== parsed.front)
  const preferredBack = poolBack.find((u) => garmentUrlLooksLikeBack(u)) ?? nonFront[0]

  if (preferredBack) {
    const resolved = resolveToStoreUrl(preferredBack)
    if (resolved) {
      return resolved
    }
  }

  const fromProductImages = validImages.map((i) => i.url).filter(matchesColor)
  const backFromGallery = fromProductImages.find(garmentUrlLooksLikeBack)
  if (backFromGallery) {
    return backFromGallery
  }

  // No back photo for this colour. A top gets a generic back photo in the
  // garment's colour rather than its front photo — collar, buttons and logos on
  // the "back" misled customers — or another colour / a model shot from the
  // positional fallback below (Legend Life, 2026-11-26).
  const backKind = isTopGarmentProduct(product) ? genericBackKind(product) : null
  if (backKind) {
    return genericBackUrl(backKind, selectedColor ? swatchToHex(resolveGarmentSwatchColor(selectedColor)) : null)
  }
  // Non-tops (bags, towels, caps): the colour's own front from the variant
  // metadata beats any positional guess.
  if (parsed.front && !fromProductImages.length) {
    return resolveToStoreUrl(parsed.front) ?? primaryFallback
  }

  // No colour-matched BACK photo exists (e.g. AS Colour totes ship ONE photo
  // per colour). Reuse the colour's FRONT rather than guessing positionally —
  // a tote looks the same front/back, and the same photo always beats another
  // colour's bag (2026-06-11 Carrie Tote: CAMEL's back canvas rendered the
  // ARMY bag because the positional fallback grabbed validImages[1]).
  if (selectedColor && fromProductImages.length) {
    return pickFrontishGarmentUrl(fromProductImages) ?? fromProductImages[0]
  }

  if (validImages.length >= 2) {
    const second = validImages[1]?.url
    // Last resort for colour-token-less galleries (e.g. AP filenames carry no
    // colour words): the second gallery image is typically the flat back.
    if (second) {
      return second
    }
  }

  return primaryFallback
}
