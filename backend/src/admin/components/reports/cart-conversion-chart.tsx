import { Text } from "@medusajs/ui"

import { ReportCard } from "./report-card"
import { PALETTE } from "../../lib/reports/palette"
import { buildCsv } from "../../lib/reports/csv"
import { useReportData } from "../../lib/reports/use-report-data"
import { formatCurrency } from "../../lib/reports/format"
import { KpiTile } from "./kpi-tile"

type Response = {
  from: string
  to: string
  currency: string
  summary: {
    total_carts: number
    completed_carts: number
    active_carts: number
    abandoned_carts: number
    conversion_rate: number
    abandonment_rate: number
    median_completed_value: number
    median_abandoned_value: number
  }
  data_available: boolean
  error?: string
}

export const CartConversionChart = ({
  fromIso,
  toIso,
  regionId,
}: {
  fromIso: string
  toIso: string
  regionId: string | null
}) => {
  const { data, loading, error } = useReportData<Response>("/admin/reports/cart-conversion", {
    from: fromIso,
    to: toIso,
    region_id: regionId,
  })


  const summary = data?.summary
  const currency = data?.currency ?? "aud"
  const conversionPct = summary
    ? (summary.conversion_rate * 100).toFixed(1)
    : "0.0"
  const abandonmentPct = summary
    ? (summary.abandonment_rate * 100).toFixed(1)
    : "0.0"

  // Compute the funnel-style horizontal segments.
  const total = summary?.total_carts ?? 0
  const completedShare = total > 0 ? (summary?.completed_carts ?? 0) / total : 0
  const activeShare = total > 0 ? (summary?.active_carts ?? 0) / total : 0
  const abandonedShare = total > 0 ? (summary?.abandoned_carts ?? 0) / total : 0

  return (
    <ReportCard
      title="Cart-to-order conversion"
      caption="Bottom slice of the funnel from Medusa data alone — what % of carts created in the window became orders. Pre-cart drop-off (sessions, PDP views) needs Tier C event tracking."
      help={{
        title: "Cart-to-order conversion",
        body: "The narrowest part of the conversion funnel: of every cart customers built in the window, how many actually became paid orders. Pre-cart steps (page views, add-to-cart) live in PDP conversion or the GA4 funnel chart.",
        bullets: [
          "Healthy stores see 35–55% — anything below 25% usually means checkout friction (shipping shock, payment failure, login wall).",
          "If the median abandoned cart is bigger than the median completed cart, customers are getting cost shock at the shipping step — review thresholds and copy.",
          "Conversion counts every cart created in the window, including carts still active. Abandonment only counts carts idle for over 24 hours.",
        ],
      }}
      loading={loading}
      error={error}
      csv={
        !data?.data_available
          ? undefined
          : {
              filenameBase: "cart-conversion",
              build: () =>
                buildCsv(
                  ["Metric", "Value"],
                  [
                    ["Total carts", summary?.total_carts ?? 0],
                    ["Completed carts", summary?.completed_carts ?? 0],
                    ["Active carts", summary?.active_carts ?? 0],
                    ["Abandoned carts", summary?.abandoned_carts ?? 0],
                    ["Conversion rate %", conversionPct],
                    ["Abandonment rate %", abandonmentPct],
                    ["Median completed cart value", summary?.median_completed_value ?? 0],
                    ["Median abandoned cart value", summary?.median_abandoned_value ?? 0],
                  ]
                ),
            }
      }
    >
      {!data?.data_available ? (
        <Text size="xsmall" className="text-ui-fg-muted">
          Cart data isn't graphable right now.
        </Text>
      ) : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile
          label="Conversion rate"
          value={`${conversionPct}%`}
          color={PALETTE.emerald600}
        />
        <KpiTile
          label="Abandonment rate"
          value={`${abandonmentPct}%`}
          color={PALETTE.rose600}
        />
        <KpiTile
          label="Median completed cart"
          value={formatCurrency(summary?.median_completed_value ?? 0, currency)}
        />
        <KpiTile
          label="Median abandoned cart"
          value={formatCurrency(summary?.median_abandoned_value ?? 0, currency)}
          color={
            summary &&
            summary.median_abandoned_value > summary.median_completed_value
              ? PALETTE.amber600
              : undefined
          }
        />
      </div>

      <div className="flex flex-col gap-y-1 mt-2">
        <Text size="xsmall" className="text-ui-fg-subtle">
          {total} carts in window · {summary?.completed_carts ?? 0} completed ·{" "}
          {summary?.active_carts ?? 0} still active · {summary?.abandoned_carts ?? 0}{" "}
          abandoned
        </Text>
        <div className="h-6 w-full rounded-sm overflow-hidden flex border border-ui-border-base">
          <div
            style={{
              background: PALETTE.emerald600,
              width: `${completedShare * 100}%`,
            }}
            title={`Completed: ${conversionPct}%`}
          />
          <div
            style={{
              background: PALETTE.amber600,
              width: `${activeShare * 100}%`,
            }}
            title={`Active: ${(activeShare * 100).toFixed(1)}%`}
          />
          <div
            style={{
              background: PALETTE.rose600,
              width: `${abandonedShare * 100}%`,
            }}
            title={`Abandoned: ${abandonmentPct}%`}
          />
        </div>
        {summary &&
        summary.median_abandoned_value > summary.median_completed_value ? (
          <Text
            size="xsmall"
            style={{ color: PALETTE.amber600 }}
            className="mt-1"
          >
            Abandoned carts are bigger on average — usually a checkout-cost
            shock (shipping or surcharges) rather than commitment doubt.
          </Text>
        ) : null}
      </div>
    </ReportCard>
  )
}
