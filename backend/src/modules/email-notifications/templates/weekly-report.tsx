import { Hr, Img, Section, Text } from "react-email"

import { Base, NAVY } from "./base"
import type { ReportWeek, WeeklyReport } from "../../../services/weekly-report/build"

export const WEEKLY_REPORT = "weekly-report"

export type WeeklyReportChart = { id: string; alt: string; width: number; height: number }

export interface WeeklyReportEmailProps {
  report: WeeklyReport
  charts: WeeklyReportChart[]
  /** Chart id → image src. Omitted when sending: charts go as inline attachments (cid:). */
  images?: Record<string, string>
  adminUrl?: string
}

export const isWeeklyReportData = (data: any): data is WeeklyReportEmailProps =>
  Array.isArray(data?.report?.weeks) && typeof data?.report?.latest === "object" && Array.isArray(data?.charts)

const GOOD = "#047857"
const BAD = "#b91c1c"
const FLAT = "#737373"

const fmt = (n: number) => Math.round(n).toLocaleString("en-AU")
const money = (n: number) => `$${fmt(n)}`

/** "▲ 26%" style change; colour backs up the arrow, never replaces it. */
const change = (now: number | null, before: number | null, lowerIsBetter = false) => {
  if (now == null || before == null) return { label: "", color: FLAT }
  const diff = now - before
  if (Math.abs(diff) < 0.05) return { label: "no change", color: FLAT }
  const good = lowerIsBetter ? diff < 0 : diff > 0
  // Position: a smaller number is better, so say better/worse rather than show an up arrow in red.
  if (lowerIsBetter) return { label: `${good ? "▲" : "▼"} ${Math.abs(diff).toFixed(1)} ${good ? "better" : "worse"}`, color: good ? GOOD : BAD }
  const arrow = diff > 0 ? "▲" : "▼"
  const label = before === 0 ? `${arrow} from 0` : `${arrow} ${Math.abs(Math.round((diff / before) * 100))}%`
  return { label, color: good ? GOOD : BAD }
}

type Kpi = { label: string; value: string; was: string; delta: { label: string; color: string } }

const overseas = (w: ReportWeek) => w.clicks - w.ausClicks

const kpis = (a: ReportWeek, b: ReportWeek): Kpi[] => [
  { label: "Google clicks, Australia", value: fmt(a.ausClicks), was: fmt(b.ausClicks), delta: change(a.ausClicks, b.ausClicks) },
  {
    label: "Google clicks, overseas",
    value: fmt(overseas(a)),
    was: fmt(overseas(b)),
    // Grey either way: overseas clicks are almost never customers, so neither direction is good or bad.
    delta: { ...change(overseas(a), overseas(b)), color: FLAT },
  },
  { label: "Times shown in Google", value: fmt(a.impressions), was: fmt(b.impressions), delta: change(a.impressions, b.impressions) },
  {
    label: "Average Google position",
    value: a.position == null ? "–" : a.position.toFixed(1),
    was: b.position == null ? "–" : b.position.toFixed(1),
    delta: change(a.position, b.position, true),
  },
  { label: "Engaged visits", value: fmt(a.engaged), was: fmt(b.engaged), delta: change(a.engaged, b.engaged) },
  { label: "ChatGPT and AI visits", value: fmt(a.channels.ai), was: fmt(b.channels.ai), delta: change(a.channels.ai, b.channels.ai) },
  { label: "Enquiries sent", value: fmt(a.leads), was: fmt(b.leads), delta: change(a.leads, b.leads) },
  { label: "Online orders", value: fmt(a.orders), was: fmt(b.orders), delta: change(a.orders, b.orders) },
  { label: "Online sales (inc GST)", value: money(a.revenue), was: money(b.revenue), delta: change(a.revenue, b.revenue) },
]

const h2 = { margin: "0 0 8px 0", fontSize: "14px", fontWeight: 600, color: NAVY } as const
const cell = { padding: "6px 4px", fontSize: "13px", color: "#1f2937", borderBottom: "1px solid #ebebeb" } as const
const headCell = { ...cell, fontSize: "11px", color: "#737373", textTransform: "uppercase" as const, letterSpacing: "0.04em" }

