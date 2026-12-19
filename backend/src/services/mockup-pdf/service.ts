import { studioDate } from "../../lib/business-days"
import fs from "fs"
import path from "path"
import PDFDocument from "pdfkit"
import sharp from "sharp"
import { mergeApprovedProofs } from "../../lib/approved-proof-design"
import { restoreProofDesigns } from "../../lib/side-layouts-archive"
import { computeSidePlacements, formatPlacementShort, measuresInMm } from "../../lib/print-placement"
import { isSizesPendingLine } from "../../lib/sizes-pending"

// Logo ink colour — black (the SC Prints wordmark renders black on the proof).
const LOGO_COLOR = { r: 0, g: 0, b: 0 }

async function makeTintedLogo(
  logoBuf: Buffer,
  size: number,
  opacity: number
): Promise<Buffer> {
  // Resize to square target
  const resized = await sharp(logoBuf)
    .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const { data, info } = resized
  const pixels = info.width * info.height
  const out = Buffer.alloc(pixels * 4)

  for (let i = 0; i < pixels; i++) {
    const a = data[i * 4 + 3]
    out[i * 4 + 0] = LOGO_COLOR.r
    out[i * 4 + 1] = LOGO_COLOR.g
    out[i * 4 + 2] = LOGO_COLOR.b
    out[i * 4 + 3] = Math.round(a * opacity)
  }

  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toBuffer()
}

const ASSETS_DIR = path.join(__dirname, "../../assets")
const FONTS_DIR = path.join(ASSETS_DIR, "fonts")
const IMAGES_DIR = path.join(ASSETS_DIR, "images")

const PRINT_SIZE_LABELS: Record<string, string> = {
  up_to_a6: "10×15 cm",
  up_to_a4: "21×30 cm",
  up_to_a3: "29×42 cm",
  oversize: "38×48 cm",
}

const DISCLAIMER =
  "By confirming this artwork approval, you acknowledge that you, the customer, have reviewed " +
  "sizes/positions and approved the order for production. You understand that there may be " +
  "slight variations in the final product and that the mockup shown is only a representation " +
  "of the final product."

const SIZE_ORDER = [
  "2XS", "XS", "S", "M", "L", "XL",
  "2XL", "XXL", "3XL", "XXXL", "4XL", "XXXXL", "5XL", "XXXXXL", "6XL", "7XL", "8XL",
]

const SIDE_ORDER = [
  "front", "back",
  "left_sleeve", "right_sleeve", "sleeve",
  "left", "right",
  "printed_tag", "tag",
]

const SIDE_LABELS: Record<string, string> = {
  front: "Front",
  back: "Back",
  left_sleeve: "Left Sleeve",
  right_sleeve: "Right Sleeve",
  sleeve: "Sleeve",
  left: "Left",
  right: "Right",
  printed_tag: "Tag",
  tag: "Tag",
}

type SizeQuantity = { size: string; quantity: number }

type ArtifactEntry = {
  side: string
  mockupUrl?: string | null
  printUrl?: string | null
}

type OrderItem = {
  id: string
  product_id?: string | null
  product_handle?: string | null
  product_title?: string | null
  title?: string | null
  variant_title?: string | null
  quantity?: number
  metadata?: Record<string, unknown> | null
}

type ShippingAddress = {
  first_name?: string | null
  last_name?: string | null
  company?: string | null
}

export type MockupOrder = {
  id: string
  display_id?: number | string | null
  created_at?: Date | string | null
  metadata?: Record<string, unknown> | null
  shipping_address?: ShippingAddress | null
  items?: OrderItem[]
}

export type MockupPdfOptions = {
  jobNumberOverride?: string
}

interface PageData {
  productTitle: string
  /** All decorated sides in display order; each carries its own print-size label */
  mockups: Array<{ side: string; buf: Buffer; printSizeLabel: string }>
  /** Each side's artwork as it will print (its print file), shown big on the garment's colour under the mockups. */
  artwork: Array<{ side: string; buf: Buffer; printSizeLabel: string }>
  /** The garment's colour for the artwork panels: name as ordered, hex from the catalogue's colour list, else read off the mockup photo (null = neither). */
  colourName: string
  garmentHex: string | null
  sizes: SizeQuantity[]
  printNotes: string | null
}

function formatDate(d: Date | string): string {
  // Sydney date: the server runs in UTC, so an 8 am order read as the day before.
  const [year, month, day] = studioDate(typeof d === "string" ? new Date(d) : d).split("-")
  return `${day}.${month}.${year.slice(-2)}`
}

async function fetchImageBuffer(url: string): Promise<Buffer | null> {
  if (!url || !url.startsWith("http")) return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) })
    if (!res.ok) return null
    return Buffer.from(await res.arrayBuffer())
  } catch {
    return null
  }
}

/**
 * The garment's colour, from the catalogue's colour list (assets/garment-colours.json: every product's colours with a
 * value worked out from supplier data and product photos; the 3D app's data/colours.json, scripts/sample-colours.py).
 * By product handle and colour name, case and spacing ignored. Null when the product or colour isn't on file.
 */
let colourTable: Record<string, [string, string][]> | null = null
const colourKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")
export function garmentHex(handle: string | null | undefined, colourName: string | null | undefined): string | null {
  if (!handle || !colourName) return null
  if (!colourTable) {
    try {
      colourTable = JSON.parse(fs.readFileSync(path.join(ASSETS_DIR, "garment-colours.json"), "utf8"))
    } catch {
      colourTable = {}
    }
  }
  const list = colourTable![handle]
  if (!list) return null
  const want = colourKey(colourName)
  if (!want) return null
  const exact = list.find(([n]) => colourKey(n) === want)
  if (exact) return exact[1]
  // "Navy Marle" ordered, "NAVY MARLE" listed, or a longer catalogue name ("Black / Black"): the closest containing match.
  const near = list.filter(([n]) => colourKey(n).includes(want) || want.includes(colourKey(n)))
  return near.sort((a, b) => Math.abs(colourKey(a[0]).length - want.length) - Math.abs(colourKey(b[0]).length - want.length))[0]?.[1] ?? null
}

