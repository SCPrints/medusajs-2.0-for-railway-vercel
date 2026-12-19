import { Plus, Sparkles, SquareTwoStack, Trash, XMark } from "@medusajs/icons"

import {
  Badge,
  Button,
  Checkbox,
  Container,
  Heading,
  Input,
  Label,
  Select,
  Text,
  toast,
} from "@medusajs/ui"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"

import { TIERS, getTierBySlug, tierForCustomer, type Tier } from "../../../lib/customer-tiers"
import { CustomerLookup } from "../pos/components/customer-lookup"
import type { POSCustomer } from "../pos/types"
import { garmentCostExMajor, garmentMajorWithTier } from "../../../lib/garment-ladder"
import { SIDE_LABELS } from "../../../lib/print-profile"
import {
  isDarkGarmentColourName,
  priceGroupedJob,
  type JobGroupSpec,
  type JobPositionSpec,
  type JobRowSpec,
  type JobSpec,
  type PrintChannel,
  type QuotePriceComponent,
  type ResolvedGarment,
  type RushTier,
} from "../../../lib/quote-pricing"
import {
  SCP_BLANK_ALIGNED_QUANTITY_TIERS,
  SCP_PRINT_SIZE_OPTIONS,
  type ScpPrintSizeId,
} from "../../../lib/scp-dtf-print-pricing"
import { parseDecorationPricingClass } from "../../../lib/scp-supacolour-pricing"

/**
 * Job pricer — the quoting calculator, full page.
 *
 * A job is a list of GROUPS (one garment type, a size grid of colour rows ×
 * size cells, and its own decoration positions) sharing a set of DESIGNS
 * (artwork letters). Every number recalculates in the browser on each
 * keystroke via the pure pricer (lib/quote-pricing.ts — sell from the live
 * rate cards, cost from the cost-model constants). Tiers follow how we're
 * billed: garment ladder + prints on the job-wide quantity, screen +
 * embroidery per group (underbase only on dark rows), every setup once per
 * design. The job autosaves as a browser draft while building and is saved
 * onto the quote (`metadata.job_pricer`) on send, so "Price a job" from that
 * quote reopens it loaded; re-sending replaces the pricer's lines (ids
 * `jp_…`) and leaves manual lines alone.
 */

import { absorbStudioLines } from "../../lib/quote-pricer-absorb"
import { pricerDesignSource, pricerLineGroupId, pricerLineVariant } from "../../lib/quote-pricer-lines"
import { pricerDesignLabel, pricerGroupTitle, pricerLineTitle, pricerPositionSummary } from "../../lib/quote-pricer-labels"
import { CustomerViewToggle, useCustomerView } from "../../lib/customer-view"
import { useGo } from "../../lib/nav"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type ProductLite = { id: string; title: string; handle: string | null; thumbnail: string | null }
type VariantLite = {
  id: string
  title: string | null
  sku: string | null
  metadata: Record<string, unknown> | null
  options?: Array<{ option_id: string; value: string }> | null
}
type ProductDetail = ProductLite & {
  metadata: Record<string, unknown> | null
  variants: VariantLite[]
  options?: Array<{ id: string; title: string }> | null
  /**
   * The product's resolved print profile (what can be printed where, with
   * which technique, at what size) — the same data the customiser enforces.
   * null = no profile assigned → unconstrained.
   */
  areas: PrintArea[] | null
}
type PrintArea = { key: string; label: string; methods: Array<"print" | "embroidery">; sizes: ScpPrintSizeId[] }

type UiMethod = "print" | "screen" | "embroidery"
type UiPosition = {
  id: string
  side: string
  method: UiMethod
  designId: string
  /** Print card: "auto" = DTF, or Supacolour when the product is flagged. */
  channel: "auto" | PrintChannel
  sizeId: ScpPrintSizeId
  colours: string
  stitches: string
  /** Trade embroidery card (customer-supplied garments). */
  promo: boolean
  /** Staff-set per-garment price for this position ("" = card price). */
  priceOverride?: string
}
/** `imageUrl` = artwork dropped onto the letter (R2 via /admin/uploads) → line thumbnail + approval email. */
/** `name` = optional customer-facing name ("Bull (back)") shown with the letter on the quote. */
type JobDesign = { id: string; label: string; name?: string; repeat: boolean; textOnly?: boolean; imageUrl?: string | null }
/** ANY_SIZE is the "Any" cell key — a whole-product line, size chosen at order time. */
const ANY_SIZE = ""
type GroupRow = {
  id: string
  /** Colour-axis value for catalogue garments; null when the product has no colour axis. */
  colour: string | null
  /** Free label for customer-supplied rows ("Black hoodies"). */
  label: string
  /** Dark garment → white underbase screen. Auto from the colour name, overridable. */
  dark: boolean
  /** size → qty (string for free typing); ANY_SIZE key = "Any" cell. */
  cells: Record<string, string>
  /** Designed in the Studio on its own (own quote group_id) instead of sharing the group's design. */
  ownDesign?: boolean
  /** That row's Studio mockup (ownDesign rows only). */
  mockupUrl?: string | null
}
type JobGroup = {
  id: string
  /** Optional customer-facing name ("Bull shirt") — tells two groups of one garment apart on the quote. */
  name?: string
  product: ProductLite | null
  supplied: boolean
  rows: GroupRow[]
  positions: UiPosition[]
  /** Negotiated all-in unit sell for the group ("" = computed). */
  unitOverride?: string
  /** Studio mockup attached to this group's lines (set by the design-items route on post-back). */
  mockupUrl?: string | null
  /** Supplied groups only: a look-alike catalogue garment to design the Studio mockup on. Never priced. */
  mockupProduct?: ProductLite | null
  /** Supplied groups only: poly / fleece, adds the heavy-garment screen surcharge. */
  heavy?: boolean
}

/** The garment the Studio opens on: the priced product, or a supplied group's stand-in. */
const studioProductOf = (g: JobGroup) => (g.supplied ? g.mockupProduct ?? null : g.product)
/** Every product a job needs details for (priced garments + mockup stand-ins). */
const productsOf = (groups: JobGroup[]) => groups.flatMap((g) => [g.product, g.mockupProduct]).filter((p): p is ProductLite => Boolean(p))
type JobExtra = { id: string; label: string; qty: string; unitSell: string; unitCost: string }
/** Persisted on the quote as `metadata.job_pricer.state` and as the browser draft. */
type JobState = {
  version: 2
  tierSlug: string
  designs: JobDesign[]
  groups: JobGroup[]
  uvMetres: string
  uvReorder: boolean
  extras?: JobExtra[]
  waivedKeys?: string[]
  roundUnitTo?: "" | "0.05" | "0.5" | "1"
  discountKind?: "percent" | "amount"
  discountValue?: string
  rush?: "" | RushTier
}

/** Quick-add extras with workbook-backed numbers (inc GST sell / ex GST cost). Staff edit freely. */
const EXTRA_PRESETS: Array<{ label: string; unitSell: string; unitCost: string }> = [
  { label: "Colour change / screen wash", unitSell: "45", unitCost: "35" },
  // Artwork file charges (finalised 2026-10-19, inc GST). In-house time, so no cash cost — same as before.
  { label: "Artwork — quick fix (≤15 min)", unitSell: "30", unitCost: "0" },
  { label: "Artwork — redraw / vectorise (≤45 min)", unitSell: "80", unitCost: "0" },
  { label: "Artwork — custom work (per 15 min block, $100/hr)", unitSell: "25", unitCost: "0" },
  { label: "Pre-production sample", unitSell: "", unitCost: "" },
  { label: "Freight to customer", unitSell: "", unitCost: "" },
]

type ServiceProduct = { product_id: string; variant_id: string; handle: string | null; title: string }
type SetupKey = NonNullable<QuotePriceComponent["setupProduct"]>
type QuoteLine = {
  id: string
  title: string
  description: string | null
  quantity: number
  unit_price: number
  product_id: string | null
  variant_id: string | null
  product_handle: string | null
  thumbnail: string | null
  /** Pricer group the line belongs to — the Studio attaches its design to the group's lines by this. */
  group_id?: string | null
  /** `true` = keep the design already stored on this line (the update route restores it). */
  customizerDesign?: true
  /** Restore the stored design from THIS line id instead (a customer Studio line the pricer took over). */
  design_from?: string
  print_size_id?: string | null
}
/** A `jp_` line as the admin GET returns it (design slimmed to `true`, mockups lifted out). */
type ExistingLine = {
  id?: string
  customizerDesign?: unknown
  thumbnail?: string | null
  print_size_id?: string | null
  group_id?: string | null
  product_id?: string | null
  variant_id?: string | null
  product_handle?: string | null
  quantity?: number | null
  mockup_urls?: Array<{ url: string }> | null
  /** Derived by the admin slim (lib/quote-admin-slim.ts) — the customer's decoration positions. */
  design_positions?: Array<{ side: string; method: "print" | "screen" | "embroidery"; sizeId?: string; colours?: number; stitches?: number }> | null
  original_files?: Array<{ url: string; sides?: string[] | null }> | null
}


// ---------------------------------------------------------------------------
// Constants + helpers
// ---------------------------------------------------------------------------
const PRODUCT_DETAIL_FIELDS =
  "id,title,handle,thumbnail,metadata,options.id,options.title,variants.id,variants.title,variants.sku,variants.metadata,variants.options.option_id,variants.options.value"

const SIDES: Array<{ key: string; label: string }> = [
  { key: "front", label: SIDE_LABELS.front },
  { key: "back", label: SIDE_LABELS.back },
  { key: "left_chest", label: "Left chest" },
  { key: "right_chest", label: "Right chest" },
  { key: "left_sleeve", label: SIDE_LABELS.left_sleeve },
  { key: "right_sleeve", label: SIDE_LABELS.right_sleeve },
  { key: "nape", label: "Nape / yoke" },
  { key: "hood", label: "Hood" },
  { key: "side", label: "Side panel" },
  { key: "printed_tag", label: SIDE_LABELS.printed_tag },
  { key: "other", label: "Other" },
]
const sideLabel = (key: string) => SIDES.find((s) => s.key === key)?.label ?? key

const METHOD_LABELS: Record<UiMethod, string> = { print: "Full-colour print", screen: "Screen print", embroidery: "Embroidery" }
const CHANNEL_LABELS: Record<"auto" | PrintChannel, string> = {
  auto: "Auto (DTF; Supacolour on poly)",
  dtf: "DTF",
  supacolour: "Supacolour",
  byo: "BYO — retail + handling",
  promo: "Trade card (ex GST + GST)",
  press_only: "Press only",
}
const OUR_CHANNELS: Array<"auto" | PrintChannel> = ["auto", "dtf", "supacolour"]
const SUPPLIED_CHANNELS: Array<"auto" | PrintChannel> = ["byo", "supacolour", "promo", "press_only"]

const SETUP_HANDLES: Record<Exclude<SetupKey, "embroidery_setup">, string> = {
  screen_setup: "screen-printing-setup-fee",
  supacolour_setup: "supacolour-transfer-setup-fee",
}
/** $0 service product that carries a quoted price on lines with no catalogue product (so they convert to orders). */
const SERVICE_LINE_HANDLE = "custom-service-line"

const genId = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
const money = (n: number | null | undefined) =>
  n == null ? "—" : new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(n)
const marginTone = (pct: number | null): "grey" | "red" | "orange" | "green" =>
  pct == null ? "grey" : pct < 15 ? "red" : pct < 35 ? "orange" : "green"
const cellQty = (v: string | undefined) => Math.max(0, Math.floor(Number(v) || 0))
const rowQty = (r: GroupRow) => Object.values(r.cells).reduce((s, v) => s + cellQty(v), 0)
const groupQty = (g: JobGroup) => g.rows.reduce((s, r) => s + rowQty(r), 0)
const nextDesignLabel = (designs: JobDesign[]) => {
  for (let i = 0; i < 26; i++) {
    const l = String.fromCharCode(65 + i)
    if (!designs.some((d) => d.label === l)) return l
  }
  return `D${designs.length + 1}`
}

async function adminGet<T>(path: string): Promise<T> {
  const res = await fetch(path, { credentials: "include" })
  if (!res.ok) {
    const json = await res.json().catch(() => ({}))
    throw new Error((json as any)?.error ?? `${path.split("?")[0]} failed (${res.status})`)
  }
  return (await res.json()) as T
}
async function adminPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((json as any)?.error ?? (json as any)?.message ?? `${path.split("?")[0]} failed (${res.status})`)
  return json as T
}

type ProductDetailRaw = Omit<ProductDetail, "areas">

/** Upload an artwork image to R2 through Medusa's /admin/uploads (same path the quote mockup uses). */
async function uploadArtwork(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Only image files can be used as artwork")
  if (file.size > 10 * 1024 * 1024) throw new Error("Artwork exceeds the 10 MB limit")
  const fd = new FormData()
  fd.append("files", file)
  const res = await fetch("/admin/uploads", { method: "POST", credentials: "include", body: fd })
  if (!res.ok) throw new Error(`Upload failed (${res.status})`)
  const url = ((await res.json()) as { files?: Array<{ url?: string }> })?.files?.[0]?.url
  if (!url) throw new Error("Upload returned no URL")
  return url
}

