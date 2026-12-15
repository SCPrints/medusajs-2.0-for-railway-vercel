import { addDays, buildWeeklyReport, channelOf, lastCompleteWeekEnd, type WeeklyRaw } from "../build"
import { channelChartSvg, niceMax, renderWeeklyCharts, salesChartSvg, searchChartSvg, shopChartSvg } from "../charts"

// Two weeks: 23–29 Nov (previous) and 30 Nov–6 Dec (latest).
const raw = (): WeeklyRaw => ({
  weekEnd: "2026-12-06",
  weeks: 2,
  gscDays: [
    { date: "2026-11-23", clicks: 10, impressions: 100, position: 40 },
    { date: "2026-11-29", clicks: 4, impressions: 300, position: 20 },
    { date: "2026-11-30", clicks: 6, impressions: 200, position: 30 },
    { date: "2026-12-05", clicks: 2, impressions: 200, position: 30 },
    { date: "2026-12-06", clicks: 1, impressions: 20, position: 10 },
  ],
  // Australia only: the rest of gscDays is overseas.
  gscAusDays: [
    { date: "2026-11-23", clicks: 8, impressions: 80, position: 40 },
    { date: "2026-11-30", clicks: 5, impressions: 150, position: 30 },
    { date: "2026-12-05", clicks: 2, impressions: 150, position: 30 },
  ],
  gscBrandDays: [{ date: "2026-12-01", clicks: 3, impressions: 5, position: 1 }],
  gscQueries: {
    previous: [
      { key: "screen printing melbourne", clicks: 0, impressions: 25, position: 24 },
      { key: "deep search", clicks: 0, impressions: 25, position: 70 },
      { key: "custom printing sydney", clicks: 0, impressions: 19, position: 21 },
      { key: "sc prints", clicks: 7, impressions: 14, position: 2 },
      { key: "rare search", clicks: 0, impressions: 3, position: 9 },
    ],
    latest: [
      { key: "screen printing melbourne", clicks: 0, impressions: 36, position: 18 },
      { key: "deep search", clicks: 0, impressions: 25, position: 50 },
      { key: "custom printing sydney", clicks: 0, impressions: 29, position: 27 },
      { key: "sc prints", clicks: 8, impressions: 14, position: 1 },
      { key: "rare search", clicks: 0, impressions: 30, position: 2 },
    ],
  },
  gaDays: [
    { date: "2026-11-24", sessions: 500, engaged: 80, cartAdds: 8, checkouts: 0 },
    { date: "2026-12-01", sessions: 300, engaged: 100, cartAdds: 14, checkouts: 8 },
  ],
  gaSources: [
    { date: "2026-12-01", source: "google", medium: "organic", campaign: "(organic)", sessions: 30, engaged: 20 },
    { date: "2026-12-01", source: "google", medium: "organic", campaign: "gbp", sessions: 9, engaged: 9 },
    { date: "2026-12-01", source: "chatgpt.com", medium: "organic", campaign: "(organic)", sessions: 10, engaged: 8 },
    { date: "2026-12-01", source: "duckduckgo", medium: "organic", campaign: "(organic)", sessions: 4, engaged: 3 },
    { date: "2026-12-01", source: "(direct)", medium: "(none)", campaign: "(direct)", sessions: 240, engaged: 38 },
  ],
  gaEvents: [
    { date: "2026-12-02", event: "customizer_design_started", sessions: 21 },
    { date: "2026-12-03", event: "generate_lead", sessions: 7 },
  ],
  gaPurchases: [
    { transactionId: "150", source: "chatgpt.com", medium: "organic", campaign: "(organic)" },
    { transactionId: "153", source: "duckduckgo", medium: "organic", campaign: "(organic)" },
  ],
  orders: [
    { displayId: 150, date: "2026-11-30", total: 2409.24, teamStore: false },
    { displayId: 155, date: "2026-12-04", total: 199.48, teamStore: true },
    { displayId: 153, date: "2026-12-02", total: 170.14, teamStore: false },
    { displayId: 160, date: "2026-12-07", total: 50, teamStore: false }, // outside the report
  ],
})