export const WeeklyReportEmail = ({ report, charts, images, adminUrl }: WeeklyReportEmailProps) => {
  const a = report.latest
  const b = report.previous
  const cards = kpis(a, b)
  const rows = cards.flatMap((_, i) => (i % 2 ? [] : [cards.slice(i, i + 2)]))
  const chart = (id: string) => charts.find((c) => c.id === id)
  const chartImg = (id: string) => {
    const c = chart(id)
    if (!c) return null
    return (
      <Img
        src={images?.[id] ?? `cid:${id}`}
        alt={c.alt}
        width={c.width}
        height={c.height}
        style={{ display: "block", width: "100%", maxWidth: `${c.width}px`, height: "auto", margin: "0 0 22px 0" }}
      />
    )
  }

  return (
    <Base preview={`${fmt(a.ausClicks)} Google clicks from Australia, ${fmt(a.engaged)} engaged visits, ${a.orders} online orders (${money(a.revenue)}).`}>
      <Section>
        <Text style={{ margin: 0, fontSize: "12px", color: "#737373", textTransform: "uppercase", letterSpacing: "0.06em" }}>
          SC Prints weekly report
        </Text>
        <Text style={{ margin: "4px 0 2px 0", fontSize: "24px", fontWeight: 700, color: NAVY }}>{report.period.label}</Text>
        <Text style={{ margin: "0 0 16px 0", fontSize: "13px", color: "#737373" }}>Compared with {report.period.previousLabel}</Text>

        <table width="100%" cellPadding={0} cellSpacing={0} role="presentation" style={{ borderCollapse: "separate", borderSpacing: "0 8px" }}>
          <tbody>
            {rows.map((pair, ri) => (
              <tr key={ri}>
                {pair.map((k, ci) => (
                  <td
                    key={k.label}
                    width="50%"
                    style={{
                      background: "#f5f5f4",
                      borderRadius: "8px",
                      padding: "10px 12px",
                      verticalAlign: "top",
                      ...(ci === 0 ? { borderRight: "4px solid #ffffff" } : { borderLeft: "4px solid #ffffff" }),
                    }}
                  >
                    <div style={{ fontSize: "11px", color: "#737373", textTransform: "uppercase", letterSpacing: "0.04em" }}>{k.label}</div>
                    <div style={{ fontSize: "22px", fontWeight: 700, color: NAVY, margin: "2px 0" }}>{k.value}</div>
                    <div style={{ fontSize: "12px", color: "#737373" }}>
                      <span style={{ color: k.delta.color, fontWeight: 600 }}>{k.delta.label}</span>
                      {k.delta.label ? " · " : ""}was {k.was}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        {report.searchNote ? (
          <Text style={{ margin: "4px 0 0 0", fontSize: "12px", color: "#737373" }}>{report.searchNote}</Text>
        ) : null}

        <Hr style={{ margin: "18px 0", borderColor: "#e5e5e5" }} />
        {chartImg("weekly-search")}
        {chartImg("weekly-channels")}
        {chartImg("weekly-shop")}
        {chartImg("weekly-sales")}

        {report.orders.length > 0 ? (
          <>
            <Hr style={{ margin: "4px 0 18px 0", borderColor: "#e5e5e5" }} />
            <Text style={h2}>Online orders last week</Text>
            <table width="100%" cellPadding={0} cellSpacing={0} role="presentation" style={{ borderCollapse: "collapse" }}>
              <tbody>
                <tr>
                  <td style={headCell}>Order</td>
                  <td style={headCell}>Day</td>
                  <td style={{ ...headCell, textAlign: "right" }}>Value</td>
                  <td style={{ ...headCell, paddingLeft: "12px" }}>Came from</td>
                </tr>
                {report.orders.map((o) => (
                  <tr key={o.displayId}>
                    <td style={cell}>#{o.displayId}</td>
                    <td style={cell}>{o.date}</td>
                    <td style={{ ...cell, textAlign: "right" }}>{money(o.total)}</td>
                    <td style={{ ...cell, paddingLeft: "12px" }}>{o.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}

        {report.movers.up.length + report.movers.down.length > 0 ? (
          <>
            <Hr style={{ margin: "18px 0", borderColor: "#e5e5e5" }} />
            <Text style={h2}>Google rankings that moved</Text>
            <Text style={{ margin: "0 0 8px 0", fontSize: "12px", color: "#737373" }}>
              Searches seen 10 or more times in both weeks and on Google's first three pages. Position 1 is the top of page 1; 11 starts page 2.
            </Text>
            <table width="100%" cellPadding={0} cellSpacing={0} role="presentation" style={{ borderCollapse: "collapse" }}>
              <tbody>
                <tr>
                  <td style={headCell}>Search</td>
                  <td style={{ ...headCell, textAlign: "right" }}>Position</td>
                </tr>
                {[...report.movers.up.map((m) => ({ m, up: true })), ...report.movers.down.map((m) => ({ m, up: false }))].map(({ m, up }) => (
                  <tr key={m.query}>
                    <td style={cell}>
                      <span style={{ color: up ? GOOD : BAD, fontWeight: 600 }}>{up ? "▲" : "▼"}</span> {m.query}
                    </td>
                    <td style={{ ...cell, textAlign: "right", whiteSpace: "nowrap" }}>
                      {m.before.toFixed(1)} → {m.after.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}

        <Hr style={{ margin: "18px 0", borderColor: "#e5e5e5" }} />
        <Text style={{ margin: 0, fontSize: "11px", color: "#9ca3af", lineHeight: "16px" }}>
          Weeks run Monday to Sunday. Google clicks are split by where the searcher was: overseas clicks are almost never
          customers, so they are kept apart. Engaged visits are visits that lasted 10 seconds, saw two pages or did something; raw visit
          counts are left out because most Direct visits are bots. Online orders are checkout orders (accepted quotes, cancelled
          and refunded orders left out). Sources: Google Search Console, Google Analytics and the shop's orders.
          {adminUrl ? (
            <>
              {" "}
              <a href={`${adminUrl}/app/seo-analytics`} style={{ color: "#6b7280" }}>
                Open the SEO page
              </a>
            </>
          ) : null}
        </Text>
      </Section>
    </Base>
  )
}

export default WeeklyReportEmail
