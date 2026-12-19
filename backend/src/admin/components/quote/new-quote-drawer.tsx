import { Button, Drawer, Input, Label, Text, Textarea, toast } from "@medusajs/ui"
import { useEffect, useRef, useState } from "react"

import { LineItemsEditor, draftToLineItems, type DraftLineItem, type Region } from "./quote-detail"
import { AddressFields, addressComplete, addressPayload, blankAddress, type AddressDraft } from "../job/convert-address-form"

/** The AUD region (the catalog is AUD-only), else the first; the line editor prices against it. */
function useRegionId(): string | null {
  const [regionId, setRegionId] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    void fetch("/admin/regions?limit=50&fields=id,name,currency_code", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : { regions: [] }))
      .then((j: { regions?: Region[] }) => {
        if (cancelled) return
        const regions = j.regions ?? []
        const aud = regions.find((r) => String(r.currency_code).toLowerCase() === "aud")
        setRegionId((aud ?? regions[0])?.id ?? null)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return regionId
}

type FoundCustomer = {
  id: string
  email: string | null
  first_name: string | null
  last_name: string | null
  phone: string | null
  company_name: string | null
}

const customerName = (c: FoundCustomer) => `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim()

/**
 * "+ New job" — a phone call, walk-in or email turned into a job (a quote at
 * New). Moved here from the old Quotes page; the Jobs list opens it.
 */
export function NewQuoteDrawer({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: (id: string, opts?: { studioPopup?: Window | null }) => void
}) {
  const regionId = useRegionId()
  const blankForm = {
    email: "",
    contact_name: "",
    company: "",
    contact_phone: "",
    subject: "",
    message: "",
    assigned_to: "",
    total_estimate: "",
    needed_by: "",
  }
  const [form, setForm] = useState(blankForm)
  const [rows, setRows] = useState<DraftLineItem[]>([])
  const [addr, setAddr] = useState<AddressDraft>(blankAddress())
  const [pickup, setPickup] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [matches, setMatches] = useState<FoundCustomer[]>([])
  const [picked, setPicked] = useState<FoundCustomer | null>(null)
  const [lastOrder, setLastOrder] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setForm(blankForm)
      setRows([])
      setAddr(blankAddress())
      setPickup(false)
      setError(null)
      setQuery("")
      setMatches([])
      setPicked(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Debounced search over existing customers (Medusa's `q`: name, email, company, phone).
  useEffect(() => {
    const q = query.trim()
    if (picked || q.length < 2) {
      setMatches([])
      return
    }
    let cancelled = false
    const t = setTimeout(() => {
      const params = new URLSearchParams({ q, limit: "6", fields: "id,email,first_name,last_name,phone,company_name" })
      void fetch(`/admin/customers?${params}`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : { customers: [] }))
        .then((j: { customers?: FoundCustomer[] }) => {
          if (!cancelled) setMatches(j.customers ?? [])
        })
        .catch(() => {})
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [query, picked])

  const pickCustomer = (c: FoundCustomer) => {
    setPicked(c)
    setMatches([])
    setQuery("")
    setLastOrder(null)
    // Fill from the record; anything staff already typed stays.
    setForm((f) => ({
      ...f,
      email: c.email && !c.email.endsWith("@scprints.com.au") ? c.email : f.email,
      contact_name: customerName(c) || f.contact_name,
      company: c.company_name || f.company,
      contact_phone: c.phone || f.contact_phone,
    }))
    void fetch(`/admin/pos/customers/${c.id}/last-order`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { order?: { display_id?: number; created_at?: string } | null } | null) => {
        const o = j?.order
        setLastOrder(
          o ? `Last order #${o.display_id} on ${new Date(o.created_at ?? "").toLocaleDateString("en-AU")}` : "No orders yet"
        )
      })
      .catch(() => {})
  }

  const set = (patch: Partial<typeof blankForm>) => {
    // Changing a picked customer's email means a different customer: drop the link.
    // (A no-email customer can have one added without losing the link.)
    if (picked?.email && patch.email !== undefined && patch.email.trim().toLowerCase() !== (picked.email ?? "").toLowerCase()) {
      setPicked(null)
    }
    setForm((f) => ({ ...f, ...patch }))
  }

  // POST the quote; returns the new id (or null on failure). Split out so the
  // "Create" button and "Design in Studio" share one create path.
  const hasContact = () =>
    !!(form.email.trim() || form.contact_name.trim() || form.contact_phone.trim())
  const contactError = "Enter an email, or a name or phone number."

  const createQuote = async (): Promise<string | null> => {
    if (!hasContact()) {
      setError(contactError)
      return null
    }
    // Optional: blank = asked at conversion. Half-filled is a mistake, not "skip".
    const addrTouched = !!(addr.address_1.trim() || addr.city.trim() || addr.postal_code.trim())
    if (!pickup && addrTouched && !addressComplete(addr)) {
      setError("Delivery address needs a street, suburb and postcode — or leave it blank.")
      return null
    }
    const metadata: Record<string, unknown> = {
      ...(form.needed_by ? { needed_by: form.needed_by } : {}),
      ...(pickup ? { delivery_method: "pickup" } : {}),
      ...(!pickup && addrTouched
        ? { delivery_method: "delivery", delivery_address: { ...addressPayload(addr), phone: addr.phone.trim() || form.contact_phone.trim() || undefined } }
        : {}),
    }
    setSaving(true)
    setError(null)
    try {
      const estimateNum = Number.parseFloat(form.total_estimate)
      const payload: Record<string, unknown> = {
        email: form.email.trim() || undefined,
        customer_id: picked?.id,
        contact_name: form.contact_name.trim() || undefined,
        company: form.company.trim() || undefined,
        contact_phone: form.contact_phone.trim() || undefined,
        subject: form.subject.trim() || undefined,
        message: form.message.trim() || undefined,
        assigned_to: form.assigned_to.trim() || undefined,
        total_estimate: Number.isFinite(estimateNum) ? estimateNum : undefined,
        line_items: draftToLineItems(rows),
        ...(Object.keys(metadata).length ? { metadata } : {}),
      }
      const res = await fetch("/admin/quotes", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.message ?? `HTTP ${res.status}`)
      toast.success(`Job ${json.quote?.public_id ?? ""} created`)
      return json.quote.id as string
    } catch (err: any) {
      setError(err?.message ?? "Failed to create quote")
      return null
    } finally {
      setSaving(false)
    }
  }

  // One create at a time: a second click on "Design in Studio" before the
  // first finished made a second quote.
  const busy = useRef(false)

  const submit = async () => {
    if (busy.current) return
    busy.current = true
    const id = await createQuote().finally(() => {
      busy.current = false
    })
    if (!id) return
    onCreated(id)
    onClose()
  }

  // Create the quote, then open the Studio on it. The popup is opened
  // SYNCHRONOUSLY here — inside the user's click — so the browser's popup
  // blocker (which only allows window.open inside a gesture) lets it through;
  // we then navigate it to the signed customiser URL once the quote exists and
  // hand the window to the detail view, which polls for the design (same
  // machinery as "Design in Studio" on an existing quote). If the popup is
  // blocked we still create the quote so the work isn't lost.
  const createAndDesign = async () => {
    if (busy.current) return
    busy.current = true
    try {
      await createAndDesignOnce()
    } finally {
      busy.current = false
    }
  }

  const createAndDesignOnce = async () => {
    if (!hasContact()) {
      setError(contactError)
      return
    }
    const popup = window.open(
      "",
      "quote-customizer",
      "width=1280,height=900,noopener=false"
    )
    if (!popup) {
      toast.error(
        "Popup blocked — allow popups, or use “Design in Studio” after creating."
      )
    } else {
      popup.document.write(
        "<p style='font:14px sans-serif;padding:24px;color:#666'>Opening the Studio…</p>"
      )
    }
    const id = await createQuote()
    if (!id) {
      popup?.close()
      return
    }
    if (popup) {
      try {
        const res = await fetch(`/admin/quotes/${id}/design-link`, {
          credentials: "include",
        })
        const json = (await res.json()) as { url?: string; error?: string }
        if (!json.url) throw new Error(json.error ?? "No Studio URL returned")
        popup.location.href = json.url
      } catch (err: any) {
        popup.close()
        toast.error(err?.message ?? "Failed to open the Studio")
        onCreated(id)
        onClose()
        return
      }
    }
    onCreated(id, { studioPopup: popup })
    onClose()
  }

  return (
    <Drawer open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <Drawer.Content className="max-w-lg">
        <Drawer.Header>
          <Drawer.Title>New job</Drawer.Title>
          <Drawer.Description>
            For a phone call, walk-in or email. Website enquiries arrive in New
            on their own. The job opens once it&apos;s created.
          </Drawer.Description>
        </Drawer.Header>

        <Drawer.Body className="overflow-auto">
          <div className="flex flex-col gap-y-4 p-1">
            <div className="flex flex-col gap-y-1">
              <Label size="xsmall">Existing customer</Label>
              {picked ? (
                <div className="flex items-start justify-between gap-2 rounded-md border border-ui-border-base p-3">
                  <div className="min-w-0">
                    <Text size="small" className="font-medium truncate">
                      {customerName(picked) || picked.email || picked.phone}
                      {picked.company_name ? ` · ${picked.company_name}` : ""}
                    </Text>
                    <Text size="xsmall" className="text-ui-fg-muted truncate">
                      {lastOrder ?? "Checking past orders…"} · the job will be linked to them
                    </Text>
                  </div>
                  <Button variant="transparent" size="small" onClick={() => setPicked(null)}>
                    Change
                  </Button>
                </div>
              ) : (
                <>
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search by name, email, company or phone"
                  />
                  {matches.length > 0 ? (
                    <ul className="max-h-56 overflow-y-auto divide-y divide-ui-border-base rounded-md border border-ui-border-base">
                      {matches.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            className="w-full min-h-11 px-3 py-2 text-left hover:bg-ui-bg-subtle"
                            onClick={() => pickCustomer(c)}
                          >
                            <Text size="small" className="font-medium">
                              {customerName(c) || c.email || c.phone}
                              {c.company_name ? ` · ${c.company_name}` : ""}
                            </Text>
                            <Text size="xsmall" className="text-ui-fg-muted">
                              {[c.email, c.phone].filter(Boolean).join(" · ")}
                            </Text>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Text size="xsmall" className="text-ui-fg-muted">
                      {query.trim().length >= 2 ? "No match. Fill in the details below for a new customer." : "Returning customer? Find them here to fill in their details."}
                    </Text>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-col gap-y-1">
              <Label size="xsmall">Email</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => set({ email: e.target.value })}
                placeholder="customer@example.com"
              />
              <Text size="xsmall" className="text-ui-fg-muted">
                No email? Leave it blank and enter a name or phone. We can&apos;t
                email them quotes or proofs; log calls and notes instead.
              </Text>
            </div>

            <div className="grid grid-cols-1 small:grid-cols-2 gap-3">
              <div className="flex flex-col gap-y-1">
                <Label size="xsmall">Contact name</Label>
                <Input
                  value={form.contact_name}
                  onChange={(e) => set({ contact_name: e.target.value })}
                  placeholder="Jane Smith"
                />
              </div>
              <div className="flex flex-col gap-y-1">
                <Label size="xsmall">Company</Label>
                <Input
                  value={form.company}
                  onChange={(e) => set({ company: e.target.value })}
                  placeholder="Acme Pty Ltd"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 small:grid-cols-2 gap-3">
              <div className="flex flex-col gap-y-1">
                <Label size="xsmall">Contact phone</Label>
                <Input
                  value={form.contact_phone}
                  onChange={(e) => set({ contact_phone: e.target.value })}
                  placeholder="04xx xxx xxx"
                />
              </div>
              <div className="flex flex-col gap-y-1">
                <Label size="xsmall">Assigned to (staff email)</Label>
                <Input
                  value={form.assigned_to}
                  onChange={(e) => set({ assigned_to: e.target.value })}
                  placeholder="you@scprints.com.au"
                />
              </div>
            </div>

            <div className="flex flex-col gap-y-1">
              <Label size="xsmall">Subject</Label>
              <Input
                value={form.subject}
                onChange={(e) => set({ subject: e.target.value })}
                placeholder="e.g. 50 club hoodies — embroidered crest"
              />
            </div>

            <div className="flex flex-col gap-y-1">
              <Label size="xsmall">Needed by (optional)</Label>
              <Input type="date" value={form.needed_by} onChange={(e) => set({ needed_by: e.target.value })} />
              <Text size="xsmall" className="text-ui-fg-muted">The customer&apos;s own date — the Jobs list flags the job late or at risk against it.</Text>
            </div>

            <div className="flex flex-col gap-y-2">
              <Label size="xsmall">Delivery address (optional)</Label>
              <AddressFields addr={addr} onChange={setAddr} pickup={pickup} onPickup={setPickup} />
              <Text size="xsmall" className="text-ui-fg-muted">Leave blank to ask at conversion. Becomes the order&apos;s ship-to.</Text>
            </div>

            <div className="flex flex-col gap-y-1">
              <Label size="xsmall">Message / brief</Label>
              <Textarea
                rows={4}
                value={form.message}
                onChange={(e) => set({ message: e.target.value })}
                placeholder="What the customer is after — garments, decoration, deadline…"
              />
            </div>

            <div className="flex flex-col gap-y-1">
              <Label size="xsmall">Total estimate (AUD)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={form.total_estimate}
                onChange={(e) => set({ total_estimate: e.target.value })}
                placeholder="Optional — leave blank to fill in later"
              />
            </div>

            <div className="flex flex-col gap-y-1">
              <Label size="xsmall">Line items</Label>
              <Text size="xsmall" className="text-ui-fg-muted">
                Add catalog products (a specific size or the whole product),
                attach a mockup, or click “Design in Studio” — that saves the
                quote and opens the customiser so you can set print locations.
              </Text>
              <div className="mt-1">
                <LineItemsEditor
                  rows={rows}
                  onChange={setRows}
                  regionId={regionId}
                  onAddDesign={createAndDesign}
                />
              </div>
            </div>

            {error ? (
              <Text size="small" className="text-ui-tag-red-icon">
                {error}
              </Text>
            ) : null}
          </div>
        </Drawer.Body>

        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} isLoading={saving}>
            Create job
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}
