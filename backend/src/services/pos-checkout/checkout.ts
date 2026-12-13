import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  OrderStatus,
} from "@medusajs/framework/utils"
import {
  convertDraftOrderWorkflow,
  createOrderWorkflow,
  markPaymentCollectionAsPaid,
} from "@medusajs/medusa/core-flows"

import {
  ASCOLOUR_WORKSHOP_ADDRESS_1,
  ASCOLOUR_WORKSHOP_ADDRESS_2,
  ASCOLOUR_WORKSHOP_CITY,
  ASCOLOUR_WORKSHOP_COMPANY,
  ASCOLOUR_WORKSHOP_COUNTRY_CODE,
  ASCOLOUR_WORKSHOP_FIRST_NAME,
  ASCOLOUR_WORKSHOP_LAST_NAME,
  ASCOLOUR_WORKSHOP_PHONE,
  ASCOLOUR_WORKSHOP_STATE,
  ASCOLOUR_WORKSHOP_ZIP,
} from "../../lib/constants"
import { isWalkInEmail } from "../../lib/walk-in"
import { createPaymentLink } from "../stripe-payment-link"
import { recomputeScpCartPricingPure } from "../../lib/recompute-scp-cart-pricing"
import {
  resolveTierForCartCustomer,
  type RemoteJoinerGraphLike,
} from "../../lib/scp-resolve-garment-unit-price"
import type { Scenario } from "../stripe-payment-link/create-link"

export type POSLineItemInput = {
  kind: "standard" | "customizer"
  variant_id: string | null
  product_id: string
  product_title: string
  variant_title: string | null
  quantity: number
  unit_price_cents?: number | null
  metadata?: Record<string, unknown>
}

export type POSCheckoutInput = {
  items: POSLineItemInput[]
  customer_id?: string | null
  email?: string | null
  region_id: string
  sales_channel_id?: string | null
  currency_code?: string | null
  payment_method: "cash" | "stripe_link"
  created_by_user_id: string
  pos_session_id: string
  promo_codes?: string[]
  /** Manual whole-of-sale discount in cents, applied as an order-wide
   *  ad-hoc promotion line. Use when staff want to mark a sale down
   *  without a saved promotion. */
  discount_cents?: number | null
  metadata?: Record<string, unknown>
}

export type POSCheckoutResult = {
  order: {
    id: string
    display_id: number | string | null
    total: number
    currency_code: string
    email: string | null
  }
  payment: {
    method: "cash" | "stripe_link"
    status: "paid" | "awaiting"
    payment_link_url?: string | null
    payment_link_id?: string | null
  }
}

/**
 * The studio's own address. Used as both billing AND shipping on POS
 * draft orders so Medusa's tax engine has a country/region/postal code
 * to compute against — without it, GST silently lands at 0 because
 * tax rules typically require an address context. The customer never
 * sees this address; it's stamped on the order solely for tax math.
 */
export const buildStudioAddress = () => ({
  first_name: ASCOLOUR_WORKSHOP_FIRST_NAME ?? "Walk-in",
  last_name: ASCOLOUR_WORKSHOP_LAST_NAME ?? "Customer",
  company: ASCOLOUR_WORKSHOP_COMPANY,
  address_1: ASCOLOUR_WORKSHOP_ADDRESS_1 ?? "",
  address_2: ASCOLOUR_WORKSHOP_ADDRESS_2 ?? undefined,
  city: ASCOLOUR_WORKSHOP_CITY ?? "",
  province: ASCOLOUR_WORKSHOP_STATE ?? "",
  postal_code: ASCOLOUR_WORKSHOP_ZIP ?? "",
  country_code: (ASCOLOUR_WORKSHOP_COUNTRY_CODE ?? "AU").toLowerCase(),
  phone: ASCOLOUR_WORKSHOP_PHONE ?? undefined,
})