/** Product detail by id, falling back to the (stable) handle — the search index can lag a re-import. */
async function fetchProductDetail(p: ProductLite): Promise<ProductDetail> {
  let raw: ProductDetailRaw
  try {
    raw = (await adminGet<{ product: ProductDetailRaw }>(`/admin/products/${p.id}?fields=${PRODUCT_DETAIL_FIELDS}`)).product
  } catch {
    if (!p.handle) throw new Error(`${p.title}: product not found`)
    const found = (await adminGet<{ products: ProductDetailRaw[] }>(`/admin/products?handle=${encodeURIComponent(p.handle)}&limit=1&fields=${PRODUCT_DETAIL_FIELDS}`)).products?.[0]
    if (!found) throw new Error(`${p.title}: product not found`)
    raw = found
  }
  // Print profile (best effort — no profile just means no constraints).
  let areas: PrintArea[] | null = null
  try {
    const pp = await adminGet<{ resolved_areas?: PrintArea[] | null }>(`/admin/products/${raw.id}/print-profile`)
    areas = Array.isArray(pp.resolved_areas) && pp.resolved_areas.length ? pp.resolved_areas : null
  } catch {
    /* unconstrained */
  }
  return { ...raw, variants: raw.variants ?? [], areas }
}

/** Which side / method / size choices a group's garment allows. */
function allowedFor(detail: ProductDetail | undefined) {
  const areas = detail?.areas ?? null
  const sides: Array<{ key: string; label: string }> = areas ? [...areas.map((a) => ({ key: a.key, label: a.label || sideLabel(a.key) })), { key: "other", label: "Other" }] : SIDES
  const area = (side: string) => areas?.find((a) => a.key === side) ?? null
  const methods = (side: string): UiMethod[] => {
    const a = area(side)
    if (!a) return ["print", "screen", "embroidery"]
    const out: UiMethod[] = []
    if (a.methods.includes("print")) out.push("print", "screen")
    if (a.methods.includes("embroidery")) out.push("embroidery")
    return out.length ? out : ["print", "screen", "embroidery"]
  }
  const sizes = (side: string): ScpPrintSizeId[] => area(side)?.sizes ?? SCP_PRINT_SIZE_OPTIONS.map((o) => o.id)
  return { constrained: Boolean(areas), sides, methods, sizes }
}

/** Conventional garment size order; unknown tokens sort after, alphabetically. */
const SIZE_ORDER = ["2XS", "XXS", "XS", "S", "M", "L", "XL", "2XL", "XXL", "3XL", "XXXL", "4XL", "5XL", "6XL", "7XL"]
const sizeRank = (s: string) => {
  const i = SIZE_ORDER.indexOf(s.trim().toUpperCase())
  if (i >= 0) return i
  const n = Number.parseFloat(s)
  return Number.isFinite(n) ? 100 + n : 1000
}
const sortSizes = (sizes: string[]) => sizes.slice().sort((a, b) => sizeRank(a) - sizeRank(b) || a.localeCompare(b))

/**
 * A product's colour + size axes. Prefers the real product options (Colour /
 * Size by title, else first/second option); falls back to splitting the
 * variant title on " / " (every importer writes "COLOUR / SIZE").
 */
function variantAxes(product: ProductDetail) {
  const opts = product.options ?? []
  const hasVariantOptions = product.variants.some((v) => (v.options?.length ?? 0) > 0)
  const colourOpt = hasVariantOptions ? opts.find((o) => /colou?r/i.test(o.title)) ?? (opts.length >= 2 ? opts[0] : null) : null
  const sizeOpt = hasVariantOptions
    ? opts.find((o) => /size/i.test(o.title)) ?? (opts.length >= 2 ? opts[1] : opts.length === 1 && !colourOpt ? opts[0] : null)
    : null
  const valueOf = (v: VariantLite, axis: "colour" | "size"): string | null => {
    if (hasVariantOptions) {
      const opt = axis === "colour" ? colourOpt : sizeOpt
      return opt ? v.options?.find((o) => o.option_id === opt.id)?.value ?? null : null
    }
    const parts = (v.title ?? "").split(" / ")
    if (parts.length >= 2) return axis === "colour" ? parts[0] : parts.slice(1).join(" / ")
    return axis === "size" ? parts[0] || null : null
  }
  const uniq = (axis: "colour" | "size", pool: VariantLite[]) =>
    Array.from(new Set(pool.map((v) => valueOf(v, axis)).filter((x): x is string => Boolean(x))))
  const colours = uniq("colour", product.variants)
  const allSizes = sortSizes(uniq("size", product.variants))
  const sizesFor = (colour: string | null) => sortSizes(uniq("size", product.variants.filter((v) => !colour || valueOf(v, "colour") === colour)))
  const variantFor = (colour: string | null, size: string): VariantLite | null =>
    product.variants.find((v) => (colour == null || valueOf(v, "colour") === colour) && (size === ANY_SIZE || valueOf(v, "size") === size)) ?? null
  return { colours, allSizes, sizesFor, variantFor, valueOf }
}

function resolveGarment(detail: ProductDetail, variant: VariantLite, label: string, quantity: number, tier: Tier | null): ResolvedGarment {
  const cost = garmentCostExMajor(variant.metadata)
  const productMeta = detail.metadata ?? {}
  return {
    title: `${detail.title} — ${label}`,
    unitSellMajor: garmentMajorWithTier(variant.metadata, quantity, tier),
    unitCostExMajor: cost.costExMajor,
    costEstimated: cost.estimated,
    supacolour: parseDecorationPricingClass(productMeta.decoration_pricing_class) === "supacolour",
    screenHeavy: productMeta.screen_heavy === true,
  }
}

const rowLabel = (g: JobGroup, row: GroupRow, size: string) =>
  g.supplied
    ? row.label.trim() || (row.dark ? "Dark garments" : "Light garments")
    : `${row.colour ?? ""}${size === ANY_SIZE ? " (any size)" : ` / ${size}`}`.trim()

const toPositionSpec = (p: UiPosition, supplied: boolean): JobPositionSpec => {
  const o = p.priceOverride?.trim() ? Number(p.priceOverride) : NaN
  const unitSellOverrideMajor = Number.isFinite(o) && o >= 0 ? o : null
  if (p.method === "screen") return { method: "screen", colours: Math.min(6, Math.max(1, Number(p.colours) || 1)), designId: p.designId, unitSellOverrideMajor }
  if (p.method === "embroidery") return { method: "embroidery", stitchCount: Number(p.stitches) || 0, promo: supplied && p.promo, designId: p.designId, unitSellOverrideMajor }
  const channel: PrintChannel | undefined = p.channel === "auto" ? (supplied ? "byo" : undefined) : p.channel
  return { method: "print", channel, sizeId: p.sizeId, designId: p.designId, unitSellOverrideMajor }
}

const positionSummary = (p: UiPosition, designs: JobDesign[], dark: boolean) =>
  pricerPositionSummary({
    sideLabel: sideLabel(p.side),
    method: p.method,
    channelShort: p.channel === "auto" ? null : CHANNEL_LABELS[p.channel].split(" ")[0],
    sizeId: p.sizeId,
    colours: Number(p.colours) || 1,
    stitches: Number(p.stitches) || 0,
    dark,
    design: designs.find((x) => x.id === p.designId) ?? null,
  })

/** New position defaults: the first side this garment allows that isn't used yet, its first allowed method, A4 if allowed. */
const newPosition = (group: JobGroup, designId: string, detail: ProductDetail | undefined): UiPosition => {
  const allowed = allowedFor(detail)
  const used = new Set(group.positions.map((p) => p.side))
  const side = allowed.sides.find((s) => s.key !== "other" && !used.has(s.key))?.key ?? allowed.sides[0]?.key ?? "front"
  const methods = allowed.methods(side)
  const sizes = allowed.sizes(side)
  return {
    id: genId("pos"),
    side,
    method: methods.includes("print") ? "print" : methods[0],
    designId,
    channel: "auto",
    sizeId: sizes.includes("up_to_a4") ? "up_to_a4" : sizes[0] ?? "up_to_a4",
    colours: "1",
    stitches: "5000",
    promo: false,
  }
}

/**
 * Job-pricer → Studio seed (contract: storefront customizer/lib/quote-seed.ts).
 * The group's first row gives the colour + size run; positions map onto the
 * Studio's sides (chest → front, nape/hood → back; others have no canvas).
 */
