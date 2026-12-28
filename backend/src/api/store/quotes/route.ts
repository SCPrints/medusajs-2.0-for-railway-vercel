import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { INotificationModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { ulid } from "ulid"
import { z } from "zod"

import {
  CONTACT_NOTIFICATION_EMAIL,
  SUPPORT_REPLY_TO_EMAIL,
} from "../../../lib/constants"
import { cleanEmail, isValidEmail } from "../../../lib/email-validation"
import { fillCustomerBlanks, findCustomerIdByEmail } from "../../../lib/customer-fill"
import { getPostHog } from "../../../lib/posthog"
import { LEAD_RELAY_REJECTED, readLeadRelay } from "../../../lib/lead-relay"
import { getStorefrontOriginAllowlist } from "../../../lib/storefront-origins"
import { storedMimeType } from "../../../lib/stored-mime"
import { EmailTemplates } from "../../../modules/email-notifications/templates"
import { QUOTE_MODULE } from "../../../modules/quote"
import type QuoteModuleService from "../../../modules/quote/service"

function getAllowedOrigins() {
  return new Set(getStorefrontOriginAllowlist())
}

function setManualCors(req: MedusaRequest, res: MedusaResponse) {
  const origin = req.headers.origin
  const allowedOrigins = getAllowedOrigins()
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin)
  }
  res.setHeader("Vary", "Origin")
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS")
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-publishable-api-key")
  res.setHeader("Access-Control-Allow-Credentials", "true")
}

const moodBoardImageSchema = z.object({
  filename: z.string().min(1).max(200),
  mime_type: z.string().min(1).max(80),
  data_base64: z.string().min(1),
})

const bodySchema = z.object({
  email: z.string().min(3),
  contact_name: z.string().max(120).optional(),
  contact_phone: z.string().max(40).optional(),
  company: z.string().max(120).optional(),
  subject: z.string().max(200).optional(),
  message: z.string().min(1).max(8000),
  source: z.enum(["byo", "contact", "custom_hats"]).optional(),
  /** The date the customer needs the job by (YYYY-MM-DD). Optional. */
  needed_by: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  line_items: z
    .array(
      z.object({
        title: z.string().max(200),
        description: z.string().max(500).optional(),
        quantity: z.coerce.number().int().min(0).optional(),
      })
    )
    .max(50)
    .optional(),
  /** Up to 5 inspiration images uploaded as data URLs. The route
   *  uploads them via the file module and stores the resulting URLs
   *  on the quote's metadata.mood_board_urls. */
  mood_board: z.array(moodBoardImageSchema).max(5).optional(),
  // No caller-supplied metadata: downstream trusts metadata.order_id /
  // cart_id / job_pricer, and no storefront form sends any (review 4-9).
  // The parser strips unknown keys, so a posted `metadata` is dropped.
})

