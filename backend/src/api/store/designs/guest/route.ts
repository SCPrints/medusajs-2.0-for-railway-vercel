import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { z } from "zod"

import { DESIGNS_MODULE } from "../../../../modules/designs"
import { EmailTemplates } from "../../../../modules/email-notifications/templates"
import { guestDesignSubject } from "../../../../modules/email-notifications/templates/guest-design"
import { GUEST_DESIGN_EMAILS_ENABLED, SUPPORT_REPLY_TO_EMAIL } from "../../../../lib/constants"
import { LEAD_RELAY_REJECTED, readLeadRelay } from "../../../../lib/lead-relay"
import { getPostHog } from "../../../../lib/posthog"
import {
  guestDesignUrl,
  guestSendBlocked,
  newGuestKey,
  normGuestEmail,
  sha256,
} from "../../../../lib/guest-designs"

const bodySchema = z.object({
  email: z.string().trim().email().max(254),
  name: z.string().trim().min(1).max(120),
  thumbnail_url: z.string().url().optional(),
  base_product_id: z.string().min(1).max(100),
  base_variant_id: z.string().min(1).max(100).optional(),
  customizer_metadata: z.record(z.string(), z.unknown()),
})

/** Whether the Studio offers "Email me this design" (else it asks the shopper to sign in). */
export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.json({ enabled: GUEST_DESIGN_EMAILS_ENABLED })
}

/**
 * "Save to my designs" for a signed-out shopper: keep the design and email
 * them a private link to it (lib/guest-designs.ts). Only through the
 * storefront relay (/api/designs/guest), which forwards BotID's verdict.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!GUEST_DESIGN_EMAILS_ENABLED) {
    return res.status(404).json({ code: "disabled", message: "Sign in to save designs." })
  }
  const relay = readLeadRelay(req)
  if (!relay.ok) return res.status(403).json(LEAD_RELAY_REJECTED)
  // A flagged bot gets a success and nothing is sent: a real shopper never sees this.
  if (relay.bot) return res.status(201).json({ ok: true })

  const parsed = bodySchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    return res.status(400).json({ message: "Please enter a valid email address." })
  }
  const body = parsed.data
  const email = normGuestEmail(body.email)
  const svc = req.scope.resolve<any>(DESIGNS_MODULE)
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  const ipHash = relay.clientIp ? sha256(relay.clientIp) : null
  const [, toEmail] = await svc.listAndCountGuestDesigns(
    { email, created_at: { $gte: new Date(Date.now() - 24 * 3600_000) } },
    { take: 1 }
  )
  const [, fromIp] = ipHash
    ? await svc.listAndCountGuestDesigns(
        { ip_hash: ipHash, created_at: { $gte: new Date(Date.now() - 3600_000) } },
        { take: 1 }
      )
    : [[], 0]
  const blocked = guestSendBlocked(toEmail, fromIp)
  if (blocked) return res.status(429).json({ message: blocked })

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "handle", "title"],
    filters: { id: body.base_product_id },
  })
  const product = products?.[0]
  if (!product?.handle || !guestDesignUrl(product.handle, "x", "x")) {
    logger.warn(`[guest-design] no link for product ${body.base_product_id} (unknown product or STOREFRONT_URL unset)`)
    return res.status(400).json({ message: "We couldn't save this design. Please try again." })
  }

  const { key, hash } = newGuestKey()
  const [guest] = await svc.createGuestDesigns([
    {
      email,
      key_hash: hash,
      ip_hash: ipHash,
      name: body.name,
      thumbnail_url: body.thumbnail_url ?? null,
      base_product_id: body.base_product_id,
      base_variant_id: body.base_variant_id ?? null,
      customizer_metadata: body.customizer_metadata,
    },
  ])

  try {
    await req.scope.resolve(Modules.NOTIFICATION).createNotifications({
      to: email,
      channel: "email",
      template: EmailTemplates.GUEST_DESIGN,
      data: {
        // The email says "Reply to this email": send the reply to the staffed inbox.
        emailOptions: { subject: guestDesignSubject(product.title), replyTo: SUPPORT_REPLY_TO_EMAIL },
        design: {
          productTitle: product.title,
          url: guestDesignUrl(product.handle, guest.id, key)!,
          pictureUrl: body.thumbnail_url ?? null,
        },
      },
    })
  } catch (err) {
    logger.error(`[guest-design] email to a shopper failed for ${guest.id}: ${(err as Error)?.message}`)
    await svc.softDeleteGuestDesigns([guest.id]).catch(() => undefined)
    return res.status(502).json({ message: "We couldn't send the email just now. Please try again." })
  }

  getPostHog()?.capture({
    distinctId: guest.id,
    event: "guest design emailed",
    properties: { guest_design_id: guest.id, base_product_id: body.base_product_id },
  })
  res.status(201).json({ ok: true })
}
