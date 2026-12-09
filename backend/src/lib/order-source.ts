/**
 * Who made an order, for the staff "new order" emails. Online = the customer
 * checked out a cart, accepted a quote online or ordered from the portal.
 * Anything else with no cart is staff, so a new staff path (or a draft order
 * made in Medusa's own admin) is labelled right without a change here.
 * Pure (no @medusajs/framework import) apart from the one cart lookup.
 */
export type OrderSource = { by: "staff" | "online"; label: string }

export function orderSource(meta: Record<string, unknown>, hasCart: boolean | null): OrderSource | null {
  const quote = typeof meta.quote_public_id === "string" ? ` ${meta.quote_public_id}` : ""
  if (meta.pos_session_id) return { by: "staff", label: "POS sale" }
  if (meta.source === "quote_convert") {
    return meta.converted_via === "customer"
      ? { by: "online", label: `Customer accepted quote${quote} online` }
      : { by: "staff", label: `Converted from quote${quote} in admin` }
  }
  if (meta.fulfillment_order === true) {
    return meta.source === "portal"
      ? { by: "online", label: "Ordered in the organisation portal" }
      : { by: "staff", label: "Fulfilment order entered in admin" }
  }
  if (hasCart === null) return null
  return hasCart
    ? { by: "online", label: "Checked out on the online store" }
    : { by: "staff", label: "Draft order created in admin" }
}

/** Subject prefix: "[Staff] " or "[Online] ", "" when unknown. */
export const orderSourceSubjectTag = (source: OrderSource | null): string =>
  source ? (source.by === "staff" ? "[Staff] " : "[Online] ") : ""

/** orderSource with the cart looked up. null when the lookup fails, so the email goes unlabelled rather than mislabelled. */
export async function resolveOrderSource(
  container: { resolve: (key: string) => unknown },
  orderId: string,
  meta: Record<string, unknown>
): Promise<OrderSource | null> {
  let hasCart: boolean | null = null
  try {
    const query = container.resolve("query") as {
      graph: (q: Record<string, unknown>) => Promise<{ data?: any[] }>
    }
    const { data } = await query.graph({
      entity: "order",
      filters: { id: orderId },
      fields: ["id", "cart.id"],
    })
    hasCart = Boolean(data?.[0]?.cart?.id)
  } catch {
    /* unknown: metadata may still decide */
  }
  return orderSource(meta, hasCart)
}