/**
 * The garment's colour read off its mockup photo, for a product or colour the colour list doesn't have (job 189,
 * 16 Dec 2026: Ramo T203HO, one of ~1,100 live products the 11 Nov list never had, so every panel went grey).
 * The background is the colour round the photo's edge; the garment is the commonest colour that isn't background
 * (coarse steps, so the fabric's shading counts as one colour). Next to nothing off the background = a white
 * garment on a white photo. Null when the photo can't be read.
 * shortcut: a white garment under a very large one-colour print can read as the print's colour; sample outside the print area if that turns up.
 */
export async function garmentHexFromPhoto(photo: Buffer): Promise<string | null> {
  try {
    const W = 80, H = 100
    const raw = await sharp(photo).flatten({ background: "#ffffff" }).resize(W, H, { fit: "fill" }).removeAlpha().raw().toBuffer()
    const pixels = Array.from({ length: W * H }, (_, i) => [raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]])
    const mean = (list: number[][]) => [0, 1, 2].map((c) => list.reduce((t, p) => t + p[c], 0) / list.length)
    const bg = mean(pixels.filter((_, i) => i < W || i >= W * (H - 1) || i % W === 0 || i % W === W - 1))
    const garment = pixels.filter((p) => p.some((v, c) => Math.abs(v - bg[c]) > 24))
    let rgb = bg
    if (garment.length >= pixels.length * 0.1) {
      const bins = new Map<number, number[][]>()
      for (const p of garment) {
        const k = (p[0] >> 5) * 64 + (p[1] >> 5) * 8 + (p[2] >> 5)
        if (!bins.has(k)) bins.set(k, [])
        bins.get(k)!.push(p)
      }
      rgb = mean([...bins.values()].sort((a, b) => b.length - a.length)[0])
    }
    return "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")
  } catch {
    return null
  }
}

/** A print file for the artwork panel: transparent margins trimmed, at most 1400 px, kept as PNG (alpha). */
async function artworkBuffer(url: string): Promise<Buffer | null> {
  const raw = await fetchImageBuffer(url)
  if (!raw) return null
  try {
    // unlimited: a big SVG upload is over librsvg's 10 MB attribute cap (render service, 14 Dec 2026).
    let img = sharp(raw, { density: 300, unlimited: true }).ensureAlpha()
    try {
      img = sharp(await img.trim({ threshold: 1 }).png().toBuffer())
    } catch {
      // nothing to trim, or a fully transparent file: keep it as it was
    }
    return await img.resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).png().toBuffer()
  } catch {
    return null
  }
}

/** Light enough that the panel needs an outline to show against the white page (white, natural, cream…). */
function isLightHex(hex: string): boolean {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return false
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 225
}

function extractSize(variantTitle: string | null | undefined): string {
  if (!variantTitle) return "Unknown"
  const parts = variantTitle.split("/").map((p) => p.trim())
  return parts[parts.length - 1] || variantTitle.trim()
}

function sortSizes(sizes: SizeQuantity[]): SizeQuantity[] {
  return [...sizes].sort((a, b) => {
    const sA = a.size.toUpperCase().trim()
    const sB = b.size.toUpperCase().trim()
    const ai = SIZE_ORDER.indexOf(sA)
    const bi = SIZE_ORDER.indexOf(sB)
    if (ai !== -1 && bi !== -1) return ai - bi
    if (ai !== -1) return -1
    if (bi !== -1) return 1
    return sA.localeCompare(sB)
  })
}

// Largest print size wins when multiple prints exist for one side
const PRINT_SIZE_PRIORITY = ["up_to_a6", "up_to_a4", "up_to_a3", "oversize"]

const PRINT_DIMENSIONS_META_KEY = "mockup_print_dimensions"

/**
 * Staff-authored per-side print-dimension overrides, keyed `${lineItemId}:${side}`.
 * Written by `POST /admin/orders/:id/print-dimension`. When present for a side,
 * this free-text value (e.g. "8.75×3.5cm") wins over the order-time print-size
 * band label — so the proof reflects the dimension staff verified during artwork
 * review rather than the coarse pricing tier frozen at order placement.
 */
function readPrintDimensionOverrides(
  meta: Record<string, unknown> | null | undefined
): Record<string, string> {
  const raw = meta?.[PRINT_DIMENSIONS_META_KEY]
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && v.trim()) out[k] = v.trim()
  }
  return out
}

const PROOF_NOTES_META_KEY = "mockup_proof_notes"

/**
 * Staff-curated override of the "Customer Notes" box, keyed by `lineItemId`.
 * Written by `POST /admin/orders/:id/proof-notes`. Unlike the dimension map,
 * EMPTY STRINGS ARE PRESERVED: a present key (even "") means "use this on the
 * proof" (empty → render no notes box), so staff can intentionally blank a
 * stale note. An absent key falls back to the customer's original `printNotes`.
 */
function readProofNotesOverrides(
  meta: Record<string, unknown> | null | undefined
): Record<string, string> {
  const raw = meta?.[PROOF_NOTES_META_KEY]
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string") out[k] = v
  }
  return out
}

type RevisedProofRow = {
  line_item_id?: string
  side?: string
  url?: string
  artwork_url?: string | null
  uploaded_at?: string
}

