"use client"

import { useState } from "react"

import { submitPublicAllowance, type HomeAddress, type PublicAllowance } from "@lib/data/org-ops"
import { ownDomainImageUrl } from "@lib/util/catalog-image-url"

const STATES = ["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"]
const emptyAddress = (name: string): HomeAddress => ({
  name, company: null, address_1: "", address_2: null, city: "", province: "", postal_code: "", phone: null,
})

const field = "min-h-11 rounded-md border border-ui-border-base bg-white px-3 text-base focus:outline-hidden focus:ring-2 focus:ring-ink"

/** Designs shown as one choice: same name, different garment colours (e.g. "Bowline tee" in five colours). */
type Group = { key: string; name: string; product_title: string | null; designs: PublicAllowance["items"]; max: number; ask_name: boolean }
/** One garment the person wants: which colour (design), size, and the name to put on it. */
type Slot = { design_id: string; size: string; print_name: string }

function groupItems(items: PublicAllowance["items"]): Group[] {
  const byName = new Map<string, PublicAllowance["items"]>()
  for (const i of items) {
    const k = i.name.trim().toLowerCase()
    byName.set(k, [...(byName.get(k) ?? []), i])
  }
  const out: Group[] = []
  for (const [k, list] of Array.from(byName)) {
    // Only same-named designs on different colours become one choice; anything else stays its own row.
    const colours = new Set(list.map((d) => d.colour ?? ""))
    const asOne = list.length > 1 && colours.size === list.length && !colours.has("")
    for (const designs of asOne ? [list] : list.map((d) => [d])) {
      out.push({
        key: asOne ? `g:${k}` : designs[0].design_id,
        name: designs[0].name,
        product_title: asOne ? null : designs[0].product_title,
        designs,
        // Up to each colour's own limit, never more than 20 rows.
        max: Math.min(20, designs.reduce((n, d) => n + d.per_person, 0)),
        ask_name: designs.some((d) => d.ask_name),
      })
    }
  }
  return out
}

/**
 * One person's order link: for each item, one row per garment they want
 * (colour where there's a choice, size, and a name to put on it where the
 * organisation asks). Pre-filled from what they saved, or the size the
 * organisation holds for them. They can come back and change it until it closes.
 */