/**
 * The address a POS sale is stamped with: the studio's address for the tax
 * engine, without the studio's own name, company and phone. Those went out
 * as the customer ("Hi Sean Mudie", "Bill to: Sean Mudie, SC Prints") on every
 * POS order email and invoice (review 2-19, same as quote convert's #114).
 * The customer's own name goes on it when the sale has a customer.
 */
export async function posAddress(
  container: MedusaContainer,
  customerId: string | null | undefined
): Promise<Record<string, unknown>> {
  const { first_name: _f, last_name: _l, company: _c, phone: _p, ...geo } = buildStudioAddress()
  if (!customerId) return geo
  try {
    const c: any = await (container.resolve(Modules.CUSTOMER) as any).retrieveCustomer(customerId)
    return {
      ...geo,
      ...(c?.first_name ? { first_name: c.first_name } : {}),
      ...(c?.last_name ? { last_name: c.last_name } : {}),
      ...(c?.company_name ? { company: c.company_name } : {}),
    }
  } catch {
    return geo
  }
}

/**
 * Customer + email for a draft order. A customer with no email goes on the
 * walk-in inbox — but Medusa's find-or-create-customer step, handed a
 * customer AND an email that isn't theirs, swaps in a guest customer for that
 * email. So such drafts are created with the email alone (`relinkTo` set) and
 * pointed back at the real customer by `relinkDraftCustomer` before they're
 * converted, so order.placed already sees the right customer.
 *
 * A job can sit on the walk-in placeholder while its linked customer has a
 * real email (matched by phone, or the email added to the customer later):
 * the customer's email wins, so the order never lands on the placeholder.
 */
export function draftCustomer(
  customerId: string | null | undefined,
  email: string | null | undefined,
  customerEmail?: string | null
): { customer_id?: string; email?: string; relinkTo: string | null } {
  if (customerId && isWalkInEmail(email) && customerEmail?.trim() && !isWalkInEmail(customerEmail)) {
    email = customerEmail.trim().toLowerCase()
  }
  const relinkTo = customerId && isWalkInEmail(email) ? customerId : null
  return {
    customer_id: relinkTo ? undefined : customerId ?? undefined,
    email: email ?? undefined,
    relinkTo,
  }
}

/**
 * Price the sale's Studio lines together, as the online cart does: the tier is
 * the sale's total decorated quantity, not each size's own. Each line was
 * priced alone when it was added, so 20 tees as 5 sizes x 4 sat in the 1-9
 * band, small-order charge included. Plain (standard) lines keep their price.
 */
export async function priceStudioLinesTogether(
  container: MedusaContainer,
  items: POSLineItemInput[],
  customerId: string | null | undefined
): Promise<POSLineItemInput[]> {
  const studio = items
    .map((it, i) => ({ it, id: `pos_${i}` }))
    .filter(({ it }) => it.kind === "customizer" && it.variant_id && typeof it.unit_price_cents === "number")
  // Even one line: staff can change a line's quantity after it was priced.
  if (!studio.length) return items
  const query = container.resolve(ContainerRegistrationKeys.QUERY) as RemoteJoinerGraphLike
  const { data: variants } = await query.graph({
    entity: "product_variant",
    fields: ["id", "metadata"],
    filters: { id: [...new Set(studio.map(({ it }) => it.variant_id as string))] },
  })
  const variantMeta = new Map(
    ((variants ?? []) as Array<{ id: string; metadata?: Record<string, unknown> | null }>).map((v) => [v.id, v.metadata ?? null])
  )
  const tier = await resolveTierForCartCustomer(query, customerId ?? null)
  const { prices } = recomputeScpCartPricingPure(
    studio.map(({ it, id }) => ({
      id,
      quantity: it.quantity,
      unit_price: (it.unit_price_cents as number) / 100,
      variant_id: it.variant_id,
      metadata: it.metadata ?? null,
      variant: { id: it.variant_id as string, metadata: variantMeta.get(it.variant_id as string) ?? null },
    })),
    tier
  )
  const out = [...items]
  for (const { id } of studio) {
    const major = prices.get(id)
    const i = Number(id.slice(4))
    if (typeof major === "number" && Number.isFinite(major)) out[i] = { ...out[i], unit_price_cents: Math.round(major * 100) }
  }
  return out
}

