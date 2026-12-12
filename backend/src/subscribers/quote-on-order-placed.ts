import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { SubscriberArgs, SubscriberConfig } from "@medusajs/medusa"

import { QUOTE_CONVERSION_ENABLED } from "../lib/constants"
import { QUOTE_MODULE } from "../modules/quote"
import { writeAudit } from "../lib/audit-log"
import { AUDIT_ACTION, AUDIT_ENTITY } from "../lib/audit-entities"
import { captureEvent } from "../lib/posthog"

/**
 * Phase 11. When an order lands that originated from an accepted
 * quote, close the loop:
 *   1. Stamp `quote.metadata.order_id` so the quote points back at the
 *      resulting order
 *   2. If the quote is somehow still `quoted` (e.g. cart created via
 *      a route that didn't transition through the accept flow), move
 *      it to `accepted` with `accepted_at = now`
 *   3. Append a `QuoteEvent` (type: status_changed, body: { converted })
 *   4. Write `audit_log` rows (entity=quote, action=converted)
 *
 * Quote correlation:
 *   The quote-accept route at `backend/src/api/store/quotes/[id]/accept`
 *   stamps `cart.metadata.quote_id` AND `quote.metadata.cart_id`. The
 *   order inherits the cart's metadata; failing that we read the cart
 *   through the order-cart link.
 *
 * Idempotent — re-firing the subscriber after a successful run is a
 * no-op because `metadata.order_id` is already set.
 *
 * Gated by `QUOTE_CONVERSION_ENABLED=true` (default true — the loop-
 * closure is desired in production).
 */
export default async function quoteOnOrderPlaced({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  if (!QUOTE_CONVERSION_ENABLED) return
  const orderId = data?.id
  if (!orderId) return

  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const orderService = container.resolve(Modules.ORDER) as any
  const query = container.resolve(ContainerRegistrationKeys.QUERY) as any

  let order: any
  try {
    order = await orderService.retrieveOrder(orderId)
  } catch {
    return
  }

  // completeCartWorkflow copies cart metadata onto the order, so quote_id is
  // normally on the order. Backup: read the cart through the order-cart link
  // (orders have no cart_id column).
  let quoteId: string | null = null
  const orderMeta = (order?.metadata ?? {}) as Record<string, unknown>
  if (typeof orderMeta.quote_id === "string") {
    quoteId = orderMeta.quote_id
  }

  if (!quoteId) {
    try {
      const { data: rows } = await query.graph({
        entity: "order",
        fields: ["id", "cart.metadata"],
        filters: { id: orderId },
      })
      const cartMeta = ((rows as any[])?.[0]?.cart?.metadata ?? {}) as Record<string, unknown>
      if (typeof cartMeta.quote_id === "string") {
        quoteId = cartMeta.quote_id
      }
    } catch {
      /* soft fail */
    }
  }

  if (!quoteId) return // not a quote-derived order

  const quoteService = container.resolve(QUOTE_MODULE) as any
  let quote: any
  try {
    quote = await quoteService.retrieveQuote(quoteId)
  } catch {
    logger.warn(
      `quote-on-order-placed: quote ${quoteId} not found for order ${orderId}`
    )
    return
  }

  const quoteMeta = (quote.metadata ?? {}) as Record<string, unknown>
  // Idempotency: if the quote is already stamped with this order_id,
  // we've already run for this pair.
  if (quoteMeta.order_id === orderId) return

  const fromStatus = String(quote.status ?? "")
  const update: Record<string, unknown> = {
    id: quoteId,
    metadata: { ...quoteMeta, order_id: orderId },
  }
  // Jobs started from a form / the New job drawer carry only an email; the
  // order's customer is the real match (Medusa found or created it by email).
  const customerId: string | null =
    quote.customer_id ?? (typeof order?.customer_id === "string" ? order.customer_id : null)
  if (!quote.customer_id && customerId) update.customer_id = customerId
  if (fromStatus !== "accepted") {
    update.status = "accepted"
    update.accepted_at = new Date()
  }

  try {
    await quoteService.updateQuotes([update])
  } catch (err: any) {
    logger.warn(
      `quote-on-order-placed: update failed for quote ${quoteId}: ${err?.message ?? err}`
    )
    return
  }

  try {
    await quoteService.createQuoteEvents([
      {
        quote_id: quoteId,
        type: "status_changed",
        actor: "system",
        body: {
          from: fromStatus,
          to: "accepted",
          order_id: orderId,
          converted: true,
        },
      },
    ])
  } catch (err: any) {
    logger.warn(
      `quote-on-order-placed: create QuoteEvent failed for ${quoteId}: ${err?.message ?? err}`
    )
  }

  await writeAudit({
    container,
    entity: AUDIT_ENTITY.QUOTE,
    entity_id: quoteId,
    action: AUDIT_ACTION.CONVERTED,
    actor_id: "system",
    details: { from: fromStatus, order_id: orderId },
  })
  // Also surface on the customer's timeline if the quote has one.
  if (customerId) {
    await writeAudit({
      container,
      entity: AUDIT_ENTITY.CUSTOMER,
      entity_id: customerId,
      action: AUDIT_ACTION.CONVERTED,
      actor_id: "system",
      details: { quote_id: quoteId, order_id: orderId },
    })
  }

  try {
    captureEvent(quote.email ?? "system", "quote_converted_to_order", {
      quote_id: quoteId,
      order_id: orderId,
      from_status: fromStatus,
    })
  } catch {
    /* best-effort */
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