export default function PickForm({ token, data }: { token: string; data: PublicAllowance }) {
  const groups = groupItems(data.items)
  const [slots, setSlots] = useState<Record<string, Slot[]>>(() => {
    const out: Record<string, Slot[]> = {}
    for (const g of groups) {
      const ids = new Set(g.designs.map((d) => d.design_id))
      const saved = data.picks
        .filter((p) => ids.has(p.design_id))
        .flatMap((p) => Array.from({ length: p.quantity }, () => ({ design_id: p.design_id, size: p.size, print_name: p.print_name ?? "" })))
      const only = g.designs.length === 1 ? g.designs[0] : null
      out[g.key] = saved.length || data.submitted
        ? saved
        : only?.suggested_size
        ? Array.from({ length: only.per_person }, () => ({ design_id: only.design_id, size: only.suggested_size as string, print_name: "" }))
        : []
      if (!out[g.key].length) out[g.key] = [{ design_id: only?.design_id ?? "", size: "", print_name: "" }]
    }
    return out
  })
  const [myName, setMyName] = useState("")
  const home = data.allowance.delivery === "home"
  const [address, setAddress] = useState<HomeAddress>(() => data.address ?? emptyAddress(data.person.name))
  const setAddr = (k: keyof HomeAddress, v: string) => setAddress((a) => ({ ...a, [k]: v }))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const setSlot = (key: string, n: number, patch: Partial<Slot>) =>
    setSlots((c) => {
      const list = [...(c[key] ?? [])]
      list[n] = { ...list[n], ...patch }
      // A new colour may not come in the size chosen before.
      if (patch.design_id !== undefined) {
        const d = data.items.find((i) => i.design_id === patch.design_id)
        if (d && !d.sizes.includes(list[n].size)) list[n].size = ""
      }
      return { ...c, [key]: list }
    })
  const addSlot = (g: Group) =>
    setSlots((c) => ({ ...c, [g.key]: [...(c[g.key] ?? []), { design_id: g.designs.length === 1 ? g.designs[0].design_id : "", size: "", print_name: "" }] }))
  const removeSlot = (key: string, n: number) => setSlots((c) => ({ ...c, [key]: (c[key] ?? []).filter((_, i) => i !== n) }))

  const save = async () => {
    if (data.person.needs_name && !myName.trim()) return setMsg({ ok: false, text: "Add your name first." })
    setBusy(true)
    setMsg(null)
    const counts = new Map<string, { design_id: string; size: string; quantity: number; print_name?: string }>()
    for (const list of Object.values(slots)) {
      for (const s of list) {
        if (!s.design_id || !s.size) continue
        const name = s.print_name.trim()
        const k = `${s.design_id}:${s.size}:${name}`
        counts.set(k, { design_id: s.design_id, size: s.size, quantity: (counts.get(k)?.quantity ?? 0) + 1, ...(name ? { print_name: name } : {}) })
      }
    }
    const res = await submitPublicAllowance(token, Array.from(counts.values()), home ? address : null, data.person.needs_name ? myName.trim() : undefined)
    setBusy(false)
    setMsg(res.ok ? { ok: true, text: "Thanks, your choices are saved. You can change them here until it closes." } : { ok: false, text: res.error })
  }

  return (
    <div className="mt-6 flex flex-col gap-5">
      {data.person.needs_name ? (
        <label className="flex flex-col gap-1 rounded-2xl border border-ui-border-base bg-white p-4 text-sm font-semibold text-ui-fg-base">
          Your name
          <input className={field} autoComplete="name" value={myName} maxLength={120} onChange={(e) => setMyName(e.target.value)} placeholder="First and last name" />
          <span className="text-xs font-normal text-ui-fg-subtle">So your order is packed and labelled for you.</span>
        </label>
      ) : null}
      {groups.map((g) => {
        const list = slots[g.key] ?? []
        const thumb = (list.find((s) => s.design_id) && data.items.find((i) => i.design_id === list.find((s) => s.design_id)?.design_id)?.thumbnail_url) || g.designs[0].thumbnail_url
        return (
          <section key={g.key} className="rounded-2xl border border-ui-border-base bg-white p-4">
            <div className="flex items-center gap-3">
              {thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ownDomainImageUrl(thumb, 128)} alt="" className="size-16 rounded-md object-contain" />
              ) : null}
              <div>
                <p className="text-sm font-semibold text-ui-fg-base">{g.name}</p>
                <p className="text-xs text-ui-fg-subtle">
                  {g.product_title ? `${g.product_title} · ` : ""}
                  {g.designs.length > 1 ? `${g.designs.length} colours · ` : ""}
                  up to {g.max}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-col gap-3">
              {list.map((slot, n) => {
                const design = data.items.find((i) => i.design_id === slot.design_id)
                return (
                  <div key={n} className="flex flex-wrap items-end gap-2">
                    {g.designs.length > 1 ? (
                      <label className="flex min-w-36 flex-1 flex-col gap-1 text-sm text-ui-fg-base">Colour
                        <select className={field} value={slot.design_id} onChange={(e) => setSlot(g.key, n, { design_id: e.target.value })}>
                          <option value="">Choose</option>
                          {g.designs.map((d) => <option key={d.design_id} value={d.design_id}>{d.colour}</option>)}
                        </select>
                      </label>
                    ) : null}
                    <label className="flex min-w-28 flex-1 flex-col gap-1 text-sm text-ui-fg-base">{list.length > 1 ? `Size for #${n + 1}` : "Size"}
                      <select className={field} value={slot.size} disabled={!design} onChange={(e) => setSlot(g.key, n, { size: e.target.value })}>
                        <option value="">{design ? "None" : "Choose a colour first"}</option>
                        {(design?.sizes ?? []).map((sz) => <option key={sz} value={sz}>{sz}</option>)}
                      </select>
                    </label>
                    {design?.ask_name ? (
                      <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm text-ui-fg-base">Name to put on it
                        <input className={field} value={slot.print_name} maxLength={30} onChange={(e) => setSlot(g.key, n, { print_name: e.target.value })} placeholder="e.g. J. SMITH" />
                      </label>
                    ) : null}
                    {list.length > 1 ? (
                      <button type="button" onClick={() => removeSlot(g.key, n)} className="min-h-11 px-2 text-sm font-medium text-ui-fg-interactive hover:underline" aria-label={`Remove ${g.name} #${n + 1}`}>
                        Remove
                      </button>
                    ) : null}
                  </div>
                )
              })}
              {list.length < g.max ? (
                <button type="button" onClick={() => addSlot(g)} className="min-h-11 self-start text-sm font-medium text-ui-fg-interactive hover:underline">
                  + Add another
                </button>
              ) : null}
            </div>
          </section>
        )
      })}
      {home ? (
        <section className="rounded-2xl border border-ui-border-base bg-white p-4">
          <p className="text-sm font-semibold text-ui-fg-base">Where should we send it?</p>
          <p className="text-xs text-ui-fg-subtle">We post your pack straight to you. Only used for this delivery.</p>
          <div className="mt-3 grid grid-cols-1 gap-3 tablet:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm text-ui-fg-base">Name on the parcel
              <input className={field} autoComplete="name" value={address.name} onChange={(e) => setAddr("name", e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-sm text-ui-fg-base">Company <span className="text-ui-fg-subtle">(optional)</span>
              <input className={field} autoComplete="organization" value={address.company ?? ""} onChange={(e) => setAddr("company", e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-sm text-ui-fg-base tablet:col-span-2">Street address
              <input className={field} autoComplete="address-line1" value={address.address_1} onChange={(e) => setAddr("address_1", e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-sm text-ui-fg-base tablet:col-span-2">Unit, level <span className="text-ui-fg-subtle">(optional)</span>
              <input className={field} autoComplete="address-line2" value={address.address_2 ?? ""} onChange={(e) => setAddr("address_2", e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-sm text-ui-fg-base">Suburb
              <input className={field} autoComplete="address-level2" value={address.city} onChange={(e) => setAddr("city", e.target.value)} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-sm text-ui-fg-base">State
                <select className={field} autoComplete="address-level1" value={address.province} onChange={(e) => setAddr("province", e.target.value)}>
                  <option value="">Choose</option>
                  {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm text-ui-fg-base">Postcode
                <input className={field} autoComplete="postal-code" inputMode="numeric" maxLength={4} value={address.postal_code} onChange={(e) => setAddr("postal_code", e.target.value)} />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-sm text-ui-fg-base">Phone <span className="text-ui-fg-subtle">(optional, for the courier)</span>
              <input className={field} type="tel" autoComplete="tel" value={address.phone ?? ""} onChange={(e) => setAddr("phone", e.target.value)} />
            </label>
          </div>
        </section>
      ) : null}
      <button type="button" onClick={save} disabled={busy} className="min-h-11 rounded-md bg-ink px-4 text-sm font-semibold text-white disabled:opacity-50">
        {busy ? "Saving…" : data.submitted ? "Save changes" : "Submit my choices"}
      </button>
      {msg ? <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-ui-fg-base" : "text-red-600"}`}>{msg.text}</p> : null}
    </div>
  )
}
