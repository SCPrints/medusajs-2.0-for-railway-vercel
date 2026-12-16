import type { AdminOrder } from "@medusajs/framework/types"
import { Badge, Button, Container, Drawer, DropdownMenu, Heading, Input, Text, Textarea, toast } from "@medusajs/ui"
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react"

import { JOB_PHASES, threadTimes, type NextActionKind } from "../../../lib/job-state"
import type { JobActivity, JobView } from "../../../lib/job-view"
import { ARTWORK_STAGE_LABEL, BLANKS_STAGE_LABEL, DOWNSTREAM_STAGE_LABEL } from "../../../lib/production-stage"
import { chaseDraft, closeJob, ONE_CLICK, performNextAction, takeJob } from "./actions"
import { TaskQuickAdd } from "../task-quick-add"
import { AddressFields, ConvertAddressForm, addressComplete, addressPayload, blankAddress, toAddressDraft, type AddressDraft } from "./convert-address-form"
import { CustomerRequests } from "./customer-requests"
import { DspPackPanel } from "./dsp-pack"
import { ProofPins } from "./proof-pins"
import { EnterSizes } from "./enter-sizes"
import { LineNames, SizingKitNote, TeamOrder } from "./team-order"
import { OrgRangePanel } from "./org-range"
import { BrandKitLine, HomeDeliveryNote, SplitDeliveryNote } from "./org-order-notes"
import { QuoteTools } from "../quote/quote-detail"
import * as W from "./widgets"
import { AppLink, pricerHref, useGo } from "../../lib/nav"
import { CustomerViewToggle, setCustomerView, useCustomerView } from "../../lib/customer-view"
import { useFlip } from "../../lib/motion"
import { mapsUrl, streetLine } from "../../lib/street-line"

/**
 * The job window (Docs/ADMIN_JOB_WINDOW_2026_10.md): header, phase strip, ONE
 * action bar, then the job as sections down the left — Lines (with the money
 * under them), Artwork, Production, Delivery — and the diary, every email,
 * call, note and update, always on the right. Each section is a summary line
 * until it's opened; its body is the existing tools without their cards.
 * It opens beside the Jobs list (/app/jobs?job=…); Classic view (the October
 * tabbed layout) was removed 2026-10-27.
 */

type Section = "quote" | "artwork" | "production" | "delivery" | "people"
const MOVED_KEY = "scp:job-window-moved-dismissed"
const PRESENCE_MS = 20_000

const storage = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string | null) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { /* private window */ } },
}
type Verb = "proof" | "money" | "blanks" | "stage" | "dsp" | "drive" | "task"

type Props = {
  job: JobView
  /** The Medusa order, when there is one — the moved widgets take it as `data`. */
  order?: AdminOrder | null
  onChanged: () => void
}

const fmtMoney = (n: number | null | undefined, cur: string) =>
  n == null ? "—" : new Intl.NumberFormat("en-AU", { style: "currency", currency: cur.toUpperCase() }).format(n)

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : "—"

const fmtWhen = (iso: string) => {
  const d = new Date(iso)
  return `${d.toLocaleDateString("en-AU", { day: "numeric", month: "short" })} ${d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}`
}

const WAIT_STYLE: Record<string, { bg: string; label: string }> = {
  us: { bg: "bg-ui-tag-red-bg text-ui-tag-red-text", label: "Waiting on us" },
  customer: { bg: "bg-ui-tag-blue-bg text-ui-tag-blue-text", label: "Waiting on customer" },
  supplier: { bg: "bg-ui-tag-orange-bg text-ui-tag-orange-text", label: "Waiting on supplier" },
}

const ACTIVITY_TAG: Record<JobActivity["kind"], { label: string; cls: string }> = {
  enquiry: { label: "ENQUIRY", cls: "bg-ui-tag-blue-bg text-ui-tag-blue-text" },
  email_in: { label: "EMAIL IN", cls: "bg-ui-tag-red-bg text-ui-tag-red-text" },
  email_out: { label: "EMAIL OUT", cls: "bg-ui-tag-neutral-bg text-ui-tag-neutral-text" },
  note: { label: "NOTE", cls: "bg-ui-tag-neutral-bg text-ui-tag-neutral-text" },
  stage: { label: "STAGE", cls: "bg-ui-tag-green-bg text-ui-tag-green-text" },
  status: { label: "STATUS", cls: "bg-ui-tag-green-bg text-ui-tag-green-text" },
  comment: { label: "COMMENT", cls: "bg-ui-tag-neutral-bg text-ui-tag-neutral-text" },
  photo: { label: "PHOTO", cls: "bg-ui-tag-purple-bg text-ui-tag-purple-text" },
  reject: { label: "REJECT", cls: "bg-ui-tag-orange-bg text-ui-tag-orange-text" },
  nps: { label: "NPS", cls: "bg-ui-tag-purple-bg text-ui-tag-purple-text" },
  system: { label: "SYSTEM", cls: "bg-ui-tag-neutral-bg text-ui-tag-neutral-text" },
  task: { label: "TASK", cls: "bg-ui-tag-orange-bg text-ui-tag-orange-text" },
}

/** Routine rows that fold into one "N updates" line in the diary. */
const UPDATE_KINDS: ReadonlySet<JobActivity["kind"]> = new Set(["stage", "status", "system", "task"])

/**
 * Mount a moved widget with the order as `data`, exactly as Medusa did. The
 * widgets each declare a narrower `data` shape, so the prop is typed loosely.
 */
const Mount = ({ W: Widget, order }: { W: ComponentType<{ data: any }>; order: AdminOrder }) => (
  // ponytail: the widgets fetch once on mount, so remount when the lines change
  // (e.g. "Enter sizes" splits a line) or they keep showing the old lines.
  <Widget key={(order.items ?? []).map((i) => i.id).join(",")} data={order} />
)

const VERB_TITLE: Record<Verb, string> = {
  proof: "Proof & artwork",
  money: "Invoice & payment",
  blanks: "Blanks",
  stage: "Change stage",
  dsp: "Send to DSP",
  drive: "Drive folder",
  task: "Tasks",
}