/**
 * Each side's artwork file from its newest revised proof, for the "as it will print" panels. Proofs saved without
 * a Studio design still carry the new artwork (order #154: logo replaced, saved without a design, so the panel
 * showed the old print file while the mockup above it showed the new logo). Same "newest wins" rule as the mockups.
 */
export function proofArtworkBySide(
  meta: Record<string, unknown> | null | undefined,
  groupItemIds: string[]
): Map<string, string> {
  const raw = meta?.revised_proofs
  const rows: RevisedProofRow[] = Array.isArray(raw) ? (raw as RevisedProofRow[]) : []
  const ids = new Set(groupItemIds)
  const newest = new Map<string, RevisedProofRow>()
  for (const p of rows) {
    if (!p.line_item_id || !ids.has(p.line_item_id) || typeof p.side !== "string") continue
    const prev = newest.get(p.side)
    if (!prev || (p.uploaded_at ?? "") >= (prev.uploaded_at ?? "")) newest.set(p.side, p)
  }
  const out = new Map<string, string>()
  for (const [side, p] of newest) {
    if (typeof p.artwork_url === "string" && p.artwork_url.startsWith("http")) out.set(side, p.artwork_url)
  }
  return out
}

/**
 * Merge staff-revised mockups (order.metadata.revised_proofs, written by
 * POST /admin/orders/:id/revised-proof and the admin proof studio) into the
 * artifact-derived side list for one product group. A revised mockup is what
 * the customer approval page shows for that (line, side), so the downloadable
 * approval PDF must prefer it over the order-time artifact mockup. Latest
 * upload wins per side; sides that only exist as revised proofs (e.g. a line
 * added by an order edit with no customizerDesign) are appended.
 */
export function resolveMockupSides(
  artifactSides: Array<{ side: string; mockupUrl: string }>,
  meta: Record<string, unknown> | null | undefined,
  groupItemIds: string[]
): Array<{ side: string; mockupUrl: string }> {
  const raw = meta?.revised_proofs
  const rows: RevisedProofRow[] = Array.isArray(raw) ? (raw as RevisedProofRow[]) : []
  const ids = new Set(groupItemIds)
  const bySide = new Map<string, { url: string; at: string }>()
  for (const p of rows) {
    if (!p.line_item_id || !ids.has(p.line_item_id)) continue
    if (typeof p.side !== "string" || typeof p.url !== "string" || !p.url.startsWith("http")) {
      continue
    }
    const at = typeof p.uploaded_at === "string" ? p.uploaded_at : ""
    const prev = bySide.get(p.side)
    if (!prev || at >= prev.at) bySide.set(p.side, { url: p.url, at })
  }
  if (bySide.size === 0) return artifactSides

  const out: Array<{ side: string; mockupUrl: string }> = artifactSides.map((a) =>
    bySide.has(a.side) ? { ...a, mockupUrl: bySide.get(a.side)!.url } : a
  )
  const have = new Set(artifactSides.map((a) => a.side))
  for (const [side, v] of bySide) {
    if (!have.has(side)) out.push({ side, mockupUrl: v.url })
  }
  return out.sort((a, b) => {
    const ai = SIDE_ORDER.indexOf(a.side)
    const bi = SIDE_ORDER.indexOf(b.side)
    if (ai !== -1 && bi !== -1) return ai - bi
    if (ai !== -1) return -1
    if (bi !== -1) return 1
    return 0
  })
}

/**
 * Does this product group have anything for the customer to approve? A group
 * earns a PDF page only if some line carries a customizerDesign or staff have
 * uploaded a revised proof against one of its lines. Freight, setup fees and
 * other service lines (order #114: "Custom service / decoration line —
 * Standard" was the $11 delivery charge) have neither and used to render as
 * a blank garment page.
 */
export function hasArtworkToApprove(
  groupItems: Array<{ id: string; metadata?: Record<string, unknown> | null }>,
  meta: Record<string, unknown> | null | undefined
): boolean {
  if (
    groupItems.some(
      (it) => it.metadata?.customizerDesign && typeof it.metadata.customizerDesign === "object"
    )
  ) {
    return true
  }
  const raw = meta?.revised_proofs
  const rows: RevisedProofRow[] = Array.isArray(raw) ? (raw as RevisedProofRow[]) : []
  const ids = new Set(groupItems.map((it) => it.id))
  return rows.some((p) => !!p.line_item_id && ids.has(p.line_item_id))
}

