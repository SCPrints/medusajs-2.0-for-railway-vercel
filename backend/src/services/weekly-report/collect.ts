import { google } from "googleapis"

import { GA4_PROPERTY_ID, GSC_SITE_URL } from "../../lib/constants"
import { fetchOrdersForReports, isCheckoutOrder, isNotProceeding } from "../../lib/reports/orders"
import { buildGa4Caller } from "../seo-analytics/ga4-caller"
import { buildGoogleJwt } from "../seo-analytics/google-auth"
import { BRAND_QUERY_REGEX } from "../seo-analytics/gsc-client"
import { withTransientRetry } from "../seo-analytics/retry"
import { addDays, sydneyDate, type WeeklyOrder, type WeeklyRaw } from "./build"

/** Weeks of history the trend charts show. */
export const REPORT_WEEKS = 12

/** Studio + enquiry events counted per week (sessions with the event). */
const COUNTED_EVENTS = ["customizer_design_started", "generate_lead"]

const num = (v: unknown) => Number(v ?? 0) || 0
// GA4 dates come back as YYYYMMDD.
const isoDate = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`

/**
 * Everything the weekly report needs from Search Console and GA4, for the
 * REPORT_WEEKS Monday-to-Sunday weeks ending `weekEnd` (a Sunday).
 */
export async function collectSearchAndTraffic(
  weekEnd: string
): Promise<Omit<WeeklyRaw, "orders">> {
  if (!GSC_SITE_URL || !GA4_PROPERTY_ID) {
    throw new Error("GSC_SITE_URL and GA4_PROPERTY_ID must be set for the weekly report")
  }
  const from = addDays(weekEnd, -(REPORT_WEEKS * 7 - 1))
  const latestStart = addDays(weekEnd, -6)
  const previousStart = addDays(weekEnd, -13)
  const previousEnd = addDays(weekEnd, -7)

  const gsc = google.searchconsole({
    version: "v1",
    auth: buildGoogleJwt(["https://www.googleapis.com/auth/webmasters.readonly"]),
  })
  const AUSTRALIA = { dimension: "country", operator: "equals", expression: "aus" }
  const BRAND = { dimension: "query", operator: "includingRegex", expression: BRAND_QUERY_REGEX }
  const gscQuery = async (startDate: string, endDate: string, dimension: string, filters: (typeof BRAND)[] = []) => {
    const res = await withTransientRetry(() =>
      gsc.searchanalytics.query({
        siteUrl: GSC_SITE_URL!,
        requestBody: {
          startDate,
          endDate,
          dimensions: [dimension],
          rowLimit: 1000,
          // "all" includes the last day or two that "final" still leaves out.
          dataState: "all",
          ...(filters.length && { dimensionFilterGroups: [{ filters }] }),
        },
      })
    )
    return (res.data.rows ?? []).map((r) => ({
      key: r.keys?.[0] ?? "",
      clicks: num(r.clicks),
      impressions: num(r.impressions),
      position: num(r.position),
    }))
  }

  const ga4 = buildGa4Caller()
  const property = `properties/${GA4_PROPERTY_ID}`
  const ga4Rows = async (
    dimensions: string[],
    metrics: string[],
    startDate = from,
    endDate = weekEnd,
    dimensionFilter?: unknown
  ) => {
    const { rows } = await ga4.runReport({
      property,
      dateRanges: [{ startDate, endDate }],
      dimensions: dimensions.map((name) => ({ name })),
      metrics: metrics.map((name) => ({ name })),
      limit: 10000,
      ...(dimensionFilter ? { dimensionFilter } : {}),
    })
    return rows.map((r) => ({
      d: (r.dimensionValues ?? []).map((v) => v.value ?? ""),
      m: (r.metricValues ?? []).map((v) => num(v.value)),
    }))
  }

  const [gscDays, gscAusDays, gscBrandDays, previousQueries, latestQueries, gaDays, gaSources, gaEvents, gaPurchases] =
    await Promise.all([
      gscQuery(from, weekEnd, "date"),
      // A country filter keeps GSC's anonymised queries; only query filters drop them.
      gscQuery(from, weekEnd, "date", [AUSTRALIA]),
      gscQuery(from, weekEnd, "date", [BRAND, AUSTRALIA]),
      gscQuery(previousStart, previousEnd, "query"),
      gscQuery(latestStart, weekEnd, "query"),
      ga4Rows(["date"], ["sessions", "engagedSessions", "addToCarts", "checkouts"]),
      ga4Rows(["date", "sessionSource", "sessionMedium", "sessionCampaignName"], ["sessions", "engagedSessions"]),
      ga4Rows(["date", "eventName"], ["sessions"], from, weekEnd, {
        filter: { fieldName: "eventName", inListFilter: { values: COUNTED_EVENTS } },
      }),
      ga4Rows(["transactionId", "sessionSource", "sessionMedium", "sessionCampaignName"], ["ecommercePurchases"], previousStart, weekEnd),
    ])

  const day = (r: { key: string; clicks: number; impressions: number; position: number }) => ({
    date: r.key,
    clicks: r.clicks,
    impressions: r.impressions,
    position: r.position,
  })

  return {
    weekEnd,
    weeks: REPORT_WEEKS,
    gscDays: gscDays.map(day),
    gscAusDays: gscAusDays.map(day),
    gscBrandDays: gscBrandDays.map(day),
    gscQueries: { previous: previousQueries, latest: latestQueries },
    gaDays: gaDays.map(({ d, m }) => ({
      date: isoDate(d[0]),
      sessions: m[0],
      engaged: m[1],
      cartAdds: m[2],
      checkouts: m[3],
    })),
    gaSources: gaSources.map(({ d, m }) => ({
      date: isoDate(d[0]),
      source: d[1],
      medium: d[2],
      campaign: d[3],
      sessions: m[0],
      engaged: m[1],
    })),
    gaEvents: gaEvents.map(({ d, m }) => ({ date: isoDate(d[0]), event: d[1], sessions: m[0] })),
    gaPurchases: gaPurchases.map(({ d }) => ({ transactionId: d[0], source: d[1], medium: d[2], campaign: d[3] })),
  }
}

/**
 * Orders customers placed through the shop checkout (accepted quotes and
 * cancelled or refunded orders left out), dated in Sydney time.
 */
export async function loadWeeklyOrders(query: any, pg: any, from: string, to: string): Promise<WeeklyOrder[]> {
  const orders = await fetchOrdersForReports(query, { pg })
  return orders
    .filter((o) => isCheckoutOrder(o) && !isNotProceeding(o))
    .map((o) => ({
      displayId: Number(o.display_id),
      date: sydneyDate(new Date(o.created_at)),
      total: Number(o.total) || 0,
      teamStore: Boolean((o.metadata as Record<string, unknown> | null)?.team_store_id),
    }))
    .filter((o) => o.date >= from && o.date <= to)
}