export function JobPanel({ job, order, onChanged }: Props) {
  const go = useGo()
  const firstTab = job.state.next_action.tab
  const [open, setOpen] = useState<Record<Section, boolean>>({
    quote: !job.order || window.location.hash === "#quote",
    artwork: firstTab === "artwork",
    production: firstTab === "production",
    delivery: firstTab === "delivery",
    people: false,
  })
  const toggle = (s: Section) => setOpen((o) => ({ ...o, [s]: !o[s] }))
  const [movedDismissed, setMovedDismissed] = useState(() => storage.get(MOVED_KEY) === "1")
  const [viewers, setViewers] = useState<string[]>([])
  const [busy, setBusy] = useState<NextActionKind | null>(null)
  const [convertOpen, setConvertOpen] = useState(false)
  const [verb, setVerb] = useState<Verb | null>(null)
  // A reminder written for the reply box by Nudge / Chase balance (n re-fills on every click).
  const [draft, setDraft] = useState<{ text: string; n: number } | null>(null)
  const cur = job.money.currency_code
  // Customer view hides cost + margin (Lines card); the column goes with it.
  const customerView = useCustomerView()
  const showMargin = !!job.pricing && !customerView
  const wait = job.state.waiting_on ? WAIT_STYLE[job.state.waiting_on] : null
  const action = job.state.next_action
  const orderId = job.order?.id ?? null
  const decorated = job.lines.some((l) => l.decorated)

  // Who else is in this job: heartbeat while the tab is visible, read back
  // the others (the presence route leaves the caller out).
  useEffect(() => {
    const entity = job.order ? "order" : "quote"
    const id = job.order?.id ?? job.quote?.id
    if (!id) return
    let live = true
    const tick = async () => {
      if (document.hidden) return
      try {
        await fetch(`/admin/admin-workspace/presence`, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ entity, entity_id: id }) })
        const r = await fetch(`/admin/admin-workspace/presence?entity=${entity}&entity_ids=${encodeURIComponent(id)}`, { credentials: "include" })
        const json = r.ok ? await r.json() : null
        const others: { user_email: string | null; user_id: string }[] = json?.presence?.[id] ?? []
        if (live) setViewers(others.map((u) => (u.user_email ?? u.user_id).replace(/@.*$/, "")))
      } catch {
        /* next tick */
      }
    }
    void tick()
    const t = setInterval(tick, PRESENCE_MS)
    return () => { live = false; clearInterval(t) }
  }, [job.order?.id, job.quote?.id])

  const focusComposer = () => setTimeout(() => document.getElementById("job-reply")?.focus(), 50)

  const runAction = async (kind: NextActionKind) => {
    setBusy(kind)
    try {
      // Nudge / Chase balance: write the reminder (with the accept or payment link) into the reply box.
      if (kind === "nudge_quote" || kind === "nudge_payment") {
        const d = await chaseDraft({ job_id: job.id, order_id: orderId, display_id: job.order?.display_id ?? null, outstanding: job.money.outstanding ?? job.money.order_total, deposit_required_cents: job.money.deposit_required_cents, deposit_paid: job.money.deposit_paid })
        setDraft((p) => ({ text: d.body, n: (p?.n ?? 0) + 1 }))
        focusComposer()
        return
      }
      const out = await performNextAction(
        {
          job_id: job.id,
          order_id: orderId,
          quote_id: job.quote?.id ?? null,
          display_id: job.order?.display_id ?? null,
          outstanding: job.money.outstanding ?? job.money.order_total,
          deposit_required_cents: job.money.deposit_required_cents,
          deposit_paid: job.money.deposit_paid,
          refresh: onChanged,
        },
        kind
      )
      if ("navigate" in out) {
        go(out.navigate)
        return
      }
      if ("tab" in out) {
        // The diary is always on screen: "activity" means the composer.
        if (out.tab === "activity") focusComposer()
        else if (out.tab !== "overview") setOpen((o) => ({ ...o, [out.tab as Section]: true }))
        if (out.open === "convert") setConvertOpen(true)
        if (out.open === "proof" || out.open === "blanks") setVerb(out.open)
        if (out.focus && out.tab !== "activity") setTimeout(() => document.getElementById(out.focus!)?.focus(), 50)
        return
      }
      onChanged()
    } catch (err: any) {
      if (err?.message !== "Not started") toast.error(err?.message ?? "That didn't work")
    } finally {
      setBusy(null)
    }
  }

  const copyJobLink = async () => {
    const url = `${window.location.origin}/app/jobs/${encodeURIComponent(job.id)}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Job link copied")
    } catch {
      toast.info(url)
    }
  }

  // A customer wrote twice and the other job got the work: close this one
  // without calling it a lost sale.
  const closeAsDuplicate = async () => {
    const of = window.prompt("Which job handled this? Order number (e.g. 122) or quote id (Q-…):")?.trim()
    if (!of) return
    try {
      const r = await fetch(`/admin/jobs/${encodeURIComponent(job.id)}/close-duplicate`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ of }) })
      const body = (await r.json().catch(() => ({}))) as any
      if (!r.ok) throw new Error(body?.error ?? `HTTP ${r.status}`)
      toast.success(body?.job?.state?.next_action?.label ?? "Closed")
      onChanged()
    } catch (err: any) {
      toast.error(err?.message ?? "Couldn't close it")
    }
  }

  // Collected at the counter (a gang sheet), or nothing to print, buy or post.
  // A staff choice: custom lines can't tell a gang sheet from a garment job.
  // Not offered once the order has shipped (the normal stages finish it).
  const canClose =
    !!orderId && job.order?.status !== "canceled" && !["shipped", "delivered"].includes(job.order?.tracks.downstream ?? "")
  const close = async () => {
    if (!orderId) return
    const ok = window.confirm(
      "Close this job? Use it when the customer has collected it, or there's nothing to make or send.\n\n" +
        "Artwork, Blanks, Production, Shipped and Delivered are all ticked off in one go. The customer gets no email. Money still owing stays on Chase balance."
    )
    if (!ok) return
    try {
      await closeJob(orderId)
      toast.success("Job closed")
      onChanged()
    } catch (err: any) {
      toast.error(err?.message ?? "Couldn't close the job")
    }
  }

  // Verbs that apply to this job, in one place. Each opens the existing tool
  // over the job; nothing is shown when it doesn't apply.
  const verbs: { key: Verb; label: string }[] = order
    ? [
        ...(decorated ? [{ key: "proof" as const, label: "Proof" }] : []),
        { key: "money" as const, label: "Invoice & pay" },
        { key: "blanks" as const, label: "Blanks" },
        { key: "stage" as const, label: "Change stage" },
      ]
    : []

  // The customer's card. Walk-in jobs (email nulled by the builder) and jobs
  // with no customer record fall back to a customer search on the name.
  const customerSearch = job.customer.company ?? job.customer.name
  const customerHref =
    job.customer.id && job.customer.email
      ? `/app/customers/${job.customer.id}`
      : customerSearch
        ? `/app/customers?q=${encodeURIComponent(customerSearch)}`
        : null
  const customerLink = (text: ReactNode, className = "hover:underline") =>
    customerHref ? <AppLink className={className} href={customerHref} title="Open customer">{text}</AppLink> : text

  return (
    <div className="flex flex-col gap-y-3">
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <Container className="flex flex-col gap-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-x-4">
          <JobNumber job={job} big />
          <div className="min-w-0">
            <Heading level="h1" className="truncate">
              {job.order?.rush_tier ? <Badge color="red" className="mr-2 align-middle">{job.order.rush_tier === "express" ? "Express" : "Priority"}</Badge> : null}
              {customerLink(job.customer.name ?? job.customer.email ?? "Customer")}
              {job.quote?.subject ? <span className="text-ui-fg-subtle font-normal"> · {job.quote.subject}</span> : null}
            </Heading>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ui-fg-subtle">
              {job.customer.email ? <a className="hover:underline" href={`mailto:${job.customer.email}`}>{job.customer.email}</a> : <span className="text-ui-tag-orange-text">No email yet</span>}
              {job.customer.phone ? <a className="hover:underline" href={`tel:${job.customer.phone}`}>{job.customer.phone}</a> : null}
              {job.customer.company ? <span>{customerLink(job.customer.company)}</span> : null}
              <span>
                Owner: {job.owner?.label ?? "unassigned"}
                {!job.owner ? <button type="button" className="ml-1.5 font-medium text-ui-fg-interactive hover:underline" onClick={() => takeJob(job.id, onChanged).then(onChanged, () => undefined)}>Take it</button> : null}
              </span>
              {viewers.length ? (
                <span className="inline-flex items-center gap-1 text-ui-tag-green-text">
                  <span className="inline-block h-2 w-2 rounded-full bg-ui-tag-green-icon" />
                  {viewers.join(", ")} {viewers.length === 1 ? "is" : "are"} also in this job
                </span>
              ) : null}
              {/* The job number box shows the order #, or the quote ref before there's an order. */}
              {job.quote && job.order ? <span>{job.quote.public_id}</span> : null}
              {job.order?.po_number ? <span>PO {job.order.po_number}</span> : null}
              {job.order?.po_document ? (
                <a href={job.order.po_document.url} target="_blank" rel="noreferrer" className="text-ui-fg-interactive underline">
                  PO document
                </a>
              ) : null}
              {job.order?.rush_request ? <span className="font-medium text-ui-tag-orange-text">Rush requested ({job.order.rush_request.tier}{job.order.rush_request.needed_by ? `, by ${fmtDate(job.order.rush_request.needed_by)}` : ""}) · price not agreed</span> : null}
              {job.order?.on_account ? <span>On account{job.order.on_account.due_at ? ` · due ${fmtDate(job.order.on_account.due_at)}` : ""}</span> : null}
              {job.order?.cost_centre ? <span>Cost centre {job.order.cost_centre}</span> : null}
              <NeededBy job={job} onChanged={onChanged} />
            </div>
          </div>
          </div>
          <div className="flex gap-x-6 text-right">
            {!job.order ? (
              <div><Text size="xsmall" className="text-ui-fg-muted">QUOTED</Text><Text weight="plus">{fmtMoney(job.money.quoted, cur)}</Text></div>
            ) : (
              <>
                <div><Text size="xsmall" className="text-ui-fg-muted">TOTAL</Text><Text weight="plus">{fmtMoney(job.money.order_total, cur)}</Text></div>
                <div>
                  <Text size="xsmall" className="text-ui-fg-muted">OWING</Text>
                  <Text weight="plus" className={job.money.outstanding ? "text-ui-tag-red-text" : ""}>{fmtMoney(job.money.outstanding ?? 0, cur)}</Text>
                </div>
              </>
            )}
          </div>
        </div>

        <ol aria-label="Job phases" className="grid grid-cols-9 gap-1.5 list-none p-0 m-0">
          {JOB_PHASES.map((p) => {
            const step = job.state.steps.find((s) => s.key === p.key)
            const current = job.state.phase === p.key
            const due = p.key === "production" && job.order?.production_due_date ? `due out ${fmtDate(job.order.production_due_date)}` : null
            return (
              <li key={p.key} className={`border-t-4 pt-1.5 ${step?.done ? (current ? "border-ui-fg-interactive" : "border-ui-tag-green-icon") : "border-ui-border-base text-ui-fg-muted"}`}>
                <Text size="xsmall" weight={current ? "plus" : "regular"}>{p.label}</Text>
                <Text size="xsmall" className="text-ui-fg-muted">{step?.at ? fmtDate(step.at) : due ?? "—"}</Text>
              </li>
            )
          })}
        </ol>

        {/* ── Action bar: the next step once, then the verbs that apply ── */}
        {!job.state.lost ? (
          <div className={`flex flex-wrap items-center gap-2 rounded-md px-4 py-3 ${job.state.waiting_on === "us" ? "bg-ui-tag-red-bg" : "bg-ui-bg-subtle"}`}>
            {wait ? (
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${wait.bg}`}>
                {wait.label}{job.state.days ? ` · ${job.state.days} business day${job.state.days === 1 ? "" : "s"}` : ""}
              </span>
            ) : null}
            {action.kind !== "none" ? (
              <Button size="base" isLoading={busy === action.kind} disabled={!!busy} onClick={() => runAction(action.kind)}>
                {action.label}
              </Button>
            ) : (
              <Badge color="green">{action.label}</Badge>
            )}
            {verbs.length ? <span className="mx-1 h-6 w-px bg-ui-border-base" /> : null}
            {verbs.map((v) => (
              <Button key={v.key} size="small" variant="secondary" onClick={() => setVerb(v.key)}>{v.label}</Button>
            ))}
            {canClose ? (
              <Button size="small" variant="secondary" title="Collected, or nothing to make or send: ticks off every stage in one go" onClick={close}>Close job</Button>
            ) : null}
            {job.quote && !job.order ? (
              job.quote.has_job_pricer ? (
                <Button size="small" variant="secondary" asChild><AppLink href={pricerHref(job.quote.id)}>Edit in pricer</AppLink></Button>
              ) : (
                <Button size="small" variant="secondary" onClick={() => { setOpen((o) => ({ ...o, quote: true })); setTimeout(() => document.getElementById("job-quote")?.scrollIntoView({ behavior: "smooth" }), 50) }}>Edit quote</Button>
              )
            ) : null}
            {job.quote && !job.order ? (
              <Button
                size="small"
                variant="secondary"
                title="Opens the Job pricer with cost and margin hidden, to build the quote with the customer watching"
                onClick={() => { setCustomerView(true); go(pricerHref(job.quote!.id)) }}
              >
                Build with customer
              </Button>
            ) : null}
            <div className="ml-auto">
              <DropdownMenu>
                <DropdownMenu.Trigger asChild>
                  <Button size="small" variant="secondary">More ▾</Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content align="end" className="min-w-[220px]">
                  {order ? <DropdownMenu.Item onClick={() => setVerb("dsp")}>Send to DSP</DropdownMenu.Item> : null}
                  {order ? <DropdownMenu.Item onClick={() => setVerb("drive")}>Drive folder</DropdownMenu.Item> : null}
                  {order ? (
                    <DropdownMenu.Item onClick={() => (go(`/app/orders/${job.order!.id}`))}>
                      Medusa order page (refund, edit, cancel)
                    </DropdownMenu.Item>
                  ) : null}
                  <DropdownMenu.Item onClick={() => setVerb("task")}>Add a task</DropdownMenu.Item>
                  <DropdownMenu.Item onClick={copyJobLink}>Copy job link</DropdownMenu.Item>
                  {job.quote && !order ? (
                    <DropdownMenu.Item onClick={closeAsDuplicate}>Close: handled on another job</DropdownMenu.Item>
                  ) : null}
                </DropdownMenu.Content>
              </DropdownMenu>
            </div>
            {action.blockers?.length || job.flags.length ? (
              <Text size="small" className="basis-full text-ui-fg-subtle">
                {action.blockers?.length ? `Not ready: ${action.blockers.join("; ")}.` : job.flags.map((f) => f.label).join(" · ")}
              </Text>
            ) : null}
          </div>
        ) : (
          job.quote?.duplicate_of ? (
            <Badge color="grey" className="w-fit">
              Handled on <AppLink className="underline" href={`/app/jobs?job=${encodeURIComponent(job.quote.duplicate_of)}`}>{job.quote.duplicate_of_label}</AppLink>
            </Badge>
          ) : (
            <Badge color="grey">Closed</Badge>
          )
        )}
      </Container>

      {/* ── Job (left) + diary (right) ─────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-y-3">
          {!movedDismissed ? (
            <Container className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-ui-bg-subtle py-2 text-sm">
              <Text size="small" weight="plus">What moved:</Text>
              <Text size="small" className="text-ui-fg-subtle">Deposit, invoice and pay links → <b>Invoice &amp; pay</b> · Stage tracks → <b>Change stage</b> · Activity → the diary on the right · Tabs → the sections below (click a heading to open it).</Text>
              <Button size="small" variant="transparent" className="ml-auto" onClick={() => { storage.set(MOVED_KEY, "1"); setMovedDismissed(true) }}>Got it</Button>
            </Container>
          ) : null}

          {convertOpen && job.quote && !job.order ? (
            <ConvertAddressForm
              quote={{ id: job.quote.id, contact_name: job.customer.name, contact_phone: job.customer.phone, company: job.customer.company, metadata: job.address.shipping ? { delivery_address: job.address.shipping } : null }}
              onDone={() => { setConvertOpen(false); onChanged() }}
              onCancel={() => setConvertOpen(false)}
            />
          ) : null}

          {/* ── Lines, with the money under them ─────────────────────── */}
          <Container className="p-0" id="job-lines" tabIndex={-1}>
            <SectionHead title="Lines" summary={`${job.lines.reduce((n, l) => n + l.quantity, 0)} units${job.pricing?.saved_at ? ` · priced in Job pricer ${fmtDate(job.pricing.saved_at)}` : ""}`} />
            <div className="overflow-x-auto px-6 pb-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-ui-fg-muted text-xs">
                    <th className="py-1 font-medium" colSpan={2}>ITEM</th>
                    <th className="py-1 text-right font-medium">QTY</th>
                    <th className="py-1 text-right font-medium">EACH</th>
                    {showMargin ? <th className="py-1 text-right font-medium">MARGIN</th> : null}
                    <th className="py-1 text-right font-medium">TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {job.lines.map((l) => (
                    <tr key={l.id} className="border-t border-ui-border-base align-top">
                      <td className="py-2 pr-2 w-10">{l.thumbnail ? <img src={l.thumbnail} alt="" className="h-9 w-9 rounded-sm object-cover" /> : null}</td>
                      <td className="py-2">
                        <span className="font-medium">{l.title}</span>{l.decorated ? <Badge size="2xsmall" className="ml-1">decorated</Badge> : null}{l.sample ? <Badge size="2xsmall" color="green" className="ml-1">Sample</Badge> : null}
                        {l.sizes ? <span className="block text-xs text-ui-fg-subtle">{l.sizes}</span> : null}
                        {l.subtitle && !l.sizes ? <span className="block text-xs text-ui-fg-subtle">{l.subtitle}</span> : null}
                        {l.description && l.description !== l.subtitle ? <span className="block text-xs text-ui-fg-subtle">{l.description}</span> : null}
                        {l.sizes_pending ? <Badge size="2xsmall" color="orange" className="mt-1">Sizes to confirm</Badge> : null}
                        {l.sizes_pending && job.order ? <EnterSizes orderId={job.order.id} lineItemId={l.line_ids[0]} quantity={l.quantity} onDone={onChanged} /> : null}
                      </td>
                      <td className="py-2 text-right tabular-nums">{l.quantity}</td>
                      <td className="py-2 text-right tabular-nums whitespace-nowrap">
                        {fmtMoney(l.unit_price, cur)}{l.unit_price_max != null && l.unit_price != null && l.unit_price_max > l.unit_price ? `–${fmtMoney(l.unit_price_max, cur)}` : ""}
                      </td>
                      {showMargin ? <td className="py-2 text-right tabular-nums">{l.margin_pct != null ? <Badge size="2xsmall" color={l.margin_pct >= 40 ? "green" : l.margin_pct >= 25 ? "orange" : "red"}>{Math.round(l.margin_pct)}%</Badge> : <span className="text-ui-fg-muted">—</span>}</td> : null}
                      <td className="py-2 text-right font-medium tabular-nums">{fmtMoney(l.total, cur)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="text-sm">
                  <tr className="border-t-2 border-ui-border-base">
                    <td colSpan={showMargin ? 5 : 4} className="pt-2 text-right text-ui-fg-subtle">{job.order ? "Total inc GST" : "Quoted"}</td>
                    <td className="pt-2 text-right font-medium tabular-nums">{fmtMoney(job.order ? job.money.order_total : job.money.quoted, cur)}</td>
                  </tr>
                  {job.order ? (
                    <>
                      <tr><td colSpan={showMargin ? 5 : 4} className="text-right text-ui-fg-subtle">Paid</td><td className="text-right tabular-nums">{fmtMoney(job.money.paid, cur)}</td></tr>
                      <tr><td colSpan={showMargin ? 5 : 4} className="text-right text-ui-fg-subtle">Owing</td><td className={`text-right font-medium tabular-nums ${job.money.outstanding ? "text-ui-tag-red-text" : ""}`}>{fmtMoney(job.money.outstanding ?? 0, cur)}</td></tr>
                    </>
                  ) : null}
                </tfoot>
              </table>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ui-fg-subtle">
                {job.order ? (
                  <span>
                    {job.money.deposit_required_cents > 0 ? `Deposit ${fmtMoney(job.money.deposit_required_cents / 100, cur)} ${job.money.deposit_paid ? "paid" : "not paid"}` : "No deposit asked"}
                    {job.money.open_payment_link ? ` · pay link open since ${fmtDate(job.money.open_payment_link.created_at)}` : ""}
                  </span>
                ) : null}
                {customerView ? null : job.pricing ? (
                  <span>
                    Cost ex GST {fmtMoney(job.pricing.cost_ex, cur)} · est. profit {fmtMoney(job.pricing.margin_ex, cur)}{job.pricing.margin_pct != null ? ` (${Math.round(job.pricing.margin_pct)}%)` : ""}
                    {job.pricing.unknown_cost_count ? ` · ${job.pricing.unknown_cost_count} line${job.pricing.unknown_cost_count === 1 ? "" : "s"} with no known cost` : ""}
                    {job.pricing.stale ? " · total changed since pricing" : ""}
                  </span>
                ) : (
                  <span>Cost not tracked{job.quote ? " — price it in the Job pricer to see margin" : ""}</span>
                )}
                <span className="ml-auto flex items-center gap-3">
                  {job.pricing || customerView ? <CustomerViewToggle /> : null}
                  {job.quote && !job.order && job.quote.has_job_pricer ? (
                    <AppLink className="text-ui-fg-interactive hover:underline" href={pricerHref(job.quote.id)}>Edit in pricer</AppLink>
                  ) : null}
                </span>
              </div>
            </div>
          </Container>

          {/* ── Artwork ───────────────────────────────────────────────── */}
          <Container className="p-0">
            <SectionHead
              title="Artwork"
              summary={order && job.order ? `${ARTWORK_STAGE_LABEL[job.order.tracks.artwork]}${job.order.tracks.artwork === "awaiting_approval" ? " · proof sent" : ""}` : job.quote?.design_approval_status ? `Design approval: ${job.quote.design_approval_status}` : "No design approval sent yet"}
              open={open.artwork}
              onToggle={() => toggle("artwork")}
            />
            {open.artwork ? (
              order ? (
                <Flat>
                  <ProofPins orderId={order.id} />
                  <BrandKitLine order={order} />
                  <Mount W={W.OrderCustomizerDownloads} order={order} />
                  <Mount W={W.OrderCustomizerPrintDetails} order={order} />
                  <Mount W={W.OrderDtfGangsheet} order={order} />
                  <Mount W={W.OrderScreenColourCheck} order={order} />
                  <Mount W={W.OrderVectorizationFlag} order={order} />
                </Flat>
              ) : (
                <div className="px-6 pb-4">
                  <Text size="small" className="text-ui-fg-subtle">Design in the Studio and send the approval link from the Quote section below.</Text>
                </div>
              )
            ) : null}
          </Container>

          {/* ── Quote: email, status, lines, Studio, mood board ───────── */}
          {job.quote ? (
            <Container className="p-0" id="job-quote">
              <SectionHead
                title="Quote"
                summary={job.order ? `${job.quote.public_id} · converted to order #${job.order.display_id ?? ""} — line changes go on with “Update order”` : `${job.quote.public_id} · ${job.quote.status}${job.quote.design_approval_status ? ` · design ${job.quote.design_approval_status.replace(/_/g, " ")}` : ""}`}
                open={open.quote}
                onToggle={() => toggle("quote")}
              />
              {open.quote ? (
                <div className="px-6 pb-4">
                  {/* Remount on a delivery switch: pickup ↔ delivery changes what the order owes in postage. */}
                  <QuoteTools key={`${job.quote.id}:${job.order?.delivery_method ?? ""}`} quoteId={job.quote.id} onChanged={onChanged} />
                </div>
              ) : null}
            </Container>
          ) : null}

          {/* ── Production ────────────────────────────────────────────── */}
          <Container className="p-0">
            <SectionHead
              title="Production"
              summary={job.order ? `Artwork ${ARTWORK_STAGE_LABEL[job.order.tracks.artwork].toLowerCase()} · Blanks ${BLANKS_STAGE_LABEL[job.order.tracks.blanks].toLowerCase()} · ${DOWNSTREAM_STAGE_LABEL[job.order.tracks.downstream]}${job.order.production_due_date ? ` · due out ${fmtDate(job.order.production_due_date)}` : ""}` : "Starts when the order is created"}
              open={open.production}
              onToggle={() => toggle("production")}
            />
            {open.production && order ? (
              <Flat>
                <Mount W={W.OrderProductionStage} order={order} />
                <Mount W={W.OrderPrintRecipes} order={order} />
                <Mount W={W.OrderProductionPhotos} order={order} />
                <Mount W={W.OrderRejects} order={order} />
                <Mount W={W.OrderPackingCheck} order={order} />
                <CustomerRequests jobId={order.id} />
              </Flat>
            ) : null}
          </Container>

          {/* ── Delivery ──────────────────────────────────────────────── */}
          <Container className="p-0">
            <SectionHead
              title="Delivery"
              tag={<JobNumber job={job} />}
              summary={addressLine(job)}
              tone={job.address.placeholder || (!job.address.shipping && !!job.order) ? "warn" : undefined}
              open={open.delivery}
              onToggle={() => toggle("delivery")}
            />
            {open.delivery ? (
              <>
                <DeliveryAddress job={job} onChanged={onChanged} />
                {order ? <TeamOrder order={order} /> : null}
                {order ? <LineNames order={order as any} /> : null}
                {order ? <SizingKitNote order={order as any} /> : null}
                {order ? <SplitDeliveryNote order={order} /> : null}
                {order ? <HomeDeliveryNote order={order} /> : null}
                {order ? (
                  <Flat>
                    <Mount W={W.OrderShippingDecision} order={order} />
                    <Mount W={W.OrderFulfillmentContext} order={order} />
                    <Mount W={W.OrderAscolourDropship} order={order} />
                    <Mount W={W.OrderAussiePacificDropship} order={order} />
                    <Mount W={W.OrderBottleShopDropship} order={order} />
                    <Mount W={W.OrderAuspostParcels} order={order} />
                    <Mount W={W.OrderDriveFolder} order={order} />
                  </Flat>
                ) : null}
              </>
            ) : null}
          </Container>

          {/* ── Owner, CC, feedback ───────────────────────────────────── */}
          {order ? (
            <Container className="p-0">
              <SectionHead title="Owner & CC" summary={`Owner ${job.owner?.label ?? "unassigned"}`} open={open.people} onToggle={() => toggle("people")} />
              {open.people ? (
                <Flat>
                  <Mount W={W.OrderOwner} order={order} />
                  <Mount W={W.OrderWatchers} order={order} />
                  <Mount W={W.OrderNps} order={order} />
                </Flat>
              ) : null}
            </Container>
          ) : null}
          {order ? <OrgRangePanel key={order.id} orderId={order.id} /> : null}
        </div>

        <Diary job={job} onChanged={onChanged} draft={draft} />
      </div>

      {/* ── A verb's tool, opened over the job ─────────────────────────── */}
      <Drawer open={!!verb} onOpenChange={(o) => { if (!o) { setVerb(null); onChanged() } }}>
        <Drawer.Content className={verb === "proof" ? "max-w-4xl" : "max-w-2xl"}>
          <Drawer.Header>
            <Drawer.Title>{verb ? VERB_TITLE[verb] : ""}</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-y-3 overflow-y-auto">
            {order && verb === "proof" ? <Mount W={W.OrderCustomizerDownloads} order={order} /> : null}
            {order && verb === "money" ? (
              <>
                <Mount W={W.OrderEmailInvoice} order={order} />
                <Mount W={W.OrderDeposit} order={order} />
              </>
            ) : null}
            {order && verb === "blanks" ? (
              <>
                <Mount W={W.OrderAscolourDropship} order={order} />
                <Mount W={W.OrderAussiePacificDropship} order={order} />
                <Text size="small" className="text-ui-fg-subtle">
                  Sending to AS Colour or Aussie Pacific marks the blanks as ordered. Ordering from anyone else? Log the supplier and reference in the diary, then set Blanks to Ordered in Change stage.
                </Text>
              </>
            ) : null}
            {order && verb === "stage" ? <Mount W={W.OrderProductionStage} order={order} /> : null}
            {order && verb === "dsp" ? <DspPackPanel jobId={job.id} /> : null}
            {order && verb === "drive" ? <Mount W={W.OrderDriveFolder} order={order} /> : null}
            {verb === "task" ? (
              <TaskQuickAdd
                anchor={job.order ? "order_id" : "quote_id"}
                anchorId={job.order?.id ?? job.quote!.id}
                title="Tasks"
                helpBody="One-off work tied to this job. Open tasks are pinned at the top of the diary."
              />
            ) : null}
          </Drawer.Body>
        </Drawer.Content>
      </Drawer>
    </div>
  )
}

/** The customer's own date: "needed by Mon 3 Nov", click to set or change. */
function NeededBy({ job, onChanged }: { job: JobView; onChanged: () => void }) {
  const current = job.order?.needed_by ?? job.quote?.needed_by ?? null
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(current ?? "")
  const risk = job.flags.find((f) => f.kind === "late" || f.kind === "at_risk")?.kind
  const save = async (date: string | null) => {
    try {
      const r = await fetch(`/admin/jobs/${encodeURIComponent(job.id)}/needed-by`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date }) })
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as any)?.error ?? `HTTP ${r.status}`)
      setEditing(false)
      onChanged()
    } catch (err: any) {
      toast.error(err?.message ?? "Couldn't save the date")
    }
  }
  if (editing) {
    return (
      <span className="inline-flex items-center gap-1">
        <Input id="job-needed-by" type="date" size="small" value={value} onChange={(e) => setValue(e.target.value)} />
        <Button size="small" onClick={() => save(value || null)}>Save</Button>
        <Button size="small" variant="transparent" onClick={() => setEditing(false)}>Cancel</Button>
      </span>
    )
  }
  return (
    <button type="button" className={`hover:underline ${risk === "late" ? "text-ui-tag-red-text font-medium" : risk === "at_risk" ? "text-ui-tag-orange-text font-medium" : ""}`} onClick={() => setEditing(true)}>
      {current ? `Needed by ${new Date(`${current}T00:00:00`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}${risk === "late" ? " · late" : risk === "at_risk" ? " · at risk" : ""}` : "Needed by: not set"}
    </button>
  )
}

