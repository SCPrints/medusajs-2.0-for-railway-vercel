import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Sparkles } from "@medusajs/icons"
import { Badge, Button, Container, FocusModal, Heading, Input, Text, toast } from "@medusajs/ui"
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router-dom"

import { tinted, NAV_COLOR } from "../../lib/nav-tint"
import { JOB_METHODS, METHOD_COLOUR } from "../../../lib/job-methods"
import { TODAY_QUEUES, type TodayQueue, type TodayRow, type TodayView } from "../../../lib/job-today"
import { EMAILS_CUSTOMER, ONE_CLICK, performNextAction, takeJob } from "../../components/job/actions"
import { studioDate } from "../../../lib/business-days"
import { Avatar, JobsBoard, TickNum } from "../../components/job/board"
import { JobPanel } from "../../components/job/job-panel"
import { useJob } from "../../components/job/use-job"
import { NewQuoteDrawer } from "../../components/quote/new-quote-drawer"
import { markSeen, readSeen } from "../../lib/jobs-seen"
import { AppLink } from "../../lib/nav"
import { tick, useFlip } from "../../lib/motion"
import { QuotePricerPage } from "../quote-pricer/page"

/**
 * /app/jobs — every job in one list (Docs/ADMIN_JOBS_LIST_2026_10.md). Folders
 * across the top come from each job's next action (lib/job-today.ts);
 * "Needs us" is the default. Website enquiries arrive in New on their own;
 * "+ New job" is for phone calls and walk-ins. The address carries the state:
 * ?folder=, ?new=1 (drawer), ?job=<id> (the job opens beside the list; the
 * list hides below 2xl) and ?pricer=1 (the Job pricer over that job).
 */
type Folder = "mine" | "needs_us" | TodayQueue

const FOLDERS: { key: Folder; label: string }[] = [{ key: "mine", label: "Mine" }, { key: "needs_us", label: "Needs us" }, ...TODAY_QUEUES]
const isFolder = (v: string | null): v is Folder => !!v && FOLDERS.some((f) => f.key === v)

const WAIT_PILL: Record<string, string> = {
  us: "bg-ui-tag-red-bg text-ui-tag-red-text",
  customer: "bg-ui-tag-blue-bg text-ui-tag-blue-text",
  supplier: "bg-ui-tag-orange-bg text-ui-tag-orange-text",
}
const WAIT_LABEL: Record<string, string> = { us: "Waiting on us", customer: "Customer", supplier: "Supplier" }

const SOURCE_LABEL: Record<string, string> = {
  contact: "Contact form",
  cart: "From their cart",
  customizer_poa: "Studio price request",
  byo: "BYO form",
  reorder: "Re-order request",
}

const EMPTY: Partial<Record<Folder, string>> = {
  mine: "No open jobs are yours. Press “Take it” on a job to put it here.",
  needs_us: "Nothing needs us right now.",
  new: "No new enquiries.",
  done: "Nothing finished in the last 90 days.",
  lost: "Nothing lost in the last 90 days.",
}

/** Left-edge colour: closed grey, our move or late red, customer's blue, else green. */
const stripeFor = (row: TodayRow) =>
  row.closed
    ? "border-l-ui-border-strong"
    : row.risk === "late" || row.needs_us
      ? "border-l-ui-tag-red-icon"
      : row.waiting_on === "customer"
        ? "border-l-ui-tag-blue-icon"
        : "border-l-ui-tag-green-icon"

const money = (n: number | null, cur: string) =>
  n == null ? "—" : new Intl.NumberFormat("en-AU", { style: "currency", currency: cur.toUpperCase(), maximumFractionDigits: 0 }).format(n)

const today = () => new Date().toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })
const shortDate = (ymd: string) => new Date(`${ymd}T00:00:00`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })

/** Wide enough for the list to stay beside an open job (Tailwind 2xl). */
const isWide = () => window.matchMedia("(min-width: 1536px)").matches

