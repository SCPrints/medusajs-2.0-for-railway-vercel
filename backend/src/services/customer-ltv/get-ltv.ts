import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { isNotProceeding } from "../../lib/reports/orders"
import { computeCustomerLtv, type LtvSummary } from "./compute-ltv"

/**
 * Container-aware wrapper around `computeCustomerLtv`. Fetches the
 * customer's non-cancelled orders via `query.graph` and applies the
 * pure aggregator. No caching — call sites that need it can wrap.
 */
export async function getCustomerLtv(
  container: MedusaContainer,
  customerId: string,
  options: { now?: Date } = {}
): Promise<LtvSummary> {
  if (!customerId) {
    return computeCustomerLtv([], options)
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  // The order's own `total` adds GST on top of GST-inclusive prices (about 10% high);
  // the summary's current total is the real one, as in the reports (review 2-28).
  const { data: orders } = await query.graph({
    entity: "order",
    fields: ["id", "total", "currency_code", "status", "created_at", "summary.*"],
    filters: { customer_id: customerId },
    pagination: { take: 5000, skip: 0 },
  })

  return computeCustomerLtv(
    ((orders as any[]) ?? []).map((o) => {
      const current = o?.summary?.current_order_total
      return {
        total: current != null && Number.isFinite(Number(current)) ? Number(current) : o?.total,
        currency_code: o?.currency_code,
        // A fully refunded order is not spend; computeCustomerLtv skips cancelled ones.
        status: isNotProceeding(o) ? "canceled" : o?.status,
        created_at: o?.created_at,
      }
    }),
    options
  )
}