/**
 * The job's ship-to, with Edit. Writes the quote (convert reads it) and the
 * order's shipping address. Offers the customer's saved address in one click —
 * editing the customer record alone never touches an order already placed.
 */
function DeliveryAddress({ job, onChanged }: { job: JobView; onChanged: () => void }) {
  const a = job.address.shipping
  const isPickup = (job.order ? job.order.delivery_method : job.quote?.delivery_method) === "pickup"
  const [editing, setEditing] = useState(false)
  const [pickup, setPickup] = useState(isPickup)
  const [addr, setAddr] = useState<AddressDraft>(blankAddress())
  const [saved, setSaved] = useState<Record<string, any> | null>(null)
  const [busy, setBusy] = useState(false)

  const start = () => {
    setPickup(isPickup)
    setAddr(a && !job.address.placeholder ? toAddressDraft(a, job.customer.phone ?? "") : blankAddress(job.customer.phone ?? ""))
    setEditing(true)
    if (job.customer.id) {
      void fetch(`/admin/customers/${job.customer.id}?fields=*addresses`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: any) => {
          const list = (j?.customer?.addresses ?? []) as any[]
          setSaved(list.find((x) => x.is_default_shipping) ?? list[0] ?? null)
        })
        .catch(() => {})
    }
  }

  const save = async () => {
    setBusy(true)
    try {
      const r = await fetch(`/admin/jobs/${encodeURIComponent(job.id)}/address`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pickup ? { pickup: true } : { shipping_address: addressPayload(addr) }),
      })
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as any)?.error ?? `HTTP ${r.status}`)
      toast.success(pickup ? "Set to pick up" : "Delivery address saved")
      setEditing(false)
      onChanged()
    } catch (err: any) {
      toast.error(err?.message ?? "Couldn't save the address")
    } finally {
      setBusy(false)
    }
  }

  if (editing) {
    return (
      <div className="px-6 pb-4 flex flex-col gap-y-2">
        {saved?.address_1 ? (
          <Button size="small" variant="secondary" className="self-start" onClick={() => { setPickup(false); setAddr(toAddressDraft(saved, addr.phone)) }}>
            Use saved address: {[saved.address_1, saved.city, saved.postal_code].filter(Boolean).join(", ")}
          </Button>
        ) : null}
        <AddressFields addr={addr} onChange={setAddr} pickup={pickup} onPickup={setPickup} />
        <div className="flex justify-end gap-x-2">
          <Button size="small" variant="secondary" onClick={() => setEditing(false)} disabled={busy}>Cancel</Button>
          <Button size="small" isLoading={busy} disabled={busy || (!pickup && !addressComplete(addr))} onClick={save}>Save address</Button>
        </div>
      </div>
    )
  }
  return (
    <div className="px-6 pb-4 flex items-start justify-between gap-3">
      {isPickup ? (
        <Text size="small">Pick up from the studio</Text>
      ) : a && !job.address.placeholder ? (
        <Text size="small" className="whitespace-pre-line">
          {[a.name, a.company, streetLine(a), [a.city, a.province, a.postal_code].filter(Boolean).join(" "), a.phone, job.customer.email].filter(Boolean).join("\n")}
        </Text>
      ) : (
        <Text size="small" className="text-ui-tag-orange-text">{job.address.placeholder ? "Studio placeholder — ask the customer for the delivery address" : "No delivery address on file"}</Text>
      )}
      <div className="flex shrink-0 gap-x-2">
        {a && !isPickup && !job.address.placeholder ? (
          <Button size="small" variant="secondary" asChild>
            <a href={mapsUrl(a)} target="_blank" rel="noreferrer">Google Maps</a>
          </Button>
        ) : null}
        <Button size="small" variant="secondary" onClick={start}>{a && !job.address.placeholder ? "Edit" : "Add address"}</Button>
      </div>
    </div>
  )
}

