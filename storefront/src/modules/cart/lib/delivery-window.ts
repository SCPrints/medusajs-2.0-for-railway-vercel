/**
 * "Estimated delivery" window: production ETA (GET /store/production-eta, business days)
 * plus the transit the shipping policy promises for standard shipping
 * (3-6 business days metro). Weekends and NSW public holidays don't count.
 */
export const TRANSIT_BUSINESS_DAYS = { low: 3, high: 6 }

// Weekdays only, from nsw.gov.au/about-nsw/public-holidays (banks-only day left out).
// shortcut: typed in per year; add 2028 before December 2027.
const NSW_HOLIDAYS = new Set([
  "2026-01-01", "2026-01-26", "2026-04-03", "2026-04-06", "2026-04-27", "2026-06-08", "2026-10-05", "2026-12-25", "2026-12-28",
  "2027-01-01", "2027-01-26", "2027-03-26", "2027-03-29", "2027-04-26", "2027-06-14", "2027-10-04", "2027-12-27", "2027-12-28",
])

export function addBusinessDays(from: Date, n: number): Date {
  const d = new Date(from)
  let added = 0
  while (added < n) {
    d.setDate(d.getDate() + 1)
    // en-CA prints the local date as YYYY-MM-DD.
    if (d.getDay() !== 0 && d.getDay() !== 6 && !NSW_HOLIDAYS.has(d.toLocaleDateString("en-CA"))) added += 1
  }
  return d
}

export function deliveryWindow(from: Date, eta: { low_days: number; high_days: number }) {
  return {
    earliest: addBusinessDays(from, eta.low_days + TRANSIT_BUSINESS_DAYS.low),
    latest: addBusinessDays(from, eta.high_days + TRANSIT_BUSINESS_DAYS.high),
  }
}

const fmt = (d: Date) => d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })

export const formatDeliveryWindow = (w: { earliest: Date; latest: Date }) => `${fmt(w.earliest)} – ${fmt(w.latest)}`

/**
 * A team store cart's close date ("Thu 18 Dec", Sydney time): every line carries it
 * (`team_store_closes_at`), and nothing is made before it. Null when no line has one.
 */
export function teamStoreCloseLabel(items: Array<{ metadata?: Record<string, unknown> | null }> | null | undefined): string | null {
  const iso = items?.map((i) => i.metadata?.team_store_closes_at).find((v): v is string => typeof v === "string")
  const d = iso ? new Date(iso) : null
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "Australia/Sydney" })
    : null
}
