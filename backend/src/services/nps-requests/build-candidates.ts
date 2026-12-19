import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import {
  NPS_MIN_GAP_DAYS_PER_CUSTOMER,
  NPS_REQUEST_DAYS_AFTER_DELIVERED,
} from "../../lib/constants"
import { isNotProceeding } from "../../lib/reports/orders"

const DAY_MS = 24 * 60 * 60 * 1000
// A delivery is asked about for this many days from its ask day, then never.
// Without it, switching NPS on emailed every order ever delivered.
const NPS_ASK_WINDOW_DAYS = 30

export type NpsCandidate = {
  order_id: string
  order_display_id: number | null
  email: string
  first_name: string | null
  customer_id: string | null
  delivered_at: string
  country_code: string | null
}

/**
 * When the job was marked delivered. The stage history is read first:
 * `production_stage_changed_at` also moves when the artwork or blanks track
 * moves, which made an old delivery look new.
 */
const deliveredAtOf = (meta: Record<string, unknown>): string | null => {
  const history = Array.isArray(meta.production_stage_history) ? (meta.production_stage_history as any[]) : []
  const entry = [...history].reverse().find((h) => h?.stage === "delivered" && typeof h?.changed_at === "string")
  const at = entry?.changed_at ?? meta.production_stage_changed_at
  return typeof at === "string" && Number.isFinite(Date.parse(at)) ? at : null
}

/**
 * The orders to ask about, from the loaded orders: delivered at least
 * `NPS_REQUEST_DAYS_AFTER_DELIVERED` days ago and no more than
 * `NPS_ASK_WINDOW_DAYS` past that, not asked yet, not cancelled or fully
 * refunded. One per email address
 * (the latest delivery), so a customer with three jobs gets one email.
 */
export function pickNpsOrders(orders: any[], now: Date): NpsCandidate[] {
  const newest = now.getTime() - NPS_REQUEST_DAYS_AFTER_DELIVERED * DAY_MS
  const oldest = newest - NPS_ASK_WINDOW_DAYS * DAY_MS
  const byEmail = new Map<string, NpsCandidate>()
  for (const o of orders ?? []) {
    if (!o || isNotProceeding(o)) continue
    if (typeof o.email !== "string" || o.email.length === 0) continue
    const meta = (o.metadata as Record<string, unknown> | undefined) ?? {}
    if (meta.production_stage !== "delivered" || meta.nps_request_sent_at) continue
    const deliveredAt = deliveredAtOf(meta)
    if (!deliveredAt) continue
    const deliveredMs = Date.parse(deliveredAt)
    if (deliveredMs > newest || deliveredMs < oldest) continue
    const email = (o.email as string).toLowerCase()
    const kept = byEmail.get(email)
    if (kept && Date.parse(kept.delivered_at) >= deliveredMs) continue
    byEmail.set(email, {
      order_id: o.id as string,
      order_display_id: typeof o.display_id === "number" ? o.display_id : null,
      email,
      first_name: typeof o.shipping_address?.first_name === "string" ? (o.shipping_address.first_name as string) : null,
      customer_id: typeof o.customer_id === "string" ? o.customer_id : null,
      delivered_at: deliveredAt,
      country_code:
        typeof o.shipping_address?.country_code === "string"
          ? (o.shipping_address.country_code as string).toLowerCase()
          : null,
    })
  }
  return [...byEmail.values()]
}

/**
 * Builds the queue of orders that should receive an NPS request.
 *
 * Picks orders with `pickNpsOrders`, then drops customers who:
 *   - have `marketing_consent_email === false`, or
 *   - were asked less than `NPS_MIN_GAP_DAYS_PER_CUSTOMER` days ago
 *     (`last_nps_request_sent_at`)
 *
 * Pure read — no side effects. Pair with `send-requests.ts`.
 */
export async function buildNpsCandidates(
  container: MedusaContainer,
  options: { now?: Date } = {}
): Promise<NpsCandidate[]> {
  const now = options.now ?? new Date()
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const { data: orders } = await query.graph({
    entity: "order",
    fields: [
      "id",
      "display_id",
      "email",
      "customer_id",
      "metadata",
      "status",
      "payment_status",
      // A full refund shows only in the summary.
      "summary.*",
      "shipping_address.first_name",
      "shipping_address.country_code",
    ],
    pagination: { take: 5000, skip: 0 },
  })

  const eligibleOrders = pickNpsOrders((orders as any[]) ?? [], now)

  if (eligibleOrders.length === 0) return []

  // ---- Filter by customer consent + gap ----
  const customerIds = Array.from(
    new Set(
      eligibleOrders
        .map((c) => c.customer_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  )
  const customerMeta = new Map<string, Record<string, unknown>>()
  if (customerIds.length > 0) {
    try {
      const { data: customers } = await query.graph({
        entity: "customer",
        fields: ["id", "metadata"],
        filters: { id: customerIds },
        pagination: { take: customerIds.length, skip: 0 },
      })
      for (const c of (customers as any[]) ?? []) {
        customerMeta.set(c.id as string, (c.metadata ?? {}) as Record<string, unknown>)
      }
    } catch {
      // treat as no metadata — order still eligible
    }
  }

  const gapMs = NPS_MIN_GAP_DAYS_PER_CUSTOMER * DAY_MS
  return eligibleOrders.filter((candidate) => {
    if (!candidate.customer_id) return true
    const meta = customerMeta.get(candidate.customer_id) ?? {}
    if (meta.marketing_consent_email === false) return false
    const lastNps = meta.last_nps_request_sent_at
    if (typeof lastNps === "string") {
      const ms = Date.parse(lastNps)
      if (Number.isFinite(ms) && now.getTime() - ms < gapMs) return false
    }
    return true
  })
}
