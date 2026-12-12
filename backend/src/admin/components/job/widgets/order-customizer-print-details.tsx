import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Badge, Container, Heading, Text } from "@medusajs/ui"
import { ChevronDown } from "@medusajs/icons"
import { useState } from "react"
import { withWidgetBoundary } from "../../../components/widget-error-boundary"

import { HelpTooltip } from "../../../components/reports/help-tooltip"
import { SIDE_LABELS } from "../../../../lib/print-profile"
import { computeSidePlacements, formatPlacement, measuresInMm } from "../../../../lib/print-placement"
import { designTextLayers, googleFontUrl, isGoogleFont, textColour } from "../../../../lib/design-text-layers"

/**
 * Per-order widget that surfaces — for every line item carrying
 * `metadata.customizerDesign` — (a) the print sizes the customer (or the
 * customizer's auto-snap) ended up with on each side, (b) the global
 * print size the customer picked in Step 3 of the wizard so any
 * discrepancy between the two is easy to spot, and (c) the cost
 * breakdown showing how much of each unit price is the garment vs. the
 * print decoration.
 *
 * Reads the order off `DetailWidgetProps.data` — no extra API round-trip.
 * Falls back gracefully when older orders don't carry the per-print
 * `prints[]` array (legacy v2 metadata only writes a single
 * `scpPrintSizeId`).
 */

// ──────────────────────────────────────────────────────────────────────────────
// Labels / orderings
// ──────────────────────────────────────────────────────────────────────────────

const SIDE_ORDER = [
  "front",
  "back",
  "left_sleeve",
  "right_sleeve",
  "printed_tag",
] as const

const SIZE_LABELS: Record<string, string> = {
  up_to_a6: "10×15 cm (A6)",
  up_to_a4: "21×30 cm (A4)",
  up_to_a3: "29×42 cm (A3)",
  oversize: "38×48 cm (Oversize)",
}

/** Short band labels for the at-a-glance summary chips. */
const SIZE_SHORT: Record<string, string> = {
  up_to_a6: "A6",
  up_to_a4: "A4",
  up_to_a3: "A3",
  oversize: "Oversize",
}

/** Decoration method ("type") labels. v2 metadata has no method → "Print". */
const METHOD_LABELS: Record<string, string> = {
  print: "Print",
  embroidery: "Embroidery",
}

const SIZE_PRIORITY = ["up_to_a6", "up_to_a4", "up_to_a3", "oversize"]

// ──────────────────────────────────────────────────────────────────────────────
// Types (kept loose — `metadata` is unknown JSON at the runtime boundary)
// ──────────────────────────────────────────────────────────────────────────────

type PrintSpec = {
  objectId: string
  side: string
  sizeId: string
  manualSize?: boolean
  approxCm?: { width: number; height: number }
}

type PricingBreakdown = {
  baseUnitPriceCents: number
  sideSurchargePerUnitCents: number
  sideSurchargeTotalCents: number
  quantityDiscountRate: number
  discountedUnitPriceCents: number
  totalPriceCents: number
}

type EmbroideryConfig = {
  widthMm?: number
  heightMm?: number
  stitchCount?: number
}

type CustomizerDesign = {
  prints?: PrintSpec[]
  scpPrintSizeId?: string
  pricing?: PricingBreakdown
  /** v3+: per-side decoration method. Absent (v2) → all sides "print". */
  sideDecorationMethods?: Record<string, string>
  /** v3+: embroidery dimensions per side (mm). */
  sideEmbroideryConfigs?: Record<string, EmbroideryConfig>
  sideLayouts?: Array<{ side: string; objects: unknown[] }>
  /** Stamped by the storefront when bulk-adding a design across multiple
   *  variants. All cart lines in one group share this id, which means
   *  the print floor only needs to set up one screen / one machine
   *  configuration to satisfy every line. */
  group_id?: string
}

type AdminOrderItem = {
  id: string
  product_id?: string | null
  product_title?: string | null
  variant_title?: string | null
  title?: string | null
  quantity?: number | null
  metadata?: Record<string, unknown> | null
}

// ──────────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────────

// Studio's `*Cents` pricing fields hold DOLLARS despite the name (CLAUDE.md): /100 showed a $25 tee as $0.25.
function formatMoney(dollars: number, currencyCode: string): string {
  try {
    return new Intl.NumberFormat("en-AU", {
      style: "currency",
      currency: currencyCode.toUpperCase(),
    }).format(dollars)
  } catch {
    return `${dollars.toFixed(2)} ${currencyCode.toUpperCase()}`
  }
}

