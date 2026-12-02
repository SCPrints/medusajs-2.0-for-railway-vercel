import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { allowanceClosed } from "../../../../../../../../../lib/allowance"
import { loadAllowance, orgService } from "../../../../../../../../../services/org-allowance"
import { SEND_MAX, sendOrderLinks } from "../../../../../../../../../services/org-allowance/send-links"
import { requireMembership, requireRole } from "../../../../_helpers"
import { parseBody } from "../../../range/_schema"

const bodySchema = z.object({
  /** "links": everyone not emailed yet (or just these people). "reminders": everyone who hasn't chosen. */
  kind: z.enum(["links", "reminders"]),
  roster_member_ids: z.array(z.string().min(1).max(80)).max(SEND_MAX).optional(),
})

/**
 * POST /store/customers/me/organisations/:id/allowances/:aid/send  { kind, roster_member_ids? }
 *   → { sent: [name], no_email: [name], failed: [name] }   (owner / purchaser)
 * links: emails each person who hasn't been emailed yet (with roster_member_ids:
 * those people, even if emailed before — "send again"). reminders: everyone who
 * hasn't chosen and hasn't ordered. Only while the link is open.
 */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const membership = await requireMembership(req)
  requireRole(membership, ["owner", "purchaser"])
  const body = parseBody(bodySchema, req.body)
  const a = await loadAllowance(req.scope, membership.organisation_id, req.params.aid)
  if (allowanceClosed(a)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "This order link has closed. Open it again first.")

  const picks = (await orgService(req.scope).listOrganisationAllowancePicks({ allowance_id: a.id } as any, { take: 2000 })) as any[]
  const wanted = body.roster_member_ids ? new Set(body.roster_member_ids) : null
  const targets = picks.filter((p) => {
    if (p.cart_id) return false
    if (body.kind === "reminders") return !p.submitted_at && (!wanted || wanted.has(p.roster_member_id))
    return wanted ? wanted.has(p.roster_member_id) : !p.emailed_at
  })
  res.json(await sendOrderLinks(req.scope, a, targets, { reminder: body.kind === "reminders" }))
}
