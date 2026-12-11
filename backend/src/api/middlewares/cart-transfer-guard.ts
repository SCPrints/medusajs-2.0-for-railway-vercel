import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { CART_TAKEN_MESSAGE, cartBelongsToSomeoneElse } from "../../lib/cart-transfer-guard"

/**
 * POST /store/carts/:id/customer: refuse to move another account's cart to the
 * signed-in shopper (lib/cart-transfer-guard.ts). Our own organisation route
 * that hands a parked cart to a colleague runs the workflow directly, so it is
 * not affected.
 */
export async function refuseOtherAccountsCart(req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) {
  if (!req.params?.id) return next()
  const customerId = (req as { auth_context?: { actor_id?: string } }).auth_context?.actor_id
  try {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY) as any
    const { data } = await query.graph({
      entity: "cart",
      filters: { id: req.params.id },
      fields: ["id", "customer_id", "customer.has_account"],
    })
    if (cartBelongsToSomeoneElse(data?.[0], customerId)) {
      res.status(403).json({ type: "not_allowed", code: "cart_taken", message: CART_TAKEN_MESSAGE })
      return
    }
  } catch {
    // Fail closed: without the owner check the move could hand the cart to the wrong person.
    res.status(503).json({ type: "unexpected_state", message: "Please try again." })
    return
  }
  next()
}
