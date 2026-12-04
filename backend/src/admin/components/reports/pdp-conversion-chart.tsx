import { Text } from "@medusajs/ui"
import { useState } from "react"

import { ReportCard } from "./report-card"
import { EmptyState } from "./empty-state"
import { PALETTE } from "../../lib/reports/palette"
import { buildCsv } from "../../lib/reports/csv"
import { useReportData } from "../../lib/reports/use-report-data"
import { formatCurrency } from "../../lib/reports/format"
import { useGo } from "../../lib/nav"

type Row = {
  handle: string
  title: string
  product_id: string | null
  page_views: number
  orders: number
  revenue: number
  conversion_rate_pct: number
  revenue_per_view: number
}

type Response = {
  configured: boolean
  from: string
  to: string
  products: Row[]
  error?: string
}

export const PdpConversionChart = ({
  fromIso,
  toIso,
  regionId,
}: {
  fromIso: string
  toIso: string
  regionId: string | null
}) => {
  const go = useGo()
  const { data, loading, error, loadedAt } = useReportData<Response>("/admin/reports/pdp-conversion", {
    from: fromIso,
    to: toIso,
    region_id: regionId,
  })
  const [sortBy, setSortBy] = useState<"views" | "conversion" | "revenue_per_view">("views")


  if (data && !data.configured) {
    return (
      <ReportCard title="PDP conversion rate">
        <EmptyState
          title="GA4 not configured"
          body="Set GOOGLE_SERVICE_ACCOUNT_JSON + GA4_PROPERTY_ID on the backend so this report can read product page views."
        />
      </ReportCard>
    )
  }

  const rows = (data?.products ?? []).slice().sort((a, b) => {
    if (sortBy === "views") return b.page_views - a.page_views
    if (sortBy === "conversion")
      return b.conversion_rate_pct - a.conversion_rate_pct
    return b.revenue_per_view - a.revenue_per_view
  })

  return (
    <ReportCard
      title="PDP conversion rate"
      caption="Checkout orders only, because quote orders are entered by staff. For each product page, orders containing that product ÷ GA4 page-views. Sort by views to find high-traffic-low-conversion pages — that's where the biggest copy / pricing / mockup wins live."
      help={{
        title: "PDP conversion rate",
        body: "For each product detail page (PDP), how many GA4 page-views it received and how many of those views ended in an order containing that product. Sort by views to find your high-traffic-low-conversion pages — that's where copy / pricing / mockup tweaks pay best.",
        bullets: [
          "Conversion rate = orders containing this product ÷ page-views on /products/[handle].",
          "Revenue per view ranks pages by how much they earn each time they're seen — better than raw conversion when comparing across price tiers.",
          "GA4 page paths key off the product handle; renaming a product loses its history. Plan slug changes deliberately and merge totals manually if needed.",
        ],
      }}
      loading={loading}
      error={error}
      loadedAt={loadedAt}
      rightAccessory={
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as any)}
          className="text-xs border border-ui-border-base rounded-sm px-2 py-1 bg-ui-bg-base"
        >
          <option value="views">Sort by views</option>
          <option value="conversion">Sort by conversion %</option>
          <option value="revenue_per_view">Sort by $/view</option>
        </select>
      }
      csv={
        rows.length === 0
          ? undefined
          : {
              filenameBase: "pdp-conversion",
              build: () =>
                buildCsv(
                  ["Handle", "Title", "Page views", "Orders", "Conversion %", "Revenue", "$/view"],
                  rows.map((r) => [
                    r.handle,
                    r.title,
                    r.page_views,
                    r.orders,
                    r.conversion_rate_pct,
                    r.revenue,
                    r.revenue_per_view,
                  ])
                ),
            }
      }
    >
      {rows.length === 0 ? (
        <EmptyState
          title="No PDP traffic in window"
          body="GA4 hasn't recorded any /products/[handle] views in the selected window. Wait for traffic or extend the date range."
        />
      ) : (
        <div className="overflow-auto max-h-[480px] mt-3">
          <table className="w-full text-xs">
            <thead className="text-left text-ui-fg-subtle">
              <tr className="border-b border-ui-border-base">
                <th className="px-2 py-1 font-medium">Product</th>
                <th className="px-2 py-1 font-medium text-right">Views</th>
                <th className="px-2 py-1 font-medium text-right">Orders</th>
                <th className="px-2 py-1 font-medium text-right">Conv %</th>
                <th className="px-2 py-1 font-medium text-right">$/view</th>
                <th className="px-2 py-1 font-medium text-right">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 100).map((r) => {
                const lowConv =
                  r.page_views >= 100 && r.conversion_rate_pct < 1
                const href = r.product_id
                  ? `/app/products/${r.product_id}`
                  : null
                return (
                  <tr
                    key={r.handle}
                    className="border-b border-ui-border-base hover:bg-ui-bg-subtle"
                    onClick={() => {
                      if (href) go(href)
                    }}
                    style={
                      lowConv
                        ? {
                            background: "rgba(217,119,6,0.05)",
                            cursor: href ? "pointer" : undefined,
                          }
                        : { cursor: href ? "pointer" : undefined }
                    }
                    title={
                      lowConv
                        ? "High traffic, low conversion — review copy / pricing / mockups"
                        : undefined
                    }
                  >
                    <td className="px-2 py-1 truncate max-w-[280px]">
                      <Text size="small" className="font-medium truncate">
                        {r.title}
                      </Text>
                      <Text
                        size="xsmall"
                        className="text-ui-fg-muted font-mono text-[10px]"
                      >
                        {r.handle}
                      </Text>
                    </td>
                    <td className="px-2 py-1 tabular-nums text-right font-medium">
                      {r.page_views.toLocaleString("en-AU")}
                    </td>
                    <td className="px-2 py-1 tabular-nums text-right">
                      {r.orders}
                    </td>
                    <td
                      className="px-2 py-1 tabular-nums text-right font-medium"
                      style={{
                        color: lowConv
                          ? PALETTE.amber600
                          : r.conversion_rate_pct > 5
                            ? PALETTE.emerald600
                            : undefined,
                      }}
                    >
                      {r.conversion_rate_pct.toFixed(1)}%
                    </td>
                    <td className="px-2 py-1 tabular-nums text-right text-ui-fg-muted">
                      {formatCurrency(r.revenue_per_view)}
                    </td>
                    <td className="px-2 py-1 tabular-nums text-right">
                      {formatCurrency(r.revenue)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </ReportCard>
  )
}
