import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { buildMonthlyDigest } from "../../../../services/monthly-digest/build-digest"
import {
  resolveDigestRecipients,
  sendMonthlyDigest,
} from "../../../../services/monthly-digest/send-digest"

/**
 * GET  /admin/reports/monthly-digest?send=1
 *
 * Default: returns the digest payload as JSON so the admin UI can render
 * a preview ("here's what next month's email will look like").
 *
 * POST: builds it and sends an out-of-cycle copy to the configured
 * recipients (POST only: review 2-27). Useful for ad-hoc board-meeting prep.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const sendNow = req.query.send === "1" || req.query.send === "true"
  // A send never runs from a GET: the admin sign-in cookie goes with a link opened from
  // another site, so a crafted link could email customers (review 2-27). POST sends.
  if (sendNow) {
    return res.status(405).json({ message: "Sending needs a POST to this address." })
  }

  return digestReply(req, res, false)
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  return digestReply(req, res, true)
}

async function digestReply(req: MedusaRequest, res: MedusaResponse, sendNow: boolean) {
  const logger = (req.scope as any).resolve?.("logger") ?? console
  try {
    const digest = await buildMonthlyDigest(req.scope as any)
    const recipients = resolveDigestRecipients()
    let sendResult: { sent: number; recipients: string[] } | null = null
    if (sendNow) {
      const r = await sendMonthlyDigest(req.scope as any, { digest })
      sendResult = { sent: r.sent, recipients: r.recipients }
    }
    return res.json({
      digest,
      configured_recipients: recipients,
      sent: sendResult,
    })
  } catch (err: any) {
    logger.error?.(`[monthly-digest] build failed: ${err?.message ?? err}`)
    return res.status(500).json({
      error: "Failed to build digest",
      detail: String(err?.message ?? err),
    })
  }
}