/** What the sale comes to: the order summary, never the graph's undecorated `total`. */
export function posOrderTotal(order: { summary?: Record<string, any> | null }): number {
  const s = order?.summary ?? {}
  const total = Number(s.raw_current_order_total?.value ?? s.current_order_total)
  if (!Number.isFinite(total)) throw new Error("POS order has no summary total")
  return total
}

export async function relinkDraftCustomer(
  container: MedusaContainer,
  orderId: string,
  customerId: string | null
): Promise<void> {
  if (!customerId) return
  await container.resolve(Modules.ORDER).updateOrders(orderId, { customer_id: customerId })
}

/**
 * Run an end-to-end POS checkout:
 *
 *  1. createOrderWorkflow(is_draft_order=true) — same call as the
 *     built-in admin Create Draft Order route. Items carry an
 *     optional `unit_price` override for negotiated walk-in prices.
 *     Promo codes pass through `promo_codes` for stacking real
 *     Medusa promotions on top of the sale.
 *  2. convertDraftOrderWorkflow — flips the draft into a pending
 *     order so downstream payment/fulfillment can attach.
 *  3a. Cash: create a payment_collection for the total, link to the
 *      order, run markPaymentCollectionAsPaid. Same recipe as the
 *      stripe-payment-link webhook handler.
 *  3b. Stripe link: reuse the existing createPaymentLink service —
 *      stamps `pp_system_default` plus `real_gateway = stripe_payment_link`
 *      metadata so the payment-mix report attributes correctly.
 *
 * Customizer line metadata (CustomizerMetadata shape from the storefront)
 * is passed through unchanged on the order line so existing admin widgets
 * (mockup PDF, customizer downloads, print details) keep working without
 * a special-case for POS.
 */