export async function OPTIONS(req: MedusaRequest, res: MedusaResponse) {
  setManualCors(req, res)
  return res.status(204).send()
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  setManualCors(req, res)

  const relay = readLeadRelay(req)
  if (!relay.ok) return res.status(403).json(LEAD_RELAY_REJECTED)

  let parsed: z.infer<typeof bodySchema>
  try {
    parsed = bodySchema.parse(req.body ?? {})
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: err?.message ?? "Invalid request",
    })
  }

  const email = cleanEmail(parsed.email)
  if (!isValidEmail(email)) {
    return res
      .status(400)
      .json({ success: false, message: "Please enter a valid email address." })
  }

  const quoteService = req.scope.resolve<QuoteModuleService>(QUOTE_MODULE)

  const publicId = `Q-${ulid().slice(-10).toUpperCase()}`
  const lineItems = (parsed.line_items ?? []).map((li) => ({
    title: li.title,
    description: li.description ?? null,
    quantity: li.quantity ?? null,
    unit_price: null,
    total: null,
  }))

  // ---- Mood board uploads ----
  const moodBoardUrls: string[] = []
  if (parsed.mood_board?.length) {
    try {
      const fileModuleService = req.scope.resolve(Modules.FILE) as any
      for (const img of parsed.mood_board) {
        if (!img.mime_type.startsWith("image/")) continue
        const base64 = img.data_base64.replace(/^data:[^;]+;base64,/, "")
        const buf = Buffer.from(base64, "base64")
        if (buf.byteLength > 8 * 1024 * 1024) continue // 8 MB ceiling
        const safeName = `mood-board/${publicId}/${Date.now()}-${img.filename.replace(/[^a-zA-Z0-9._-]/g, "_")}`
        const [uploaded] = await fileModuleService.createFiles([
          { filename: safeName, mimeType: storedMimeType(img.filename, base64), content: base64 },
        ])
        if (uploaded?.url) moodBoardUrls.push(uploaded.url)
      }
    } catch (err) {
      console.error("Mood board upload failed", err)
      // Soft-fail — the quote should still create even if uploads fail.
    }
  }

  const [quote] = await quoteService.createQuotes([
    {
      public_id: publicId,
      status: "new",
      source: parsed.source ?? "byo",
      email,
      customer_id: await findCustomerIdByEmail(req.scope, email),
      contact_name: parsed.contact_name ?? null,
      contact_phone: parsed.contact_phone ?? null,
      company: parsed.company ?? null,
      subject: parsed.subject ?? null,
      message: parsed.message,
      line_items: { items: lineItems },
      metadata: {
        ...(moodBoardUrls.length ? { mood_board_urls: moodBoardUrls } : {}),
        ...(parsed.needed_by ? { needed_by: parsed.needed_by } : {}),
        ...(relay.bot ? { bot_flagged: true } : {}),
      },
    },
  ])

  const [firstName, ...lastName] = (parsed.contact_name ?? "").trim().split(/\s+/)
  await fillCustomerBlanks(req.scope, email, {
    first_name: firstName,
    last_name: lastName.join(" "),
    phone: parsed.contact_phone,
    company: parsed.company,
  })

  await quoteService.createQuoteEvents([
    {
      quote_id: quote.id,
      type: "created",
      actor: email,
      body: { source: parsed.source ?? "byo", public_id: publicId },
    },
  ])

  const notificationRecipient = CONTACT_NOTIFICATION_EMAIL?.trim()
  if (notificationRecipient) {
    try {
      const notificationModuleService: INotificationModuleService = req.scope.resolve(
        Modules.NOTIFICATION
      )
      await notificationModuleService.createNotifications({
        to: notificationRecipient,
        channel: "email",
        template: EmailTemplates.CONTACT_SUBMISSION,
        data: {
          emailOptions: {
            subject: `New quote request ${publicId}${parsed.subject ? `: ${parsed.subject}` : ""}`,
            replyTo: email,
          },
          submission: {
            id: quote.id,
            firstName: parsed.contact_name ?? null,
            lastName: null,
            email,
            phone: parsed.contact_phone ?? null,
            neededBy: parsed.needed_by ?? null,
            subject: parsed.subject ?? null,
            message: parsed.message,
            sourceOrigin: req.headers.origin ?? null,
            sourceIp: relay.clientIp,
            userAgent: relay.userAgent,
          },
          preview: `Quote ${publicId}`,
        },
      })
    } catch (err) {
      console.error("Quote notification failed", err)
    }
  }

  getPostHog()?.capture({
    distinctId: email,
    event: "quote requested",
    properties: {
      quote_id: quote.id,
      public_id: publicId,
      source: parsed.source ?? "byo",
      line_count: lineItems.length,
      $set: { email },
    },
  })

  return res.status(201).json({
    success: true,
    quote_id: quote.id,
    public_id: publicId,
    reply_to: SUPPORT_REPLY_TO_EMAIL ?? null,
  })
}
