import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { SUPPORT_REPLY_TO_EMAIL } from "../../lib/constants"
import { orderLinkMessage, orderLinkSubject, orderLinkUrl } from "../../lib/order-link-email"
import { EmailTemplates } from "../../modules/email-notifications/templates"
import { orgService } from "."

/** Resend allows 2 requests a second: one send per 600 ms stays under it. */
const GAP_MS = 600
/** One click never sends more than this (a big list takes a few clicks). */
export const SEND_MAX = 300

export type SendResult = { sent: string[]; no_email: string[]; failed: string[] }

/**
 * Email each listed person their own order link (or a reminder), and stamp
 * `emailed_at` / `reminded_at` on their link. People without an email come
 * back in `no_email`; a failed send comes back in `failed` (never thrown) so
 * one bad address doesn't stop the rest.
 */
export async function sendOrderLinks(
  scope: MedusaContainer,
  a: { id: string; organisation_id: string; name: string; closes_at: Date | string | null },
  picks: Array<{ id: string; roster_member_id: string; token: string }>,
  { reminder }: { reminder: boolean }
): Promise<SendResult> {
  const service = orgService(scope)
  const [org] = (await service.listOrganisations({ id: a.organisation_id } as any, { take: 1 })) as any[]
  const roster = picks.length
    ? ((await service.listOrganisationRosterMembers({ id: picks.map((p) => p.roster_member_id) } as any, { take: SEND_MAX })) as any[])
    : []
  const byId = new Map(roster.map((r) => [r.id as string, r]))
  const notifications = scope.resolve(Modules.NOTIFICATION) as any
  const logger = scope.resolve("logger") as { error: (m: string) => void }
  const out: SendResult = { sent: [], no_email: [], failed: [] }

  for (const p of picks.slice(0, SEND_MAX)) {
    const person = byId.get(p.roster_member_id)
    const label = person?.name || person?.email || "Someone"
    const url = orderLinkUrl(p.token)
    if (!person?.email) {
      out.no_email.push(label)
      continue
    }
    if (!url) {
      out.failed.push(label)
      continue
    }
    if (out.sent.length) await new Promise((r) => setTimeout(r, GAP_MS))
    try {
      await notifications.createNotifications({
        to: person.email,
        channel: "email",
        template: EmailTemplates.CUSTOMER_MESSAGE,
        data: {
          emailOptions: {
            subject: orderLinkSubject(org?.name ?? "your", reminder),
            ...(SUPPORT_REPLY_TO_EMAIL ? { replyTo: SUPPORT_REPLY_TO_EMAIL } : {}),
          },
          message: orderLinkMessage({
            organisation: org?.name ?? "Your organisation",
            orderName: a.name,
            personName: person.name || null,
            url,
            closesAt: a.closes_at,
            reminder,
          }),
        },
      })
      await service.updateOrganisationAllowancePicks([
        { id: p.id, ...(reminder ? { reminded_at: new Date() } : { emailed_at: new Date() }) } as any,
      ])
      out.sent.push(label)
    } catch (err: any) {
      logger.error(`[order-links] email to roster ${p.roster_member_id} failed: ${err?.message ?? err}`)
      out.failed.push(label)
    }
  }
  return out
}