export const checkoutPOSSession = async (
  container: MedusaContainer,
  input: POSCheckoutInput
): Promise<POSCheckoutResult> => {
  if (!input.items.length) {
    throw new Error("POS checkout requires at least one line item")
  }

  // Build a synthetic "manual discount" line when staff applied an
  // ad-hoc discount. Negative-priced item lands as a non-product line
  // with metadata flagging it. Cleaner than mutating every line's
  // unit_price proportionally and keeps the original prices auditable.
  const discountCents = Math.max(0, Math.round(input.discount_cents ?? 0))

  const pricedItems = await priceStudioLinesTogether(container, input.items, input.customer_id)
  const lineItemPayloads: any[] = pricedItems.map((it) => ({
    title: it.product_title,
    variant_id: it.variant_id ?? undefined,
    quantity: it.quantity,
    ...(typeof it.unit_price_cents === "number"
      ? { unit_price: it.unit_price_cents / 100 }
      : {}),
    metadata: {
      ...(it.metadata ?? {}),
      pos_line_kind: it.kind,
    },
  }))

  if (discountCents > 0) {
    lineItemPayloads.push({
      title: "Walk-in discount",
      quantity: 1,
      unit_price: -(discountCents / 100),
      // No variant, so Medusa would add GST on top: $10 off became $11 off.
      is_tax_inclusive: true,
      metadata: {
        pos_line_kind: "discount",
        pos_manual_discount: true,
      },
    })
  }

  // 1. Build draft order input.
  const who = draftCustomer(input.customer_id, input.email)
  const address = await posAddress(container, input.customer_id)
  const draftInput: any = {
    region_id: input.region_id,
    sales_channel_id: input.sales_channel_id ?? undefined,
    currency_code: input.currency_code ?? undefined,
    customer_id: who.customer_id,
    email: who.email,
    shipping_address: address,
    billing_address: address,
    promo_codes:
      input.promo_codes && input.promo_codes.length > 0
        ? input.promo_codes
        : undefined,
    status: OrderStatus.DRAFT,
    is_draft_order: true,
    no_notification: true,
    metadata: {
      pos_session_id: input.pos_session_id,
      pos_user_id: input.created_by_user_id,
      payment_method: input.payment_method,
      ...(discountCents > 0
        ? { pos_manual_discount_cents: discountCents }
        : {}),
      ...(input.metadata ?? {}),
    },
    items: lineItemPayloads,
  }

  // 2. Create draft → convert to order.
  const draftResult = await createOrderWorkflow(container).run({
    input: draftInput,
  })
  const draftId = (draftResult as any)?.result?.id
  if (!draftId) throw new Error("draft order creation returned no id")
  await relinkDraftCustomer(container, draftId, who.relinkTo)

  await convertDraftOrderWorkflow(container).run({
    input: { id: draftId },
  })

  // 3. Hydrate the (now pending) order so we know the actual total.
  const query = container.resolve(ContainerRegistrationKeys.QUERY) as any
  const { data: orders } = await query.graph({
    entity: "order",
    filters: { id: draftId } as any,
    fields: ["id", "display_id", "currency_code", "email", "metadata", "summary.*"],
  })
  const order = orders?.[0]
  if (!order) throw new Error("order not found after draft conversion")
  // The graph's own `total` is shipping only (no line quantities) or adds GST
  // again on inc-GST lines; the summary is what the order really comes to.
  order.total = posOrderTotal(order)

  // 4. Apply payment.
  if (input.payment_method === "cash") {
    const paymentModule = container.resolve(Modules.PAYMENT) as any
    const remoteLink = container.resolve(
      ContainerRegistrationKeys.REMOTE_LINK
    ) as any

    const amountCents = Math.round(Number(order.total) * 100)

    const collection = await paymentModule.createPaymentCollections({
      amount: amountCents / 100,
      currency_code: order.currency_code,
      metadata: {
        real_gateway: "pos_cash",
        pos_session_id: input.pos_session_id,
      },
    })

    await remoteLink.create({
      [Modules.ORDER]: { order_id: order.id },
      [Modules.PAYMENT]: { payment_collection_id: collection.id },
    })

    await markPaymentCollectionAsPaid(container).run({
      input: {
        payment_collection_id: collection.id,
        order_id: order.id,
      },
    })

    // Tag the resulting Payment with the real gateway so the
    // payment-mix report buckets it under "Cash" rather than the
    // hard-coded pp_system_default.
    try {
      const { data: collections } = await query.graph({
        entity: "payment_collection",
        filters: { id: collection.id },
        fields: ["id", "payments.id", "payments.metadata"],
      })
      const payment = (collections?.[0] as any)?.payments?.[0]
      if (payment?.id) {
        await paymentModule.updatePayment({
          id: payment.id,
          metadata: {
            ...((payment.metadata as Record<string, unknown>) ?? {}),
            real_gateway: "pos_cash",
            pos_session_id: input.pos_session_id,
          },
        })
      }
    } catch {
      /* attribution is best-effort */
    }

    return {
      order: {
        id: order.id,
        display_id: order.display_id ?? null,
        total: Number(order.total),
        currency_code: order.currency_code,
        email: order.email ?? null,
      },
      payment: { method: "cash", status: "paid" },
    }
  }

  // 5. Stripe Payment Link path — order stays unpaid until the
  // customer scans + pays; the existing webhook on
  // /hooks/stripe-payment-link does the markPaymentCollectionAsPaid
  // when the Checkout Session completes.
  const link = await createPaymentLink(container, {
    amountCents: Math.round(Number(order.total) * 100),
    currency: order.currency_code,
    label: "Walk-in sale",
    scenario: "full" satisfies Scenario,
    orderId: order.id,
    createdByUserId: input.created_by_user_id,
    metadata: {
      pos_session_id: input.pos_session_id,
    },
  })

  return {
    order: {
      id: order.id,
      display_id: order.display_id ?? null,
      total: Number(order.total),
      currency_code: order.currency_code,
      email: order.email ?? null,
    },
    payment: {
      method: "stripe_link",
      status: "awaiting",
      payment_link_url: link.url,
      payment_link_id: link.id,
    },
  }
}
