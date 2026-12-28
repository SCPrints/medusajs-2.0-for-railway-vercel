/**
 * Middleware on POST /store/carts/:id/complete — the single chokepoint every
 * customer checkout funnels through. Runs the pricing invariant
 * (lib/checkout-price-invariant.ts) as the last gate before the cart becomes
 * an order.
 *
 * In the default "alert" mode this only observes (log + PostHog); in "block"
 * mode a block-severity finding stops the checkout with a customer-safe 409.
 * Fail-open: any error inside the invariant lets the checkout proceed.
 *
 * Bypass paths (documented, watched by the daily order audit instead):
 * POS checkout (staff-observed draft-order flow) and admin-created orders.
 */
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import {
  invariantMode,
  refusesPayment,
  runCheckoutPriceInvariant,
} from "../../lib/checkout-price-invariant"
import { recomputeScpCartPricing } from "../../lib/recompute-scp-cart-pricing"

const PAYMENT_MESSAGE =
  "A price in your cart is out of date, so no payment has been taken. Please refresh the page and check your total. " +
  "If it happens again, remove the item and add it again, or contact us."

/**
 * Middleware on POST /store/payment-collections/:id/payment-sessions: the last
 * point before money moves. Stripe captures automatically, so refusing at
 * cart-complete would be too late. Fail-open, like the completion check.
 */
export async function paymentSessionPriceGuard(
  req: MedusaRequest,
  res: MedusaResponse,
  next: () => void
) {
  try {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY) as any
    const { data } = await query.graph({
      entity: "cart_payment_collection",
      filters: { payment_collection_id: String((req.params as Record<string, string>)?.id ?? "") },
      fields: ["cart_id"],
    })
    const cartId = (data as any[])?.[0]?.cart_id as string | undefined
    const result = cartId ? await runCheckoutPriceInvariant(cartId, req.scope) : null
    if (cartId && result?.findings.some(refusesPayment)) {
      // An honest cart left stale by a failed reprice heals here.
      await recomputeScpCartPricing(cartId, req.scope).catch(() => undefined)
      return res.status(409).json({
        code: "pricing_verification_failed",
        type: "invalid_data",
        message: PAYMENT_MESSAGE,
      })
    }
  } catch (error) {
    console.error("[payment-price-guard] failed (fail-open, payment proceeds):", error)
  }
  return next()
}

const CUSTOMER_MESSAGE =
  "We couldn't verify the pricing on your order, so we've paused it rather than charge you incorrectly. " +
  "Nothing has been charged. Please try again in a few minutes — or contact us and we'll sort it out straight away."

export async function checkoutPriceInvariantMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: () => void
) {
  const cartId = (req.params as Record<string, string> | undefined)?.id
  const result = await runCheckoutPriceInvariant(cartId ?? "", req.scope)
  if (result?.verdict === "block" && invariantMode() === "block") {
    return res.status(409).json({
      code: "pricing_verification_failed",
      type: "invalid_data",
      message: CUSTOMER_MESSAGE,
    })
  }
  return next()
}