function buildPageData(
  groupItems: OrderItem[],
  mockups: Array<{ side: string; buf: Buffer }>,
  dimensionOverrides: Record<string, string> = {},
  proofNotesOverrides: Record<string, string> = {},
  artwork: Array<{ side: string; buf: Buffer }> = [],
  /** The design with revised proofs swapped in, for the mm size / position labels. */
  placementDesign?: Record<string, unknown> | null
): PageData {
  const canonical =
    groupItems.find(
      (it) => it.metadata?.customizerDesign && typeof it.metadata.customizerDesign === "object"
    ) ?? groupItems[0]

  const rawDesign =
    canonical?.metadata?.customizerDesign &&
    typeof canonical.metadata.customizerDesign === "object"
      ? (canonical.metadata.customizerDesign as Record<string, unknown>)
      : null

  // Sizes: aggregate from actual line-item quantities (most accurate), fallback to metadata
  const sizeMap = new Map<string, number>()
  for (const it of groupItems) {
    // A line quoted without sizes has no variant: say so rather than "Unknown".
    const size = isSizesPendingLine(it) ? "Sizes TBC" : extractSize(it.variant_title)
    sizeMap.set(size, (sizeMap.get(size) ?? 0) + (Number(it.quantity) || 1))
  }
  let sizes: SizeQuantity[] = Array.from(sizeMap.entries()).map(([size, quantity]) => ({
    size,
    quantity,
  }))

  // If aggregation produced only "Unknown" (no variant data), try metadata.sizes
  if (
    sizes.length === 0 ||
    (sizes.length === 1 && sizes[0].size === "Unknown")
  ) {
    const metaSizes = Array.isArray(rawDesign?.sizes) ? (rawDesign!.sizes as SizeQuantity[]) : []
    if (metaSizes.length > 0) sizes = metaSizes
  }

  let productTitle = String(
    canonical?.product_title ?? canonical?.title ?? "Product"
  )
  // Multiple colourway pages of the same product need distinguishing — append
  // the shared variant prefix (e.g. "ORANGE" from "ORANGE / S") when every
  // item in the group agrees on it.
  const colourPrefixes = new Set(
    groupItems.map((it) => {
      if (isSizesPendingLine(it)) return String((it.metadata?.sizes_pending as { colour?: string | null }).colour ?? "")
      const parts = String(it.variant_title ?? "").split("/")
      return parts.length > 1 ? parts.slice(0, -1).join("/").trim() : ""
    })
  )
  const colour = colourPrefixes.size === 1 ? [...colourPrefixes][0] : ""
  if (colour && !productTitle.toLowerCase().includes(colour.toLowerCase())) {
    productTitle = `${productTitle} — ${colour}`
  }

  // Customer Notes box: a staff override on ANY line item in this product group
  // wins (the group shares one page/notes box). A present key — even an empty
  // string — is authoritative (empty → no notes box); only an absent key falls
  // back to the customer's original `printNotes`.
  let notesOverride: string | undefined
  for (const it of groupItems) {
    if (Object.prototype.hasOwnProperty.call(proofNotesOverrides, it.id)) {
      notesOverride = proofNotesOverrides[it.id]
      break
    }
  }
  const rawNotes = rawDesign?.printNotes
  const printNotes =
    notesOverride !== undefined
      ? notesOverride.trim()
        ? notesOverride.trim()
        : null
      : typeof rawNotes === "string" && rawNotes.trim()
        ? rawNotes.trim()
        : null

  // Per-side print dimensions — from customizerDesign.prints[] (per-print pricing model)
  // with fallback to the legacy single scpPrintSizeId field.
  type PrintSpecRaw = {
    side: string
    sizeId: string
    approxCm?: { width?: number; height?: number }
  }
  const prints = Array.isArray(rawDesign?.prints)
    ? (rawDesign!.prints as PrintSpecRaw[]).filter(
        (p) => typeof p.side === "string" && typeof p.sizeId === "string"
      )
    : []
  const globalSizeId =
    typeof rawDesign?.scpPrintSizeId === "string" ? rawDesign.scpPrintSizeId : null

  function bandLabel(side: string): string {
    const sidePrints = prints.filter((p) => p.side === side)
    // Caps, bags etc.: the measured cm and the band are both on the shirt scale.
    if (!measuresInMm(productTitle)) return ""
    if (sidePrints.length > 0) {
      // Prefer the MEASURED artwork size (prints[].approxCm) — it matches what
      // the customer sees on the mockup. The size-band maximum misleads:
      // "21×30 cm" under a 7.8cm chest logo reads as the logo being A4, and
      // on screen jobs the band is just a leftover from the DTF picker.
      const measured = sidePrints
        .map((p) => p.approxCm)
        .filter(
          (d): d is { width: number; height: number } =>
            !!d &&
            Number.isFinite(d.width) &&
            Number.isFinite(d.height) &&
            (d.width as number) > 0 &&
            (d.height as number) > 0
        )
      if (measured.length > 0) {
        const r1 = (n: number) => Math.round(n * 10) / 10
        return measured
          .map((d) => `${r1(d.width)}×${r1(d.height)} cm`)
          .join(" + ")
      }
      const best = sidePrints.reduce((a, b) =>
        PRINT_SIZE_PRIORITY.indexOf(b.sizeId) > PRINT_SIZE_PRIORITY.indexOf(a.sizeId) ? b : a
      )
      return PRINT_SIZE_LABELS[best.sizeId] ?? ""
    }
    return globalSizeId ? (PRINT_SIZE_LABELS[globalSizeId] ?? "") : ""
  }

  // Measured size in mm, when the design's layout is stored inline (archived
  // quote designs, and caps/bags with no real mm, fall back to the size band).
  const placementBySide = new Map(
    computeSidePlacements(placementDesign ?? rawDesign, productTitle).map((p) => [p.side, formatPlacementShort(p)])
  )

  // A staff override on ANY line item in this product group wins for that side
  // (the group shares one design, so the override applies regardless of which
  // line it was written against). Falls back to the order-time band label.
  function sideLabel(side: string): string {
    for (const it of groupItems) {
      const override = dimensionOverrides[`${it.id}:${side}`]
      if (override) return override
    }
    return placementBySide.get(side) ?? bandLabel(side)
  }

  return {
    productTitle,
    mockups: mockups.map((m) => ({ ...m, printSizeLabel: sideLabel(m.side) })),
    artwork: artwork.map((a) => ({ ...a, printSizeLabel: sideLabel(a.side) })),
    colourName: colour,
    garmentHex: garmentHex(canonical?.product_handle, colour),
    sizes: sortSizes(sizes),
    printNotes,
  }
}


