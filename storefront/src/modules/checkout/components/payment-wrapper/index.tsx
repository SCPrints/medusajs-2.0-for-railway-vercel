"use client"

import { loadStripe } from "@stripe/stripe-js"
import React, { useEffect, useState } from "react"
import StripeWrapper from "./stripe-wrapper"
import { PayPalScriptProvider } from "@paypal/react-paypal-js"
import { createContext } from "react"
import { HttpTypes } from "@medusajs/types"
import { isPaypal, isStripe } from "@lib/constants"
import { placeOrder } from "@lib/data/cart"
import { phCapture } from "@lib/posthog"
import { placeOrderAfterRedirect } from "@modules/checkout/lib/place-order-after-redirect"
import { PaymentReceivedNotice } from "@modules/checkout/components/stripe-return"

type WrapperProps = {
  cart: HttpTypes.StoreCart
  children: React.ReactNode
}

export const StripeContext = createContext(false)

const stripeKey = process.env.NEXT_PUBLIC_STRIPE_KEY
export const stripePromise = stripeKey ? loadStripe(stripeKey) : null

/** Payment already taken (automatic capture → succeeded; manual → requires_capture). */
export const isPaidIntentStatus = (status?: string) =>
  status === "requires_capture" || status === "succeeded"

const paypalClientId = process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID

// Completes orders that arrive via Afterpay (or other redirect-based Stripe methods).
// Stripe appends payment_intent_client_secret to return_url; we retrieve the intent
// and call placeOrder() if it's authorised — without relying on the Elements context.
const StripeReturnHandler: React.FC = () => {
  const [stuck, setStuck] = useState(false)

  useEffect(() => {
    if (typeof window === "undefined" || !stripePromise) return
    const params = new URLSearchParams(window.location.search)
    const clientSecret = params.get("payment_intent_client_secret")
    if (!clientSecret) return

    stripePromise
      .then((stripe) => stripe?.retrievePaymentIntent(clientSecret))
      .then(async (result) => {
        if (!isPaidIntentStatus(result?.paymentIntent?.status)) return
        const error = await placeOrderAfterRedirect(placeOrder)
        if (error) {
          phCapture("payment_error", { gateway: "stripe_redirect_return", message: error })
          setStuck(true)
        }
      })
  }, []) // intentionally empty — run once on mount, reads from window.location

  // The money is taken and Stripe's notice completes the order, so never leave
  // a paid customer on a bare checkout form.
  return stuck ? <PaymentReceivedNotice /> : null
}

const Wrapper: React.FC<WrapperProps> = ({ cart, children }) => {
  const paymentSession = cart.payment_collection?.payment_sessions?.find(
    (s) => s.status === "pending"
  )

  // Always include the return handler so Afterpay redirects are caught regardless
  // of whether the payment session status has changed by the time we land back.
  const returnHandler = stripeKey ? <StripeReturnHandler /> : null

  if (
    isStripe(paymentSession?.provider_id) &&
    paymentSession &&
    stripePromise
  ) {
    return (
      <StripeContext.Provider value={true}>
        {returnHandler}
        <StripeWrapper
          paymentSession={paymentSession}
          stripeKey={stripeKey}
          stripePromise={stripePromise}
        >
          {children}
        </StripeWrapper>
      </StripeContext.Provider>
    )
  }

  if (
    isPaypal(paymentSession?.provider_id) &&
    paypalClientId !== undefined &&
    cart
  ) {
    return (
      <PayPalScriptProvider
        options={{
          clientId: process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID || "test",
          currency: cart?.currency_code?.toUpperCase() ?? "USD",
          // The PayPal plugin creates CAPTURE orders and captures them itself
          // when the order is placed; "authorize" here made approval fail.
          intent: "capture",
          components: "buttons",
        }}
      >
        {returnHandler}
        {children}
      </PayPalScriptProvider>
    )
  }

  return (
    <div>
      {returnHandler}
      {children}
    </div>
  )
}

export default Wrapper