const STUDIO_SIDE: Record<string, string> = { front: "front", back: "back", left_sleeve: "left_sleeve", right_sleeve: "right_sleeve", printed_tag: "printed_tag", left_chest: "front", right_chest: "front", nape: "back", hood: "back" }
function buildStudioSeed(g: JobGroup, detail: ProductDetail): string {
  const axes = variantAxes(detail)
  const row = g.rows[0]
  const sized = row ? Object.entries(row.cells).filter(([s, q]) => s !== ANY_SIZE && cellQty(q) > 0) : []
  const variant = row ? (sized.map(([s]) => axes.variantFor(row.colour, s)).find(Boolean) ?? axes.variantFor(row.colour, axes.sizesFor(row.colour)[0] ?? ANY_SIZE)) : null
  const seen = new Set<string>()
  const sides = g.positions.flatMap((p) => {
    const side = STUDIO_SIDE[p.side]
    if (!side || seen.has(side)) return []
    seen.add(side)
    return [{ side, method: p.method, ...(p.method === "print" ? { sizeId: p.sizeId } : {}), ...(p.method === "screen" ? { colours: Number(p.colours) || 1, dark: row?.dark === true } : {}) }]
  })
  const json = JSON.stringify({ v: 1, variant: variant?.id ?? null, sizes: sized.map(([size, q]) => ({ size, quantity: cellQty(q) })), sides })
  return btoa(String.fromCharCode(...new TextEncoder().encode(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

const newRow = (colour: string | null, label = ""): GroupRow => ({ id: genId("row"), colour, label, dark: isDarkGarmentColourName(colour ?? label), cells: {} })
const emptyState = (): JobState => ({ version: 2, tierSlug: "standard", designs: [{ id: genId("d"), label: "A", repeat: false }], groups: [], uvMetres: "", uvReorder: false })

/** Accept a v1 job (single colour/size/qty per group) saved before the size grid shipped. */
function migrateState(raw: any): JobState | null {
  if (!raw || typeof raw !== "object") return null
  if (raw.version === 2) return raw as JobState
  if (raw.version !== 1) return null
  const groups: JobGroup[] = (raw.groups ?? []).map((g: any) => {
    const row = newRow(g.supplied ? null : g.colour ?? null, g.supplied ? "" : "")
    row.cells = { [g.supplied ? ANY_SIZE : g.size || ANY_SIZE]: String(g.qty ?? "") }
    return {
      id: g.id,
      product: g.product ?? null,
      supplied: Boolean(g.supplied),
      rows: [row],
      positions: (g.positions ?? []).map((p: any) => ({ id: p.id, side: p.side, method: p.method, designId: p.designId, channel: p.channel ?? "auto", sizeId: p.sizeId ?? "up_to_a4", colours: p.colours ?? "1", stitches: p.stitches ?? "5000", promo: Boolean(p.promo) })),
    }
  })
  return { version: 2, tierSlug: raw.tierSlug ?? "standard", designs: raw.designs ?? [], groups, uvMetres: raw.uvMetres ?? "", uvReorder: Boolean(raw.uvReorder) }
}

/** The quote's customer Studio-design lines (non-`jp_`, carrying a design). */
const studioLinesOf = (items: ExistingLine[]) =>
  items.filter((li) => li.customizerDesign && li.product_id && !String(li.id ?? "").startsWith("jp_"))

/** Colour rows (with size quantities) for a product, read off the customer's Studio lines. */
function studioRowsFor(detail: ProductDetail, lines: ExistingLine[]): GroupRow[] {
  const axes = variantAxes(detail)
  const rows = new Map<string, GroupRow>()
  for (const li of lines) {
    if (li.product_id !== detail.id) continue
    const v = detail.variants.find((x) => x.id === li.variant_id)
    if (!v) continue
    const colour = axes.valueOf(v, "colour")
    const size = axes.valueOf(v, "size") ?? ANY_SIZE
    const row = rows.get(colour ?? "") ?? newRow(colour)
    row.cells[size] = String(cellQty(row.cells[size]) + Math.max(0, li.quantity ?? 0))
    rows.set(colour ?? "", row)
  }
  return [...rows.values()]
}

/**
 * Start a job from the customer's own Studio design (a POA / customiser quote
 * with no saved job): one group per product, colour rows + size quantities
 * from their lines, and one position + design letter per decoration, with
 * the customer's uploaded file as the letter's artwork.
 */
async function seedFromStudioLines(items: ExistingLine[], load: (p: ProductLite) => Promise<ProductDetail | null>): Promise<JobState | null> {
  const studio = studioLinesOf(items)
  if (!studio.length) return null
  const state: JobState = { ...emptyState(), designs: [] }
  for (const productId of Array.from(new Set(studio.map((li) => li.product_id!)))) {
    const lines = studio.filter((li) => li.product_id === productId)
    const detail = await load({ id: productId, title: "Garment", handle: lines[0].product_handle ?? null, thumbnail: null })
    if (!detail) continue
    const files = [...(lines[0].original_files ?? [])]
    const positions: UiPosition[] = (lines[0].design_positions ?? []).map((dp) => {
      const fi = files.findIndex((f) => f.sides?.includes(dp.side))
      const file = fi >= 0 ? files.splice(fi, 1)[0] : null
      const design: JobDesign = { id: genId("d"), label: nextDesignLabel(state.designs), repeat: false, imageUrl: file?.url ?? null }
      state.designs.push(design)
      const sizeId = (SCP_PRINT_SIZE_OPTIONS.some((o) => o.id === dp.sizeId) ? dp.sizeId : "up_to_a4") as ScpPrintSizeId
      return { id: genId("pos"), side: dp.side, method: dp.method, designId: design.id, channel: "auto", sizeId, colours: String(dp.colours ?? 1), stitches: String(dp.stitches ?? 5000), promo: false }
    })
    state.groups.push({
      id: genId("g"),
      product: { id: detail.id, title: detail.title, handle: detail.handle, thumbnail: detail.thumbnail },
      supplied: false,
      rows: studioRowsFor(detail, lines),
      positions,
      mockupUrl: lines[0].mockup_urls?.[0]?.url ?? null,
    })
  }
  if (!state.groups.length) return null
  if (!state.designs.length) state.designs = emptyState().designs
  return state
}

// ---------------------------------------------------------------------------
// Garment search (Meili-ranked; list is position:fixed so the card can't clip it)
// ---------------------------------------------------------------------------
function GarmentSearch({ onPick }: { onPick: (p: ProductLite) => void }) {
  const [q, setQ] = useState("")
  const [results, setResults] = useState<ProductLite[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [rect, setRect] = useState<{ top: number; left: number; width: number } | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const seq = useRef(0)
  const place = () => {
    const r = inputRef.current?.getBoundingClientRect()
    if (r) setRect({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 420) })
  }
  useEffect(() => {
    if (!q.trim()) {
      setResults([])
      return
    }
    const mine = ++seq.current
    const t = setTimeout(async () => {
      setLoading(true)
      try {
        const json = await adminGet<{ products: ProductLite[] }>(`/admin/quote-pricer/search?q=${encodeURIComponent(q.trim())}&limit=12`)
        if (mine === seq.current) setResults(json.products ?? [])
      } catch {
        /* keep last results */
      } finally {
        if (mine === seq.current) setLoading(false)
      }
    }, 150)
    return () => clearTimeout(t)
  }, [q])
  return (
    <div className="flex-1 min-w-[16rem]">
      <Input
        ref={inputRef}
        size="small"
        placeholder="Search garment (name, SKU, handle)…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
          place()
        }}
        onFocus={() => {
          setOpen(true)
          place()
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && rect && (results.length > 0 || loading) ? (
        <ul style={{ position: "fixed", top: rect.top, left: rect.left, width: rect.width }} className="z-50 max-h-80 overflow-y-auto rounded-md border border-ui-border-base bg-ui-bg-base shadow-elevation-flyout divide-y divide-ui-border-base">
          {loading && results.length === 0 ? <li className="px-3 py-2 text-xs text-ui-fg-muted">Searching…</li> : null}
          {results.map((p) => (
            <li key={p.id}>
              <button type="button" className="w-full flex items-center gap-2 px-2 py-1.5 text-left text-sm hover:bg-ui-bg-subtle" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(p); setQ(""); setResults([]); setOpen(false) }}>
                {p.thumbnail ? <img src={p.thumbnail} alt="" className="w-7 h-7 rounded-sm object-cover bg-ui-bg-subtle" /> : <div className="w-7 h-7 rounded-sm bg-ui-bg-subtle" />}
                <span className="truncate">{p.title}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
/**
 * The pricer itself. On its own page it navigates to the job after saving; opened
 * over a job (Jobs list, `?pricer=1`) it calls `onDone` instead, which closes it.
 */
export function QuotePricerPage({ targetQuoteId, onDone }: { targetQuoteId: string | null; onDone?: (quoteId: string) => void }) {
  const go = useGo()
  /** Customer view: cost, margin and markup hidden (the customer can see the screen). */
  const customerView = useCustomerView()
  const extraCols = customerView ? "grid-cols-[1fr_4rem_5.5rem_1.5rem]" : "grid-cols-[1fr_4rem_5.5rem_5.5rem_1.5rem]"
  const [targetQuote, setTargetQuote] = useState<{ id: string; public_id: string; email: string; customer_id: string | null } | null>(null)
  // Follows a quote created in place (Studio / email handoff) so the draft stops writing to "new".
  const draftKey = `scp:job-pricer:${targetQuote?.id ?? targetQuoteId ?? "new"}`
  const [state, setState] = useState<JobState>(emptyState)
  const [details, setDetails] = useState<Record<string, ProductDetail>>({})
  const [hydrated, setHydrated] = useState(false)
  const [draftRestored, setDraftRestored] = useState(false)
  const [setups, setSetups] = useState<Record<SetupKey, ServiceProduct | null>>({ screen_setup: null, supacolour_setup: null, embroidery_setup: null })
  const [serviceLine, setServiceLine] = useState<ServiceProduct | null>(null)
  const [newEmail, setNewEmail] = useState("")
  const [newCustomer, setNewCustomer] = useState<POSCustomer | null>(null)
  const [sending, setSending] = useState(false)
  /** The quote's customer Studio-design lines — colour/size defaults when a garment is picked. */
  const studioLines = useRef<ExistingLine[]>([])

  const tier = useMemo(() => getTierBySlug(state.tierSlug), [state.tierSlug])
  const patch = (p: Partial<JobState>) => setState((s) => ({ ...s, ...p }))

  /** Price at the customer's tier (their "Tier: X" group); public ladder when they have none. */
  const applyCustomerTier = async (customerId: string) => {
    const { customer } = await adminGet<{ customer: { groups?: Array<{ id: string; name: string; metadata: Record<string, unknown> | null }> } }>(
      `/admin/customers/${customerId}?fields=%2Bgroups.id,%2Bgroups.name,%2Bgroups.metadata`
    )
    const t = tierForCustomer({ groups: customer.groups ?? [] })
    // No tier = the public ladder, never the previous customer's tier (it under-quoted).
    setState((s) => ({ ...s, tierSlug: t?.slug ?? "standard" }))
    return t
  }
  const pickCustomer = (c: POSCustomer | null) => {
    setNewCustomer(c)
    if (!c) {
      patch({ tierSlug: "standard" })
      return
    }
    if (c.email) setNewEmail(c.email)
    void applyCustomerTier(c.id)
      .then((t) => t && toast.info(`Pricing at ${t.name}`))
      .catch(() => toast.warning("Couldn't read the customer's tier — check Garment pricing."))
  }

  // --- product detail cache (never persisted; re-fetched on load) ---
  const ensureDetail = useCallback(async (p: ProductLite) => {
    try {
      const detail = await fetchProductDetail(p)
      const full = { ...detail, variants: detail.variants ?? [] }
      // Key by both the requested id and the resolved id — the handle fallback
      // can return a different id than the search index handed us.
      setDetails((d) => ({ ...d, [p.id]: full, [detail.id]: full }))
      return full
    } catch (err: any) {
      toast.error(err?.message ?? "Couldn't load the product")
      return null
    }
  }, [])

  // --- boot: setup products, target quote (+ saved job or browser draft) ---
  useEffect(() => {
    void (async () => {
      try {
        const handles = [...Object.values(SETUP_HANDLES), SERVICE_LINE_HANDLE].map((h) => `handle[]=${encodeURIComponent(h)}`).join("&")
        const [byHandle, byTitle] = await Promise.all([
          adminGet<{ products: Array<ProductLite & { variants: Array<{ id: string }> }> }>(`/admin/products?${handles}&fields=id,handle,title,variants.id`),
          adminGet<{ products: Array<ProductLite & { variants: Array<{ id: string }> }> }>(`/admin/products?q=setup&limit=20&fields=id,handle,title,variants.id`),
        ])
        const toService = (p?: ProductLite & { variants: Array<{ id: string }> }): ServiceProduct | null =>
          p?.variants?.[0]?.id ? { product_id: p.id, variant_id: p.variants[0].id, handle: p.handle, title: p.title } : null
        const next: Record<SetupKey, ServiceProduct | null> = { screen_setup: null, supacolour_setup: null, embroidery_setup: null }
        for (const p of byHandle.products ?? []) {
          if (p.handle === SETUP_HANDLES.screen_setup) next.screen_setup = toService(p)
          if (p.handle === SETUP_HANDLES.supacolour_setup) next.supacolour_setup = toService(p)
          if (p.handle === SERVICE_LINE_HANDLE) setServiceLine(toService(p))
        }
        next.embroidery_setup = toService((byTitle.products ?? []).find((p) => /embroidery.*setup|setup.*embroidery|digitiz/i.test(p.title ?? "")))
        setSetups(next)
      } catch {
        /* unresolved setups become custom lines */
      }
    })()

    void (async () => {
      let loaded: JobState | null = null
      if (targetQuoteId) {
        try {
          const { quote } = await adminGet<{ quote: { id: string; public_id: string; email: string; customer_id: string | null; metadata?: Record<string, any> | null; line_items?: { items?: ExistingLine[] } } }>(`/admin/quotes/${targetQuoteId}`)
          setTargetQuote({ id: quote.id, public_id: quote.public_id, email: quote.email, customer_id: quote.customer_id })
          studioLines.current = studioLinesOf(quote.line_items?.items ?? [])
          loaded = migrateState(quote.metadata?.job_pricer?.state)
          if (!loaded && quote.customer_id) await applyCustomerTier(quote.customer_id)
        } catch (err: any) {
          toast.error(err?.message ?? "Couldn't load the quote")
        }
      }
      if (!loaded) {
        try {
          const raw = localStorage.getItem(draftKey)
          const draft = migrateState(raw ? JSON.parse(raw) : null)
          if (draft && (draft.groups.length || draft.uvMetres)) {
            loaded = draft
            setDraftRestored(true)
          }
        } catch {
          /* no draft */
        }
      }
      // Nothing saved or drafted, but the customer designed it in the Studio:
      // start from their garment, colour, sizes and positions.
      let seeded = false
      if (!loaded && studioLines.current.length) {
        loaded = await seedFromStudioLines(studioLines.current, ensureDetail)
        seeded = Boolean(loaded)
      }
      if (loaded) {
        setState((s) => ({ ...loaded!, tierSlug: seeded ? s.tierSlug : loaded!.tierSlug }))
        if (!seeded) await Promise.all(productsOf(loaded.groups).map(ensureDetail))
        if (seeded) toast.info("Started from the customer's Studio design — check sizes, stitch counts and techniques.")
      }
      setHydrated(true)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetQuoteId])

  // --- browser draft autosave ---
  useEffect(() => {
    if (!hydrated) return
    const t = setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify(state))
      } catch {
        /* storage unavailable */
      }
    }, 300)
    return () => clearTimeout(t)
  }, [state, hydrated, draftKey])
  const clearDraft = () => {
    try {
      localStorage.removeItem(draftKey)
    } catch {
      /* ignore */
    }
  }

  // --- designs ---
  const addDesign = (imageUrl?: string) => {
    const d: JobDesign = { id: genId("d"), label: nextDesignLabel(state.designs), repeat: false, imageUrl: imageUrl ?? null }
    patch({ designs: [...state.designs, d] })
    return d
  }
  const patchDesign = (id: string, p: Partial<JobDesign>) => setState((s) => ({ ...s, designs: s.designs.map((d) => (d.id === id ? { ...d, ...p } : d)) }))
  // Artwork: drop a file on a letter (or on "+ Design" to make a new one),
  // or click the letter to pick a file. Uploads to R2; becomes the line
  // thumbnail for every garment carrying that design.
  const [uploadingDesign, setUploadingDesign] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)
  const filePickTarget = useRef<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const attachArtwork = async (designId: string | "__new", file: File | undefined) => {
    if (!file) return
    setUploadingDesign(designId)
    try {
      const url = await uploadArtwork(file)
      if (designId === "__new") addDesign(url)
      else patchDesign(designId, { imageUrl: url })
      toast.success("Artwork attached")
    } catch (err: any) {
      toast.error(err?.message ?? "Artwork upload failed")
    } finally {
      setUploadingDesign(null)
      setDragOver(null)
    }
  }
  const dropHandlers = (designId: string | "__new") => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault()
      if (dragOver !== designId) setDragOver(designId)
    },
    onDragLeave: () => setDragOver((d) => (d === designId ? null : d)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      void attachArtwork(designId, e.dataTransfer.files?.[0])
    },
  })
  const pickArtwork = (designId: string | "__new") => {
    filePickTarget.current = designId
    fileInputRef.current?.click()
  }
  const removeDesign = (id: string) => {
    if (state.designs.length <= 1) return
    const fallback = state.designs.find((d) => d.id !== id)!.id
    patch({
      designs: state.designs.filter((d) => d.id !== id),
      groups: state.groups.map((g) => ({ ...g, positions: g.positions.map((p) => (p.designId === id ? { ...p, designId: fallback } : p)) })),
    })
  }

  // --- groups / rows ---
  const patchGroup = (id: string, p: Partial<JobGroup>) => patch({ groups: state.groups.map((g) => (g.id === id ? { ...g, ...p } : g)) })
  const patchRow = (groupId: string, rowId: string, p: Partial<GroupRow>) =>
    patch({ groups: state.groups.map((g) => (g.id === groupId ? { ...g, rows: g.rows.map((r) => (r.id === rowId ? { ...r, ...p } : r)) } : g)) })
  const setCell = (groupId: string, rowId: string, size: string, value: string) =>
    patch({ groups: state.groups.map((g) => (g.id === groupId ? { ...g, rows: g.rows.map((r) => (r.id === rowId ? { ...r, cells: { ...r.cells, [size]: value } } : r)) } : g)) })
  const addGroup = (supplied: boolean) => {
    const g: JobGroup = { id: genId("g"), product: null, supplied, rows: supplied ? [newRow(null, "")] : [], positions: [] }
    patch({ groups: [...state.groups, g] })
  }
  const duplicateGroup = (id: string) => {
    const src = state.groups.find((g) => g.id === id)
    if (!src) return
    const copy: JobGroup = { ...src, id: genId("g"), rows: src.rows.map((r) => ({ ...r, id: genId("row"), cells: { ...r.cells }, mockupUrl: null })), positions: src.positions.map((p) => ({ ...p, id: genId("pos") })) }
    const idx = state.groups.findIndex((g) => g.id === id)
    patch({ groups: [...state.groups.slice(0, idx + 1), copy, ...state.groups.slice(idx + 1)] })
  }
  const removeGroup = (id: string) => patch({ groups: state.groups.filter((g) => g.id !== id) })
  const addRow = (groupId: string) => {
    const g = state.groups.find((x) => x.id === groupId)
    if (!g) return
    const detail = g.product ? details[g.product.id] : undefined
    const colours = detail ? variantAxes(detail).colours : []
    const used = new Set(g.rows.map((r) => r.colour))
    const colour = g.supplied ? null : colours.find((c) => !used.has(c)) ?? colours[0] ?? null
    patchGroup(groupId, { rows: [...g.rows, newRow(colour, "")] })
  }
  const removeRow = (groupId: string, rowId: string) => {
    const g = state.groups.find((x) => x.id === groupId)
    if (!g) return
    patchGroup(groupId, { rows: g.rows.filter((r) => r.id !== rowId) })
  }
  const pickProduct = async (groupId: string, p: ProductLite) => {
    const detail = await ensureDetail(p)
    if (!detail) return
    const { colours } = variantAxes(detail)
    // The customer's own colour + sizes when they designed this garment; else the first colour.
    const fromStudio = studioRowsFor(detail, studioLines.current)
    setState((s) => ({
      ...s,
      groups: s.groups.map((g) =>
        g.id === groupId ? { ...g, product: { id: detail.id, title: detail.title, handle: detail.handle, thumbnail: detail.thumbnail }, supplied: false, rows: fromStudio.length ? fromStudio : [newRow(colours[0] ?? null)] } : g
      ),
    }))
  }

  // --- positions ---
  // Safe default: each new position in a group is a NEW design (front + back
  // are usually different artwork; an unneeded setup is a refund, a missed
  // one is a silent loss). Duplicating a group keeps the letters.
  const addPosition = (groupId: string, method?: UiMethod) => {
    const group = state.groups.find((g) => g.id === groupId)
    if (!group) return
    let designs = state.designs
    let designId = designs[0]?.id
    if (group.positions.length > 0) {
      const used = new Set(group.positions.map((p) => p.designId))
      const free = designs.find((d) => !used.has(d.id))
      if (free) designId = free.id
      else {
        const d: JobDesign = { id: genId("d"), label: nextDesignLabel(designs), repeat: false }
        designs = [...designs, d]
        designId = d.id
      }
    }
    const detail = group.product ? details[group.product.id] : undefined
    setState((s) => ({
      ...s,
      designs,
      groups: s.groups.map((g) => {
        if (g.id !== groupId) return g
        const pos = newPosition(g, designId!, detail)
        if (method) {
          // Pick the first side that allows the requested technique (a cap's
          // embroidery goes on the front panel, not wherever "next" is).
          const allowed = allowedFor(detail)
          const used = new Set(g.positions.map((p) => p.side))
          const side =
            allowed.sides.find((s) => s.key !== "other" && !used.has(s.key) && allowed.methods(s.key).includes(method))?.key ??
            allowed.sides.find((s) => s.key !== "other" && allowed.methods(s.key).includes(method))?.key ??
            pos.side
          const sizes = allowed.sizes(side)
          pos.side = side
          pos.method = method
          pos.sizeId = sizes.includes(pos.sizeId) ? pos.sizeId : sizes[0] ?? pos.sizeId
        }
        return { ...g, positions: [...g.positions, pos] }
      }),
    }))
  }
  const patchPosition = (groupId: string, posId: string, p: Partial<UiPosition>) =>
    patch({ groups: state.groups.map((g) => (g.id === groupId ? { ...g, positions: g.positions.map((x) => (x.id === posId ? { ...x, ...p } : x)) } : g)) })
  const removePosition = (groupId: string, posId: string) =>
    patch({ groups: state.groups.map((g) => (g.id === groupId ? { ...g, positions: g.positions.filter((x) => x.id !== posId) } : g)) })

  // --- pricing (pure, synchronous) ---
  const jobQuantity = useMemo(() => state.groups.reduce((s, g) => s + groupQty(g), 0), [state.groups])

  /**
   * Spec rows for a group: one per cell with quantity (each at its own
   * variant), plus a zero-qty placeholder on the first row so an empty group
   * still shows its decoration prices. `garmentTierQty` is the job-wide
   * quantity the garment ladder tiers on.
   */
  const specRows = useCallback(
    (g: JobGroup, garmentTierQty: number, override?: { rowId: string; size: string; quantity: number }): JobRowSpec[] => {
      const detail = g.product ? details[g.product.id] : undefined
      const axes = detail ? variantAxes(detail) : null
      const out: JobRowSpec[] = []
      for (const row of g.rows) {
        const sizes = g.supplied ? [ANY_SIZE] : [...(axes ? axes.sizesFor(row.colour) : []), ANY_SIZE]
        for (const size of sizes) {
          const qty = override && override.rowId === row.id && override.size === size ? override.quantity : cellQty(row.cells[size])
          if (qty <= 0 && out.length > 0) continue
          if (qty <= 0 && !(row === g.rows[0] && size === sizes[0])) continue
          let garment: ResolvedGarment | null = null
          if (!g.supplied && detail && axes) {
            const variant = axes.variantFor(row.colour, size)
            if (variant) garment = resolveGarment(detail, variant, rowLabel(g, row, size), Math.max(1, garmentTierQty), tier)
          }
          out.push({ id: `${row.id}:${size || "any"}`, label: rowLabel(g, row, size), quantity: qty, garment, darkGarment: row.dark })
        }
      }
      // Drop the placeholder once real quantities exist.
      return out.some((r) => r.quantity > 0) ? out.filter((r) => r.quantity > 0) : out
    },
    [details, tier]
  )
  const buildJob = useCallback(
    (override?: { groupId: string; rowId: string; size: string; quantity: number; garmentTierQty: number }): JobSpec => ({
      designs: state.designs.map((d) => ({ id: d.id, label: d.label, repeat: d.repeat, textOnly: d.textOnly })),
      groups: state.groups.map((g): JobGroupSpec => ({
        id: g.id,
        title: g.supplied ? "Customer-supplied garments" : g.product?.title ?? "Garment",
        rows: override?.groupId === g.id ? specRows(g, override.garmentTierQty, override) : specRows(g, override?.garmentTierQty ?? jobQuantity),
        positions: g.positions.map((p) => toPositionSpec(p, g.supplied)),
        supplied: g.supplied,
        heavyGarment: g.supplied ? g.heavy === true : undefined,
        unitSellOverrideMajor: g.unitOverride?.trim() ? Number(g.unitOverride) : null,
      })),
      uvdtf: Number(state.uvMetres) > 0 ? { metres: Number(state.uvMetres), reorder: state.uvReorder } : undefined,
      extras: (state.extras ?? []).map((x) => ({ id: x.id, label: x.label, quantity: Number(x.qty) || 0, unitSellMajor: Number(x.unitSell) || 0, unitCostExMajor: x.unitCost.trim() ? Number(x.unitCost) || 0 : null })),
      waivedKeys: state.waivedKeys ?? [],
      roundUnitTo: state.roundUnitTo ? Number(state.roundUnitTo) : null,
      discount: state.discountValue && Number(state.discountValue) > 0 ? { kind: state.discountKind ?? "percent", value: Number(state.discountValue) } : null,
      rush: state.rush || null,
    }),
    [state, specRows, jobQuantity]
  )
  const toggleWaived = (key: string) => {
    const cur = new Set(state.waivedKeys ?? [])
    if (cur.has(key)) cur.delete(key)
    else cur.add(key)
    patch({ waivedKeys: Array.from(cur) })
  }
  const addExtra = (preset?: { label: string; unitSell: string; unitCost: string }) =>
    patch({ extras: [...(state.extras ?? []), { id: genId("x"), label: preset?.label ?? "", qty: "1", unitSell: preset?.unitSell ?? "", unitCost: preset?.unitCost ?? "" }] })
  const patchExtra = (id: string, p: Partial<JobExtra>) => patch({ extras: (state.extras ?? []).map((x) => (x.id === id ? { ...x, ...p } : x)) })
  const removeExtra = (id: string) => patch({ extras: (state.extras ?? []).filter((x) => x.id !== id) })

  // Postage suggestion: the same Shippit / AusPost price the website charges,
  // for this job's garments to the quote's delivery address. Staff decide
  // whether to apply it; nothing goes on the quote until they do.
  type FreightEstimate = { amount: number; cost_ex: number | null; rate_source: string; fallback_reason: string | null; units: number; grams: number; parcels: number; to: string | null }
  const [freight, setFreight] = useState<FreightEstimate | null>(null)
  const [freightBusy, setFreightBusy] = useState(false)
  const estimateFreight = async () => {
    if (!targetQuote?.id) return
    setFreightBusy(true)
    try {
      const items = state.groups.map((g) => ({
        product_id: (g.product ?? g.mockupProduct)?.id ?? null,
        quantity: g.rows.reduce((n, r) => n + Object.values(r.cells).reduce((m, v) => m + (Number(v) || 0), 0), 0),
      }))
      setFreight(await adminPost<FreightEstimate>(`/admin/quotes/${targetQuote.id}/freight-estimate`, { items }))
    } catch (err: any) {
      toast.error(err?.message ?? "Couldn't get a postage price")
    } finally {
      setFreightBusy(false)
    }
  }
  const applyFreight = (f: FreightEstimate) => {
    const fields = { qty: "1", unitSell: f.amount.toFixed(2), unitCost: f.cost_ex != null ? f.cost_ex.toFixed(2) : "" }
    const existing = (state.extras ?? []).find((x) => /^freight to customer/i.test(x.label))
    if (existing) patchExtra(existing.id, fields)
    else patch({ extras: [...(state.extras ?? []), { id: genId("x"), label: "Freight to customer", ...fields }] })
    setFreight(null)
  }
  const priced = useMemo(() => priceGroupedJob(buildJob()), [buildJob])

  // Band table: "this group at each band" = its first row's first cell at the
  // band quantity (other cells cleared), everything else as entered.
  const bands = useMemo(
    () =>
      Object.fromEntries(
        state.groups.map((g) => {
          const row = g.rows[0]
          if (!row) return [g.id, SCP_BLANK_ALIGNED_QUANTITY_TIERS.map(() => 0)]
          const detail = g.product ? details[g.product.id] : undefined
          const size = g.supplied ? ANY_SIZE : Object.keys(row.cells).find((k) => cellQty(row.cells[k]) > 0) ?? (detail ? variantAxes(detail).sizesFor(row.colour)[0] ?? ANY_SIZE : ANY_SIZE)
          const others = jobQuantity - groupQty(g)
          return [
            g.id,
            SCP_BLANK_ALIGNED_QUANTITY_TIERS.map((t) => {
              const job = buildJob({ groupId: g.id, rowId: row.id, size, quantity: t.minQuantity, garmentTierQty: others + t.minQuantity })
              // Only the overridden cell counts for this group.
              job.groups = job.groups.map((x) => (x.id === g.id ? { ...x, rows: x.rows.filter((r) => r.id === `${row.id}:${size || "any"}`) } : x))
              return priceGroupedJob(job).groups.find((x) => x.groupId === g.id)?.unitSellMajor ?? 0
            }),
          ]
        })
      ) as Record<string, number[]>,
    [state.groups, details, jobQuantity, buildJob]
  )

  const jobSummary = useMemo(() => {
    const parts = state.groups
      .filter((g) => groupQty(g) > 0)
      .map((g) => {
        const name = g.name?.trim() || (g.supplied ? "supplied garments" : g.product?.title ?? "garment")
        const methods = Array.from(new Set(g.positions.map((p) => p.method))).join("+")
        return `${groupQty(g)} × ${name}${methods ? ` (${methods})` : ""}`
      })
    if (Number(state.uvMetres) > 0) parts.push(`${Number(state.uvMetres)} m UV DTF`)
    return parts.join(", ")
  }, [state])

  // --- send to quote ---
  // A job discount is applied PRO RATA to every line's unit price (a negative
  // "discount" line can't be carted), and noted in each description.
  const discountFactor = priced.totals.subtotalIncMajor > 0 ? priced.totals.sellIncMajor / priced.totals.subtotalIncMajor : 1
  const discountNote =
    priced.totals.discountMajor > 0
      ? ` (incl. ${state.discountKind === "percent" ? `${Number(state.discountValue)}%` : money(priced.totals.discountMajor)} job discount)`
      : ""
  const discounted = (unit: number) => Math.round(unit * discountFactor * 100) / 100
  /** Lines with no catalogue product ride on the $0 service product so they convert to orders. */
  const onServiceLine = (): Pick<QuoteLine, "product_id" | "variant_id" | "product_handle" | "thumbnail"> => ({
    product_id: serviceLine?.product_id ?? null,
    variant_id: serviceLine?.variant_id ?? null,
    product_handle: serviceLine?.handle ?? null,
    thumbnail: null,
  })

  /**
   * `existing` = the quote's current `jp_` lines by id. A Studio design attached
   * to a group (design-items route, attach mode) lives on those lines — carry
   * it across a re-save (`customizerDesign: true` → the update route restores
   * the stored design) so re-pricing never drops the artwork.
   */
  const buildLines = (existing: Map<string, ExistingLine> = new Map(), st: JobState = state): QuoteLine[] => {
    const lines: QuoteLine[] = []
    for (const gp of priced.groups) {
      const g = st.groups.find((x) => x.id === gp.groupId)!
      const detail = g.product ? details[g.product.id] : undefined
      const axes = detail ? variantAxes(detail) : null
      for (const rp of gp.rows) {
        if (rp.quantity <= 0) continue
        const [rowId, sizeKey] = rp.rowId.split(":")
        const row = g.rows.find((r) => r.id === rowId)
        const size = sizeKey === "any" ? ANY_SIZE : sizeKey
        const variant = row ? pricerLineVariant({ supplied: g.supplied, colour: row.colour, size, variantFor: axes?.variantFor ?? null }) : null
        const description = (g.positions.map((p) => positionSummary(p, st.designs, row?.dark ?? false)).join(" · ") || "") + discountNote
        // The line's "mockup": the first artwork on this garment's positions, else the product photo.
        const artwork = g.positions.map((p) => st.designs.find((d) => d.id === p.designId)?.imageUrl).find(Boolean) ?? null
        const id = `jp_r_${rp.rowId}`
        const groupId = pricerLineGroupId(g.id, g.supplied ? null : row)
        const prev = pricerDesignSource(existing, id, groupId)
        const hasDesign = Boolean(prev)
        lines.push({
          id,
          title: pricerLineTitle({ groupName: g.name, supplied: g.supplied, productTitle: g.product?.title ?? "Garment", rowLabel: rp.label, colour: row?.colour ?? null, size }),
          description: description.trim() || null,
          quantity: rp.quantity,
          unit_price: discounted(rp.unitSellMajor),
          group_id: groupId,
          ...(prev ? { customizerDesign: true as const, ...(prev.id !== id ? { design_from: prev.id } : {}), print_size_id: prev.print_size_id ?? null } : {}),
          ...(g.supplied
            ? { ...onServiceLine(), thumbnail: (hasDesign ? prev?.thumbnail : null) ?? artwork }
            : { product_id: g.product?.id ?? null, variant_id: variant?.id ?? null, product_handle: g.product?.handle ?? null, ...(size === ANY_SIZE ? { colour: row?.colour ?? null } : {}), thumbnail: (hasDesign ? prev?.thumbnail : null) ?? artwork ?? g.product?.thumbnail ?? null }),
        })
      }
    }
    for (const c of priced.extras) {
      // Waived setups don't go on the quote — nothing to charge.
      if ((st.waivedKeys ?? []).includes(c.key)) continue
      const svc = (c.setupProduct ? setups[c.setupProduct] : null) ?? serviceLine
      lines.push({
        id: `jp_x_${c.key}`,
        title: c.label,
        description: ((c.notes?.[0] ?? "") + discountNote).trim() || null,
        quantity: c.quantity,
        unit_price: discounted(c.unitSellMajor),
        product_id: svc?.product_id ?? null,
        variant_id: svc?.variant_id ?? null,
        product_handle: svc?.handle ?? null,
        thumbnail: null,
      })
    }
    return lines
  }

  /** What the quote page's "Job breakdown" card renders — prices frozen at send time. */
  const buildSnapshot = () => ({
    summary: jobSummary,
    tier: tier ? tier.name : "Public quantity ladder",
    garmentQuantity: priced.garmentQuantity,
    designs: state.designs.map((d) => ({ label: pricerDesignLabel(d), repeat: d.repeat, imageUrl: d.imageUrl ?? null })),
    groups: priced.groups.map((gp) => {
      const g = state.groups.find((x) => x.id === gp.groupId)!
      return {
        groupId: gp.groupId, // the job window reads per-group margin by this
        title: pricerGroupTitle({ groupName: g.name, supplied: g.supplied, productTitle: g.product?.title }),
        thumbnail: g.mockupUrl ?? (g.supplied ? null : g.product?.thumbnail ?? null),
        quantity: gp.quantity,
        unitSellMin: gp.unitSellMin,
        unitSellMax: gp.unitSellMax,
        sellTotalMajor: gp.sellTotalMajor,
        marginPct: gp.marginPct,
        override: Boolean(g.unitOverride?.trim()),
        positions: g.positions.map((p) => positionSummary(p, state.designs, false).replace(" + underbase", "")),
        rows: gp.rows.filter((r) => r.quantity > 0).map((r) => ({ label: r.label, quantity: r.quantity, unitSellMajor: r.unitSellMajor, sellTotalMajor: r.sellTotalMajor })),
      }
    }),
    extras: priced.extras.map((c) => ({ label: c.label, quantity: c.quantity, unitSellMajor: c.unitSellMajor, sellTotalMajor: c.sellTotalMajor, waived: (state.waivedKeys ?? []).includes(c.key) })),
    totals: priced.totals,
  })

  /**
   * Save the job onto the quote (or create one). `navigate=false` keeps the
   * page (Studio / email handoff) — a new quote then becomes the page's target.
   * `st` = state to save when the caller just changed it (setState is async).
   * Returns the quote, or null on failure.
   */
  type SavedQuote = { id: string; public_id: string }
  const saveJob = async ({ navigate = true, st = state }: { navigate?: boolean; st?: JobState } = {}): Promise<SavedQuote | null> => {
    if (targetQuote && !buildLines(undefined, st).length) {
      toast.error("Nothing to send — add a garment with a quantity first.")
      return null
    }
    setSending(true)
    try {
      if (targetQuote) {
        // The update route REPLACES metadata and line_items wholesale: merge
        // metadata, and swap only the pricer's own lines (ids `jp_…`) —
        // carrying any Studio design they already hold.
        const { quote } = await adminGet<{ quote: { line_items?: { items?: ExistingLine[] }; metadata?: Record<string, unknown> | null; updated_at?: string } }>(`/admin/quotes/${targetQuote.id}`)
        const items = quote.line_items?.items ?? []
        const existing = new Map(items.filter((li) => li.id && String(li.id).startsWith("jp_")).map((li) => [String(li.id), li]))
        const { lines, manual, absorbed, unmatched } = absorbStudioLines(
          items.filter((li) => !String(li.id ?? "").startsWith("jp_")),
          buildLines(existing, st)
        )
        if (absorbed) toast.info(`Took over ${absorbed} customer design line(s) — their artwork now rides on the priced lines.`)
        if (unmatched) toast.warning(`${unmatched} customer design line(s) are for a garment this job doesn't price — kept on the quote, check them.`)
        const jobPricer = { version: 2, saved_at: new Date().toISOString(), summary: jobSummary, totals: priced.totals, snapshot: buildSnapshot(), state: st }
        await adminPost(`/admin/quotes/${targetQuote.id}`, {
          line_items: [...manual, ...lines],
          metadata: { ...(quote.metadata ?? {}), job_pricer: jobPricer },
          total_estimate: priced.totals.sellIncMajor,
          // Refused (409) if someone else saved the quote since this read.
          expected_updated_at: quote.updated_at ?? undefined,
        })
        clearDraft()
        if (navigate) {
          toast.success(`${lines.length} line(s) written to ${targetQuote.public_id}`)
          if (onDone) onDone(targetQuote.id)
          else go(`/app/jobs/${targetQuote.id}`)
        }
        return targetQuote
      }
      const lines = buildLines(undefined, st)
      if (!lines.length) {
        toast.error("Nothing to send — add a garment with a quantity first.")
        return null
      }
      const jobPricer = { version: 2, saved_at: new Date().toISOString(), summary: jobSummary, totals: priced.totals, snapshot: buildSnapshot(), state: st }
      if (!newEmail.trim()) {
        toast.error("Enter the customer's email to create the quote.")
        return null
      }
      const json = await adminPost<{ quote?: { id?: string; public_id?: string }; id?: string }>("/admin/quotes", {
        email: newEmail.trim(),
        customer_id: newCustomer && newCustomer.email?.toLowerCase() === newEmail.trim().toLowerCase() ?newCustomer.id : undefined,
        contact_name: newCustomer ? `${newCustomer.first_name ?? ""} ${newCustomer.last_name ?? ""}`.trim() || undefined : undefined,
        subject: jobSummary || undefined,
        total_estimate: priced.totals.sellIncMajor,
        line_items: lines,
        metadata: { job_pricer: jobPricer },
      })
      clearDraft()
      const id = json?.quote?.id ?? json?.id
      toast.success("Quote created")
      if (navigate || !id) {
        go(id ? `/app/jobs/${id}` : "/app/jobs")
        return null
      }
      // Stay on the pricer, now targeting the new quote (reload keeps it).
      const created = { id, public_id: json?.quote?.public_id ?? id, email: newEmail.trim(), customer_id: newCustomer && newCustomer.email?.toLowerCase() === newEmail.trim().toLowerCase() ? newCustomer.id : null }
      setTargetQuote(created)
      // Outside the router on purpose: a router navigation would remount the
      // pricer (it is keyed by ?quote=) and drop the work just saved.
      window.history.replaceState(window.history.state, "", `${window.location.pathname}?quote=${id}`)
      return created
    } catch (err: any) {
      toast.error(err?.message ?? "Couldn't send to quote")
      return null
    } finally {
      setSending(false)
    }
  }
  const sendToQuote = () => void saveJob()
  /** Save, then send the quote email (same endpoint as the quote page's "Email customer…" with the price + accept link). */
  const saveAndEmail = async () => {
    const quote = await saveJob({ navigate: false })
    if (!quote) return
    setSending(true)
    try {
      const json = await adminPost<{ sent_to?: string; has_mockups?: boolean }>(`/admin/quotes/${quote.id}/design-approval-link`, { include_quote: true })
      toast.success(`Quote emailed to ${json.sent_to ?? "the customer"}${json.has_mockups ? "" : " (no mockup attached yet)"}`)
      if (onDone) onDone(quote.id)
      else go(`/app/jobs/${quote.id}`)
    } catch (err: any) {
      toast.error(err?.message ?? "Saved, but the email failed — send it from the quote")
    } finally {
      setSending(false)
    }
  }

  // --- Studio handoff: open the customiser pre-seeded from a group, poll for the mockup ---
  // The job is saved first so the group's `jp_` lines exist on the quote; the
  // design-items route then ATTACHES the Studio design to them (no re-pricing).
  const [studioGroup, setStudioGroup] = useState<string | null>(null)
  const studioPopup = useRef<Window | null>(null)
  const studioPoll = useRef<number | null>(null)
  const stopStudioPoll = () => {
    if (studioPoll.current != null) window.clearInterval(studioPoll.current)
    studioPoll.current = null
    studioPopup.current = null
    setStudioGroup(null)
  }
  useEffect(() => stopStudioPoll, [])
  /**
   * `row` = design that colour on its own: the row is flagged `ownDesign`
   * (its lines get their own group_id) and the Studio seeds from it. Without
   * a row, the group design covers every colour row that isn't on its own.
   */
  const openStudio = async (g: JobGroup, row?: GroupRow) => {
    const product = studioProductOf(g)
    const detail = product ? details[product.id] : undefined
    if (!product || !detail) return
    const ownRow = row ? { ...row, ownDesign: true } : null
    const st: JobState = ownRow && !row!.ownDesign
      ? { ...state, groups: state.groups.map((x) => (x.id === g.id ? { ...x, rows: x.rows.map((r) => (r.id === ownRow.id ? ownRow : r)) } : x)) }
      : state
    if (st !== state) setState(st)
    // Creates the quote first on a fresh pricer — the design attaches to its lines.
    const quote = await saveJob({ navigate: false, st })
    if (!quote) return
    const studioId = pricerLineGroupId(g.id, ownRow)
    try {
      // Supplied rows carry a free label ("Black oversized"), not a colour —
      // pre-pick the stand-in's colour named in it so the mockup starts close.
      const seedGroup = g.supplied
        ? {
            ...g,
            rows: g.rows.slice(0, 1).map((r) => ({
              ...r,
              colour: variantAxes(detail).colours.find((c) => r.label.toLowerCase().includes(c.toLowerCase())) ?? null,
            })),
          }
        : { ...g, rows: ownRow ? [ownRow] : g.rows.filter((r) => !r.ownDesign) }
      const params = new URLSearchParams({ group: studioId, handle: product.handle ?? "", seed: buildStudioSeed(seedGroup, detail) })
      const { url } = await adminGet<{ url?: string }>(`/admin/quotes/${quote.id}/design-link?${params}`)
      if (!url) throw new Error("No Studio URL returned")
      const popup = window.open(url, "quote-customizer", "width=1280,height=900,noopener=false")
      if (!popup) {
        toast.error("Popup blocked — allow popups for this site")
        return
      }
      stopStudioPoll()
      studioPopup.current = popup
      setStudioGroup(studioId)
      let lastUrl = (ownRow ? ownRow.mockupUrl : g.mockupUrl) ?? null
      studioPoll.current = window.setInterval(async () => {
        try {
          const { quote: q } = await adminGet<{ quote: { line_items?: { items?: ExistingLine[] } } }>(`/admin/quotes/${quote.id}`)
          const url = (q.line_items?.items ?? []).find((li) => li.group_id === studioId && li.mockup_urls?.length)?.mockup_urls?.[0]?.url ?? null
          if (url && url !== lastUrl) {
            lastUrl = url
            setState((s) => ({
              ...s,
              groups: s.groups.map((x) =>
                x.id !== g.id ? x : ownRow ? { ...x, rows: x.rows.map((r) => (r.id === ownRow.id ? { ...r, mockupUrl: url } : r)) } : { ...x, mockupUrl: url }
              ),
            }))
            toast.success(ownRow ? "Studio design attached to the colour" : "Studio design attached to the group")
          }
        } catch {
          /* keep polling */
        }
        if (studioPopup.current?.closed) stopStudioPoll()
      }, 2000)
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to open the Studio")
    }
  }

  // --- "Load last job": the customer's most recent other quote priced here ---
  const [lastJob, setLastJob] = useState<{ id: string; public_id: string; saved_at: string; state: JobState } | null>(null)
  useEffect(() => {
    if (!targetQuote?.email) return
    void (async () => {
      try {
        const { quotes } = await adminGet<{ quotes: Array<{ id: string; public_id: string; created_at: string; metadata?: Record<string, any> | null }> }>(`/admin/quotes?q=${encodeURIComponent(targetQuote.email)}&limit=25`)
        const prev = (quotes ?? [])
          .filter((q) => q.id !== targetQuote.id && q.metadata?.job_pricer?.state)
          .sort((a, b) => String(b.metadata!.job_pricer.saved_at ?? b.created_at).localeCompare(String(a.metadata!.job_pricer.saved_at ?? a.created_at)))[0]
        const st = prev ? migrateState(prev.metadata!.job_pricer.state) : null
        if (prev && st) setLastJob({ id: prev.id, public_id: prev.public_id, saved_at: prev.metadata!.job_pricer.saved_at ?? prev.created_at, state: st })
      } catch {
        /* optional */
      }
    })()
  }, [targetQuote])
  const loadLastJob = async () => {
    if (!lastJob) return
    const recent = Date.now() - new Date(lastJob.saved_at).getTime() < 183 * 86400e3
    // Designs within 6 months take the repeat rate; Studio mockups belong to the old quote's lines.
    const st: JobState = { ...lastJob.state, designs: lastJob.state.designs.map((d) => ({ ...d, repeat: recent })), groups: lastJob.state.groups.map((g) => ({ ...g, mockupUrl: null, rows: g.rows.map((r) => ({ ...r, mockupUrl: null })) })) }
    setState(st)
    await Promise.all(productsOf(st.groups).map(ensureDetail))
    toast.success(`Loaded ${lastJob.public_id}${recent ? " — designs marked repeat" : ""}`)
  }

  // --- size grid keyboard flow: arrows move between cells, Enter moves down ---
  const gridKey = (e: React.KeyboardEvent<HTMLInputElement>, gridId: string, r: number, c: number, cols: number, rows: number) => {
    const d: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [e.shiftKey ? -1 : 1, 0] }
    const step = d[e.key]
    if (!step) return
    const el = e.currentTarget
    if ((e.key === "ArrowLeft" && (el.selectionStart ?? 0) > 0) || (e.key === "ArrowRight" && (el.selectionStart ?? 0) < el.value.length)) return
    e.preventDefault()
    let [nr, nc] = [r + step[0], c + step[1]]
    while (nr >= 0 && nr < rows && nc >= 0 && nc <= cols) {
      const next = document.querySelector<HTMLInputElement>(`input[data-grid="${gridId}"][data-r="${nr}"][data-c="${nc}"]`)
      if (next) {
        next.focus()
        next.select()
        return
      }
      nr += step[0]
      nc += step[1]
    }
  }

  const resetJob = () => {
    clearDraft()
    setState(emptyState())
    setDraftRestored(false)
  }

  // ---------------------------------------------------------------------------
  return (
    <Container className="flex flex-col gap-y-5 p-0 divide-y-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-6">
        <div>
          <Heading level="h1">Job pricer</Heading>
          <Text size="small" className="text-ui-fg-muted">
            {customerView ? "Live prices from our rate cards — the same prices as the website." : "Live sell / cost / margin from the rate cards and the cost model — same numbers as checkout."}
            {targetQuote ? ` Lines go to quote ${targetQuote.public_id} (${targetQuote.email}).` : ""}
          </Text>
          {draftRestored ? (
            <Text size="xsmall" className="text-ui-fg-muted">
              Restored your unsent draft. <button type="button" className="underline" onClick={resetJob}>Start fresh</button>
            </Text>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <CustomerViewToggle />
          {lastJob ? (
            <Button size="small" variant="secondary" onClick={() => void loadLastJob()} title={`Load the job priced on ${lastJob.public_id} (${new Date(lastJob.saved_at).toLocaleDateString("en-AU")}) as the starting point`}>
              Load last job ({lastJob.public_id})
            </Button>
          ) : null}
          <Label size="xsmall" className="whitespace-nowrap">Garment pricing</Label>
          <Select value={state.tierSlug} onValueChange={(v) => patch({ tierSlug: v })}>
            <Select.Trigger className="w-64"><Select.Value /></Select.Trigger>
            <Select.Content>
              <Select.Item value="standard">Public quantity ladder</Select.Item>
              {TIERS.map((t) => (
                <Select.Item key={t.slug} value={t.slug}>{t.name}{customerView ? "" : ` (×${t.multiplier.toFixed(2)})`}</Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
      </div>

      {/* ---------------- Designs + UV strip ---------------- */}
      <div className="px-6 grid grid-cols-1 lg:grid-cols-[3fr_2fr] gap-4">
        <div className="rounded-md border border-ui-border-base p-3">
          <div className="flex items-center justify-between mb-2">
            <Text weight="plus" size="small">Designs <span className="text-ui-fg-muted font-normal">— one letter per artwork; setups are charged once per design. Drop the artwork on its letter (or click it) — it becomes the quote's mockup.</span></Text>
            <div {...dropHandlers("__new")}>
              <Button size="small" variant={dragOver === "__new" ? "primary" : "secondary"} isLoading={uploadingDesign === "__new"} onClick={() => addDesign()}><Plus /> Design</Button>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const target = filePickTarget.current
              filePickTarget.current = null
              const file = e.target.files?.[0]
              e.target.value = ""
              if (target) void attachArtwork(target, file)
            }}
          />
          <div className="flex flex-wrap gap-2">
            {state.designs.map((d) => {
              const uses = state.groups.reduce((n, g) => n + g.positions.filter((p) => p.designId === d.id).length, 0)
              const over = dragOver === d.id
              return (
                <div key={d.id} {...dropHandlers(d.id)} className={`flex items-center gap-2 rounded-md border px-2 py-1 text-xs ${over ? "border-ui-fg-interactive bg-ui-bg-highlight" : "border-ui-border-base"}`}>
                  <button type="button" title={d.imageUrl ? "Replace artwork" : "Add artwork (click or drop a file)"} onClick={() => pickArtwork(d.id)} className="flex items-center gap-1.5">
                    {d.imageUrl ? (
                      <img src={d.imageUrl} alt="" className="w-8 h-8 rounded-sm object-contain bg-ui-bg-base border border-ui-border-base" />
                    ) : (
                      <span className="w-8 h-8 rounded-sm border border-dashed border-ui-border-strong flex items-center justify-center text-ui-fg-muted">{uploadingDesign === d.id ? "…" : "+"}</span>
                    )}
                    <Badge size="2xsmall" color="blue">{d.label}</Badge>
                  </button>
                  <Input size="small" className="w-36" placeholder="name (optional)" title="Customer-facing name shown with the letter on the quote, e.g. Bull (back)" value={d.name ?? ""} onChange={(e) => patchDesign(d.id, { name: e.target.value })} />
                  <span className="text-ui-fg-muted">{uses} position{uses === 1 ? "" : "s"}</span>
                  <label className="flex items-center gap-1"><Checkbox checked={d.repeat} onCheckedChange={(v) => patchDesign(d.id, { repeat: v === true })} /> repeat (≤6 mo: screens $39, transfer $35, no digitizing)</label>
                  <label className="flex items-center gap-1" title="Lettering only, e.g. names: digitizing $30 instead of $60"><Checkbox checked={d.textOnly === true} onCheckedChange={(v) => patchDesign(d.id, { textOnly: v === true })} /> text only (digitizing $30)</label>
                  {d.imageUrl ? <button type="button" className="text-ui-fg-muted hover:text-ui-fg-base" onClick={() => patchDesign(d.id, { imageUrl: null })} title="Remove artwork">clear art</button> : null}
                  {state.designs.length > 1 ? <button type="button" className="text-ui-fg-muted hover:text-ui-fg-base" onClick={() => removeDesign(d.id)} aria-label={`Remove design ${d.label}`}><XMark /></button> : null}
                </div>
              )
            })}
          </div>
        </div>
        <div className="rounded-md border border-ui-border-base p-3 flex flex-col gap-y-2">
          <Text weight="plus" size="small">UV DTF gang sheets <span className="text-ui-fg-muted font-normal">(580 mm wide, whole metres — job-level)</span></Text>
          <div className="flex flex-wrap items-center gap-3">
            <Input size="small" type="number" min={0} className="w-24" value={state.uvMetres} onChange={(e) => patch({ uvMetres: e.target.value })} placeholder="0" />
            <Text size="xsmall">lineal metres</Text>
            {Number(state.uvMetres) > 0 ? <label className="flex items-center gap-1 text-xs"><Checkbox checked={state.uvReorder} onCheckedChange={(v) => patch({ uvReorder: v === true })} /> Reorder ($25 setup waived)</label> : null}
          </div>
        </div>
      </div>

      {/* ---------------- Groups ---------------- */}
      <div className="px-6 flex flex-col gap-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Heading level="h2" className="text-base">Garment groups <span className="text-ui-fg-muted font-normal text-sm">— one per garment type; each has its own size run and decoration</span></Heading>
          <div className="flex items-center gap-2">
            <Button size="small" variant="secondary" onClick={() => addGroup(false)}><Plus /> Garment</Button>
            <Button size="small" variant="secondary" onClick={() => addGroup(true)}><Plus /> Customer-supplied</Button>
          </div>
        </div>
        {state.groups.length === 0 ? (
          <Text size="xsmall" className="text-ui-fg-muted">Add a garment (or a customer-supplied group), type the size run, then add its print / embroidery positions.</Text>
        ) : null}
        {state.groups.map((g, gi) => {
          const gp = priced.groups.find((x) => x.groupId === g.id)
          const detail = g.product ? details[g.product.id] : undefined
          const axes = detail ? variantAxes(detail) : null
          const firstRow = gp?.rows[0]
          const resolved = firstRow?.components.find((c) => c.key === "garment")
          const flags = detail ? { supacolour: parseDecorationPricingClass((detail.metadata ?? {}).decoration_pricing_class) === "supacolour", heavy: (detail.metadata ?? {}).screen_heavy === true } : null
          const costEst = firstRow?.components.find((c) => c.key === "garment")?.notes?.[0]?.startsWith("Cost estimated")
          const channels = g.supplied ? SUPPLIED_CHANNELS : OUR_CHANNELS
          const sizeCols = g.supplied ? [] : axes?.allSizes ?? []
          const qty = groupQty(g)
          return (
            <div key={g.id} className="rounded-md border border-ui-border-base">
              {/* header */}
              <div className="flex flex-wrap items-center gap-3 px-3 py-2 bg-ui-bg-subtle">
                <Text size="xsmall" className="text-ui-fg-muted w-6">#{gi + 1}</Text>
                {g.supplied ? (
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge size="2xsmall" color="grey">Customer-supplied garments</Badge>
                    {g.positions.some((p) => p.method === "screen") ? (
                      <label className="flex items-center gap-1 text-xs whitespace-nowrap" title="Polyester, fleece or hoodies: +$1 per screen print"><Checkbox checked={g.heavy === true} onCheckedChange={(v) => patchGroup(g.id, { heavy: v === true })} /> heavy / poly</label>
                    ) : null}
                    {g.mockupProduct ? (
                      <span className="flex items-center gap-1 min-w-0" title="Stand-in garment for the Studio mockup only — not priced, not on the quote">
                        {g.mockupProduct.thumbnail ? <img src={g.mockupProduct.thumbnail} alt="" className="w-6 h-6 rounded-sm object-cover bg-ui-bg-base" /> : null}
                        <span className="text-xs text-ui-fg-muted truncate max-w-[14rem]">Mockup on: {g.mockupProduct.title}</span>
                        <Button size="small" variant="transparent" onClick={() => patchGroup(g.id, { mockupProduct: null })} aria-label="Remove mockup garment"><XMark /></Button>
                      </span>
                    ) : (
                      <span title="Optional: pick a look-alike garment to design the mockup on in the Studio. Pricing stays customer-supplied.">
                        <GarmentSearch onPick={(p) => void ensureDetail(p).then((d) => d && patchGroup(g.id, { mockupProduct: p }))} />
                      </span>
                    )}
                  </div>
                ) : g.product ? (
                  <div className="flex items-center gap-2 min-w-0">
                    {g.product.thumbnail ? <img src={g.product.thumbnail} alt="" className="w-8 h-8 rounded-sm object-cover bg-ui-bg-base" /> : null}
                    <span className="font-medium truncate max-w-[20rem]">{g.product.title}</span>
                    {flags?.supacolour ? <Badge size="2xsmall" color="purple">Supacolour</Badge> : null}
                    {flags?.heavy ? <Badge size="2xsmall" color="orange">Heavy</Badge> : null}
                    {costEst && !customerView ? <Badge size="2xsmall" color="grey" title="No supplier cost stamped — estimated from the 100+ ladder">cost est.</Badge> : null}
                    {!detail ? <Badge size="2xsmall" color="grey">loading…</Badge> : null}
                    <Button size="small" variant="transparent" onClick={() => patchGroup(g.id, { product: null, rows: [] })} aria-label="Change garment"><XMark /></Button>
                  </div>
                ) : (
                  <GarmentSearch onPick={(p) => void pickProduct(g.id, p)} />
                )}
                <Input size="small" className="w-40" placeholder="group name (optional)" title="Customer-facing name, e.g. Bull shirt — prefixes this group's quote lines so two groups of one garment read differently" value={g.name ?? ""} onChange={(e) => patchGroup(g.id, { name: e.target.value })} />
                <div className="ml-auto flex items-center gap-3 text-xs whitespace-nowrap">
                  <span className="text-ui-fg-muted">{qty} pcs</span>
                  <span className="text-ui-fg-muted">garment {money(resolved?.unitSellMajor ?? 0)} + deco {money(gp?.decorationUnitMajor ?? 0)} =</span>
                  <span className="font-medium text-sm">
                    {gp && gp.unitSellMin !== gp.unitSellMax ? `${money(gp.unitSellMin)}–${money(gp.unitSellMax)}` : money(gp?.unitSellMajor ?? 0)}/unit
                  </span>
                  <span className="flex items-center gap-1" title={`Negotiated all-in unit price for this group — replaces the computed unit${customerView ? "" : "; margin recomputes"}`}>
                    <Input size="small" type="number" min={0} step="0.01" className="w-24" placeholder="override" value={g.unitOverride ?? ""} onChange={(e) => patchGroup(g.id, { unitOverride: e.target.value })} />
                    {g.unitOverride?.trim() ? <Badge size="2xsmall" color="orange">override</Badge> : null}
                  </span>
                  {customerView ? null : (
                    <>
                      <span className="text-ui-fg-muted">cost {money(firstRow?.unitCostExMajor)}</span>
                      {gp?.marginPct != null ? <Badge size="2xsmall" color={marginTone(gp.marginPct)}>{gp.marginPct}%</Badge> : null}
                    </>
                  )}
                  <span className="font-medium">{money(gp?.sellTotalMajor ?? 0)}</span>
                  {studioProductOf(g) && (g.supplied || g.rows.some((r) => !r.ownDesign)) ? (
                    <span className="flex items-center gap-1">
                      {g.mockupUrl ? <a href={g.mockupUrl} target="_blank" rel="noreferrer" title="Studio mockup attached to this group's lines"><img src={g.mockupUrl} alt="" className="w-8 h-8 rounded-sm object-contain bg-ui-bg-base border border-ui-border-base" /></a> : null}
                      <Button
                        size="small"
                        variant="secondary"
                        isLoading={studioGroup === g.id}
                        disabled={(!targetQuote && !newEmail.trim()) || !details[studioProductOf(g)!.id] || sending}
                        title={
                          targetQuote || newEmail.trim()
                            ? `${targetQuote ? "Open" : "Creates the quote, then opens"} the Studio with this group's colour, sizes and positions pre-selected; the design attaches to ${g.rows.some((r) => r.ownDesign) ? "the colours not designed on their own" : "every colour in the group"} at the pricer's prices`
                            : "Enter the customer's email below first — the quote is created, then the Studio opens"
                        }
                        onClick={() => void openStudio(g)}
                      >
                        <Sparkles /> {g.mockupUrl ? "Edit in Studio" : "Design in Studio"}
                      </Button>
                    </span>
                  ) : null}
                  <Button size="small" variant="transparent" onClick={() => duplicateGroup(g.id)} title="Duplicate group (same decoration + designs)" aria-label="Duplicate group"><SquareTwoStack /></Button>
                  <Button size="small" variant="transparent" onClick={() => removeGroup(g.id)} aria-label="Remove group"><Trash /></Button>
                </div>
              </div>

              {/* size grid */}
              {(g.supplied || detail) && (
                <div className="px-3 pt-2 overflow-x-auto">
                  <table className="text-xs">
                    <thead className="text-ui-fg-muted">
                      <tr>
                        <th className="text-left font-medium pr-2 py-1">{g.supplied ? "Garments" : "Colour"}</th>
                        <th className="font-medium px-1 py-1" title="Dark garment → white underbase on screen prints">dark</th>
                        {sizeCols.map((s) => <th key={s} className="font-medium px-1 py-1 text-center">{s}</th>)}
                        <th className="font-medium px-1 py-1 text-center" title="Quantity with no size yet — a whole-product line, size chosen at order time">Any</th>
                        <th className="font-medium px-1 py-1 text-right">Row</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {g.rows.map((row, ri) => {
                        const rowSizes = g.supplied ? [] : axes?.sizesFor(row.colour) ?? []
                        const onKey = (c: number) => (e: React.KeyboardEvent<HTMLInputElement>) => gridKey(e, g.id, ri, c, sizeCols.length, g.rows.length)
                        return (
                          <tr key={row.id}>
                            <td className="pr-2 py-0.5">
                              {g.supplied ? (
                                <Input size="small" className="w-44" value={row.label} onChange={(e) => patchRow(g.id, row.id, { label: e.target.value })} placeholder="e.g. Black hoodies" />
                              ) : axes && axes.colours.length ? (
                                <Select value={row.colour ?? ""} onValueChange={(v) => patchRow(g.id, row.id, { colour: v, dark: isDarkGarmentColourName(v), cells: {} })}>
                                  <Select.Trigger className="w-44"><Select.Value placeholder="Colour" /></Select.Trigger>
                                  <Select.Content>{axes.colours.map((c) => <Select.Item key={c} value={c}>{c}</Select.Item>)}</Select.Content>
                                </Select>
                              ) : (
                                <span className="text-ui-fg-muted">one colour</span>
                              )}
                            </td>
                            <td className="px-1 text-center"><Checkbox checked={row.dark} onCheckedChange={(v) => patchRow(g.id, row.id, { dark: v === true })} /></td>
                            {sizeCols.map((s, ci) => (
                              <td key={s} className="px-0.5">
                                {rowSizes.includes(s) ? (
                                  <input type="number" min={0} data-grid={g.id} data-r={ri} data-c={ci} onKeyDown={onKey(ci)} className="w-12 h-7 rounded-sm border border-ui-border-base bg-ui-bg-base px-1 text-center text-xs" value={row.cells[s] ?? ""} onChange={(e) => setCell(g.id, row.id, s, e.target.value)} />
                                ) : (
                                  <span className="block w-12 text-center text-ui-fg-muted">—</span>
                                )}
                              </td>
                            ))}
                            <td className="px-0.5">
                              <input type="number" min={0} data-grid={g.id} data-r={ri} data-c={sizeCols.length} onKeyDown={onKey(sizeCols.length)} className="w-14 h-7 rounded-sm border border-ui-border-base bg-ui-bg-base px-1 text-center text-xs" value={row.cells[ANY_SIZE] ?? ""} onChange={(e) => setCell(g.id, row.id, ANY_SIZE, e.target.value)} />
                            </td>
                            <td className="px-1 text-right font-medium">{rowQty(row)}</td>
                            <td className="whitespace-nowrap">
                              {!g.supplied && detail && (g.rows.length > 1 || row.ownDesign) ? (
                                <>
                                  {row.mockupUrl ? <a href={row.mockupUrl} target="_blank" rel="noreferrer" title="This colour's Studio mockup"><img src={row.mockupUrl} alt="" className="inline w-6 h-6 rounded-sm object-contain border border-ui-border-base" /></a> : null}
                                  <Button
                                    size="small"
                                    variant="transparent"
                                    isLoading={studioGroup === pricerLineGroupId(g.id, { id: row.id, ownDesign: true })}
                                    disabled={rowQty(row) === 0 || (!targetQuote && !newEmail.trim()) || sending}
                                    onClick={() => void openStudio(g, row)}
                                    title={row.ownDesign ? "Edit this colour's own design in the Studio" : "Design this colour on its own in the Studio (e.g. different ink on a dark garment) — the group design then covers the other colours"}
                                    aria-label="Design this colour in the Studio"
                                  >
                                    <Sparkles />
                                  </Button>
                                </>
                              ) : null}
                              {g.rows.length > 1 ? <Button size="small" variant="transparent" onClick={() => removeRow(g.id, row.id)} aria-label="Remove row"><XMark /></Button> : null}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                  <Button size="small" variant="transparent" onClick={() => addRow(g.id)}><Plus /> {g.supplied ? "Row" : "Colour"}</Button>
                </div>
              )}

              {/* positions */}
              <div className="px-3 py-2 flex flex-col gap-y-1.5 border-t border-ui-border-base">
                {g.positions.length === 0 ? <Text size="xsmall" className="text-ui-fg-muted">Blank garment — add its decoration below (one line per position; each position has its own technique).</Text> : null}
                {g.positions.map((p, pi) => {
                  const comp = firstRow?.components.find((c) => c.key === `pos-${pi}`)
                  // Side / method / size choices come from the garment's print
                  // profile (same data the customiser enforces); a position
                  // the profile doesn't allow is flagged, not blocked.
                  const allowed = allowedFor(g.supplied ? undefined : detail)
                  const sideOptions = allowed.sides.some((s) => s.key === p.side) ? allowed.sides : [...allowed.sides, { key: p.side, label: sideLabel(p.side) }]
                  const methodOptions = allowed.methods(p.side)
                  const sizeOptions = allowed.sizes(p.side)
                  const offProfile = allowed.constrained && (!methodOptions.includes(p.method) || (p.method === "print" && !sizeOptions.includes(p.sizeId)) || !allowed.sides.some((s) => s.key === p.side))
                  return (
                    <div key={p.id} className="flex flex-wrap items-center gap-2">
                      <Select
                        value={p.side}
                        onValueChange={(v) => {
                          const m = allowed.methods(v)
                          const sz = allowed.sizes(v)
                          patchPosition(g.id, p.id, { side: v, method: m.includes(p.method) ? p.method : m[0], sizeId: sz.includes(p.sizeId) ? p.sizeId : sz[0] ?? p.sizeId })
                        }}
                      >
                        <Select.Trigger className="w-36"><Select.Value /></Select.Trigger>
                        <Select.Content>{sideOptions.map((s) => <Select.Item key={s.key} value={s.key}>{s.label}</Select.Item>)}</Select.Content>
                      </Select>
                      <Select value={p.method} onValueChange={(v) => patchPosition(g.id, p.id, { method: v as UiMethod })}>
                        <Select.Trigger className="w-40"><Select.Value /></Select.Trigger>
                        <Select.Content>{(methodOptions.includes(p.method) ? methodOptions : [...methodOptions, p.method]).map((m) => <Select.Item key={m} value={m}>{METHOD_LABELS[m]}</Select.Item>)}</Select.Content>
                      </Select>
                      {p.method === "print" ? (
                        <>
                          <Select value={p.sizeId} onValueChange={(v) => patchPosition(g.id, p.id, { sizeId: v as ScpPrintSizeId })}>
                            <Select.Trigger className="w-40"><Select.Value /></Select.Trigger>
                            <Select.Content>{SCP_PRINT_SIZE_OPTIONS.filter((o) => sizeOptions.includes(o.id) || o.id === p.sizeId).map((o) => <Select.Item key={o.id} value={o.id}>{o.label} · {o.dimensionsLabel}</Select.Item>)}</Select.Content>
                          </Select>
                          <Select value={g.supplied && p.channel === "auto" ? "byo" : p.channel} onValueChange={(v) => patchPosition(g.id, p.id, { channel: v as "auto" | PrintChannel })}>
                            <Select.Trigger className="w-52"><Select.Value /></Select.Trigger>
                            <Select.Content>{channels.map((c) => <Select.Item key={c} value={c}>{CHANNEL_LABELS[c]}</Select.Item>)}</Select.Content>
                          </Select>
                        </>
                      ) : p.method === "screen" ? (
                        <>
                          <Input size="small" type="number" min={1} max={6} className="w-16" value={p.colours} onChange={(e) => patchPosition(g.id, p.id, { colours: e.target.value })} />
                          <Text size="xsmall">colours <span className="text-ui-fg-muted">(+ underbase on dark rows)</span></Text>
                        </>
                      ) : (
                        <>
                          <Input size="small" type="number" min={1} step={500} className="w-24" value={p.stitches} onChange={(e) => patchPosition(g.id, p.id, { stitches: e.target.value })} />
                          <Text size="xsmall">stitches</Text>
                          {g.supplied ? <label className="flex items-center gap-1 text-xs"><Checkbox checked={p.promo} onCheckedChange={(v) => patchPosition(g.id, p.id, { promo: v === true })} /> trade card</label> : null}
                        </>
                      )}
                      <Select
                        value={p.designId}
                        onValueChange={(v) => {
                          if (v === "__new") {
                            const d = addDesign()
                            patchPosition(g.id, p.id, { designId: d.id })
                          } else patchPosition(g.id, p.id, { designId: v })
                        }}
                      >
                        <Select.Trigger className="w-32"><Select.Value /></Select.Trigger>
                        <Select.Content>
                          {state.designs.map((d) => <Select.Item key={d.id} value={d.id}>design {d.label}</Select.Item>)}
                          <Select.Item value="__new">+ new design</Select.Item>
                        </Select.Content>
                      </Select>
                      {offProfile ? <Badge size="2xsmall" color="orange" title="This garment's print profile doesn't allow this side / technique / size — check before quoting">not in print profile</Badge> : null}
                      <span className="text-xs whitespace-nowrap ml-auto flex items-center gap-1">
                        {comp ? money(comp.unitSellMajor) : "—"}
                        {comp?.requiresQuote ? <Badge size="2xsmall" color="orange">by hand</Badge> : null}
                        {p.priceOverride?.trim() ? <Badge size="2xsmall" color="orange">set</Badge> : null}
                        {comp?.label.includes("extended card") ? <Badge size="2xsmall" color="blue" title="Over the 12k auto-priced cap: rate card extended at +$1 per 1,000 stitches. Override if the digitised count or density says otherwise.">extended</Badge> : null}
                      </span>
                      <Input
                        size="small"
                        type="number"
                        min={0}
                        step="0.01"
                        className="w-20"
                        placeholder="set $"
                        title="Set this position's per-garment price by hand (inc GST) — replaces the card price"
                        value={p.priceOverride ?? ""}
                        onChange={(e) => patchPosition(g.id, p.id, { priceOverride: e.target.value })}
                      />
                      <Button size="small" variant="transparent" onClick={() => removePosition(g.id, p.id)} aria-label="Remove position"><XMark /></Button>
                    </div>
                  )
                })}
                {(() => {
                  // Techniques this garment can take anywhere (union over its profile's sides).
                  const allowed = allowedFor(g.supplied ? undefined : detail)
                  const offered = (Object.keys(METHOD_LABELS) as UiMethod[]).filter((m) => allowed.sides.some((s) => s.key !== "other" && allowed.methods(s.key).includes(m)))
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <Text size="xsmall" className="text-ui-fg-muted">Add position:</Text>
                      {offered.map((m) => (
                        <Button key={m} size="small" variant="secondary" onClick={() => addPosition(g.id, m)}><Plus /> {METHOD_LABELS[m]}</Button>
                      ))}
                    </div>
                  )
                })()}
              </div>
            </div>
          )
        })}
        {state.groups.length ? (
          <Text size="xsmall" className="text-ui-fg-muted">
            Garment ladder + full-colour prints tier on the job-wide quantity ({priced.garmentQuantity} — {SCP_BLANK_ALIGNED_QUANTITY_TIERS[priced.printTierIndex]?.label}, as checkout aggregates the cart); screen print and embroidery tier per group; setups once per design.
          </Text>
        ) : null}
      </div>

      {/* ---------------- Bands + extras + totals ---------------- */}
      <div className="px-6 grid grid-cols-1 xl:grid-cols-[3fr_2fr] gap-4">
        <div>
          <Heading level="h2" className="text-base mb-2">Per-garment price by quantity band <span className="text-ui-fg-muted font-normal text-sm">(that group at each band, everything else as entered)</span></Heading>
          <div className="overflow-x-auto rounded-md border border-ui-border-base">
            <table className="w-full text-sm">
              <thead className="bg-ui-bg-subtle text-ui-fg-muted text-xs">
                <tr className="text-left">
                  <th className="px-3 py-2 font-medium">Group</th>
                  {SCP_BLANK_ALIGNED_QUANTITY_TIERS.map((t) => <th key={t.label} className="px-3 py-2 font-medium text-right">{t.label.replace("Qty ", "")}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-ui-border-base">
                {state.groups.length === 0 ? <tr><td colSpan={6} className="px-3 py-3 text-xs text-ui-fg-muted">Add a group to see its price at every band.</td></tr> : null}
                {state.groups.map((g, gi) => (
                  <tr key={g.id}>
                    <td className="px-3 py-2 truncate max-w-[18rem]">#{gi + 1} {g.supplied ? "Customer-supplied" : g.product?.title ?? "—"}</td>
                    {g.unitOverride?.trim() ? (
                      <td colSpan={SCP_BLANK_ALIGNED_QUANTITY_TIERS.length} className="px-3 py-2 text-xs text-ui-fg-muted">
                        Negotiated at {money(Number(g.unitOverride))}/unit at any quantity — clear the override to see the bands.
                      </td>
                    ) : (
                      (bands[g.id] ?? []).map((b, i) => <td key={i} className="px-3 py-2 text-right whitespace-nowrap">{money(b)}</td>)
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {tier && !customerView ? <Text size="xsmall" className="text-ui-fg-muted mt-1">{tier.name}: garments at a flat cost × {tier.multiplier.toFixed(2)} at every band (ladder when the variant has no stamped cost); decoration still tiers by quantity.</Text> : null}
        </div>

        <div className="flex flex-col gap-y-3">
          <div className="rounded-md border border-ui-border-base">
            <div className="px-3 py-2 bg-ui-bg-subtle text-xs text-ui-fg-muted font-medium">Setup fees &amp; extras (once per job, per design)</div>
            {priced.extras.filter((c) => !c.key.startsWith("extra-")).length === 0 ? (
              <Text size="xsmall" className="text-ui-fg-muted px-3 py-2">None.</Text>
            ) : (
              <table className="w-full text-sm">
                <tbody className="divide-y divide-ui-border-base">
                  {priced.extras.filter((c) => !c.key.startsWith("extra-")).map((c) => {
                    const waived = (state.waivedKeys ?? []).includes(c.key)
                    return (
                      <tr key={c.key} className={waived ? "opacity-60" : undefined}>
                        <td className="px-3 py-1.5">
                          {c.label}
                          {c.notes?.[0] ? <div className="text-[11px] text-ui-fg-muted">{c.notes[0]}</div> : null}
                          {!waived && c.setupProduct && !setups[c.setupProduct] && !serviceLine ? <div className="text-[11px] text-ui-tag-orange-text">custom line — setup product not found</div> : null}
                        </td>
                        <td className="px-3 py-1.5 text-right whitespace-nowrap">{c.quantity} × {money(c.unitSellMajor)}</td>
                        <td className="px-3 py-1.5 text-right whitespace-nowrap">
                          {money(c.sellTotalMajor)}
                          {c.marginPct != null && !customerView ? <Badge size="2xsmall" color={marginTone(c.marginPct)} className="ml-1">{c.marginPct}%</Badge> : null}
                        </td>
                        <td className="px-2 py-1.5">
                          <label className="flex items-center gap-1 text-[11px] text-ui-fg-muted" title={customerView ? "Waive this fee — listed at $0" : "Waive this fee — listed at $0, its cost still counts against margin"}><Checkbox checked={waived} onCheckedChange={() => toggleWaived(c.key)} /> waive</label>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>

          <div className="rounded-md border border-ui-border-base">
            <div className="px-3 py-2 bg-ui-bg-subtle text-xs text-ui-fg-muted font-medium flex items-center justify-between">
              <span>Extras (colour change, sample, freight, artwork…)</span>
              <span className="flex items-center gap-1.5">
              {targetQuote?.id ? (
                <Button size="small" variant="secondary" className="h-7" isLoading={freightBusy} onClick={estimateFreight}>Postage estimate</Button>
              ) : null}
              <Select value="" onValueChange={(v) => addExtra(v === "__blank" ? undefined : EXTRA_PRESETS.find((p) => p.label === v))}>
                <Select.Trigger className="h-7 w-44"><Select.Value placeholder="+ Add extra" /></Select.Trigger>
                <Select.Content>
                  {EXTRA_PRESETS.map((p) => <Select.Item key={p.label} value={p.label}>{p.label}{p.unitSell ? ` — $${p.unitSell}` : ""}</Select.Item>)}
                  <Select.Item value="__blank">Blank extra</Select.Item>
                </Select.Content>
              </Select>
              </span>
            </div>
            {freight ? (
              <div className="px-3 py-2 flex flex-wrap items-center gap-2 border-b border-ui-border-base text-xs">
                <span>
                  {freight.rate_source === "shippit"
                    ? `AusPost $${freight.amount.toFixed(2)} inc GST to ${freight.to}`
                    : `$${freight.amount.toFixed(2)} inc GST from the weight table (${freight.to ? "no AusPost price for that address" : "no delivery address on the job yet"})`}
                  {` · ${freight.units} garment${freight.units === 1 ? "" : "s"}, ${(freight.grams / 1000).toFixed(1)} kg${freight.parcels > 1 ? `, ${freight.parcels} parcels` : ""}`}
                  {freight.cost_ex != null && !customerView ? ` · costs us $${freight.cost_ex.toFixed(2)} ex GST` : ""}
                </span>
                <Button size="small" className="h-7" onClick={() => applyFreight(freight)}>Apply</Button>
                <Button size="small" variant="transparent" className="h-7" onClick={() => setFreight(null)}>Dismiss</Button>
              </div>
            ) : null}
            {(state.extras ?? []).length === 0 ? (
              <Text size="xsmall" className="text-ui-fg-muted px-3 py-2">None.</Text>
            ) : (
              <div className="px-3 py-2 flex flex-col gap-y-1.5">
                <div className={`grid ${extraCols} gap-1 text-[11px] text-ui-fg-muted`}><span>Label</span><span>Qty</span><span>Sell inc</span>{customerView ? null : <span>Cost ex</span>}<span /></div>
                {(state.extras ?? []).map((x) => (
                  <div key={x.id} className={`grid ${extraCols} gap-1 items-center`}>
                    <Input size="small" value={x.label} onChange={(e) => patchExtra(x.id, { label: e.target.value })} placeholder="What for" />
                    <Input size="small" type="number" min={0} value={x.qty} onChange={(e) => patchExtra(x.id, { qty: e.target.value })} />
                    <Input size="small" type="number" min={0} step="0.01" value={x.unitSell} onChange={(e) => patchExtra(x.id, { unitSell: e.target.value })} placeholder="0.00" />
                    {customerView ? null : <Input size="small" type="number" min={0} step="0.01" value={x.unitCost} onChange={(e) => patchExtra(x.id, { unitCost: e.target.value })} placeholder="—" />}
                    <Button size="small" variant="transparent" onClick={() => removeExtra(x.id)} aria-label="Remove extra"><XMark /></Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-md border border-ui-border-strong p-3 flex flex-col gap-y-1">
            <div className="flex flex-wrap items-center gap-3 text-xs mb-1">
              <span className="flex items-center gap-1">
                <Label size="xsmall">Round units up to</Label>
                <Select value={state.roundUnitTo ?? ""} onValueChange={(v) => patch({ roundUnitTo: v === "__none" ? "" : (v as JobState["roundUnitTo"]) })}>
                  <Select.Trigger className="h-7 w-24"><Select.Value placeholder="none" /></Select.Trigger>
                  <Select.Content>
                    <Select.Item value="__none">none</Select.Item>
                    <Select.Item value="0.05">$0.05</Select.Item>
                    <Select.Item value="0.5">$0.50</Select.Item>
                    <Select.Item value="1">$1.00</Select.Item>
                  </Select.Content>
                </Select>
              </span>
              <span className="flex items-center gap-1">
                <Label size="xsmall">Discount</Label>
                <Input size="small" type="number" min={0} step="0.01" className="w-20" value={state.discountValue ?? ""} onChange={(e) => patch({ discountValue: e.target.value })} placeholder="0" />
                <Select value={state.discountKind ?? "percent"} onValueChange={(v) => patch({ discountKind: v as "percent" | "amount" })}>
                  <Select.Trigger className="h-7 w-16"><Select.Value /></Select.Trigger>
                  <Select.Content>
                    <Select.Item value="percent">%</Select.Item>
                    <Select.Item value="amount">$</Select.Item>
                  </Select.Content>
                </Select>
              </span>
              <span className="flex items-center gap-1" title="One fee per technique used (storefront rush card); screen print = +30% of print + setup, no express">
                <Label size="xsmall">Turnaround</Label>
                <Select value={state.rush ?? ""} onValueChange={(v) => patch({ rush: v === "__std" ? "" : (v as RushTier) })}>
                  <Select.Trigger className="h-7 w-28"><Select.Value placeholder="Standard" /></Select.Trigger>
                  <Select.Content>
                    <Select.Item value="__std">Standard</Select.Item>
                    <Select.Item value="priority">Priority</Select.Item>
                    <Select.Item value="express">Express</Select.Item>
                  </Select.Content>
                </Select>
              </span>
            </div>
            {priced.totals.discountMajor > 0 ? (
              <>
                <div className="flex items-baseline justify-between"><Text size="small" className="text-ui-fg-muted">Subtotal (inc GST)</Text><Text>{money(priced.totals.subtotalIncMajor)}</Text></div>
                <div className="flex items-baseline justify-between"><Text size="small" className="text-ui-fg-muted">Discount</Text><Text>−{money(priced.totals.discountMajor)}</Text></div>
              </>
            ) : null}
            <div className="flex items-baseline justify-between"><Text size="small" className="text-ui-fg-muted">Sell (inc GST)</Text><Text weight="plus" className="text-lg">{money(priced.totals.sellIncMajor)}</Text></div>
            {customerView ? null : (
              <>
                <div className="flex items-baseline justify-between"><Text size="small" className="text-ui-fg-muted">Cost (ex GST)</Text><Text>{money(priced.totals.costExMajor)}</Text></div>
                <div className="flex items-baseline justify-between">
                  <Text size="small" className="text-ui-fg-muted">Margin (sell ÷ 1.1 − cost)</Text>
                  <span>
                    {money(priced.totals.marginExMajor)}
                    {priced.totals.marginPct != null ? <Badge size="2xsmall" color={marginTone(priced.totals.marginPct)} className="ml-1">{priced.totals.marginPct}%</Badge> : null}
                  </span>
                </div>
                {priced.totals.unknownCostCount > 0 ? <Text size="xsmall" className="text-ui-fg-muted">Cost + margin exclude {priced.totals.unknownCostCount} line(s) with no known cost.</Text> : null}
              </>
            )}
          </div>

          {priced.warnings.map((w, i) => <Text key={i} size="xsmall" className="text-ui-tag-orange-text">⚠ {w}</Text>)}

          <div className="rounded-md border border-ui-border-base p-3 flex flex-col gap-y-2">
            {targetQuote ? (
              <>
                <Button variant="primary" isLoading={sending} onClick={sendToQuote}>Save job to quote {targetQuote.public_id}</Button>
                <Button variant="secondary" isLoading={sending} onClick={() => void saveAndEmail()} title="Saves the job, then emails the customer the quote with mockups, prices and the accept-and-pay link">Save and email quote</Button>
                <Text size="xsmall" className="text-ui-fg-muted">Replaces the pricer's lines on the quote (one per colour/size) and takes over the customer's own design lines for the same garment (their artwork moves onto the priced lines); other lines you added by hand are kept. The job is saved with the quote so "Price a job" reopens it.</Text>
              </>
            ) : (
              <>
                <Label size="xsmall">Customer (links the quote + applies their tier)</Label>
                <CustomerLookup customer={newCustomer} onSelect={pickCustomer} />
                <Label size="xsmall">Quote email</Label>
                <div className="flex gap-2">
                  <Input type="email" placeholder="customer@example.com" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
                  <Button variant="primary" isLoading={sending} onClick={sendToQuote} className="whitespace-nowrap">Create quote</Button>
                </div>
                <Button variant="secondary" isLoading={sending} disabled={!newEmail.trim()} onClick={() => void saveAndEmail()} title="Creates the quote, then emails the customer the quote with prices and the accept-and-pay link">Create and email quote</Button>
                <Text size="xsmall" className="text-ui-fg-muted">Or open an existing quote and click "Price a job" there to add to it.</Text>
              </>
            )}
            <div><Button size="small" variant="transparent" onClick={resetJob}>Clear job</Button></div>
          </div>
        </div>
      </div>
      <div className="h-2" />
    </Container>
  )
}

// No sidebar entry since 2026-10-27: pricing opens over the job (Jobs list →
// Price it). This page still works at /app/quote-pricer for one release.

// In-app navigation keeps this route mounted, so remount per quote: all the
// pricer's state (and its saved draft key) belongs to one quote.
export default function QuotePricerRoute() {
  const [params] = useSearchParams()
  const quote = params.get("quote")
  return <QuotePricerPage key={quote ?? "new"} targetQuoteId={quote} />
}