/** The job's number the way staff say it: the order's #, or the quote's ref before there's an order. */
function JobNumber({ job, big }: { job: JobView; big?: boolean }) {
  const no = job.order ? `#${job.order.display_id ?? ""}` : job.quote?.public_id
  if (!no) return null
  return (
    <span
      title="Job number"
      className={`inline-flex shrink-0 items-baseline gap-x-1.5 whitespace-nowrap rounded-md bg-ui-fg-base font-black tabular-nums text-ui-bg-base ${big ? "px-3 py-2 text-3xl leading-none" : "px-2 py-0.5 text-base"}`}
    >
      <span className={`font-semibold uppercase tracking-wider opacity-70 ${big ? "text-sm" : "text-[10px]"}`}>Job</span>
      {no}
    </span>
  )
}

/** A section's one-line summary; click the row to open the tools under it. */
function SectionHead({ title, tag, summary, open, onToggle, tone }: { title: string; tag?: ReactNode; summary: string; open?: boolean; onToggle?: () => void; tone?: "warn" }) {
  const inner = (
    <>
      <Heading level="h2" className="shrink-0">{title}</Heading>
      {tag}
      <Text size="small" className={`min-w-0 flex-1 truncate ${tone === "warn" ? "text-ui-tag-orange-text" : "text-ui-fg-subtle"}`}>{summary}</Text>
      {onToggle ? <span className="text-ui-fg-muted text-xs">{open ? "▴" : "▾"}</span> : null}
    </>
  )
  return onToggle ? (
    <button type="button" onClick={onToggle} className="flex w-full items-baseline gap-3 px-6 py-3 text-left hover:bg-ui-bg-subtle-hover">
      {inner}
    </button>
  ) : (
    <div className="flex items-baseline gap-3 px-6 py-3">{inner}</div>
  )
}

