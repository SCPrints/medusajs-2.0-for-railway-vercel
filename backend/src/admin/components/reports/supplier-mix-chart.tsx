import { Text } from "@medusajs/ui"

import { ReportCard } from "./report-card"
import { PALETTE } from "../../lib/reports/palette"
import { buildCsv } from "../../lib/reports/csv"
import { useReportData } from "../../lib/reports/use-report-data"
import { formatCurrency } from "../../lib/reports/format"
import { AppLink } from "../../lib/nav"

type Supplier = {
  key: "ascolour" | "other"
  label: string
  orders: number
  revenue: number
  units: number
  order_share: number
  revenue_share: number
  unit_share: number
}

type Response = {
  from: string
  to: string
  currency: string
  suppliers: Supplier[]
  totals: { orders: number; revenue: number; units: number }
}

const SUPPLIER_COLORS: Record<string, string> = {
  ascolour: PALETTE.teal700,
  other: PALETTE.slate500,
}

const StackedBar = ({
  suppliers,
  field,
  totalLabel,
  total,
}: {
  suppliers: Supplier[]
  field: "order_share" | "revenue_share" | "unit_share"
  totalLabel: string
  total: string
}) => {
  return (
    <div className="flex flex-col gap-y-1">
      <div className="flex items-baseline justify-between">
        <Text size="xsmall" className="text-ui-fg-subtle">
          {totalLabel}
        </Text>
        <Text size="small" className="font-semibold tabular-nums">
          {total}
        </Text>
      </div>
      <div className="h-6 w-full rounded-sm overflow-hidden flex border border-ui-border-base">
        {suppliers.every((s) => s[field] === 0) ? (
          <div className="flex-1 bg-ui-bg-subtle flex items-center justify-center">
            <Text size="xsmall" className="text-ui-fg-muted">
              No data
            </Text>
          </div>
        ) : (
          suppliers.map((s) => (
            <div
              key={s.key}
              title={`${s.label}: ${(s[field] * 100).toFixed(1)}%`}
              style={{
                background: SUPPLIER_COLORS[s.key],
                width: `${s[field] * 100}%`,
                minWidth: s[field] > 0 ? "2px" : "0",
              }}
            />
          ))
        )}
      </div>
    </div>
  )
}

export const SupplierMixChart = ({
  fromIso,
  toIso,
regionId,
}: {
  fromIso: string
  toIso: string
  regionId: string | null
}) => {
  const { data, loading, error } = useReportData<Response>("/admin/reports/supplier-mix", {
    from: fromIso,
    to: toIso,
    region_id: regionId,
  })


  const suppliers = data?.suppliers ?? []
  const currency = data?.currency ?? "aud"

  return (
    <ReportCard
      title="Orders sent to AS Colour"
      caption="Orders sent to AS Colour through their API vs every other order, by orders, revenue and units. AS Colour garments ordered by hand count as not sent, so this isn't a brand split."
      help={{
        title: "Orders sent to AS Colour",
        body: "How dependent the business is on each blanks supplier. Three angles — orders, revenue, units — because each one tells a different story about supplier risk.",
        bullets: [
          "AS Colour share >80% on every angle = single-supplier concentration risk. A delivery problem at AS Colour becomes a business problem.",
          "Use this in tandem with AS Colour throughput (Production tab) — if their lead times slip while they're 90% of your sourcing, plan a dual-supplier strategy.",
          "Orders are identified by the metadata.ascolour_order_id stamp; everything else is 'Not sent to AS Colour'.",
        ],
      }}
      loading={loading}
      error={error}
      csv={
        suppliers.length === 0
          ? undefined
          : {
              filenameBase: "supplier-mix",
              build: () =>
                buildCsv(
                  [
                    "Supplier",
                    "Orders",
                    "Revenue",
                    "Units",
                    "Order share %",
                    "Revenue share %",
                    "Unit share %",
                  ],
                  suppliers.map((s) => [
                    s.label,
                    s.orders,
                    s.revenue,
                    s.units,
                    (s.order_share * 100).toFixed(1),
                    (s.revenue_share * 100).toFixed(1),
                    (s.unit_share * 100).toFixed(1),
                  ])
                ),
            }
      }
    >
      <div className="flex flex-col gap-y-3">
        <StackedBar
          suppliers={suppliers}
          field="revenue_share"
          totalLabel="Revenue"
          total={formatCurrency(data?.totals.revenue ?? 0, currency)}
        />
        <StackedBar
          suppliers={suppliers}
          field="order_share"
          totalLabel="Orders"
          total={String(data?.totals.orders ?? 0)}
        />
        <StackedBar
          suppliers={suppliers}
          field="unit_share"
          totalLabel="Units"
          total={(data?.totals.units ?? 0).toLocaleString("en-AU")}
        />
        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1">
          {suppliers.map((s) => (
            <AppLink
              key={s.key}
              href={`/app/production?supplier=${encodeURIComponent(s.key)}`}
              className="flex items-center gap-x-1 hover:bg-ui-bg-subtle rounded-sm px-1 -mx-1"
              title={`Filter Production by ${s.label}`}
            >
              <span
                className="inline-block w-2.5 h-2.5 rounded-xs"
                style={{ background: SUPPLIER_COLORS[s.key] }}
              />
              <Text size="xsmall" className="text-ui-fg-subtle">
                {s.label}{" "}
                <span className="text-ui-fg-base font-medium tabular-nums">
                  {(s.revenue_share * 100).toFixed(1)}% rev
                </span>
              </Text>
            </AppLink>
          ))}
        </div>
      </div>
    </ReportCard>
  )
}