function getDesign(item: AdminOrderItem): CustomizerDesign | null {
  const raw = item.metadata?.customizerDesign
  if (!raw || typeof raw !== "object") return null
  return raw as CustomizerDesign
}

function decoratedSidesFromLayouts(design: CustomizerDesign): string[] {
  if (!Array.isArray(design.sideLayouts)) return []
  return design.sideLayouts
    .filter((s) => Array.isArray(s.objects) && s.objects.length > 0)
    .map((s) => s.side)
}

/**
 * Compose the picture of which size applies to each decorated side:
 *   - snapped:  the per-side entry from prints[] (largest if multiple
 *               prints share a side), or null when prints[] is missing
 *               for that side.
 *   - global:   what the customer picked in Step 3 (scpPrintSizeId).
 *   - mismatch: true when both are present but disagree — surfaces the
 *               class of bug we're hunting for in the artwork PDF.
 */
function summariseSidesForDesign(design: CustomizerDesign, productTitle: string) {
  const prints = Array.isArray(design.prints) ? design.prints : []
  const decoratedSides = decoratedSidesFromLayouts(design)
  // Sides that have at least one print spec OR an objects list
  const sidesUnion = new Set<string>([
    ...prints.map((p) => p.side),
    ...decoratedSides,
  ])

  const placementBySide = new Map(
    computeSidePlacements(design, productTitle).map((p) => [p.side, formatPlacement(p)])
  )

  const ordered = SIDE_ORDER.filter((s) => sidesUnion.has(s))
  // Append any non-canonical sides we don't know about (defensive)
  for (const s of sidesUnion) {
    if (!ordered.includes(s as (typeof SIDE_ORDER)[number])) {
      ordered.push(s as (typeof SIDE_ORDER)[number])
    }
  }

  return ordered.map((side) => {
    const sidePrints = prints.filter((p) => p.side === side)
    let snapped: string | null = null
    let approxCm: { width: number; height: number } | null = null
    if (sidePrints.length > 0) {
      const best = sidePrints.reduce((a, b) =>
        SIZE_PRIORITY.indexOf(b.sizeId) > SIZE_PRIORITY.indexOf(a.sizeId)
          ? b
          : a
      )
      snapped = best.sizeId
      // Shirt-scale estimate: wrong on caps, bags etc., so left out there.
      approxCm = measuresInMm(productTitle) ? best.approxCm ?? null : null
    }
    const global = design.scpPrintSizeId ?? null
    const mismatch =
      snapped !== null && global !== null && snapped !== global

    const method =
      design.sideDecorationMethods?.[side] === "embroidery"
        ? "embroidery"
        : "print"
    const emb = design.sideEmbroideryConfigs?.[side]
    const embroideryCm =
      emb && (emb.widthMm || emb.heightMm)
        ? {
            width: Math.round((emb.widthMm ?? 0) / 10),
            height: Math.round((emb.heightMm ?? 0) / 10),
          }
        : null

    const placement = method === "print" ? placementBySide.get(side) ?? null : null

    return { side, snapped, global, approxCm, mismatch, method, embroideryCm, placement }
  })
}

type SideSummary = ReturnType<typeof summariseSidesForDesign>[number]

/** Short size text for a summary chip — print band, or embroidery dimensions. */
function sizeChipFor(row: SideSummary): string {
  if (row.method === "embroidery") {
    return row.embroideryCm
      ? `${row.embroideryCm.width}×${row.embroideryCm.height} cm`
      : "—"
  }
  const id = row.snapped ?? row.global
  return id ? (SIZE_SHORT[id] ?? id) : "—"
}

// ──────────────────────────────────────────────────────────────────────────────
// Widget
// ──────────────────────────────────────────────────────────────────────────────