/**
 * A line that gets a page in the proof PDF. Quote fee lines (screen setup,
 * redraw…) have nothing to approve. A garment converted with "sizes to come"
 * carries the same custom-line mark, but it IS the garment and needs its page
 * ("Sizes TBC"); dropping it left the tees out of the proof (review 2-29).
 */
export function isProofPageLine(it: { metadata?: Record<string, unknown> | null }): boolean {
  return it.metadata?.quote_custom_line !== true || isSizesPendingLine(it)
}
export async function generateMockupPdf(
  order: MockupOrder,
  options: MockupPdfOptions = {}
): Promise<Buffer> {
  const { jobNumberOverride } = options

  // Job number: override → metadata.job_number → display_id → id
  const jobNumber =
    jobNumberOverride ??
    (typeof order.metadata?.job_number === "string"
      ? order.metadata.job_number
      : null) ??
    String(order.display_id ?? order.id)

  // Customer name: company → full name from shipping address
  const addr = order.shipping_address
  const company = addr?.company ? String(addr.company).trim() : ""
  const contact = [addr?.first_name, addr?.last_name]
    .filter(Boolean)
    .join(" ")
    .trim()
  const customerName = company || contact || "Customer"

  const orderDate = order.created_at ? formatDate(order.created_at) : formatDate(new Date())

  // Per-side print-dimension overrides (staff-authored, keyed lineItemId:side).
  // Read once and threaded into each page so the proof prefers them over the
  // order-time print-size band.
  const dimensionOverrides = readPrintDimensionOverrides(order.metadata)

  // Per-line Customer Notes overrides (staff-curated). Threaded into each page
  // so a corrected/cleared note wins over the customer's frozen order-time text.
  const proofNotesOverrides = readProofNotesOverrides(order.metadata)

  // Group items by DESIGN group first, then product. A converted quote can
  // carry several colourways of the same product, each with its own design
  // (order #78: orange/pink/black Staple Tees) — product-only grouping merged
  // them into one page showing only the first design with all colourways'
  // sizes summed. Quote fee lines (screen setup, redraw…) have nothing to
  // approve, so they're excluded rather than rendered as blank pages.
  const items: OrderItem[] = (order.items ?? []).filter(isProofPageLine)
  const grouped = new Map<string, OrderItem[]>()
  for (const item of items) {
    const designGroup = (item.metadata?.customizerDesign as any)?.group_id
    const key = String(designGroup ?? item.product_id ?? item.id)
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(item)
  }

  // Build page data (fetch mockup images concurrently per group). Groups with
  // nothing to approve (freight / fee / service lines) get no page.
  const pages: PageData[] = await Promise.all(
    Array.from(grouped.values())
      .filter((groupItems) => hasArtworkToApprove(groupItems, order.metadata))
      .map(async (groupItems) => {
      const canonical =
        groupItems.find(
          (it) =>
            it.metadata?.customizerDesign &&
            typeof it.metadata.customizerDesign === "object"
        ) ?? groupItems[0]

      const rawDesign =
        canonical?.metadata?.customizerDesign &&
        typeof canonical.metadata.customizerDesign === "object"
          ? (canonical.metadata.customizerDesign as Record<string, unknown>)
          : null

      // Revised proofs carry the artwork + layout staff positioned: they win over the order-time
      // print files and placement, like the mockups below (order #150: new mockups, old artwork panels).
      const groupIds = new Set(groupItems.map((it) => it.id))
      const revised = (await restoreProofDesigns(order.metadata?.revised_proofs ?? [], [...groupIds])) as any[]
      const approved = rawDesign
        ? mergeApprovedProofs(
            rawDesign,
            revised
              .filter((p) => groupIds.has(p?.line_item_id))
              .map((p) => ({ ...p, line_item_id: canonical.id })),
            canonical.id
          )
        : null
      const proofArtBySide = proofArtworkBySide(order.metadata, [...groupIds])

      const artifacts = Array.isArray(rawDesign?.artifacts)
        ? (rawDesign!.artifacts as ArtifactEntry[])
        : []

      // Collect every side that has a mockup URL, in display order
      const sidesWithUrls = artifacts
        .filter((a): a is ArtifactEntry & { mockupUrl: string } =>
          typeof a.mockupUrl === "string" && a.mockupUrl.startsWith("http")
        )
        .sort((a, b) => {
          const ai = SIDE_ORDER.indexOf(a.side)
          const bi = SIDE_ORDER.indexOf(b.side)
          if (ai !== -1 && bi !== -1) return ai - bi
          if (ai !== -1) return -1
          if (bi !== -1) return 1
          return 0
        })

      // The "printed_tag" mockup currently uses a lifestyle/hero photo (no
      // dedicated neck-tag template exists), which doesn't communicate "this
      // is the tag print". Substitute the front mockup URL so the customer
      // sees the garment they're getting; the side label still reads "Tag".
      const frontArtifact = sidesWithUrls.find((a) => a.side === "front")
      const sidesWithEffectiveUrls = sidesWithUrls.map((a) =>
        (a.side === "printed_tag" || a.side === "tag") && frontArtifact
          ? { ...a, mockupUrl: frontArtifact.mockupUrl }
          : a
      )

      // Staff-revised mockups win over the order-time artifact mockups —
      // matching what the customer sees on the approval page.
      const finalSides = resolveMockupSides(
        sidesWithEffectiveUrls,
        order.metadata,
        groupItems.map((it) => it.id)
      )

      const rawBufs = await Promise.all(
        finalSides.map((a) => fetchImageBuffer(a.mockupUrl))
      )

      // Use the mockup exactly as rendered — do NOT strip its background. The
      // garment photos sit on a near-white studio background, so a flood-fill
      // background removal erodes white garments (a white hoodie is itself
      // ≥220 on every channel, the same as the bg) and chews ragged holes in
      // the body. The white background blends into the white PDF page anyway;
      // the page watermark is painted ON TOP at low opacity (see buildPdf) so
      // it still crosses the page without touching the garment pixels.
      const mockups = finalSides
        .map((a, i) => ({ side: a.side, buf: rawBufs[i] }))
        .filter((m): m is { side: string; buf: Buffer } => m.buf !== null)

      // The artwork as it will print: each decorated side's print file, for the panels under the mockups (11 Nov,
      // like DSP's proofs but below). Only sides that are on the page as mockups, in the same order.
      const printBySide = new Map(
        artifacts
          .filter((a) => typeof a.printUrl === "string" && a.printUrl.startsWith("http"))
          .map((a) => [a.side, a.printUrl as string])
      )
      // Print files saved before 16 Nov were rendered at editor size (a 9 cm logo = 77 px); for those, the
      // customer's original upload for that side is the same artwork at full resolution.
      const originals = Array.isArray(rawDesign?.customerOriginalFiles)
        ? (rawDesign!.customerOriginalFiles as Array<{ url?: unknown; sides?: unknown; mimeType?: unknown }>)
        : []
      const originalFor = (side: string): string | null => {
        const images = originals.filter(
          (f) => typeof f.url === "string" && f.url.startsWith("http") && String(f.mimeType ?? "image/").startsWith("image/")
        )
        const match = images.find((f) => Array.isArray(f.sides) && f.sides.includes(side)) ??
          (images.length === 1 && !Array.isArray(images[0].sides) ? images[0] : undefined)
        return (match?.url as string | undefined) ?? null
      }
      const artSides = mockups.map((m) => m.side).filter((side) => printBySide.has(side) || proofArtBySide.has(side))
      const artBufs = await Promise.all(
        artSides.map(async (side) => {
          const proofArt = proofArtBySide.get(side)
          if (proofArt) {
            const buf = await artworkBuffer(proofArt)
            if (buf || !printBySide.has(side)) return buf
          }
          const print = await artworkBuffer(printBySide.get(side)!)
          const meta = print ? await sharp(print).metadata().catch(() => null) : null
          const tiny = !print || Math.max(meta?.width ?? 0, meta?.height ?? 0) < 600
          const original = tiny ? originalFor(side) : null
          return (original && (await artworkBuffer(original))) || print
        })
      )
      const artwork = artSides
        .map((side, i) => ({ side, buf: artBufs[i] }))
        .filter((a): a is { side: string; buf: Buffer } => a.buf !== null)

      const page = buildPageData(groupItems, mockups, dimensionOverrides, proofNotesOverrides, artwork, approved?.design)
      // Not on the colour list: read it off the mockup, the garment photo the customer sees above the panels.
      if (!page.garmentHex && page.artwork.length > 0 && mockups[0]) page.garmentHex = await garmentHexFromPhoto(mockups[0].buf)
      return page
    })
  )

  // Load static assets once
  const regularFontBuf = fs.readFileSync(
    path.join(FONTS_DIR, "PlusJakartaSans-Regular.woff")
  )
  const boldFontBuf = fs.readFileSync(
    path.join(FONTS_DIR, "PlusJakartaSans-Bold.woff")
  )
  // The logo is a vector (SVG), so it rasterises crisp at ANY size. Render it
  // once at high resolution and reuse that sharp master for both the header
  // logo and the full-bleed watermark — each is just a downscale of it. The old
  // 946×1024 PNG had to be UPSCALED for the big watermark, which is exactly why
  // it looked jagged and messy. Fall back to the PNG if SVG rasterisation ever
  // fails so PDF generation can never break.
  let rawLogoBuf: Buffer
  try {
    const logoSvg = fs.readFileSync(path.join(IMAGES_DIR, "sc-prints-logo.svg"))
    rawLogoBuf = await sharp(logoSvg, { density: 1500 }).png().toBuffer()
  } catch {
    rawLogoBuf = fs.readFileSync(path.join(IMAGES_DIR, "sc-prints-logo.png"))
  }

  const [logoFull, logoWatermark] = await Promise.all([
    // Header logo — solid black, placed at 72pt (1 inch).
    makeTintedLogo(rawLogoBuf, 600, 1.0),
    // Watermark — a very faint page wash painted on top of the mockups, placed
    // ~750pt (bleeds past the A4 edges). Crisp now that the source is vector.
    makeTintedLogo(rawLogoBuf, 2600, 0.04),
  ])

  return buildPdf({ jobNumber, customerName, orderDate, pages, regularFontBuf, boldFontBuf, logoFull, logoWatermark })
}

