"use client"

import { addTeamStoreItemsToCart } from "@lib/data/cart"
import type { TeamStoreItem } from "@lib/data/team-stores"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { useParams } from "next/navigation"
import { useState } from "react"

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
  const title = items.length > 1 && item.group_label ? item.group_label : item.title

  const bump = (variantId: string, by: number) =>
    setQty((q) => ({ ...q, [variantId]: Math.max(0, Math.min(99, (q[variantId] ?? 0) + by)) }))
  const setName = (variantId: string, n: number, value: string) =>
    setNames((all) => {
      const list = [...(all[variantId] ?? [])]
      list[n] = value
      return { ...all, [variantId]: list }
    })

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
      setMsg({ ok: true, text: `Added ${units} to your cart.` })
    } else setMsg({ ok: false, text: r.error })
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-white p-3">
      {images.length ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={images[Math.min(shot, images.length - 1)]} alt={`${title} in ${item.colour}`} className="aspect-square w-full rounded-lg bg-ui-bg-subtle object-contain" />
      ) : null}
      {images.length > 1 ? (
        <div className="flex gap-2">
          {images.map((src, i) => (
            <button key={src} onClick={() => setShot(i)} className={`h-11 w-11 rounded border ${i === shot ? "border-(--brand-primary)" : ""}`} aria-label={`View ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="h-full w-full object-contain" />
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
      {item.ask_name && item.sizes.some((s) => (qty[s.variant_id] ?? 0) > 0) ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Name to put on each one <span className="font-normal text-ui-fg-subtle">(optional)</span></p>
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
                  onChange={(e) => setName(s.variant_id, n, e.target.value)}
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