const OrderCustomizerPrintDetailsWidget = ({
  data,
}: DetailWidgetProps<AdminOrder>) => {
  const orderId = data?.id
  const items = (data?.items ?? []) as unknown as AdminOrderItem[]
  const currency = (data?.currency_code ?? "AUD").toUpperCase()
  const [collapsed, setCollapsed] = useState(true)

  if (!orderId) {
    return null
  }

  // Group by (product_id, design group_id) — keeps two different designs
  // on the same product in different buckets, while collapsing all the
  // colour/size variants of one design into a single bucket (one screen
  // setup, one machine config). Falls back to product_id alone for
  // legacy lines that pre-date the group_id stamp.
  const grouped = new Map<string, AdminOrderItem[]>()
  for (const item of items) {
    const design = getDesign(item)
    if (!design) continue
    const productKey = String(item.product_id ?? item.id)
    const groupKey = design.group_id ? `:g:${design.group_id}` : ""
    const key = `${productKey}${groupKey}`
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(item)
  }

  if (grouped.size === 0) {
    return null
  }

  // Pre-compute one entry per design group so the always-visible summary
  // chips and the expandable detail table read off the same data.
  const designEntries = Array.from(grouped.entries()).map(([key, groupItems]) => {
    const canonical = groupItems.find((it) => getDesign(it)) ?? groupItems[0]
    const design = getDesign(canonical)!
    const productTitle = canonical.product_title ?? canonical.title ?? "Product"
    const sideSummaries = summariseSidesForDesign(design, productTitle)
    const totalQty = groupItems.reduce(
      (acc, it) => acc + (Number(it.quantity) || 0),
      0
    )
    const variantCount = groupItems.length
    const textLayers = designTextLayers(design)
    return { key, groupItems, design, sideSummaries, totalQty, productTitle, variantCount, textLayers }
  })

  // Load the Google fonts the typed text uses, so each sample shows in its real font.
  const googleFamilies = [
    ...new Set(
      designEntries.flatMap((e) =>
        e.textLayers.map((t) => t.fontFamily).filter((f): f is string => !!f && isGoogleFont(f))
      )
    ),
  ]

  return (
    <Container className="p-0 border-t border-ui-border-base">
      <button
        type="button"
        className="flex items-start gap-2 text-left w-full px-6 pt-4 pb-2"
        onClick={() => setCollapsed((c) => !c)}
      >
        <ChevronDown
          className={`text-ui-fg-subtle transition-transform duration-200 shrink-0 mt-0.5 ${collapsed ? "" : "rotate-180"}`}
        />
        <div className="flex-1">
          <Heading level="h2" className="flex items-center">
            Print sizes &amp; type
            <HelpTooltip
              text={{
                title: "Print sizes & type",
                body: "At-a-glance print position, size, and decoration type (Print or Embroidery) per designed line, plus any text the customer typed, with its font so it can be re-set cleanly. Expand for the artwork's size and position in mm and the per-unit garment-vs-print cost split.",
                bullets: [
                  "Sizes come from the customer's choice in the customizer (A6 / A4 / A3 / Oversize); embroidery shows stitched dimensions.",
                  "Type is the decoration method per side — Print (DTF) or Embroidery.",
                  "Position is measured from the top of the print zone (where an oversize print starts) and the garment's centre line, as you look at it. It is not measured from the collar.",
                  "Expand for the cost split (garment vs print), useful for quoting reprints.",
                ],
              }}
            />
          </Heading>
          <Text size="small" className="text-ui-fg-subtle mt-1">
            Print position, size, and decoration type per designed line.
          </Text>
        </div>
      </button>

      {/* Always-visible compact summary — one row per designed line so staff
          can read the print size + type without expanding. */}
      <div className="px-6 pb-4 flex flex-col gap-y-2.5">
        {googleFamilies.length > 0 ? (
          <link
            rel="stylesheet"
            href={`https://fonts.googleapis.com/css2?${googleFamilies
              .map((f) => `family=${f.trim().replace(/\s+/g, "+")}`)
              .join("&")}&display=swap`}
          />
        ) : null}
        {designEntries.map((e) => (
          <div key={e.key} className="flex flex-col gap-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
              <Text size="small" weight="plus" className="mr-1">
                {e.productTitle}
              </Text>
              {e.sideSummaries.length === 0 ? (
                <Text size="xsmall" className="text-ui-fg-muted">
                  No decorated sides on record
                </Text>
              ) : (
                e.sideSummaries.map((row) => (
                  <span
                    key={row.side}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ui-border-base bg-ui-bg-subtle px-2.5 py-0.5 text-xsmall"
                  >
                    <span className="font-medium text-ui-fg-base">
                      {SIDE_LABELS[row.side] ?? row.side}
                    </span>
                    <span className="text-ui-fg-muted">·</span>
                    <span className="text-ui-fg-subtle">{sizeChipFor(row)}</span>
                    <span className="text-ui-fg-muted">·</span>
                    <span
                      className={
                        row.method === "embroidery"
                          ? "text-purple-500"
                          : "text-ui-fg-interactive"
                      }
                    >
                      {METHOD_LABELS[row.method] ?? row.method}
                    </span>
                  </span>
                ))
              )}
            </div>
            {e.textLayers.map((t, i) => (
              <div
                key={i}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-ui-border-base bg-ui-bg-base px-2.5 py-1.5 text-xsmall"
              >
                <span className="text-ui-fg-subtle">
                  Typed text · {SIDE_LABELS[t.side] ?? t.side}
                </span>
                <span
                  className="text-base text-ui-fg-base"
                  style={{
                    fontFamily: t.fontFamily ? `"${t.fontFamily}"` : undefined,
                    fontWeight: t.bold ? 700 : 400,
                    fontStyle: t.italic ? "italic" : "normal",
                  }}
                >
                  {t.text}
                </span>
                <span className="text-ui-fg-muted">·</span>
                <span className="font-medium text-ui-fg-base">
                  {t.fontFamily ?? "Font not recorded"}
                  {t.bold ? " Bold" : ""}
                  {t.italic ? " Italic" : ""}
                </span>
                {t.fill ? (
                  <span className="inline-flex items-center gap-1">
                    <span className="text-ui-fg-subtle">Colour</span>
                    <span
                      className="inline-block h-3.5 w-3.5 rounded-sm border border-ui-border-strong"
                      style={{ background: t.fill }}
                    />
                    <span className="font-medium text-ui-fg-base">{textColour(t.fill).name}</span>
                    <span className="text-ui-fg-subtle">{t.fill}</span>
                    {textColour(t.fill).defaultOn ? (
                      <span className="text-ui-fg-muted">
                        (the text tool&apos;s starting colour on {textColour(t.fill).defaultOn} garments: may not be a choice)
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-ui-fg-subtle">Colour not recorded</span>
                )}
                {t.charSpacing ? (
                  <span className="text-ui-fg-subtle">
                    letter spacing {t.charSpacing}
                  </span>
                ) : null}
                {t.curved ? <span className="text-ui-fg-subtle">curved</span> : null}
                {t.fontFamily && isGoogleFont(t.fontFamily) ? (
                  <a
                    href={googleFontUrl(t.fontFamily)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-ui-fg-interactive hover:underline"
                  >
                    Get font ↗
                  </a>
                ) : null}
              </div>
            ))}
          </div>
        ))}
      </div>

      {!collapsed && (
      <div className="px-6 pb-5 pt-1 flex flex-col gap-y-4 border-t border-ui-border-base">
        {designEntries.map((e) => {
          const { key, design, sideSummaries, totalQty, productTitle, variantCount } = e
          const pricing = design.pricing
          return (
            <div
              key={key}
              className="rounded-md border border-ui-border-base bg-ui-bg-subtle px-4 py-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Text size="small" weight="plus">
                    {productTitle}
                  </Text>
                  {design.group_id && variantCount > 1 ? (
                    <Badge size="2xsmall" color="green">
                      Shared design · {variantCount} variants · 1 setup
                    </Badge>
                  ) : null}
                </div>
                <Text size="xsmall" className="text-ui-fg-subtle">
                  Total qty {totalQty}
                </Text>
              </div>

              {/* ── Print sizes ──────────────────────────────────────── */}
              <div className="mt-3">
                <Text size="xsmall" weight="plus">
                  Print sizes per side
                </Text>
                {sideSummaries.length === 0 ? (
                  <Text size="xsmall" className="text-ui-fg-subtle mt-1">
                    No decorated sides on record.
                  </Text>
                ) : (
                  <div className="mt-1 rounded-md bg-ui-bg-base">
                    <table className="w-full text-xsmall">
                      <thead className="text-ui-fg-subtle">
                        <tr>
                          <th className="text-left font-medium px-3 py-2">
                            Side
                          </th>
                          <th className="text-left font-medium px-3 py-2">
                            Type
                          </th>
                          <th className="text-left font-medium px-3 py-2">
                            Auto-snapped (per print)
                          </th>
                          <th className="text-left font-medium px-3 py-2">
                            Customer global pick
                          </th>
                          <th className="text-left font-medium px-3 py-2">
                            Size &amp; position
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {sideSummaries.map((row) => (
                          <tr
                            key={row.side}
                            className="border-t border-ui-border-base"
                          >
                            <td className="px-3 py-2">
                              {SIDE_LABELS[row.side] ?? row.side}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={
                                  row.method === "embroidery"
                                    ? "text-purple-500"
                                    : "text-ui-fg-interactive"
                                }
                              >
                                {METHOD_LABELS[row.method] ?? row.method}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              {row.snapped ? (
                                <span className="flex items-center gap-2">
                                  {SIZE_LABELS[row.snapped] ?? row.snapped}
                                  {row.mismatch ? (
                                    <Badge size="2xsmall" color="orange">
                                      ≠ global
                                    </Badge>
                                  ) : null}
                                </span>
                              ) : (
                                <span className="text-ui-fg-muted">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2">
                              {row.global ? (
                                SIZE_LABELS[row.global] ?? row.global
                              ) : (
                                <span className="text-ui-fg-muted">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-ui-fg-subtle">
                              {row.placement ??
                                (row.approxCm
                                  ? `≈ ${Math.round(row.approxCm.width * 10)} × ${Math.round(row.approxCm.height * 10)} mm`
                                  : "—")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {!design.prints || design.prints.length === 0 ? (
                  <Text size="xsmall" className="text-ui-fg-subtle mt-2">
                    No per-print specs (<code>prints[]</code>) stored on this
                    order — only the global size was recorded. (Legacy v2
                    metadata behaves this way.)
                  </Text>
                ) : null}
              </div>

              {/* ── Cost breakdown ──────────────────────────────────── */}
              {pricing ? (
                <div className="mt-4">
                  <Text size="xsmall" weight="plus">
                    Cost breakdown (per unit)
                  </Text>
                  <div className="mt-1 rounded-md bg-ui-bg-base">
                    <table className="w-full text-xsmall">
                      <tbody>
                        <tr>
                          <td className="px-3 py-2 text-ui-fg-subtle">
                            Garment
                          </td>
                          <td className="px-3 py-2 text-right">
                            {formatMoney(pricing.baseUnitPriceCents, currency)}
                          </td>
                        </tr>
                        <tr className="border-t border-ui-border-base">
                          <td className="px-3 py-2 text-ui-fg-subtle">
                            Print surcharge
                          </td>
                          <td className="px-3 py-2 text-right">
                            {formatMoney(
                              pricing.sideSurchargePerUnitCents,
                              currency
                            )}
                          </td>
                        </tr>
                        {pricing.quantityDiscountRate > 0 ? (
                          <tr className="border-t border-ui-border-base">
                            <td className="px-3 py-2 text-ui-fg-subtle">
                              Quantity discount
                            </td>
                            <td className="px-3 py-2 text-right text-ui-fg-subtle">
                              −{(pricing.quantityDiscountRate * 100).toFixed(1)}
                              %
                            </td>
                          </tr>
                        ) : null}
                        <tr className="border-t border-ui-border-base">
                          <td className="px-3 py-2 font-medium">
                            Discounted unit price
                          </td>
                          <td className="px-3 py-2 text-right font-medium">
                            {formatMoney(
                              pricing.discountedUnitPriceCents,
                              currency
                            )}
                          </td>
                        </tr>
                        <tr className="border-t border-ui-border-base">
                          <td className="px-3 py-2 font-medium">
                            Line total ({totalQty}× units)
                          </td>
                          <td className="px-3 py-2 text-right font-medium">
                            {formatMoney(
                              pricing.discountedUnitPriceCents * totalQty,
                              currency
                            )}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <Text size="xsmall" className="text-ui-fg-subtle mt-2">
                    Print surcharge totals across all decorated sides at the
                    chosen print size. Garment portion is the variant&apos;s
                    list price at the active bulk tier (before the print
                    surcharge).
                  </Text>
                </div>
              ) : (
                <Text size="xsmall" className="text-ui-fg-subtle mt-3">
                  No pricing breakdown stored on this order line.
                </Text>
              )}
            </div>
          )
        })}
      </div>
      )}
    </Container>
  )
}

export default withWidgetBoundary(
  OrderCustomizerPrintDetailsWidget,
  "order-customizer-print-details"
)
