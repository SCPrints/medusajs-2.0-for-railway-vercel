"use client"

import { useCallback, useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"

import {
  addAllowanceEmails,
  addAllowancePerson,
  addAllowanceToCart,
  createAllowance,
  getAllowance,
  listAllowances,
  sendAllowanceEmails,
  setAllowanceClosed,
  type AllowanceDetail,
  type AllowanceSummary,
} from "@lib/data/org-ops"
import type { OrgRange, OrgRoster } from "@lib/data/org-team"

const primary = "min-h-11 rounded-md bg-ink px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
const secondary = "min-h-11 rounded-md border border-ui-border-base px-4 text-sm font-semibold text-ink hover:bg-ui-bg-subtle disabled:opacity-50"
const field = "min-h-11 w-full rounded-md border border-ui-border-base bg-white px-3 text-base focus:outline-hidden focus:ring-2 focus:ring-ink"
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short", year: "numeric" }) : "")

const csvCell = (v: string) => `"${v.replace(/"/g, '""')}"`

/**
 * Order links (built on the uniform allowance): each person gets their own
 * link to choose items, colours, sizes and, where asked, the name to put on
 * each garment. We email the links (and reminders) or you copy them. No
 * prices are shown to the people choosing; you pay by adding it all to one
 * organisation cart, so it's one order and one invoice.
 * Two extras: "new-starter pack" (stays open; give each new person a link and
 * order their pack on its own) and home delivery (each person gives their
 * address; one postage line covers every parcel — gift links).
 */
export default function AllowanceTab({ orgId, range, roster }: { orgId: string; range: OrgRange; roster: OrgRoster }) {
  const { countryCode } = useParams() as { countryCode?: string }
  const cc = countryCode ?? "au"
  const router = useRouter()
  const [list, setList] = useState<AllowanceSummary[] | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<AllowanceDetail | null>(null)
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [cartReady, setCartReady] = useState(false)

  const [name, setName] = useState("")
  const [closesOn, setClosesOn] = useState("")
  const [unit, setUnit] = useState("")
  const [qty, setQty] = useState<Record<string, number>>({})
  const [askName, setAskName] = useState<Record<string, boolean>>({})
  const [pasted, setPasted] = useState("")
  const [kind, setKind] = useState<"batch" | "ongoing">("batch")
  const [delivery, setDelivery] = useState<"bulk" | "home">("bulk")
  const [newPerson, setNewPerson] = useState("")

  const reload = useCallback(async () => {
    setList(await listAllowances(orgId))
    if (openId) setDetail(await getAllowance(orgId, openId))
  }, [orgId, openId])
  useEffect(() => {
    void reload()
  }, [reload])

  const units = Array.from(new Set(roster.members.filter((m) => m.is_active && m.unit).map((m) => m.unit as string)))
  const ready = range.items.filter((i) => i.ready)

  const create = async () => {
    const items = Object.entries(qty)
      .filter(([, n]) => n > 0)
      .map(([design_id, per_person]) => ({ design_id, per_person, ...(askName[design_id] ? { ask_name: true } : {}) }))
    if (!name.trim()) return setError("Give it a name.")
    if (!items.length) return setError("Choose at least one item.")
    setBusy(true)
    setError(null)
    const res = await createAllowance(orgId, {
      name: name.trim(),
      closes_on: kind === "ongoing" ? null : closesOn || null,
      unit: kind === "ongoing" ? null : unit || null,
      items,
      kind,
      delivery,
    })
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setCreating(false)
    setName("")
    setQty({})
    setAskName({})
    setOpenId(res.id)
  }

  const linkFor = (token: string) => `${window.location.origin}/${cc}/allowance/${token}`

  const downloadCsv = () => {
    if (!detail) return
    const rows = [["Name", "Email", "Unit", "Link"], ...detail.people.map((p) => [p.name, p.email ?? "", p.unit ?? "", linkFor(p.token)])]
    const blob = new Blob([rows.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `${detail.allowance.name.replace(/[^a-z0-9]+/gi, "-")}-links.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const addToCart = async (rosterMemberId?: string) => {
    if (!detail) return
    setBusy(true)
    setError(null)
    setNote(null)
    const res = await addAllowanceToCart(orgId, detail.allowance.id, cc, rosterMemberId)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setNote(
      [
        res.already_added ? "It was already added. Opening your cart." : "Added to your cart.",
        res.postage ? `Postage to every address: $${res.postage.toFixed(2)} (in your cart).` : "",
        res.left_out.length
          ? `Not in this order: ${res.left_out.join(", ")}.`
          : "",
        res.unmatched.length ? `A size is no longer available for: ${res.unmatched.join(", ")}.` : "",
        res.fees_for_staff.length ? `We'll confirm the price of: ${res.fees_for_staff.join(", ")}.` : "",
      ].filter(Boolean).join(" ")
    )
    void reload() // the allowance is now closed / that person ordered: show it
    // Something to read first (people left out, a size gone, a price to confirm): stay, show a button.
    if (res.left_out.length || res.unmatched.length || res.fees_for_staff.length) setCartReady(true)
    else router.push(`/${cc}/cart`)
  }

  if (!range.can_order) {
    return <p className="rounded-2xl border border-dashed border-ui-border-base bg-white p-8 text-center text-sm text-ui-fg-subtle">Owners and purchasers set up order links.</p>
  }

  const givePersonLink = async () => {
    if (!detail || !newPerson) return
    setBusy(true)
    setError(null)
    const res = await addAllowancePerson(orgId, detail.allowance.id, newPerson)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    const who = detail.can_add.find((p) => p.id === newPerson)
    if (who?.email) {
      const sent = await sendAllowanceEmails(orgId, detail.allowance.id, "links", [newPerson])
      setNote(sent.ok && sent.sent.length ? `Link emailed to ${who.name}.` : `Link for ${who?.name ?? "them"} created, but the email didn't send. Copy it from the list.`)
    } else {
      await navigator.clipboard?.writeText(linkFor(res.token)).catch(() => undefined)
      setNote(`Link for ${who?.name ?? "them"} created and copied. They have no email on People, so send it to them yourself.`)
    }
    setNewPerson("")
    void reload()
  }

  /** "links" = everyone not emailed yet; "reminders" = everyone who hasn't chosen. */
  const email = async (kind: "links" | "reminders", ids?: string[]) => {
    if (!detail) return
    setBusy(true)
    setError(null)
    setNote(kind === "links" ? "Sending… (about a second per person)" : "Sending reminders…")
    const res = await sendAllowanceEmails(orgId, detail.allowance.id, kind, ids)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setNote(
      [
        res.sent.length ? `${kind === "links" ? "Emailed" : "Reminded"} ${res.sent.length} ${res.sent.length === 1 ? "person" : "people"}.` : "Nobody to email.",
        res.no_email.length ? `No email address for: ${res.no_email.join(", ")} (copy their link instead).` : "",
        res.failed.length ? `Couldn't send to: ${res.failed.join(", ")}.` : "",
      ].filter(Boolean).join(" ")
    )
    void reload()
  }

  const addPasted = async () => {
    if (!detail) return
    const emails = pasted.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean)
    if (!emails.length) return setError("Paste at least one email address.")
    setBusy(true)
    setError(null)
    const res = await addAllowanceEmails(orgId, detail.allowance.id, emails)
    if (!res.ok) {
      setBusy(false)
      return setError(res.error)
    }
    let sentNote = ""
    if (res.roster_member_ids.length) {
      setNote(`Added ${res.added}. Emailing their links… (about a second per person)`)
      const sent = await sendAllowanceEmails(orgId, detail.allowance.id, "links", res.roster_member_ids)
      sentNote = sent.ok ? `Emailed ${sent.sent.length}.${sent.failed.length ? ` Couldn't send to: ${sent.failed.join(", ")}.` : ""}` : sent.error
    }
    setBusy(false)
    setPasted("")
    setNote(
      [
        `Added ${res.added} ${res.added === 1 ? "person" : "people"}.`,
        sentNote,
        res.already ? `${res.already} already had a link.` : "",
        res.invalid.length ? `Not email addresses: ${res.invalid.join(", ")}.` : "",
      ].filter(Boolean).join(" ")
    )
    void reload()
  }

  // Opening one can take a few seconds (it loads the garments' sizes): say so.
  if (openId && !detail) {
    return (
      <div className="flex flex-col gap-4">
        <button type="button" onClick={() => setOpenId(null)} className="min-h-11 self-start text-sm font-medium text-ui-fg-interactive hover:underline">← All order links</button>
        <p role="status" className="text-sm text-ui-fg-subtle">Loading…</p>
      </div>
    )
  }

  if (detail && openId) {
    const a = detail.allowance
    const ongoing = a.kind === "ongoing"
    const home = a.delivery === "home"
    const picked = detail.people.filter((p) => p.submitted_at && p.picks.length && (!home || p.address))
    return (
      <div className="flex flex-col gap-4">
        <button type="button" onClick={() => { setOpenId(null); setDetail(null) }} className="min-h-11 self-start text-sm font-medium text-ui-fg-interactive hover:underline">← All order links</button>
        <div>
          <h2 className="text-lg font-semibold text-ui-fg-base">{a.name}</h2>
          <p className="text-sm text-ui-fg-subtle">
            {a.items.map((i) => `up to ${i.per_person} × ${i.name}${i.ask_name ? " (with a name)" : ""}`).join(" · ")}
            {a.closes_at ? ` · closes ${day(a.closes_at)}` : ""}
            {a.closed ? " · closed" : ""}
          </p>
          <p className="text-sm text-ui-fg-subtle">
            {ongoing ? "New-starter pack: order each person's pack when they've chosen." : "One order for everyone."}{" "}
            {home ? "Posted to each person's home address." : "Delivered to you in one box."}
          </p>
          <p className="mt-1 text-sm text-ui-fg-base">
            {picked.length} of {detail.people.length} {home ? "have chosen and given an address" : "have chosen"}
            {/* People who answered "none" have answered: say so, or they read as not done yet. */}
            {(() => {
              const none = detail.people.filter((p) => p.submitted_at && !p.picks.length).length
              return none ? `, ${none} chose nothing` : ""
            })()}
            .
          </p>
        </div>
        {!a.closed && !a.added_to_cart ? (
          <div className="flex flex-col gap-2 rounded-2xl border border-ui-border-base bg-white p-3">
            <label className="flex flex-col gap-1 text-sm font-medium text-ui-fg-base">Add people by email
              <textarea className={`${field} min-h-20 py-2`} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste email addresses, one per line or separated by commas" />
            </label>
            <button type="button" onClick={addPasted} disabled={busy || !pasted.trim()} className={`${secondary} self-start`}>Add and email their links</button>
            <p className="text-xs text-ui-fg-subtle">Each address gets its own link, so you&apos;ll see exactly who ordered what. They give their name when they open it.</p>
          </div>
        ) : null}
        {!a.closed && !a.added_to_cart ? (
          <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-ui-border-base bg-white p-3">
            <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm font-medium text-ui-fg-base">{ongoing ? "Give a new starter their link" : "Give someone from People their link"}
              <select className={field} value={newPerson} onChange={(e) => setNewPerson(e.target.value)}>
                <option value="">{detail.can_add.length ? "Choose someone on your roster" : "Add them to your roster (People) first"}</option>
                {detail.can_add.map((p) => <option key={p.id} value={p.id}>{p.name}{p.unit ? ` · ${p.unit}` : ""}</option>)}
              </select>
            </label>
            <button type="button" onClick={givePersonLink} disabled={busy || !newPerson} className={secondary}>Create link</button>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {!a.closed && !a.added_to_cart ? (
            <>
              <button type="button" onClick={() => email("links")} disabled={busy || !detail.people.some((p) => !p.emailed_at && p.email && !p.ordered)} className={primary}>
                Email links ({detail.people.filter((p) => !p.emailed_at && p.email && !p.ordered).length} not sent)
              </button>
              <button type="button" onClick={() => email("reminders")} disabled={busy || !detail.people.some((p) => !p.submitted_at && p.email && !p.ordered)} className={secondary}>
                Remind who hasn&apos;t chosen ({detail.people.filter((p) => !p.submitted_at && p.email && !p.ordered).length})
              </button>
            </>
          ) : null}
          <button type="button" onClick={downloadCsv} className={secondary}>Download names and links (CSV)</button>
          {!a.added_to_cart ? (
            <button type="button" onClick={async () => { await setAllowanceClosed(orgId, a.id, !a.closed); void reload() }} className={secondary}>
              {a.closed ? "Open again" : "Close now"}
            </button>
          ) : null}
          {!ongoing ? (
            <button type="button" onClick={() => addToCart()} disabled={busy || picked.length === 0} className={primary}>
              {a.added_to_cart ? "Open the cart" : "Add everything to cart"}
            </button>
          ) : null}
        </div>
        <p className="text-xs text-ui-fg-subtle">
          {ongoing
            ? "Each pack is ordered on its own. The pack stays open for the next new starter."
            : "People who haven't chosen are left out of the cart. Adding to the cart closes the order link."}
          {home ? " Postage is worked out for each address and added as one line." : ""}
        </p>
        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
        {note ? <p role="status" className="text-sm text-ui-fg-base">{note}</p> : null}
        {cartReady ? <button type="button" onClick={() => router.push(`/${cc}/cart`)} className={primary}>Go to your cart</button> : null}
        <ul className="divide-y divide-ui-border-base rounded-2xl border border-ui-border-base bg-white">
          {detail.people.map((p) => (
            <li key={p.roster_member_id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div>
                <p className="text-sm font-semibold text-ui-fg-base">{p.name || p.email}{p.unit ? <span className="font-normal text-ui-fg-subtle"> · {p.unit}</span> : null}</p>
                <p className="text-xs text-ui-fg-subtle">
                  {p.submitted_at
                    ? p.picks.length ? p.picks.map((k) => `${k.quantity} × ${a.items.find((i) => i.design_id === k.design_id)?.name ?? "item"} (${k.size})${k.print_name ? ` "${k.print_name}"` : ""}`).join(", ") : "Chose nothing"
                    : "Hasn't chosen yet"}
                </p>
                <p className="text-xs text-ui-fg-subtle">
                  {p.email
                    ? `${p.name ? `${p.email} · ` : ""}${p.reminded_at ? `Reminded ${day(p.reminded_at)}` : p.emailed_at ? `Emailed ${day(p.emailed_at)}` : "Not emailed yet"}`
                    : "No email: copy their link"}
                </p>
                {home ? (
                  <p className="text-xs text-ui-fg-subtle">
                    {p.address ? `To ${p.address.city} ${p.address.province} ${p.address.postal_code}` : "No address yet"}
                  </p>
                ) : null}
              </div>
              {ongoing && p.ordered ? <span className="text-xs font-semibold text-ui-fg-subtle">Ordered</span> : null}
              {ongoing && !p.ordered && p.submitted_at && p.picks.length && (!home || p.address) ? (
                <button type="button" onClick={() => addToCart(p.roster_member_id)} disabled={busy} className={secondary}>Add their pack to cart</button>
              ) : null}
              {!a.closed && !p.ordered ? (
                <span className="flex flex-wrap gap-1">
                  {p.email && p.emailed_at ? (
                    <button type="button" onClick={() => email("links", [p.roster_member_id])} disabled={busy} className="min-h-11 px-2 text-sm font-medium text-ui-fg-interactive hover:underline">
                      Email again
                    </button>
                  ) : null}
                  <button type="button" onClick={async () => { await navigator.clipboard?.writeText(linkFor(p.token)); setNote(`Link for ${p.name || p.email} copied.`) }} className="min-h-11 px-2 text-sm font-medium text-ui-fg-interactive hover:underline">
                    Copy link
                  </button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    )
  }

  if (creating) {
    return (
      <div className="flex max-w-xl flex-col gap-4">
        <button type="button" onClick={() => setCreating(false)} className="min-h-11 self-start text-sm font-medium text-ui-fg-interactive hover:underline">← Back</button>
        <label className="block text-sm font-medium text-ui-fg-base">Name
          <input className={`${field} mt-1`} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="e.g. 2027 season uniform" />
        </label>
        <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2">
          <label className="block text-sm font-medium text-ui-fg-base">Type
            <select className={`${field} mt-1`} value={kind} onChange={(e) => setKind(e.target.value as "batch" | "ongoing")}>
              <option value="batch">One order for everyone</option>
              <option value="ongoing">New-starter pack (stays open)</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-ui-fg-base">Delivery
            <select className={`${field} mt-1`} value={delivery} onChange={(e) => setDelivery(e.target.value as "bulk" | "home")}>
              <option value="bulk">To us, in one box</option>
              <option value="home">To each person&apos;s home (they give the address)</option>
            </select>
          </label>
        </div>
        {kind === "batch" ? (
        <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2">
          <label className="block text-sm font-medium text-ui-fg-base">Closes on <span className="font-normal text-ui-fg-subtle">(optional)</span>
            <input type="date" className={`${field} mt-1`} value={closesOn} onChange={(e) => setClosesOn(e.target.value)} />
          </label>
          <label className="block text-sm font-medium text-ui-fg-base">Who gets it
            <select className={`${field} mt-1`} value={unit} onChange={(e) => setUnit(e.target.value)}>
              <option value="">Everyone on the roster</option>
              {units.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
        </div>
        ) : (
          <p className="text-sm text-ui-fg-subtle">You give each new starter their link from the pack once it&apos;s made. Their pack is ordered on its own.</p>
        )}
        <fieldset>
          <legend className="text-sm font-medium text-ui-fg-base">Up to how many of each, per person</legend>
          <p className="mt-1 text-xs text-ui-fg-subtle">Same design on several colours? Give each colour&apos;s design the same name and people pick the colour from one list.</p>
          {ready.length === 0 ? <p className="mt-2 text-sm text-ui-fg-subtle">Share a finished design with your organisation first (Our range).</p> : null}
          <ul className="mt-2 flex flex-col gap-2">
            {ready.map((i) => (
              <li key={i.design_id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-ui-border-base bg-white p-2">
                <span className="text-sm text-ui-fg-base">{i.name}<span className="text-ui-fg-subtle"> · {i.product?.title}</span></span>
                <label className="flex min-h-11 items-center gap-2 text-sm text-ui-fg-base">
                  <input type="checkbox" className="size-5" checked={!!askName[i.design_id]} onChange={(e) => setAskName({ ...askName, [i.design_id]: e.target.checked })} />
                  Ask for a name on it
                </label>
                <input aria-label={`How many ${i.name} per person`} type="number" min={0} max={20} inputMode="numeric" className="min-h-11 w-20 rounded-md border border-ui-border-base px-2 text-base" value={qty[i.design_id] ?? 0} onChange={(e) => setQty({ ...qty, [i.design_id]: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })} />
              </li>
            ))}
          </ul>
        </fieldset>
        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
        <button type="button" onClick={create} disabled={busy} className={primary}>{busy ? "Creating…" : "Create order link"}</button>
        <p className="text-xs text-ui-fg-subtle">
          Everyone on People gets a private link. Next you can add more people by email, then we email everyone their link.
          {delivery === "home" ? " Good for gifts: they choose a size and give their address, you pay once." : ""}
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-xl text-sm text-ui-fg-subtle">Send each person their own link by email. They choose their items, colours and sizes, no login and no prices, and it all comes back as one order that you pay. Use it for a team uniform, a gift posted to each person&apos;s home, or a pack for every new starter.</p>
        <button type="button" onClick={() => setCreating(true)} className={primary}>New order link</button>
      </div>
      {list === null ? <p className="text-sm text-ui-fg-subtle">Loading…</p> : null}
      {list?.length === 0 ? <p className="rounded-2xl border border-dashed border-ui-border-base bg-white p-8 text-center text-sm text-ui-fg-subtle">No order links yet.</p> : null}
      <ul className="flex flex-col gap-2">
        {list?.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => setOpenId(a.id)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border border-ui-border-base bg-white p-4 text-left hover:bg-ui-bg-subtle">
              <span>
                <span className="block text-sm font-semibold text-ui-fg-base">{a.name}</span>
                <span className="block text-xs text-ui-fg-subtle">{a.kind === "ongoing" ? "New-starter pack · " : ""}{a.delivery === "home" ? "Home delivery · " : ""}{a.picked} of {a.people} chosen{a.closes_at ? ` · closes ${day(a.closes_at)}` : ""}{a.added_to_cart ? " · added to cart" : a.closed ? " · closed" : ""}</span>
              </span>
              <span aria-hidden>›</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
