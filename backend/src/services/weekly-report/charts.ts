import sharp from "sharp"

import { CHANNELS, type ReportWeek, type WeeklyReport } from "./build"

/**
 * The weekly report's charts, drawn as SVG and turned into PNGs: email apps
 * show images reliably, SVG and scripts not at all. Width matches the email's
 * content column (500px card minus 28px padding each side).
 */
export const CHART_WIDTH = 444

// Reference data-viz palette: categorical slots in their validated order,
// plus two steps of the blue ramp for "week before" / "this week".
const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17"]
const BLUE = SERIES[0]
const BLUE_LIGHT = "#84b9f3"
const BLUE_DARK = "#1b64be"
// Overseas clicks: grey, because they are almost never customers.
const OVERSEAS = "#a8a8a8"
const TEXT = "#191919"
const TEXT_2 = "#666666"
const GRID = "#ebebeb"
const AXIS = "#c8c8c8"
const FONT = "Helvetica, Arial, 'Nimbus Sans', 'DejaVu Sans', sans-serif"

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
const fmt = (n: number) => Math.round(n).toLocaleString("en-AU")
const money = (n: number) => `$${fmt(n)}`

const text = (x: number, y: number, s: string, o: { size?: number; color?: string; anchor?: string; weight?: number } = {}) =>
  `<text x="${x}" y="${y}" font-size="${o.size ?? 11}" fill="${o.color ?? TEXT_2}" text-anchor="${o.anchor ?? "start"}"${o.weight ? ` font-weight="${o.weight}"` : ""}>${esc(s)}</text>`

/** Rounded data-end (top) anchored flat on the baseline. */
const bar = (x: number, y: number, w: number, h: number, fill: string, r = 3) => {
  if (h <= 0) return ""
  const rr = Math.min(r, h, w / 2)
  return `<path d="M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z" fill="${fill}"/>`
}

/** Rounded right end, anchored flat on the left axis. */
const hbar = (x: number, y: number, w: number, h: number, fill: string, r = 3) => {
  if (w <= 0) return ""
  const rr = Math.min(r, w, h / 2)
  return `<path d="M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z" fill="${fill}"/>`
}

/** A round axis top just above `v`, so the tallest mark nearly fills the plot. */
export const niceMax = (v: number): number => {
  if (!(v > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * p >= v) ?? 10) * p
}

const svg = (height: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_WIDTH}" height="${height}" viewBox="0 0 ${CHART_WIDTH} ${height}" font-family="${FONT}"><rect width="100%" height="100%" fill="#ffffff"/>${body}</svg>`

const LEFT = 40
const RIGHT = CHART_WIDTH - 6
const PLOT_W = RIGHT - LEFT

const band = (n: number) => PLOT_W / n
const xCenter = (i: number, n: number) => LEFT + band(n) * (i + 0.5)

/** Week labels under the plot: every other week, always the latest. */
const xLabels = (weeks: ReportWeek[], y: number) =>
  weeks
    .map((w, i) => ((weeks.length - 1 - i) % 2 === 0 ? text(xCenter(i, weeks.length), y, w.label, { size: 10, anchor: "middle" }) : ""))
    .join("")

/** Horizontal grid lines with value labels on the left; `top` is the axis maximum. */
const grid = (top: number, y0: number, h: number, label: (v: number) => string, steps = 2) => {
  let out = `<line x1="${LEFT}" y1="${y0 + h}" x2="${RIGHT}" y2="${y0 + h}" stroke="${AXIS}"/>`
  for (let s = 1; s <= steps; s++) {
    const v = (top * s) / steps
    const y = y0 + h - (h * s) / steps
    out += `<line x1="${LEFT}" y1="${y}" x2="${RIGHT}" y2="${y}" stroke="${GRID}"/>`
    out += text(LEFT - 6, y + 4, label(v), { size: 10, anchor: "end" })
  }
  return out + text(LEFT - 6, y0 + h + 4, label(0), { size: 10, anchor: "end" })
}

