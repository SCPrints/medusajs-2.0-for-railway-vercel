"use client"

import { addTeamStoreItemsToCart } from "@lib/data/cart"
import type { TeamStoreItem } from "@lib/data/team-stores"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import SafeImage from "@modules/common/components/safe-image"
import { parseSizeGuide } from "@modules/products/components/size-guide"
import SizeGuideButton from "@modules/team-store/components/size-guide-button"
import { useParams } from "next/navigation"
import { useState } from "react"

// The name is embroidered on the wearer's right chest (the viewer's left), mirroring a left-chest logo.
// shortcut: position and scale are fixed fractions of the front mockup, which suits the Studio's
// centred garment renders; make them per-item admin settings if a garment needs another spot.
const NAME_MAX_WIDTH_CM = 10
const NAME_FONT_CM = 2 // the font's size for a short name; letter height follows from the font
const NAME_THREAD = "#E3261F"
const NAME_X = 0.358 // centre, fraction of image width
const NAME_Y = 0.29 // baseline area, fraction of image height
const PX_PER_CM_OF_WIDTH = 0.0131 // the garment's chest is ~16.7 px/cm on a 1277 px wide mockup

const aud = (n: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(n)

/**
 * One design: mockup, price, a quantity per size, one Add to cart. Several
 * items with the same label (one design in several colours) share a card with
 * a colour picker. Items that ask for a name get a name box per garment.
 */
export default function ItemCard({ items, storeId, handle }: { items: TeamStoreItem[]; storeId: string; handle: string }) {
  const { countryCode } = useParams<{ countryCode: string }>()
  const [pick, setPick] = useState(0)
  const item = items[pick] ?? items[0]
  // Keyed by variant id, so quantities chosen in one colour survive switching to another.
  const [qty, setQty] = useState<Record<string, number>>({})
  const [names, setNames] = useState<Record<string, string[]>>({})
  const [shot, setShot] = useState(0)
  const [preview, setPreview] = useState("")
  const [natural, setNatural] = useState({ w: 1277, h: 1600 })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const itemOfVariant = new Map(items.flatMap((i) => i.sizes.map((s) => [s.variant_id, i] as const)))
  const priceOf = (variantId: string) => {
    const owner = itemOfVariant.get(variantId)
    return owner?.sizes.find((s) => s.variant_id === variantId)?.price ?? owner?.unit_price ?? 0
  }
  const units = Object.values(qty).reduce((a, b) => a + b, 0)
  const total = Object.entries(qty).reduce((sum, [v, n]) => sum + n * priceOf(v), 0)
  const images = item.mockups.length ? item.mockups : item.thumbnail ? [item.thumbnail] : []
  const frontShot = Math.max(0, images.findIndex((u) => /front/i.test(u)))
  const showName = item.ask_name && preview.trim() !== ""
  const shown = showName ? frontShot : Math.min(shot, images.length - 1)
  const title = items.length > 1 && item.group_label ? item.group_label : item.title

  const bump = (variantId: string, by: number) =>
    setQty((q) => ({ ...q, [variantId]: Math.max(0, Math.min(99, (q[variantId] ?? 0) + by)) }))
  const setName = (variantId: string, n: number, value: string) =>
    setNames((all) => {
      const list = [...(all[variantId] ?? [])]
      list[n] = value
      return { ...all, [variantId]: list }
    })
  const nameSvg = () => {
    const pxPerCm = natural.w * PX_PER_CM_OF_WIDTH
    const text = preview.trim()
    // A long name gets a smaller font so it stays inside the embroidery width.
    const areaW = NAME_MAX_WIDTH_CM * pxPerCm
    const fontSize = Math.min(NAME_FONT_CM * pxPerCm, areaW / (text.length * 0.62))
    const cx = natural.w * NAME_X
    const base = natural.h * NAME_Y
    const boxH = NAME_FONT_CM * pxPerCm * 1.3
    return (
      <svg viewBox={`0 0 ${natural.w} ${natural.h}`} preserveAspectRatio="xMidYMid meet" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
        <rect
          x={cx - areaW / 2}
          y={base - boxH * 0.85}
          width={areaW}
          height={boxH}
          fill="none"
          stroke="#9ca3af"
          strokeWidth={natural.w / 400}
          strokeDasharray={`${natural.w / 120} ${natural.w / 160}`}
        />
        <text x={cx} y={base + boxH * 0.15 + natural.w / 40} textAnchor="middle" fontSize={natural.w / 45} fontFamily="Arial, Helvetica, sans-serif" fill="#9ca3af">
          {NAME_MAX_WIDTH_CM} cm max
        </text>
        <text
          x={cx}
          y={base}
          textAnchor="middle"
          fontSize={fontSize}
          fontWeight={700}
          fontFamily="Arial, Helvetica, sans-serif"
          fill={NAME_THREAD}
        >
          {text}
        </text>
      </svg>
    )
  }

  const add = async () => {
    setBusy(true)
    setMsg(null)
    const lines = Object.entries(qty)
      .filter(([, n]) => n > 0)
      .flatMap(([variantId, quantity]) => {
        const owner = itemOfVariant.get(variantId)
        if (!owner) return []
        const typed = owner.ask_name ? (names[variantId] ?? []).slice(0, quantity).map((n) => (n ?? "").trim()) : []
        return [{ itemId: owner.id, variantId, quantity, ...(typed.some(Boolean) ? { names: typed } : {}) }]
      })
    const r = await addTeamStoreItemsToCart({ countryCode, teamStoreId: storeId, handle, lines })
    setBusy(false)
    if (r.ok) {
      setQty({})
      setNames({})
      setPreview("")
      setMsg({ ok: true, text: `Added ${units} to your cart.` })
    } else setMsg({ ok: false, text: r.error })
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-white p-3">
      {images.length ? (
        <div className="relative">
          {/* Served by our own image optimiser, so a network that allows scprints.com.au but blocks the storage host (r2.dev) still shows it. */}
          <SafeImage
            src={images[shown]}
            alt={`${title} in ${item.colour}`}
            width={828}
            height={828}
            sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
            onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth || 1277, h: e.currentTarget.naturalHeight || 1600 })}
            className="aspect-square w-full rounded-lg bg-ui-bg-subtle object-contain"
          />
          {showName ? nameSvg() : null}
        </div>
      ) : null}
      {images.length > 1 ? (
        <div className="flex gap-2">
          {images.map((src, i) => (
            <button
              key={src}
              onClick={() => {
                setShot(i)
                setPreview("")
              }}
              className={`h-11 w-11 rounded border ${i === shown ? "border-(--brand-primary)" : ""}`} aria-label={`View ${i + 1}`}>
              <SafeImage src={src} alt="" width={96} height={96} className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
      ) : null}
      <div>
        <p className="font-semibold">{title}</p>
        {items.length > 1 ? (
          <label className="mt-1 flex flex-col gap-1 text-sm text-ui-fg-subtle">
            Colour
            <select
              className="min-h-11 rounded-md border bg-white px-2 text-base text-ui-fg-base"
              value={pick}
              onChange={(e) => {
                setPick(Number(e.target.value))
                setShot(0)
              }}
            >
              {items.map((i, n) => (
                <option key={i.id} value={n}>
                  {i.colour}
                  {i.unit_price !== items[0].unit_price ? ` · ${aud(i.unit_price)}` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-sm text-ui-fg-subtle">{item.colour}</p>
        )}
        <p className="mt-1 text-lg font-semibold">
          {aud(item.unit_price)}
          {item.sizes.some((s) => s.price != null && s.price > item.unit_price) ? (
            <span className="ml-1 text-sm font-normal text-ui-fg-subtle">(bigger sizes shown below)</span>
          ) : null}
        </p>
      </div>
      <SizeGuideButton guide={parseSizeGuide(item.size_guide)} title={title} />
      <div className="grid grid-cols-2 gap-2">
        {item.sizes.map((s) => (
          <div key={s.variant_id} className="flex items-center justify-between rounded-md border px-2">
            <span className="text-sm font-medium">
              {s.size}
              {s.price != null && s.price > item.unit_price ? (
                <span className="block text-xs font-normal text-ui-fg-subtle">{aud(s.price)}</span>
              ) : null}
            </span>
            <div className="flex items-center">
              <button className="min-h-11 min-w-11 text-lg" onClick={() => bump(s.variant_id, -1)} aria-label={`One less ${s.size}`}>
                −
              </button>
              <span className="w-6 text-center tabular-nums">{qty[s.variant_id] ?? 0}</span>
              <button className="min-h-11 min-w-11 text-lg" onClick={() => bump(s.variant_id, 1)} aria-label={`One more ${s.size}`}>
                +
              </button>
            </div>
          </div>
        ))}
      </div>
      {item.ask_name && !units ? (
        <p className="text-sm text-ui-fg-subtle">Pick a size, then type the name for each one. Names are embroidered on the right chest.</p>
      ) : null}
      {item.ask_name && units ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Name to put on each one <span className="font-normal text-ui-fg-subtle">(optional)</span></p>
          <p className="text-xs text-ui-fg-subtle">
            Embroidered on the right chest. The embroidery area is {NAME_MAX_WIDTH_CM} cm wide (the dotted box on the picture); a long name is stitched smaller to fit.
          </p>
          {item.sizes.flatMap((s) =>
            Array.from({ length: qty[s.variant_id] ?? 0 }, (_, n) => (
              <label key={`${s.variant_id}:${n}`} className="flex items-center gap-2 text-sm">
                <span className="w-16 shrink-0 text-ui-fg-subtle">
                  {s.size}
                  {(qty[s.variant_id] ?? 0) > 1 ? ` #${n + 1}` : ""}
                </span>
                <input
                  className="min-h-11 w-full rounded-md border bg-white px-3 text-base"
                  value={names[s.variant_id]?.[n] ?? ""}
                  maxLength={30}
                  placeholder="e.g. J. SMITH"
                  onFocus={(e) => setPreview(e.target.value)}
                  onChange={(e) => {
                    setName(s.variant_id, n, e.target.value)
                    setPreview(e.target.value)
                  }}
                />
              </label>
            ))
          )}
        </div>
      ) : null}
      <button
        onClick={add}
        disabled={!units || busy}
        className="min-h-11 rounded-md bg-(--brand-primary) px-4 font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Adding…" : units ? `Add ${units} to cart · ${aud(total)}` : "Pick a size"}
      </button>
      {msg ? (
        <p className={`text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>
          {msg.text}{" "}
          {msg.ok ? (
            <LocalizedClientLink href="/cart" className="underline">
              Go to cart
            </LocalizedClientLink>
          ) : null}
        </p>
      ) : null}
    </div>
  )
}