const JobsPage = () => {
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState<TodayView | null>(null)
  const isMine = (r: TodayRow) => !r.closed && !!view?.me && r.owner?.user_id === view.me
  const mineCount = view ? view.rows.filter(isMine).length : 0
  // No folder in the address: open on your own jobs when you have any.
  const folder: Folder = isFolder(params.get("folder")) ? (params.get("folder") as Folder) : mineCount ? "mine" : "needs_us"
  const drawerOpen = params.get("new") === "1"
  const jobId = params.get("job")
  const pricerOpen = params.get("pricer") === "1"
  const { job, order, error: jobError, reload: reloadJob } = useJob(jobId)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  // List view: the first click on an action that emails the customer arms it, like the board.
  const [armed, setArmed] = useState<string | null>(null)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(null), 4000)
    return () => clearTimeout(t)
  }, [armed])
  const [q, setQ] = useState("")
  const [seen, setSeen] = useState(readSeen)
  const splitRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const navRef = useRef<HTMLElement>(null)

  /** This page's address with some params changed (null removes one). */
  const withParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v == null) next.delete(k)
      else next.set(k, v)
    }
    return next
  }
  const update = (patch: Record<string, string | null>, opts: { push?: boolean } = {}) =>
    setParams(withParams(patch), { replace: !opts.push })
  const setParam = (key: string, value: string | null) => update({ [key]: value })
  const hrefFor = (id: string) => `/app/jobs?${withParams({ job: id, pricer: null }).toString()}`

  // Opening a job from far down the list: bring the job into view.
  useEffect(() => {
    if (!jobId) return
    splitRef.current?.scrollIntoView({ block: "start" })
    setSeen(markSeen(jobId))
  }, [jobId])

  const load = useCallback(async (fresh = false) => {
    try {
      const r = await fetch(`/admin/jobs${fresh ? "?fresh=1" : ""}`, { credentials: "include" })
      const json = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(json?.error ?? `HTTP ${r.status}`)
      setView(json as TodayView)
      setError(null)
    } catch (err: any) {
      setError(err?.message ?? "Failed to load")
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Keep a long-open tab current: reload when you come back to it, and every
  // 2 min while it's showing. The server caches the list for 60 s, so this is cheap.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void load()
    }
    document.addEventListener("visibilitychange", onVisible)
    const t = setInterval(onVisible, 120_000)
    return () => {
      document.removeEventListener("visibilitychange", onVisible)
      clearInterval(t)
    }
  }, [load])

  // A job opens beside the list; Back returns to wherever you were.
  const open = (row: TodayRow) => update({ job: row.id, pricer: null }, { push: true })
  const closeJob = () => update({ job: null, pricer: null }, { push: true })
  const refreshBoth = async () => {
    await reloadJob()
    void load(true)
  }

  const act = async (row: TodayRow) => {
    const kind = row.next_action.kind
    if (!row.closed && kind === "price_it") return update({ job: row.id, pricer: "1" }, { push: true })
    if (row.closed || !ONE_CLICK.has(kind)) return open(row)
    setBusy(row.id)
    try {
      await performNextAction(
        { job_id: row.id, order_id: row.order_id, quote_id: row.quote_id, display_id: row.display_id, outstanding: row.outstanding ?? row.total, deposit_required_cents: row.deposit_required_cents, deposit_paid: row.deposit_paid, refresh: () => void load(true) },
        kind
      )
      await load(true)
    } catch (err: any) {
      if (err?.message !== "Not started") toast.error(err?.message ?? "That didn't work")
    } finally {
      setBusy(null)
    }
  }

  const take = async (row: TodayRow) => {
    setBusy(row.id)
    try {
      await takeJob(row.id, () => void load(true))
      await load(true)
    } catch {
      // takeJob already said so.
    } finally {
      setBusy(null)
    }
  }

  const markSpam = async (row: TodayRow) => {
    if (!row.quote_id) return
    setBusy(row.id)
    try {
      const r = await fetch(`/admin/quotes/${encodeURIComponent(row.quote_id)}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "lost" }),
      })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      toast.success(`${row.customer} moved to Lost`)
      await load(true)
    } catch (err: any) {
      toast.error(err?.message ?? "Couldn't mark it as spam")
    } finally {
      setBusy(null)
    }
  }

  const needle = q.trim().toLowerCase()
  const matches = (r: TodayRow) => `${r.customer} ${r.subject ?? ""} ${r.label} ${r.items ?? ""}`.toLowerCase().includes(needle)
  // The board is the default; ?view=list (or a link naming a folder) shows the folders.
  const mode: "board" | "list" = params.get("view") === "list" || (params.get("folder") && params.get("view") !== "board") ? "list" : "board"
  const who: "all" | "mine" = params.get("who") === "mine" ? "mine" : "all"
  const ourMoveOnly = params.get("move") === "1"
  const open_ = view ? view.rows.filter((r) => !r.closed) : []
  // "Mine" on the board keeps unowned jobs in view, so nothing goes unseen.
  const dueOnly = params.get("due") === "1"
  const method = params.get("method")
  const ymd = studioDate // due dates are Sydney days
  const weekAhead = ymd(new Date(Date.now() + 7 * 86_400_000))
  /** Late or at risk, or the customer's date (else ours) falls in the next 7 days. */
  const dueSoon = (r: TodayRow) => {
    if (r.risk) return true
    const d = (r.needed_by ?? r.due_date)?.slice(0, 10)
    return !!d && r.phase !== "shipped" && r.phase !== "delivered" && d >= ymd(new Date()) && d <= weekAhead
  }
  const whoRows = open_.filter((r) => (!needle || matches(r)) && (who === "all" || isMine(r) || !r.owner))
  const boardRows = whoRows.filter((r) => (!dueOnly || dueSoon(r)) && (!method || !!r.methods?.includes(method as any)))
  const methodsInPlay = JOB_METHODS.filter((m) => open_.some((r) => r.methods?.includes(m)))
  const listRows = view
    ? needle
      ? view.rows.filter(matches)
      : view.rows.filter((r) => (folder === "mine" ? isMine(r) : folder === "needs_us" ? r.needs_us : r.queue === folder))
    : []
  const rows = mode === "board" ? boardRows : listRows
  const myMoves = open_.filter((r) => isMine(r) && r.needs_us)
  const unowned = open_.filter((r) => !r.owner)
  const emailsWaiting = open_.filter((r) => r.next_action.kind === "reply")
  const cur = view?.rows[0]?.currency_code ?? "aud"
  const scope = `${mode}|${mode === "board" ? who : folder}|${needle}`
  useFlip(listRef, scope)
  useFlip(navRef, scope)
  const count = (f: Folder) => (!view ? 0 : f === "mine" ? mineCount : f === "needs_us" ? view.needs_us : view.queues[f])

  return (
    <div className="flex flex-col gap-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Heading level="h1">{greeting(view?.me_name)} · {today()}</Heading>
          {view ? (
            <Text size="small" className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              <span className={view.summary.owed_jobs ? "text-ui-tag-red-text" : "text-ui-fg-subtle"}>
                <b>{money(view.summary.owed, cur)}</b> owed across {view.summary.owed_jobs} job{view.summary.owed_jobs === 1 ? "" : "s"}
              </span>
              <span className={view.summary.late ? "text-ui-tag-red-text" : "text-ui-fg-subtle"}><b>{view.summary.late}</b> late</span>
              <span className={view.summary.at_risk ? "text-ui-tag-orange-text" : "text-ui-fg-subtle"}><b>{view.summary.at_risk}</b> at risk</span>
            </Text>
          ) : (
            <Text size="small" className="text-ui-fg-subtle">Loading every job…</Text>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            size="small"
            aria-label="Search jobs"
            placeholder="Search customer, job number, what…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-64"
          />
          <Button size="small" variant="secondary" onClick={() => update({ view: mode === "board" ? "list" : "board", folder: null, job: null, pricer: null })}>
            {mode === "board" ? "List view" : "Board view"}
          </Button>
          <Button size="small" variant="secondary" onClick={() => load(true)}>Refresh</Button>
          <Button size="small" variant="secondary" asChild><AppLink href="/app/tasks">My tasks</AppLink></Button>
          <Button size="small" onClick={() => setParam("new", "1")}>+ New job</Button>
        </div>
      </div>

      {view && mode === "board" && !jobId ? (
        <YourDay
          name={view.me_name ?? null}
          myMoves={myMoves}
          unowned={unowned.length}
          emailsWaiting={emailsWaiting}
          hrefFor={hrefFor}
          onOpen={(r) => (r.next_action.kind === "price_it" ? update({ job: r.id, pricer: "1" }, { push: true }) : open(r))}
        />
      ) : null}

      {view && mode === "board" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Chip active={who === "all"} onClick={() => update({ who: null })}>Everyone</Chip>
          <Chip active={who === "mine"} onClick={() => update({ who: "mine" })}>Mine + unowned <TickNum n={mineCount + unowned.length} /></Chip>
          <Chip active={ourMoveOnly} hot onClick={() => update({ move: ourMoveOnly ? null : "1" })}>Our move <TickNum n={boardRows.filter((r) => r.needs_us).length} /></Chip>
          <Chip active={dueOnly} onClick={() => update({ due: dueOnly ? null : "1" })}>Due this week <TickNum n={whoRows.filter(dueSoon).length} /></Chip>
          {methodsInPlay.length ? <span className="mx-1 h-5 w-px bg-ui-border-base" /> : null}
          {methodsInPlay.map((m) => (
            <Chip key={m} active={method === m} onClick={() => update({ method: method === m ? null : m })}><span className="h-2.5 w-2.5 rounded-full" style={{ background: METHOD_COLOUR[m] }} />{m}</Chip>
          ))}
          <span className="ml-auto flex items-center gap-3 text-sm text-ui-fg-subtle">
            <button type="button" className="hover:underline" onClick={() => update({ view: "list", folder: "done" })}>Done <b className="tabular-nums">{view.queues.done}</b></button>
            <button type="button" className="hover:underline" onClick={() => update({ view: "list", folder: "lost" })}>Lost <b className="tabular-nums">{view.queues.lost}</b></button>
            <span className="text-ui-fg-muted">last 90 days</span>
          </span>
        </div>
      ) : null}

      {view && mode === "list" ? (
        <div className="flex flex-wrap gap-2">
          {FOLDERS.map((f) => (
            <FolderButton
              key={f.key}
              active={!needle && folder === f.key}
              onClick={() => {
                setQ("")
                // Beside an open job the folder just changes the list; on a
                // narrow screen (no list beside the job) it closes the job.
                update({ folder: f.key, ...(jobId && !isWide() ? { job: null, pricer: null } : {}) })
              }}
              label={f.label}
              count={count(f.key)}
              hot={f.key === "needs_us" || f.key === "mine"}
            />
          ))}
        </div>
      ) : null}

      {needle ? <Text size="small" className="text-ui-fg-subtle">Searching every folder for “{q.trim()}”.</Text> : null}

      {error ? <Container><Text className="text-ui-fg-error">{error}</Text></Container> : null}

      {jobId ? (
        // ── A job open beside the list (the list hides below 2xl) ──────────
        <div ref={splitRef} className="flex scroll-mt-4 items-start gap-4">
          <nav ref={navRef} aria-label="Jobs in this folder" className="hidden w-[300px] shrink-0 flex-col gap-y-1.5 2xl:flex">
            {rows.length === 0 ? (
              <Text size="small" className="px-1 text-ui-fg-subtle">{needle ? "No job matches." : EMPTY[folder] ?? "Nothing here right now."}</Text>
            ) : null}
            {rows.map((row) => {
              const current = row.id === jobId || row.id === job?.id
              return (
                <AppLink
                  key={row.id}
                  data-flip={row.id}
                  href={hrefFor(row.id)}
                  aria-current={current ? "page" : undefined}
                  className={`block rounded-md border border-l-4 px-3 py-2 ${stripeFor(row)} ${current ? "border-ui-fg-muted bg-ui-bg-subtle-pressed" : "border-ui-border-base bg-ui-bg-base hover:bg-ui-bg-subtle-hover"}`}
                >
                  <span className="flex justify-between gap-2">
                    <span className="truncate text-sm font-medium">{row.customer}</span>
                    <span className="shrink-0 text-xs text-ui-fg-muted">{row.label}</span>
                  </span>
                  <span className="mt-0.5 flex justify-between gap-2 text-xs">
                    <span className="truncate text-ui-fg-subtle">{row.subject ?? row.last_activity?.title ?? ""}</span>
                    <span className={`shrink-0 font-semibold ${row.needs_us ? "text-ui-tag-red-text" : "text-ui-fg-subtle"}`}>{row.closed ? (row.queue === "lost" ? "Lost" : "Done") : row.next_action.label}</span>
                  </span>
                </AppLink>
              )
            })}
          </nav>
          <div className="flex min-w-0 flex-1 flex-col gap-y-3">
            <div>
              <Button size="small" variant="secondary" onClick={closeJob}>{mode === "board" ? "← Board" : `← Jobs · ${FOLDERS.find((f) => f.key === folder)?.label}`}</Button>
            </div>
            {jobError ? (
              <Container><Text size="small" className="text-ui-fg-error">{jobError}</Text></Container>
            ) : !job ? (
              <Container><Text size="small" className="text-ui-fg-muted">Loading job…</Text></Container>
            ) : (
              <JobPanel key={job.id} job={job} order={order} onChanged={refreshBoth} />
            )}
          </div>
        </div>
      ) : mode === "board" ? (
        view ? (
          <JobsBoard
            rows={boardRows}
            me={view.me ?? null}
            busy={busy}
            ourMoveOnly={ourMoveOnly}
            scope={`${who}|${needle}|${dueOnly}|${method}`}
            seen={seen}
            hrefFor={hrefFor}
            onAct={act}
            onTake={take}
            onChanged={() => void load(true)}
          />
        ) : null
      ) : (
      <>
      {view && rows.length === 0 ? (
        <Container><Text>{needle ? "No job matches." : EMPTY[folder] ?? "Nothing here right now."}</Text></Container>
      ) : null}

      <div ref={listRef} className="flex flex-col gap-y-2">
        {rows.map((row) => {
          const oneClick = !row.closed && ONE_CLICK.has(row.next_action.kind)
          const source = row.queue === "new" && row.source ? SOURCE_LABEL[row.source] : null
          return (
            <div key={row.id} data-flip={row.id} className={`flex flex-wrap items-center gap-3 rounded-lg border border-ui-border-base border-l-4 ${stripeFor(row)} bg-ui-bg-base px-4 py-3`}>
              <AppLink href={hrefFor(row.id)} className="min-w-[260px] flex-1 hover:underline">
                <Text weight="plus">
                  {row.customer} <span className="text-ui-fg-subtle font-normal">· {row.subject ?? row.label}{row.subject ? ` · ${row.label}` : ""}</span>
                </Text>
                <Text size="small" className="text-ui-fg-subtle truncate">
                  {row.last_activity ? row.last_activity.title : "No activity yet"}
                  {row.flags.length ? ` · ${row.flags.map((f) => f.label).join(" · ")}` : ""}
                  {row.owner && !row.closed ? ` · ${row.owner.user_id === view?.me ? "Yours" : row.owner.label}` : ""}
                </Text>
              </AppLink>
              {!row.owner && !row.closed ? (
                <Button size="small" variant="secondary" isLoading={busy === row.id} disabled={!!busy} onClick={() => take(row)}>Take it</Button>
              ) : null}
              {source ? <Badge color="blue" size="2xsmall">{source}</Badge> : null}
              {row.bot && !row.closed ? (
                <>
                  <Badge color="orange" size="2xsmall">Possible bot</Badge>
                  <Button size="small" variant="secondary" isLoading={busy === row.id} disabled={!!busy} onClick={() => markSpam(row)}>Spam</Button>
                </>
              ) : null}
              {row.risk === "late" ? <Badge color="red" size="2xsmall">Late · needed {row.needed_by ? shortDate(row.needed_by) : ""}</Badge> : null}
              {row.risk === "at_risk" ? <Badge color="orange" size="2xsmall">At risk · needed {row.needed_by ? shortDate(row.needed_by) : ""}</Badge> : null}
              {row.rush_tier && !row.closed ? <Badge color="red" size="2xsmall">{row.rush_tier === "express" ? "Express" : "Priority"}</Badge> : null}
              {row.closed ? <Badge color="grey" size="2xsmall">{row.queue === "lost" ? "Lost" : row.next_action.label}</Badge> : null}
              {row.waiting_on && !row.closed ? (
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${WAIT_PILL[row.waiting_on]}`}>
                  {WAIT_LABEL[row.waiting_on]}{row.days ? ` · ${row.days}d` : ""}
                </span>
              ) : null}
              <Text size="small" weight="plus" className="w-24 text-right tabular-nums">
                {row.outstanding && row.order_id && !row.closed ? <span className="text-ui-tag-red-text">{money(row.outstanding, row.currency_code)} owing</span> : money(row.total, row.currency_code)}
              </Text>
              <Button
                size="small"
                variant={armed === row.id ? "danger" : !row.closed && (oneClick || row.needs_us) ? "primary" : "secondary"}
                isLoading={busy === row.id}
                disabled={!!busy}
                onClick={() => {
                  if (!row.closed && EMAILS_CUSTOMER.has(row.next_action.kind) && armed !== row.id) return setArmed(row.id)
                  setArmed(null)
                  void act(row)
                }}
                title={row.next_action.blockers?.length ? `Not ready: ${row.next_action.blockers.join("; ")}` : undefined}
              >
                {row.closed ? "Open" : armed === row.id ? "Yes, email customer" : row.next_action.label}
              </Button>
            </div>
          )
        })}
      </div>

      {view ? (
        <Text size="xsmall" className="text-ui-fg-muted">
          Built {new Date(view.generated_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}. A job moves to Done when it is delivered and paid. Done and Lost keep the last 90 days.
        </Text>
      ) : null}
      </>
      )}

      {/* The Job pricer, over the job (Price it / Edit in pricer → ?pricer=1). */}
      <FocusModal open={pricerOpen && !!job?.quote} onOpenChange={(o) => { if (!o) update({ pricer: null }) }}>
        <FocusModal.Content>
          <FocusModal.Header>
            <FocusModal.Title>
              Price job{job ? ` · ${job.customer.name ?? job.customer.email ?? ""} · ${job.quote?.public_id ?? ""}` : ""}
            </FocusModal.Title>
          </FocusModal.Header>
          <FocusModal.Body className="overflow-y-auto p-6">
            {job?.quote ? (
              <QuotePricerPage
                key={job.quote.id}
                targetQuoteId={job.quote.id}
                onDone={() => {
                  update({ pricer: null })
                  void refreshBoth()
                }}
              />
            ) : null}
          </FocusModal.Body>
        </FocusModal.Content>
      </FocusModal>

      <NewQuoteDrawer
        open={drawerOpen}
        onClose={() => setParam("new", null)}
        onCreated={(id) => {
          // The job window takes it from here; a Studio popup opened from the
          // drawer keeps posting designs to the quote on its own.
          update({ job: id, new: null, pricer: null }, { push: true })
          void load(true)
        }}
      />
    </div>
  )
}