const legend = (items: { label: string; color: string }[], x: number, y: number, perRow = items.length, colW = 140) =>
  items
    .map((it, i) => {
      const cx = x + (i % perRow) * colW
      const cy = y + Math.floor(i / perRow) * 16
      return `<rect x="${cx}" y="${cy - 9}" width="10" height="10" rx="2" fill="${it.color}"/>` + text(cx + 15, cy, it.label, { size: 11, color: TEXT })
    })
    .join("")

const panelTitle = (y: number, title: string, latest: string) =>
  text(0, y, title, { size: 12, color: TEXT, weight: 600 }) + text(RIGHT, y, latest, { size: 12, color: TEXT, anchor: "end", weight: 600 })

/** Line with a light area under it; the latest point is marked and labelled. */
const linePanel = (
  weeks: ReportWeek[],
  values: (number | null)[],
  y0: number,
  h: number,
  domain: [number, number],
  tickLabel: (v: number) => string,
  invert = false
) => {
  const [lo, hi] = domain
  const yOf = (v: number) => {
    const t = (v - lo) / (hi - lo || 1)
    return invert ? y0 + h * t : y0 + h - h * t
  }
  const pts = values.map((v, i) => (v == null ? null : [xCenter(i, weeks.length), yOf(v)] as const)).filter(Boolean) as [number, number][]
  let out = `<line x1="${LEFT}" y1="${y0 + h}" x2="${RIGHT}" y2="${y0 + h}" stroke="${AXIS}"/>`
  for (const v of [lo, (lo + hi) / 2, hi]) {
    const y = yOf(v)
    if (Math.abs(y - (y0 + h)) > 1) out += `<line x1="${LEFT}" y1="${y}" x2="${RIGHT}" y2="${y}" stroke="${GRID}"/>`
    out += text(LEFT - 6, y + 4, tickLabel(v), { size: 10, anchor: "end" })
  }
  if (pts.length) {
    const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")
    if (!invert) {
      out += `<polygon points="${pts[0][0]},${y0 + h} ${line} ${pts[pts.length - 1][0]},${y0 + h}" fill="${BLUE}" fill-opacity="0.12"/>`
    }
    out += `<polyline points="${line}" fill="none" stroke="${BLUE}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
    const [lx, ly] = pts[pts.length - 1]
    out += `<circle cx="${lx}" cy="${ly}" r="4" fill="${BLUE}" stroke="#ffffff" stroke-width="2"/>`
  }
  return out
}

/** Chart 1: Google clicks (Australia by search type, then overseas), impressions and position, as three panels. */
export function searchChartSvg(r: WeeklyReport): string {
  const w = r.weeks
  const n = w.length
  const last = r.latest
  let body = ""

  // Panel 1: clicks, stacked Australia generic (bottom), Australia brand, overseas (top).
  let y = 14
  body += panelTitle(y, "Clicks from Google", `${fmt(last.ausClicks)} Australia · ${fmt(last.clicks - last.ausClicks)} overseas`)
  body += legend(
    [
      { label: "Australia, what we do", color: BLUE },
      { label: "Australia, our name", color: BLUE_LIGHT },
      { label: "Overseas", color: OVERSEAS },
    ],
    0,
    y + 20,
    3,
    150
  )
  const p1y = y + 32
  const p1h = 80
  const top1 = niceMax(Math.max(...w.map((x) => x.clicks)))
  body += grid(top1, p1y, p1h, fmt)
  const bw = band(n) * 0.62
  w.forEach((x, i) => {
    const bx = xCenter(i, n) - bw / 2
    const segments: [number, string][] = [
      [Math.max(0, x.ausClicks - x.brandClicks), BLUE],
      [x.brandClicks, BLUE_LIGHT],
      [Math.max(0, x.clicks - x.ausClicks), OVERSEAS],
    ]
    const topIndex = segments.map(([v]) => v > 0).lastIndexOf(true)
    let base = p1y + p1h
    segments.forEach(([v, color], si) => {
      const h = (p1h * v) / top1
      if (h <= 0) return
      // 2px surface gap above a lower segment; only the top segment is rounded.
      const drawn = base < p1y + p1h ? Math.max(0, h - 2) : h
      body += si === topIndex ? bar(bx, base - h, bw, drawn, color) : `<rect x="${bx}" y="${base - h}" width="${bw}" height="${drawn}" fill="${color}"/>`
      base -= h
    })
  })

  // Panel 2: impressions.
  y = p1y + p1h + 34
  body += panelTitle(y, "Times shown in Google", `${fmt(last.impressions)} last week`)
  const p2y = y + 12
  const p2h = 64
  const top2 = niceMax(Math.max(...w.map((x) => x.impressions)))
  body += linePanel(w, w.map((x) => x.impressions), p2y, p2h, [0, top2], (v) => (v >= 1000 ? `${(v / 1000).toLocaleString("en-AU", { maximumFractionDigits: 1 })}k` : fmt(v)))

  // Panel 3: average position, best (lowest) at the top.
  y = p2y + p2h + 34
  const lastPos = last.position == null ? "–" : last.position.toFixed(1)
  body += panelTitle(y, "Average Google position (higher on chart is better)", lastPos)
  const p3y = y + 12
  const p3h = 64
  const positions = w.map((x) => x.position).filter((p): p is number => p != null)
  const lo = Math.max(1, Math.floor((Math.min(...positions, 100) - 2) / 5) * 5)
  const hi = Math.ceil((Math.max(...positions, 1) + 2) / 5) * 5
  body += linePanel(w, w.map((x) => x.position), p3y, p3h, [lo, hi], (v) => fmt(v), true)
  body += xLabels(w, p3y + p3h + 16)

  return svg(p3y + p3h + 24, body)
}

/** Chart 2: engaged visits per week, stacked by where they came from. */
export function channelChartSvg(r: WeeklyReport): string {
  const w = r.weeks
  const n = w.length
  let body = panelTitle(14, "Engaged visits, by where they came from", `${fmt(r.latest.engaged)} last week`)
  body += legend(
    CHANNELS.map((c, i) => ({ label: c.label, color: SERIES[i] })),
    0,
    36,
    3,
    148
  )
  const py = 70
  const ph = 150
  const totals = w.map((x) => CHANNELS.reduce((s, c) => s + x.channels[c.key], 0))
  const top = niceMax(Math.max(...totals))
  body += grid(top, py, ph, fmt)
  const bw = band(n) * 0.62
  w.forEach((x, i) => {
    const bx = xCenter(i, n) - bw / 2
    let base = py + ph
    const segs = CHANNELS.map((c, ci) => ({ h: (ph * x.channels[c.key]) / top, color: SERIES[ci] })).filter((s) => s.h > 0)
    segs.forEach((s, si) => {
      const isTop = si === segs.length - 1
      const h = Math.max(0, s.h - (si > 0 ? 2 : 0)) // 2px surface gap under each segment above the first
      const yTop = base - s.h
      body += isTop ? bar(bx, yTop, bw, h, s.color) : `<rect x="${bx}" y="${yTop}" width="${bw}" height="${h}" fill="${s.color}"/>`
      base -= s.h
    })
  })
  body += xLabels(w, py + ph + 16)
  return svg(py + ph + 24, body)
}

/** Chart 3: shop activity, last week against the week before. */
export function shopChartSvg(r: WeeklyReport): string {
  const rows = [
    { label: "Started a Studio design", a: r.previous.designs, b: r.latest.designs },
    { label: "Added to cart", a: r.previous.cartAdds, b: r.latest.cartAdds },
    { label: "Started checkout", a: r.previous.checkouts, b: r.latest.checkouts },
    { label: "Online orders", a: r.previous.orders, b: r.latest.orders },
    { label: "Enquiries sent", a: r.previous.leads, b: r.latest.leads },
  ]
  const labelW = 150
  const x0 = labelW
  const maxW = RIGHT - x0 - 30
  const top = Math.max(1, ...rows.flatMap((row) => [row.a, row.b]))
  let body = text(0, 14, "Shop activity", { size: 12, color: TEXT, weight: 600 })
  body += legend(
    [
      { label: r.period.label, color: BLUE_DARK },
      { label: r.period.previousLabel, color: BLUE_LIGHT },
    ],
    0,
    36,
    2,
    170
  )
  let y = 54
  const barH = 11
  for (const row of rows) {
    body += text(0, y + barH + 4, row.label, { size: 12, color: TEXT })
    const wb = (maxW * row.b) / top
    const wa = (maxW * row.a) / top
    body += hbar(x0, y, wb, barH, BLUE_DARK) + text(x0 + wb + 5, y + 9, fmt(row.b), { size: 11, color: TEXT, weight: 600 })
    body += hbar(x0, y + barH + 3, wa, barH, BLUE_LIGHT) + text(x0 + wa + 5, y + barH + 12, fmt(row.a), { size: 11 })
    y += barH * 2 + 16
  }
  body += `<line x1="${x0}" y1="48" x2="${x0}" y2="${y - 12}" stroke="${AXIS}"/>`
  return svg(y - 6, body)
}

/** Chart 4: value of online orders per week. */
export function salesChartSvg(r: WeeklyReport): string {
  const w = r.weeks
  const n = w.length
  const last = r.latest
  let body = panelTitle(14, "Online orders, value per week (inc GST)", `${money(last.revenue)} from ${last.orders} order${last.orders === 1 ? "" : "s"}`)
  const py = 34
  const ph = 120
  const top = niceMax(Math.max(...w.map((x) => x.revenue)))
  body += grid(top, py, ph, (v) => (v >= 1000 ? `$${(v / 1000).toLocaleString("en-AU", { maximumFractionDigits: 1 })}k` : money(v)))
  const bw = band(n) * 0.62
  const peak = w.reduce((m, x, i) => (x.revenue > w[m].revenue ? i : m), 0)
  w.forEach((x, i) => {
    const bx = xCenter(i, n) - bw / 2
    const h = (ph * x.revenue) / top
    body += bar(bx, py + ph - h, bw, h, BLUE)
    // Selective labels: the latest week and the best week only.
    if (x.revenue > 0 && (i === n - 1 || i === peak)) {
      body += text(xCenter(i, n), py + ph - h - 5, money(x.revenue), { size: 10, color: TEXT, anchor: "middle", weight: 600 })
    }
  })
  body += xLabels(w, py + ph + 16)
  return svg(py + ph + 24, body)
}

export type ChartImage = { id: string; alt: string; png: Buffer; width: number; height: number }

/** All four charts as PNGs at 3× for sharp text on high-density screens. */
export async function renderWeeklyCharts(r: WeeklyReport): Promise<ChartImage[]> {
  const charts = [
    { id: "weekly-search", alt: "Google clicks, impressions and position by week", svg: searchChartSvg(r) },
    { id: "weekly-channels", alt: "Engaged visits by channel by week", svg: channelChartSvg(r) },
    { id: "weekly-shop", alt: "Shop activity, last week against the week before", svg: shopChartSvg(r) },
    { id: "weekly-sales", alt: "Online order value by week", svg: salesChartSvg(r) },
  ]
  return Promise.all(
    charts.map(async (c) => {
      const height = Number(/height="(\d+(?:\.\d+)?)"/.exec(c.svg)?.[1] ?? 0)
      const png = await sharp(Buffer.from(c.svg), { density: 72 * 3 }).png().toBuffer()
      return { id: c.id, alt: c.alt, png, width: CHART_WIDTH, height: Math.round(height) }
    })
  )
}
