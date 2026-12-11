/**
 * A cart that belongs to another registered account stays with it (12 Dec 2026).
 * Medusa's POST /store/carts/:id/customer moves any cart to whoever is signed in,
 * so on a shared computer the next person to sign up took over the last
 * person's cart, delivery address and organisation tag. Guest carts (no
 * customer, or a guest-checkout customer without an account) can still be claimed.
 */
export const CART_TAKEN_MESSAGE = "This cart belongs to another account."

export function cartBelongsToSomeoneElse(
  cart: { customer_id?: string | null; customer?: { has_account?: boolean | null } | null } | null | undefined,
  customerId: string | null | undefined
): boolean {
  return !!cart?.customer_id && cart.customer?.has_account === true && cart.customer_id !== customerId
}