const greeting = (name: string | null | undefined) => {
  const h = new Date().getHours()
  const part = h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening"
  return name ? `${part}, ${name}` : "Jobs"
}

function Chip({ active, hot, onClick, children }: { active: boolean; hot?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium ${active ? (hot ? "border-ui-tag-red-icon bg-ui-tag-red-icon text-white" : "border-ui-fg-base bg-ui-fg-base text-ui-bg-base") : "border-ui-border-base bg-ui-bg-base hover:bg-ui-bg-subtle-hover"}`}
    >
      {children}
    </button>
  )
}

/**
 * The top of the board: who you are, how many of your jobs are waiting on
 * you, and your most urgent one as a big button. Then customer emails waiting.
 */
function YourDay({ name, myMoves, unowned, emailsWaiting, hrefFor, onOpen }: {
  name: string | null
  myMoves: TodayRow[]
  unowned: number
  emailsWaiting: TodayRow[]
  hrefFor: (id: string) => string
  /** Opens the job (or the pricer); never fires a step that emails the customer. */
  onOpen: (row: TodayRow) => void
}) {
  const first = myMoves[0]
  return (
    <div className="flex flex-col gap-2">
      <div className={`flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border px-5 py-4 ${first ? "border-ui-tag-red-border bg-ui-tag-red-bg" : "border-ui-border-base bg-ui-bg-base"}`}>
        <div className="min-w-[220px] flex-1">
          <p className="text-lg font-semibold leading-snug">
            {first
              ? `${myMoves.length} of your job${myMoves.length === 1 ? "" : "s"} ${myMoves.length === 1 ? "is" : "are"} waiting on you.`
              : "Nothing of yours is waiting on you."}
          </p>
          <p className="text-sm text-ui-fg-subtle">
            {first
              ? `Start with ${first.customer}${first.days ? `, waiting ${first.days} day${first.days === 1 ? "" : "s"}` : ""}.`
              : unowned
                ? `${unowned} job${unowned === 1 ? " has" : "s have"} no owner. Press “Take it” on a card to make it yours${name ? `, ${name}` : ""}.`
                : "Every job has an owner."}
          </p>
        </div>
        {first ? (
          <Button size="large" onClick={() => onOpen(first)}>
            {first.next_action.label} · {first.customer} →
          </Button>
        ) : null}
      </div>
      {emailsWaiting.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-ui-tag-red-bg px-4 py-2 text-sm">
          <b className="text-ui-tag-red-text">{emailsWaiting.length} customer email{emailsWaiting.length === 1 ? "" : "s"} waiting</b>
          {emailsWaiting.map((r) => (
            <AppLink key={r.id} href={hrefFor(r.id)} className="inline-flex items-center gap-1.5 rounded-full bg-ui-bg-base px-2.5 py-0.5 shadow-elevation-card-rest hover:shadow-elevation-card-hover">
              <Avatar owner={r.owner} />
              {r.customer}
            </AppLink>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function FolderButton({ active, onClick, label, count, hot }: { active: boolean; onClick: () => void; label: string; count: number; hot?: boolean }) {
  const numRef = useRef<HTMLElement>(null)
  const seen = useRef(count)
  useEffect(() => {
    if (seen.current !== count && numRef.current) tick(numRef.current)
    seen.current = count
  }, [count])
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${active ? "border-ui-fg-base bg-ui-fg-base text-ui-bg-base" : "border-ui-border-base bg-ui-bg-base hover:bg-ui-bg-subtle-hover"}`}
    >
      {label}
      <b ref={numRef} className={`inline-block tabular-nums ${!active && hot && count ? "text-ui-tag-red-text" : ""}`}>{count}</b>
    </button>
  )
}

export const config = defineRouteConfig({
  rank: 0,
  label: "Jobs",
  icon: tinted(Sparkles, NAV_COLOR.tasks),
})

export default JobsPage
