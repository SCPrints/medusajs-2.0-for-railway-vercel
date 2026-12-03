import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { AUDIT_ACTION, AUDIT_ENTITY } from "../../../../../lib/audit-entities"
import { writeAudit } from "../../../../../lib/audit-log"
import { CONTACT_NOTIFICATION_EMAIL } from "../../../../../lib/constants"
import { isTeamStoresEnabled } from "../../../../../lib/team-store"
import { TEAM_STORE_MODULE } from "../../../../../modules/team-store"
import { sendPlainEmail } from "../../../../../services/team-store/run"
import { verifyTeamStore } from "../../../../../services/team-store/sign"
import { findStoreByHandle } from "../../../../../services/team-store/storefront"

const schema = z.object({
  sig: z.string().min(8).max(64),
  name: z.string().trim().min(2).max(120),
  message: z.string().trim().min(3).max(4000),
})

/**
 * POST /store/team-stores/:handle/request-changes — the organiser, on the
 * signed approval link, asks for changes instead of approving. Kept on
 * `store.metadata.change_requests`, audited, and emailed to staff; the store
 * stays waiting for approval.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = schema.safeParse(req.body ?? {})
  if (!parsed.success) return res.status(400).json({ message: "Please type your name and what you'd like changed." })
  if (!isTeamStoresEnabled()) return res.status(404).json({ message: "Not found" })
  const store = await findStoreByHandle(req.scope, req.params.handle)
  if (!store || !verifyTeamStore("approve", store.id, parsed.data.sig)) return res.status(404).json({ message: "Not found" })
  if (store.status !== "awaiting_approval" || store.approved_at) {
    return res.status(409).json({ message: "This store isn't waiting for approval any more. Please email us instead." })
  }

  const { name, message } = parsed.data
  const request = { at: new Date().toISOString(), name, message }
  const service = req.scope.resolve(TEAM_STORE_MODULE) as any
  // metadata is replaced on update: keep what the store already holds.
  const metadata = store.metadata ?? {}
  const previous = Array.isArray(metadata.change_requests) ? metadata.change_requests : []
  await service.updateTeamStores({ id: store.id, metadata: { ...metadata, change_requests: [...previous, request].slice(-50) } })
  await writeAudit({
    container: req.scope,
    entity: AUDIT_ENTITY.TEAM_STORE,
    entity_id: store.id,
    action: AUDIT_ACTION.NOTE_ADDED,
    actor_id: null,
    details: { change_request: request },
  })
  const replyTo = typeof metadata.approval_sent_to === "string" ? metadata.approval_sent_to : null
  await sendPlainEmail(
    req.scope,
    CONTACT_NOTIFICATION_EMAIL,
    `Changes requested: ${store.title}`,
    `${name} asked for changes to ${store.title} instead of approving it:\n\n${message}\n\n` +
      `${replyTo ? `They were sent the approval link at ${replyTo}. ` : ""}` +
      `Make the changes on the team store's page in admin, then press Send for approval again.`
  )
  res.json({ sent: true })
}
