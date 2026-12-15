/**
 * Weekly search + traffic report: turns the raw Search Console, GA4 and order
 * rows into Monday-to-Sunday weeks and the figures the email shows. Pure, so
 * the spec can run it on fixed rows.
 */

export type GscDay = { date: string; clicks: number; impressions: number; position: number }
export type GscQueryRow = { key: string; clicks: number; impressions: number; position: number }
export type WeeklyOrder = { displayId: number; date: string; total: number; teamStore: boolean }

export type WeeklyRaw = {
  /** Sunday (Sydney) that ends the latest week. */
  weekEnd: string
  weeks: number
  gscDays: GscDay[]
  /** Clicks from searchers in Australia; the rest of gscDays is overseas. */
  gscAusDays: GscDay[]
  /** Searches for our name, from Australia. */
  gscBrandDays: GscDay[]
  gscQueries: { previous: GscQueryRow[]; latest: GscQueryRow[] }
  gaDays: { date: string; sessions: number; engaged: number; cartAdds: number; checkouts: number }[]
  gaSources: { date: string; source: string; medium: string; campaign: string; sessions: number; engaged: number }[]
  gaEvents: { date: string; event: string; sessions: number }[]
  gaPurchases: { transactionId: string; source: string; medium: string; campaign: string }[]
  orders: WeeklyOrder[]
}

/** Stack order of the channel chart, bottom to top. Fixed: colour follows the channel. */
export const CHANNELS = [
  { key: "google", label: "Google search" },
  { key: "maps", label: "Google Maps listing" },
  { key: "ai", label: "ChatGPT and AI" },
  { key: "otherSearch", label: "Other search engines" },
  { key: "direct", label: "Direct" },
  { key: "other", label: "Other" },
] as const
export type ChannelKey = (typeof CHANNELS)[number]["key"]

export type ReportWeek = {
  start: string
  end: string
  /** "30 Nov" */
  label: string
  /** Google clicks from every country. */
  clicks: number
  /** Google clicks from Australia (overseas = clicks − ausClicks). */
  ausClicks: number
  /** Australian clicks on searches for our name. */
  brandClicks: number
  impressions: number
  /** Impression-weighted average Google position; null when no impressions. */
  position: number | null
  sessions: number
  engaged: number
  /** Engaged sessions by channel (raw sessions are inflated by bots on Direct). */
  channels: Record<ChannelKey, number>
  designs: number
  cartAdds: number
  checkouts: number
  leads: number
  orders: number
  revenue: number
}

export type RankMover = { query: string; before: number; after: number; impressions: number }

export type WeeklyReport = {
  period: { label: string; previousLabel: string }
  weeks: ReportWeek[]
  latest: ReportWeek
  previous: ReportWeek
  movers: { up: RankMover[]; down: RankMover[] }
  orders: { displayId: number; date: string; total: number; source: string }[]
  /** Set when Google's numbers for the last day look unfinished. */
  searchNote: string | null
}

const DAY_MS = 86_400_000
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