function buildPdf(params: {
  jobNumber: string
  customerName: string
  orderDate: string
  pages: PageData[]
  regularFontBuf: Buffer
  boldFontBuf: Buffer
  logoFull: Buffer
  logoWatermark: Buffer
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const { jobNumber, customerName, orderDate, pages, regularFontBuf, boldFontBuf, logoFull, logoWatermark } =
      params

    const doc = new PDFDocument({ size: "A4", autoFirstPage: false })

    doc.registerFont("PJS", regularFontBuf)
    doc.registerFont("PJS-Bold", boldFontBuf)

    const chunks: Buffer[] = []
    doc.on("data", (chunk: Buffer) => chunks.push(chunk))
    doc.on("end", () => resolve(Buffer.concat(chunks)))
    doc.on("error", reject)

    // A4: 595.28 × 841.89 pt
    const PW = 595.28
    const ML = 30
    const MR = 30
    const MT = 25
    const usableW = PW - ML - MR // ~535pt

    for (const page of pages) {
      const { productTitle, mockups, artwork, colourName, garmentHex, sizes, printNotes } = page

      doc.addPage()

      // ── HEADER ──────────────────────────────────────────────────────────────
      const headerRows = [
        { label: "Job:", value: jobNumber },
        { label: "Date:", value: orderDate },
        { label: "CUSTOMER:", value: customerName },
      ]
      let textY = MT
      for (const { label, value } of headerRows) {
        doc
          .font("PJS-Bold")
          .fontSize(12.5)
          .fillColor("#000000")
          .text(label, ML, textY, { continued: true, lineBreak: false })
        doc
          .font("PJS")
          .fontSize(12.5)
          .text("  " + value, { lineBreak: false })
        textY += 17
      }

      // SC Prints logo — top right, black
      const logoW = 72
      const logoH = 72
      doc.image(logoFull, PW - MR - logoW, MT, {
        width: logoW,
        height: logoH,
        fit: [logoW, logoH],
      })

      // ── MOCKUP IMAGES ────────────────────────────────────────────────────────
      const imgY = MT + 80
      // Total image band height (includes cell images + per-row labels). Smaller when the artwork panels sit under it.
      const imgBandH = artwork.length > 0 ? 300 : 440
      // Two lines reserved under each image: side name + print dimension
      const labelH = 24

      if (mockups.length > 0) {
        const count = mockups.length
        // ≤4 sides → 2 cols; 5+ sides → 3 cols
        const cols = count >= 5 ? 3 : count === 1 ? 1 : 2
        const rows = Math.ceil(count / cols)
        const colGap = 8
        const rowGap = 10
        // Per-cell image height: divide available band after reserving label rows and gaps
        const cellH = (imgBandH - labelH * rows - rowGap * (rows - 1)) / rows
        const cellW = (usableW - colGap * (cols - 1)) / cols

        for (let i = 0; i < count; i++) {
          const { side, buf, printSizeLabel } = mockups[i]
          const row = Math.floor(i / cols)
          const col = i % cols

          // Centre an incomplete last row
          const itemsInLastRow = count % cols || cols
          const itemsInRow = row === rows - 1 ? itemsInLastRow : cols
          const rowXOff =
            itemsInRow < cols
              ? (usableW - (itemsInRow * cellW + (itemsInRow - 1) * colGap)) / 2
              : 0

          const x = ML + rowXOff + col * (cellW + colGap)
          const y = imgY + row * (cellH + rowGap + labelH)

          doc.image(buf, x, y, {
            width: cellW,
            height: cellH,
            fit: [cellW, cellH],
            align: "center",
            valign: "center",
          })

          // Side label + print dimension beneath image (two lines)
          const label =
            SIDE_LABELS[side] ??
            side.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
          doc
            .font("PJS-Bold")
            .fontSize(8)
            .fillColor("#222222")
            .text(label, x, y + cellH + 2, { width: cellW, align: "center" })
          doc
            .font("PJS")
            .fontSize(8)
            .fillColor("#666666")
            .text(printSizeLabel || "—", x, y + cellH + 12, {
              width: cellW,
              align: "center",
            })
        }
      }

      // ── ARTWORK PANELS ────────────────────────────────────────────────────────
      // Each side's artwork as it will print, big, on the garment's own colour (11 Nov, Sean: like DSP's proofs, but
      // under the mockups). Up to 3 a row. A light garment gets an outline so the panel shows on the white page.
      let afterImages = imgY + imgBandH
      if (artwork.length > 0) {
        const titleY = imgY + imgBandH + 6
        doc
          .font("PJS-Bold")
          .fontSize(9)
          .fillColor("#000000")
          .text(`Artwork as it will print${colourName ? `, on ${colourName}` : ""}`, ML, titleY, { width: usableW })
        const cols = Math.min(artwork.length, 3)
        const rows = Math.ceil(artwork.length / cols)
        const gap = 8
        const labelH = 13
        const panelH = rows === 1 ? 150 : 105
        const panelW = (usableW - gap * (cols - 1)) / cols
        const fill = garmentHex ?? "#e5e7eb"
        const outline = !garmentHex || isLightHex(fill)
        const top = titleY + 14
        artwork.forEach(({ side, buf, printSizeLabel }, i) => {
          const r = Math.floor(i / cols), c = i % cols
          const inRow = r === rows - 1 ? artwork.length - r * cols : cols
          const rowOff = (usableW - (inRow * panelW + (inRow - 1) * gap)) / 2
          const x = ML + rowOff + c * (panelW + gap)
          const y = top + r * (panelH + labelH + gap)
          const label = SIDE_LABELS[side] ?? side.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase())
          doc
            .font("PJS-Bold")
            .fontSize(8)
            .fillColor("#222222")
            .text(`${label.toUpperCase()}${printSizeLabel ? `  ·  ${printSizeLabel}` : ""}`, x, y, { width: panelW, align: "center" })
          const py = y + labelH
          doc.roundedRect(x, py, panelW, panelH, 4).fill(fill)
          if (outline) doc.roundedRect(x, py, panelW, panelH, 4).lineWidth(0.5).stroke("#cccccc")
          const pad = Math.min(panelW, panelH) * 0.1
          doc.image(buf, x + pad, py + pad, {
            fit: [panelW - pad * 2, panelH - pad * 2],
            align: "center",
            valign: "center",
          })
        })
        afterImages = top + rows * (panelH + labelH + gap) - gap
        if (!garmentHex) {
          doc
            .font("PJS")
            .fontSize(7)
            .fillColor("#666666")
            .text("Garment colour not known: the artwork is shown on grey.", ML, afterImages + 2, { width: usableW })
          afterImages += 10
        }
      }

      // ── WATERMARK ─────────────────────────────────────────────────────────────
      // Painted ON TOP of the mockups (not behind) at low opacity. The garment
      // photos sit on a near-white studio background, so a behind-the-garment
      // watermark would need the background stripped — which erodes white
      // garments. Drawing it over everything keeps each mockup pixel-accurate
      // while the mark still crosses the whole page. 750pt bleeds past all edges.
      const PH = 841.89
      const wmSize = 750
      const wmX = (PW - wmSize) / 2
      const wmY = (PH - wmSize) / 2
      doc.image(logoWatermark, wmX, wmY, { width: wmSize, height: wmSize })

      // ── BELOW THE IMAGES ─────────────────────────────────────────────────────
      // With artwork panels: sizes on the left, the fine print and notes on the right, so it all still fits; a job
      // with many sides that still doesn't fit carries this part onto a second page. Without: one column, as before.
      const boxPad = 10
      const twoCol = artwork.length > 0
      const leftW = twoCol ? usableW * 0.42 : usableW
      const rightX = twoCol ? ML + usableW * 0.46 : ML
      const rightW = twoCol ? usableW * 0.54 : usableW
      const qtyLineH = 14
      const qtyTitleH = 18
      const qtyProductH = 16
      doc.font("PJS").fontSize(8)
      const disclaimerH = doc.heightOfString(DISCLAIMER, { width: rightW - boxPad * 2 }) + boxPad * 2
      // The note's text sits beside its bold "Customer Notes:" label, so its column is the box less the label.
      doc.font("PJS-Bold").fontSize(8)
      const noteLabelW = doc.widthOfString("Customer Notes:  ")
      doc.font("PJS").fontSize(8)
      const noteTextW = rightW - boxPad * 2 - noteLabelW
      const notesBoxH = printNotes ? doc.heightOfString(printNotes, { width: noteTextW }) + boxPad * 2 : 0
      doc.font("PJS-Bold").fontSize(10)
      const qtyTitleTextH = Math.max(qtyProductH, doc.heightOfString(productTitle, { width: leftW - boxPad * 2 }) + 4)
      const qtyH = qtyTitleH + qtyTitleTextH + sizes.length * qtyLineH + boxPad * 2
      const textH = disclaimerH + (printNotes ? 10 + notesBoxH : 0)
      const blockH = twoCol ? Math.max(qtyH, textH) : textH + 10 + qtyH

      let ruleY = afterImages + 8
      // pdfkit's own bottom margin: text past it flows onto a new page by itself (11 Nov: a long customer note took
      // the sizes list with it), so the page break has to come before that.
      if (ruleY + 12 + blockH > PH - doc.page.margins.bottom) {
        doc.addPage()
        doc.image(logoWatermark, wmX, wmY, { width: wmSize, height: wmSize })
        doc.font("PJS-Bold").fontSize(10).fillColor("#000000").text(`Job ${jobNumber}: ${productTitle} (continued)`, ML, MT)
        ruleY = MT + 20
      }
      // Per-image dimensions are rendered directly under each mockup above,
      // so no consolidated "Positioning and sizing" line is needed.
      doc
        .moveTo(ML, ruleY)
        .lineTo(PW - MR, ruleY)
        .lineWidth(0.5)
        .stroke("#cccccc")

      // ── ORDER QUANTITIES ─────────────────────────────────────────────────────
      // No grey background box — keep the watermark visible behind the
      // quantities. Text is drawn on top so it stays crisp.
      const qtyY = twoCol ? ruleY + 12 : ruleY + 12 + textH + 10
      let qy = qtyY + boxPad
      doc
        .font("PJS-Bold")
        .fontSize(11)
        .fillColor("#000000")
        .text("Order Sizes and Quantities", ML + boxPad, qy, { width: leftW - boxPad * 2 })
      qy += qtyTitleH

      // A long name wraps in the narrow column: move the sizes down by its real height, not one line.
      doc.font("PJS-Bold").fontSize(10)
      const titleH = doc.heightOfString(productTitle, { width: leftW - boxPad * 2 })
      doc.text(productTitle, ML + boxPad, qy, { width: leftW - boxPad * 2 })
      qy += Math.max(qtyProductH, titleH + 4)

      for (const { size, quantity } of sizes) {
        doc
          .font("PJS")
          .fontSize(10)
          .fillColor("#333333")
          .text(`${size.padEnd(8)}  -  ${quantity}`, ML + boxPad, qy)
        qy += qtyLineH
      }

      // ── DISCLAIMER ───────────────────────────────────────────────────────────
      // No grey background box — keep the watermark visible behind the fine
      // print. Text is drawn on top so it stays crisp.
      const disclaimerY = ruleY + 12
      doc
        .font("PJS")
        .fontSize(8)
        .fillColor("#333333")
        .text(DISCLAIMER, rightX + boxPad, disclaimerY + boxPad, { width: rightW - boxPad * 2 })

      // ── CUSTOMER NOTES BOX (only if notes are present) ───────────────────────
      const notesY = disclaimerY + disclaimerH + 10
      if (printNotes) {
        doc.roundedRect(rightX, notesY, rightW, notesBoxH, 4).fill("#fff7ed")
        doc
          .font("PJS-Bold")
          .fontSize(8)
          .fillColor("#92400e")
          .text("Customer Notes:  ", rightX + boxPad, notesY + boxPad, {
            continued: true,
            lineBreak: false,
          })
        doc
          .font("PJS")
          .fontSize(8)
          .fillColor("#78350f")
          .text(printNotes, { width: noteTextW })
      }

      doc.fillColor("#000000")
    }

    doc.end()
  })
}
