import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { allowanceClosed } from "../../../../../../../../lib/allowance"
import { designChoices, loadAllowance, orgService } from "../../../../../../../../services/org-allowance"
import { requireMembership, requireRole } from "../../../_helpers"
import { parseBody } from "../../range/_schema"

/**
 * GET /store/customers/me/organisations/:id/allowances/:aid   (owner / purchaser)
 *   → { allowance: { id, name, unit, closes_at, closed, added_to_cart, cart_id, kind, delivery,
 *         items: [{ design_id, per_person, name, thumbnail_url, product_title }] },
 *       people: [{ roster_member_id, name, email, unit, token, emailed_at, reminded_at, submitted_at, ordered, address,
 *         picks: [{ design_id, size, quantity, print_name? }] }],
 *       can_add: [{ id, name, unit, email }] }   (active roster people without a link yet)
 * `name` is "" for someone added by email who hasn't opened their link yet.
 * `token` is the person's private link: /[countryCode]/allowance/<token>. 404 when
 * the allowance belongs to another organisation.
 */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const membership = await requireMembership(req)
  requireRole(membership, ["owner", "purchaser"])
  const a = await loadAllowance(req.scope, membership.organisation_id, req.params.aid)
  const service = orgService(req.scope)
  const picks = (await service.listOrganisationAllowancePicks({ allowance_id: a.id } as any, { take: 2000 })) as any[]
  const roster = picks.length
    ? ((await service.listOrganisationRosterMembers({ id: picks.map((p) => p.roster_member_id) } as any, { take: 2000 })) as any[])
    : []
  const byId = new Map(roster.map((r) => [r.id as string, r]))
  const choices = await designChoices(req.scope, membership.organisation_id, a.items.map((i) => i.design_id))
  const linked = new Set(picks.map((p) => p.roster_member_id as string))
  // Anyone active on the roster without a link yet can be given one (late joiners too).
  const canAdd = ((await service.listOrganisationRosterMembers(
    { organisation_id: membership.organisation_id, is_active: true } as any,
    { take: 1000, order: { name: "ASC" } }
  )) as any[])
    .filter((r) => !linked.has(r.id))
    .map((r) => ({ id: r.id, name: r.name || r.email || "No name", unit: r.unit ?? null, email: r.email ?? null }))
  res.json({
    allowance: {
      id: a.id,
      name: a.name,
      unit: a.unit ?? null,
      closes_at: a.closes_at ?? null,
      closed: allowanceClosed(a),
      added_to_cart: !!a.cart_id,
      cart_id: a.cart_id ?? null,
      kind: a.kind ?? "batch",
      delivery: a.delivery ?? "bulk",
      items: a.items.map((i) => ({
        ...i,
        name: choices.get(i.design_id)?.name ?? "Design no longer in your range",
        thumbnail_url: choices.get(i.design_id)?.thumbnail_url ?? null,
        product_title: choices.get(i.design_id)?.product_title ?? null,
      })),
    },
    people: picks
      .map((p) => ({
        roster_member_id: p.roster_member_id,
        name: byId.get(p.roster_member_id)?.name || (byId.has(p.roster_member_id) ? "" : "Removed from roster"),
        email: byId.get(p.roster_member_id)?.email ?? null,
        unit: byId.get(p.roster_member_id)?.unit ?? null,
        token: p.token,
        emailed_at: p.emailed_at ?? null,
        reminded_at: p.reminded_at ?? null,
        submitted_at: p.submitted_at ?? null,
        ordered: !!p.cart_id,
        address: p.address ?? null,
        picks: p.picks ?? [],
      }))
      .sort((x, y) => String(x.name || x.email).localeCompare(String(y.name || y.email))),
    can_add: canAdd,
  })
}

/**
 * POST /store/customers/me/organisations/:id/allowances/:aid  { closed: boolean }
 *   → { closed } — close it now, or open it again (unless it is already in a cart).
 */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const membership = await requireMembership(req)
  requireRole(membership, ["owner", "purchaser"])
  const { closed } = parseBody(z.object({ closed: z.boolean() }), req.body)
  const a = await loadAllowance(req.scope, membership.organisation_id, req.params.aid)
  await orgService(req.scope).updateOrganisationAllowances([{ id: a.id, status: closed ? "closed" : "open" } as any])
  res.json({ closed })
}