describe("buildWeeklyReport", () => {
  const r = buildWeeklyReport(raw())

  it("buckets days into Monday-to-Sunday weeks", () => {
    expect(r.weeks.map((w) => [w.start, w.end])).toEqual([
      ["2026-11-23", "2026-11-29"],
      ["2026-11-30", "2026-12-06"],
    ])
    expect(r.period).toEqual({ label: "30 Nov to 6 Dec", previousLabel: "23 Nov to 29 Nov" })
    expect(r.previous.clicks).toBe(14)
    expect(r.latest.clicks).toBe(9)
    expect(r.latest.brandClicks).toBe(3)
    // Australia vs overseas: 7 of 9 last week, 8 of 14 the week before.
    expect([r.latest.ausClicks, r.previous.ausClicks]).toEqual([7, 8])
    expect(r.latest.impressions).toBe(420)
    // Impression-weighted: (200×30 + 200×30 + 20×10) / 420
    expect(r.latest.position).toBeCloseTo(29.05, 2)
    expect(r.previous.position).toBeCloseTo(25, 5)
  })

  it("counts engaged visits by channel, Studio designs, leads and orders", () => {
    expect(r.latest.channels).toEqual({ google: 20, maps: 9, ai: 8, otherSearch: 3, direct: 38, other: 0 })
    expect(r.latest.designs).toBe(21)
    expect(r.latest.leads).toBe(7)
    expect([r.latest.cartAdds, r.latest.checkouts]).toEqual([14, 8])
    expect(r.latest.orders).toBe(3)
    expect(r.latest.revenue).toBeCloseTo(2778.86, 2)
    expect(r.previous.orders).toBe(0)
  })

  it("lists last week's orders with where they came from", () => {
    expect(r.orders).toEqual([
      { displayId: 150, date: "30 Nov", total: 2409.24, source: "ChatGPT / AI" },
      { displayId: 153, date: "2 Dec", total: 170.14, source: "DuckDuckGo" },
      { displayId: 155, date: "4 Dec", total: 199.48, source: "Team store (not tracked)" },
    ])
  })

  it("picks non-brand rank movers seen 10+ times in both weeks, near page 1", () => {
    expect(r.movers.up.map((m) => m.query)).toEqual(["screen printing melbourne"])
    expect(r.movers.down.map((m) => m.query)).toEqual(["custom printing sydney"])
  })

  it("flags an unfinished last day in Google's numbers", () => {
    expect(r.searchNote).toMatch(/6 Dec are still coming in/)
    const full = raw()
    full.gscDays[4].impressions = 190
    expect(buildWeeklyReport(full).searchNote).toBeNull()
  })
})

describe("week helpers", () => {
  it("finds the last complete Sydney week", () => {
    // Wednesday 07:00 Sydney (Tuesday 20:00 UTC) → the Sunday three days before.
    expect(lastCompleteWeekEnd(new Date("2026-12-08T20:00:00Z"))).toBe("2026-12-06")
    // Sunday evening in Sydney: that week is not over yet.
    expect(lastCompleteWeekEnd(new Date("2026-12-06T08:00:00Z"))).toBe("2026-11-29")
    expect(addDays("2026-12-06", -83)).toBe("2026-09-14")
  })

  it("sorts sources into channels", () => {
    expect(channelOf("chatgpt.com", "ai-assistant", "(not set)")).toBe("ai")
    expect(channelOf("google", "organic", "gbp")).toBe("maps")
    expect(channelOf("bing", "organic", "(organic)")).toBe("otherSearch")
    expect(channelOf("facebook.com", "referral", "(referral)")).toBe("other")
  })
})

describe("charts", () => {
  const r = buildWeeklyReport(raw())

  it("draws every chart without bad numbers", () => {
    for (const s of [searchChartSvg(r), channelChartSvg(r), shopChartSvg(r), salesChartSvg(r)]) {
      expect(s.startsWith("<svg")).toBe(true)
      expect(s).not.toMatch(/NaN|Infinity|undefined/)
    }
    expect(searchChartSvg(r)).toContain("7 Australia · 2 overseas")
    expect(niceMax(42)).toBe(50)
    expect(niceMax(6584)).toBe(8000)
    expect(niceMax(2929)).toBe(3000)
    expect(niceMax(0)).toBe(1)
  })

  it("renders PNGs", async () => {
    const pngs = await renderWeeklyCharts(r)
    expect(pngs.map((p) => p.id)).toEqual(["weekly-search", "weekly-channels", "weekly-shop", "weekly-sales"])
    for (const p of pngs) expect(p.png.subarray(1, 4).toString()).toBe("PNG")
    // Under 1 s alone, but past Jest's 5 s default when the whole suite runs in parallel.
  }, 30_000)
})
