/**
 * Coming back from Zip, Klarna or Afterpay, Stripe's payment notice
 * (/hooks/payment/stripe_stripe) completes the same cart at the same moment, and
 * Medusa answers the second caller "Cart is already being completed by another
 * request". Completing a finished cart returns its order, so trying again a few
 * seconds later lands on the confirmation page. 6 Dec 2026, order #157.
 *
 * `placeOrder` redirects on success (its promise settles without an error).
 * Returns the last error when every try failed.
 */
export async function placeOrderAfterRedirect(
  placeOrder: () => Promise<{ error: string } | undefined | void>,
  { tries = 4, waitMs = 2500, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)) } = {}
): Promise<string | null> {
  let last = "We couldn't place your order."
  for (let i = 0; i < tries; i++) {
    if (i > 0) await sleep(waitMs)
    try {
      const res = await placeOrder()
      if (!res || !("error" in res) || !res.error) return null
      last = res.error
    } catch (e) {
      last = e instanceof Error && e.message ? e.message : last
    }
  }
  return last
}
