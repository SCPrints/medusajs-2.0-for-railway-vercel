import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { allowanceClosed } from "../../../../../../../../../lib/allowance"
import { ROSTER_MAX_MEMBERS, cleanEmail } from "../../../../../../../../../lib/roster"
import { loadAllowance, newAllowanceToken, orgService } from "../../../../../../../../../services/org-allowance"
import { requireMembership, requireRole } from "../../../../_helpers"
import { parseBody } from "../../../range/_schema"

const bodySchema = z
  .object({
    roster_member_id: z.string().min(1).max(80).optional(),
    /** Paste a list: anyone not on the roster yet is added to it by email alone. */
    emails: z.array(z.string().max(200)).max(500).optional(),
  })
  .refine((b) => !!b.roster_member_id || !!b.emails?.length, "Choose someone or paste email addresses.")

/**
 * POST /store/customers/me/organisations/:id/allowances/:aid/people
 *   { roster_member_id } → 201 { token }
 *   { emails: [..] }     → 201 { added: [{ roster_member_id, token }], already: n, invalid: [text] }
 * Give more people their own link on an open order link (owner / purchaser):
 * one person from the roster, or a pasted list of email addresses (matched to
 * the roster by email; new addresses become roster people with no name yet —
 * they give it on their link). Someone who already has a link keeps it.
 */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const membership = await requireMembership(req)
  requireRole(membership, ["owner", "purchaser"])
  const body = parseBody(bodySchema, req.body)
  const a = await loadAllowance(req.scope, membership.organisation_id, req.params.aid)
  if (allowanceClosed(a)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "This order link has closed. Open it again first.")
  const service = orgService(req.scope)
  const existingPicks = (await service.listOrganisationAllowancePicks({ allowance_id: a.id } as any, { take: 2000 })) as any[]
  const linked = new Map(existingPicks.map((p) => [p.roster_member_id as string, p.token as string]))

  if (body.roster_member_id) {
    const [person] = (await service.listOrganisationRosterMembers(
      { id: body.roster_member_id, organisation_id: membership.organisation_id, is_active: true } as any,
      { take: 1 }
    )) as any[]
    if (!person) throw new MedusaError(MedusaError.Types.NOT_FOUND, "That person isn't on your roster.")
    const had = linked.get(person.id)
    if (had) return res.status(200).json({ token: had })
    const token = newAllowanceToken()
    await service.createOrganisationAllowancePicks([{ allowance_id: a.id, roster_member_id: person.id, token, picks: [] } as any])
    return res.status(201).json({ token })
  }

  const invalid: string[] = []
  const emails = new Set<string>()
  for (const raw of body.emails ?? []) {
    const e = cleanEmail(raw)
    if (e) emails.add(e)
    else if (raw.trim()) invalid.push(raw.trim().slice(0, 80))
  }
  const roster = (await service.listOrganisationRosterMembers(
    { organisation_id: membership.organisation_id } as any,
    { take: ROSTER_MAX_MEMBERS }
  )) as any[]
  const byEmail = new Map(roster.filter((r) => r.email).map((r) => [String(r.email).toLowerCase(), r]))
  const fresh = Array.from(emails).filter((e) => !byEmail.has(e))
  if (roster.length + fresh.length > ROSTER_MAX_MEMBERS) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `A roster holds up to ${ROSTER_MAX_MEMBERS} people.`)
  }
  if (fresh.length) {
    const made = (await service.createOrganisationRosterMembers(
      fresh.map((email) => ({ organisation_id: membership.organisation_id, name: "", email, sizes: {}, is_active: true })) as any
    )) as unknown as any[]
    for (const r of made) byEmail.set(String(r.email), r)
  }
  // Someone removed from the roster earlier but pasted again: switch them back on.
  const inactive = Array.from(emails).map((e) => byEmail.get(e)).filter((r) => r && r.is_active === false)
  if (inactive.length) await service.updateOrganisationRosterMembers(inactive.map((r) => ({ id: r.id, is_active: true })) as any)

  const people = Array.from(emails).map((e) => byEmail.get(e)).filter(Boolean)
  const toLink = people.filter((r) => !linked.has(r.id))
  const added = toLink.map((r) => ({ roster_member_id: r.id as string, token: newAllowanceToken() }))
  if (added.length) {
    await service.createOrganisationAllowancePicks(
      added.map((x) => ({ allowance_id: a.id, roster_member_id: x.roster_member_id, token: x.token, picks: [] })) as any
    )
  }
  res.status(201).json({ added, already: people.length - toLink.length, invalid })
}
