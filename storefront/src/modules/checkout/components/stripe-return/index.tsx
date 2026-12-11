"use client"

import { useEffect, useState } from "react"

import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { phCapture } from "@lib/posthog"

const box = "mx-auto max-w-lg rounded-2xl border border-ui-border-base bg-white p-6 text-center shadow-xs small:p-8"

/** For a paid customer whose order is being finished by Stripe's payment notice. */
export function PaymentReceivedNotice() {
  return (
    <div className={`${box} mb-6`} role="status" data-testid="payment-received-notice">
      <h2 className="text-xl font-semibold text-ui-fg-base">Thanks, your payment went through</h2>
      <p className="mt-3 text-sm text-ui-fg-subtle">
        We&apos;re finishing your order now and will email your confirmation in a few minutes. Please don&apos;t pay
        again. If the email doesn&apos;t arrive, <LocalizedClientLink href="/contact" className="underline">contact us</LocalizedClientLink> and
        we&apos;ll sort it out.
      </p>
    </div>
  )
}

/**
 * Checkout reached from Zip/Klarna/Afterpay with no cart cookie. Coming back from
 * their site is a cross-site visit, and a cart cookie set before 12 Dec 2026 is
 * SameSite=Strict, which the browser leaves off such visits: the page used to say
 * "Page not found" to a customer who had just paid (order #157). One reload from
 * our own page sends the cookie; if there's still no cart, say what happened.
 */
export function StripeReturnWithoutCart() {
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has("_back")) {
      url.searchParams.set("_back", "1")
      window.location.replace(url.toString())
      return
    }
    const redirectStatus = url.searchParams.get("redirect_status") ?? "unknown"
    phCapture("stripe_return_without_cart", { redirect_status: redirectStatus })
    setStatus(redirectStatus)
  }, [])

  if (status === null) {
    return <p className="py-16 text-center text-sm text-ui-fg-subtle">Finishing your order…</p>
  }
  if (status === "succeeded" || status === "processing") return <PaymentReceivedNotice />
  return (
    <div className={box} data-testid="payment-not-taken-notice">
      <h2 className="text-xl font-semibold text-ui-fg-base">Your payment didn&apos;t go through</h2>
      <p className="mt-3 text-sm text-ui-fg-subtle">Nothing was charged. Your cart is still saved, so you can try again.</p>
      <LocalizedClientLink href="/cart" className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-ui-fg-base px-5 text-sm font-semibold text-ui-bg-base">
        Back to cart
      </LocalizedClientLink>
    </div>
  )
}