export const dayLabel = (iso: string): string => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`

/** YYYY-MM-DD of an instant in Sydney. */
export const sydneyDate = (at: Date): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(at)

/** The Sunday that ends the last complete Monday-to-Sunday week before `now` (Sydney). */
export const lastCompleteWeekEnd = (now: Date): string => {
  const today = sydneyDate(now)
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay() || 7 // Mon 1 … Sun 7
  return addDays(today, -weekday)
}

const AI_SOURCE = /chatgpt|openai|perplexity|claude|gemini|copilot/i

export const channelOf = (source: string, medium: string, campaign: string): ChannelKey => {
  if (AI_SOURCE.test(source) || /ai-assistant/i.test(medium)) return "ai"
  // The Google Business Profile link carries utm_campaign=gbp.
  if (campaign === "gbp") return "maps"
  if (medium === "organic") return source === "google" ? "google" : "otherSearch"
  if (source === "(direct)") return "direct"
  return "other"
}

const SOURCE_NAMES: Record<ChannelKey, string> = {
  google: "Google search",
  maps: "Google Maps listing",
  ai: "ChatGPT / AI",
  otherSearch: "",
  direct: "Direct",
  other: "",
}

const ENGINE_NAMES: Record<string, string> = { duckduckgo: "DuckDuckGo", bing: "Bing", yahoo: "Yahoo", ecosia: "Ecosia" }

const emptyWeek = (start: string): ReportWeek => ({
  start,
  end: addDays(start, 6),
  label: dayLabel(start),
  clicks: 0,
  ausClicks: 0,
  brandClicks: 0,
  impressions: 0,
  position: null,
  sessions: 0,
  engaged: 0,
  channels: { google: 0, maps: 0, ai: 0, otherSearch: 0, direct: 0, other: 0 },
  designs: 0,
  cartAdds: 0,
  checkouts: 0,
  leads: 0,
  orders: 0,
  revenue: 0,
})

export function buildWeeklyReport(raw: WeeklyRaw): WeeklyReport {
  const firstStart = addDays(raw.weekEnd, -(raw.weeks * 7 - 1))
  const weeks = Array.from({ length: raw.weeks }, (_, i) => emptyWeek(addDays(firstStart, i * 7)))
  const weekOf = (date: string): ReportWeek | undefined => {
    const i = Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${firstStart}T00:00:00Z`)) / (7 * DAY_MS))
    return weeks[i]
  }

  const positionWeight = new Map<ReportWeek, number>()
  for (const d of raw.gscDays) {
    const w = weekOf(d.date)
    if (!w) continue
    w.clicks += d.clicks
    w.impressions += d.impressions
    positionWeight.set(w, (positionWeight.get(w) ?? 0) + d.position * d.impressions)
  }
  for (const w of weeks) w.position = w.impressions ? (positionWeight.get(w) ?? 0) / w.impressions : null
  for (const d of raw.gscAusDays) {
    const w = weekOf(d.date)
    if (w) w.ausClicks += d.clicks
  }
  for (const d of raw.gscBrandDays) {
    const w = weekOf(d.date)
    if (w) w.brandClicks += d.clicks
  }
  for (const d of raw.gaDays) {
    const w = weekOf(d.date)
    if (!w) continue
    w.sessions += d.sessions
    w.engaged += d.engaged
    w.cartAdds += d.cartAdds
    w.checkouts += d.checkouts
  }
  for (const s of raw.gaSources) {
    const w = weekOf(s.date)
    if (w) w.channels[channelOf(s.source, s.medium, s.campaign)] += s.engaged
  }
  for (const e of raw.gaEvents) {
    const w = weekOf(e.date)
    if (!w) continue
    if (e.event === "customizer_design_started") w.designs += e.sessions
    if (e.event === "generate_lead") w.leads += e.sessions
  }
  for (const o of raw.orders) {
    const w = weekOf(o.date)
    if (!w) continue
    w.orders += 1
    w.revenue += o.total
  }

  const latest = weeks[weeks.length - 1]
  const previous = weeks[weeks.length - 2]

  // Rank movers: non-brand queries seen at least 10 times in both weeks, on
  // Google's first three pages in one of them (a move at position 70 is noise).
  const brand = /\bsc\s*print/i
  const before = new Map(raw.gscQueries.previous.map((q) => [q.key, q]))
  const moved = raw.gscQueries.latest
    .filter((q) => !brand.test(q.key) && q.impressions >= 10)
    .flatMap((q) => {
      const b = before.get(q.key)
      return b && b.impressions >= 10 && Math.min(b.position, q.position) <= 30
        ? [{ query: q.key, before: b.position, after: q.position, impressions: q.impressions }]
        : []
    })
  const gain = (m: RankMover) => m.before - m.after
  const up = moved.filter((m) => gain(m) >= 1).sort((a, b) => gain(b) - gain(a)).slice(0, 5)
  const down = moved.filter((m) => gain(m) <= -1).sort((a, b) => gain(a) - gain(b)).slice(0, 5)

  const sourceById = new Map(
    raw.gaPurchases.map((p) => {
      const ch = channelOf(p.source, p.medium, p.campaign)
      return [p.transactionId, SOURCE_NAMES[ch] || ENGINE_NAMES[p.source] || p.source] as const
    })
  )
  const orders = raw.orders
    .filter((o) => o.date >= latest.start && o.date <= latest.end)
    .sort((a, b) => a.displayId - b.displayId)
    .map((o) => ({
      displayId: o.displayId,
      date: dayLabel(o.date),
      total: o.total,
      source: sourceById.get(String(o.displayId)) ?? (o.teamStore ? "Team store (not tracked)" : "Not tracked"),
    }))

  // Google's last day can still be filling in; flag it rather than call it a drop.
  const lastDay = raw.gscDays.find((d) => d.date === raw.weekEnd)?.impressions ?? 0
  const otherDays = raw.gscDays
    .filter((d) => d.date >= latest.start && d.date < raw.weekEnd)
    .map((d) => d.impressions)
  const usual = otherDays.length ? otherDays.reduce((a, b) => a + b, 0) / otherDays.length : 0
  const searchNote =
    usual > 0 && lastDay < usual * 0.5
      ? `Google's numbers for ${dayLabel(raw.weekEnd)} are still coming in, so this week's search figures will rise a little.`
      : null

  return {
    period: {
      label: `${dayLabel(latest.start)} to ${dayLabel(latest.end)}`,
      previousLabel: `${dayLabel(previous.start)} to ${dayLabel(previous.end)}`,
    },
    weeks,
    latest,
    previous,
    movers: { up, down },
    orders,
    searchNote,
  }
}