/** The existing tools, without their own card chrome, stacked inside a section. */
const Flat = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col [&>*]:!rounded-none [&>*]:!shadow-none [&>*]:border-t [&>*]:border-ui-border-base">{children}</div>
)

const addressLine = (job: JobView) => {
  const a = job.address.shipping
  const method = job.order?.delivery_method ? `${job.order.delivery_method} · ` : ""
  if (job.address.placeholder) return `${method}Studio placeholder — ask the customer`
  if (!a) return job.order ? `${method}No delivery address on file` : "Address is asked for at conversion"
  return `${method}${[a.name, a.address_1, a.city, a.province, a.postal_code].filter(Boolean).join(", ")}`
}

// ── Diary ───────────────────────────────────────────────────────────────────

type DiaryItem = { kind: "row"; row: JobActivity } | { kind: "updates"; key: string; rows: JobActivity[] }

/** Runs of two or more routine rows fold into one "N updates" line. */
function foldUpdates(activity: JobActivity[]): DiaryItem[] {
  const out: DiaryItem[] = []
  let run: JobActivity[] = []
  const flush = () => {
    if (run.length === 1) out.push({ kind: "row", row: run[0] })
    else if (run.length > 1) out.push({ kind: "updates", key: `${run[0].at}-${run.length}`, rows: run })
    run = []
  }
  for (const a of activity) {
    if (UPDATE_KINDS.has(a.kind)) run.push(a)
    else {
      flush()
      out.push({ kind: "row", row: a })
    }
  }
  flush()
  return out
}

