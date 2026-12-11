import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"

import { bouncedSince, lastBounces } from "../../../../../lib/email-bounces"
import { isEmailVerified } from "../../../../../lib/email-verification"

/** GET /store/customers/me/verify-email → { verified, email, bounced } (drives the account banner). */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const customer: any = await (req.scope.resolve(Modules.CUSTOMER) as any)
    .retrieveCustomer(req.auth_context.actor_id)
    .catch(() => null)
  if (!customer) return res.status(404).json({ error: "Not found" })
  const verified = isEmailVerified(customer)
  // The link can't arrive at an address that bounced since the account was made.
  const bounced = !verified && bouncedSince(await lastBounces(req.scope, [customer.email]), customer.email, customer.created_at)
  return res.json({ verified, email: customer.email ?? null, bounced })
}