const send = async (path: string, method: "POST" | "PATCH", body: Record<string, unknown>) => {
  const res = await fetch(path, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((json as any)?.error ?? (json as any)?.message ?? `HTTP ${res.status}`)
  return json
}

function Diary({ job, onChanged, draft }: { job: JobView; onChanged: () => void; draft: { text: string; n: number } | null }) {
  const [text, setText] = useState("")
  useEffect(() => {
    if (draft) setText(draft.text)
  }, [draft])
  const [busy, setBusy] = useState<string | null>(null)
  const [followUp, setFollowUp] = useState("")
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const to = job.customer.email
  const lastAnswer = threadTimes(job.activity).answers.sort().at(-1) ?? ""
  const openTasks = job.tasks.filter((t) => t.status === "open" || t.status === "in_progress")
  const diaryRef = useRef<HTMLUListElement>(null)
  useFlip(diaryRef, job.id)

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
      onChanged()
      return true
    } catch (err: any) {
      toast.error(err?.message ?? "Failed")
      return false
    } finally {
      setBusy(null)
    }
  }

  const reply = async (channel: "email" | "note") => {
    if (!text.trim()) return
    const done = await run(channel, () => send(`/admin/jobs/${encodeURIComponent(job.id)}/reply`, "POST", { channel, body: text.trim() }), channel === "email" ? `Emailed ${to}` : "Logged")
    if (done) setText("")
  }

  const row = (a: JobActivity, i: number) => {
    const tag = ACTIVITY_TAG[a.kind]
    const unanswered = a.kind === "email_in" && a.at > lastAnswer
    return (
      <li key={`${a.at}-${i}`} data-flip={`${a.at}|${a.kind}|${a.title}`} className={`flex gap-3 py-2 text-sm ${unanswered ? "-mx-2 rounded-md bg-ui-tag-orange-bg px-2" : ""}`}>
        <span className="w-20 shrink-0 text-ui-fg-muted text-xs pt-0.5">{fmtWhen(a.at)}</span>
        <span className="min-w-0 flex-1">
          <span className={`mr-1.5 rounded-sm px-1.5 py-0.5 text-[10px] font-semibold ${tag.cls}`}>{tag.label}</span>
          <span className="font-medium">{a.title}</span>
          {a.actor && a.kind !== "email_in" ? <span className="text-ui-fg-muted"> · {a.actor.replace(/^(staff-email:|staff-note:|email:)/, "")}</span> : null}
          {a.detail ? <span className="block whitespace-pre-wrap break-words text-ui-fg-subtle mt-0.5">{a.detail}</span> : null}
          {a.thumbnail_url ? <img src={a.thumbnail_url} alt="" className="mt-1 h-16 rounded-sm" /> : null}
          {a.attachments?.length ? (
            <span className="mt-1 flex flex-wrap gap-2">
              {a.attachments.map((f) => (
                <a key={f.url} href={f.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full flex-col gap-1 text-ui-fg-interactive text-xs hover:underline">
                  {/\.(png|jpe?g|gif|webp|svg)$/i.test(f.name) ? <img src={f.url} alt="" className="h-16 w-fit rounded-sm" /> : null}
                  <span className="break-all">{f.name}</span>
                </a>
              ))}
            </span>
          ) : null}
        </span>
      </li>
    )
  }

  return (
    <aside className="flex min-w-0 flex-col gap-y-3 xl:sticky xl:top-4 xl:self-start">
      <Container className="flex flex-col gap-y-2">
        <Text size="xsmall" className="text-ui-fg-muted">{to ? `REPLY TO ${to.toUpperCase()}, OR LOG A CALL` : "NO CUSTOMER EMAIL · LOG A CALL OR NOTE"}</Text>
        <Textarea id="job-reply" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={to ? "Hi … (replies land back on this job)" : "What happened?"} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="small" variant="secondary" isLoading={busy === "note"} disabled={!!busy || !text.trim()} onClick={() => reply("note")}>Log call / note</Button>
          {to ? <Button size="small" isLoading={busy === "email"} disabled={!!busy || !text.trim()} onClick={() => reply("email")}>Send email</Button> : null}
        </div>
        <div className="flex items-center gap-2 border-t border-ui-border-base pt-2">
          <Text size="small" className="text-ui-fg-subtle shrink-0">Follow up on</Text>
          <Input id="job-follow-up" type="date" size="small" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
          <Button
            size="small"
            variant="secondary"
            isLoading={busy === "follow"}
            disabled={!!busy || !followUp}
            onClick={async () => {
              const done = await run("follow", () => send(`/admin/jobs/${encodeURIComponent(job.id)}/follow-up`, "POST", { date: followUp, note: text.trim() || undefined }), "Follow-up set")
              if (done) setFollowUp("")
            }}
          >
            Set
          </Button>
        </div>
      </Container>

      {openTasks.length ? (
        <div className="flex flex-col gap-y-1.5">
          {openTasks.map((t) => (
            <div key={t.id} className="flex items-center gap-2 rounded-md border border-dashed border-ui-tag-orange-border bg-ui-bg-base px-3 py-2 text-sm">
              <Badge size="2xsmall" color="orange">{t.follow_up ? "Follow-up" : "Task"}</Badge>
              <span className="min-w-0 flex-1 truncate">{t.title}{t.due_at ? <span className="text-ui-fg-muted"> · {fmtDate(t.due_at)}</span> : null}</span>
              <Button size="small" variant="transparent" isLoading={busy === t.id} disabled={!!busy} onClick={() => run(t.id, () => send(`/admin/tasks/${t.id}`, "PATCH", { status: "done" }), "Done")}>
                Done
              </Button>
            </div>
          ))}
        </div>
      ) : null}

      <Container>
        <ul ref={diaryRef} className="divide-y divide-ui-border-base">
          {foldUpdates(job.activity).map((item, i) =>
            item.kind === "row" ? (
              row(item.row, i)
            ) : open[item.key] ? (
              <li key={item.key}>
                <button type="button" className="py-2 text-xs text-ui-fg-muted hover:underline" onClick={() => setOpen((s) => ({ ...s, [item.key]: false }))}>
                  Hide {item.rows.length} updates ▴
                </button>
                <ul className="divide-y divide-ui-border-base">{item.rows.map((a, j) => row(a, j))}</ul>
              </li>
            ) : (
              <li key={item.key}>
                <button type="button" className="py-2 text-sm text-ui-fg-muted hover:underline" onClick={() => setOpen((s) => ({ ...s, [item.key]: true }))}>
                  {item.rows.length} updates ▸
                </button>
              </li>
            )
          )}
        </ul>
      </Container>
    </aside>
  )
}
