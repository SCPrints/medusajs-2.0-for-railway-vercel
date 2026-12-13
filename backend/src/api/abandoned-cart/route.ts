import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Pool } from "pg"
import { ulid } from "ulid"

import { cleanEmail, isValidEmail } from "../../lib/email-validation"
import { DATABASE_URL } from "../../lib/constants"
import { getPostHog } from "../../lib/posthog"
import { getStorefrontOriginAllowlist } from "../../lib/storefront-origins"

const abandonedCartPool = new Pool({
  connectionString: DATABASE_URL,
})
// An idle connection the database drops emits "error" on the pool; unhandled, it crashes the
// process (review 2-21).
abandonedCartPool.on("error", (err) => console.error(`[abandoned-cart] idle database connection error: ${err.message}`))

let ensureAbandonedCartTablePromise: Promise<void> | null = null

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

async function ensureAbandonedCartTable() {
  if (!ensureAbandonedCartTablePromise) {
    ensureAbandonedCartTablePromise = (async () => {
      await abandonedCartPool.query(`
        CREATE TABLE IF NOT EXISTS abandoned_cart_followups (
          id TEXT PRIMARY KEY,
          cart_id TEXT NOT NULL,
          email TEXT NOT NULL,
          country_code TEXT,
          currency_code TEXT,
          cart_total BIGINT,
          item_count INTEGER NOT NULL DEFAULT 0,
          items_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
          source_origin TEXT,
          source_ip TEXT,
          user_agent TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          reminder_sent_at TIMESTAMPTZ,
          converted_at TIMESTAMPTZ,
          UNIQUE (cart_id, email)
        )
      `)
      // Two columns added after the original CREATE TABLE shipped — kept
      // outside the CREATE for backward compat with existing prod tables.
      await abandonedCartPool.query(`
        ALTER TABLE abandoned_cart_followups
          ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS converted_at TIMESTAMPTZ
      `)
    })().catch((err) => {
      // Forget a failed check so the next call tries again: one timeout used to fail every
      // later call until a restart (review 2-21).
      ensureAbandonedCartTablePromise = null
      throw err
    })
  }

  await ensureAbandonedCartTablePromise
}


export async function OPTIONS(req: MedusaRequest, res: MedusaResponse) {
  setManualCors(req, res)
  return res.status(204).send()
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  setManualCors(req, res)

  const body = (req.body ?? {}) as Record<string, unknown>
  const cartId = typeof body.cart_id === "string" ? body.cart_id.trim() : ""
  const email = cleanEmail(body.email)
  const countryCode = typeof body.country_code === "string" ? body.country_code.trim() : null
  const currencyCode = typeof body.currency_code === "string" ? body.currency_code.trim() : null
  const cartTotal =
    typeof body.cart_total === "number" && Number.isFinite(body.cart_total)
      ? Math.round(body.cart_total)
      : null
  const itemCount =
    typeof body.item_count === "number" && Number.isFinite(body.item_count)
      ? Math.max(0, Math.floor(body.item_count))
      : 0
  const items =
    Array.isArray(body.items) && body.items.length
      ? body.items.filter((item) => item && typeof item === "object")
      : []

  if (!cartId || !isValidEmail(email)) {
    return res.status(400).json({
      success: false,
      message: "Valid cart_id and email are required.",
    })
  }

  const sourceIpHeader = req.headers["x-forwarded-for"]
  const sourceIp = Array.isArray(sourceIpHeader)
    ? sourceIpHeader[0] ?? null
    : sourceIpHeader?.split(",")?.[0]?.trim() ?? null
  const sourceOrigin = req.headers.origin ?? null
  const userAgent = req.headers["user-agent"] ?? null

  await ensureAbandonedCartTable()

  await abandonedCartPool.query(
    `
      INSERT INTO abandoned_cart_followups (
        id,
        cart_id,
        email,
        country_code,
        currency_code,
        cart_total,
        item_count,
        items_snapshot,
        source_origin,
        source_ip,
        user_agent
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
      ON CONFLICT (cart_id, email)
      DO UPDATE SET
        country_code = EXCLUDED.country_code,
        currency_code = EXCLUDED.currency_code,
        cart_total = EXCLUDED.cart_total,
        item_count = EXCLUDED.item_count,
        items_snapshot = EXCLUDED.items_snapshot,
        source_origin = EXCLUDED.source_origin,
        source_ip = EXCLUDED.source_ip,
        user_agent = EXCLUDED.user_agent,
        updated_at = NOW()
    `,
    [
      ulid(),
      cartId,
      email,
      countryCode,
      currencyCode,
      cartTotal,
      itemCount,
      JSON.stringify(items),
      sourceOrigin,
      sourceIp,
      userAgent,
    ]
  )

  // NOTE: this endpoint is unauthenticated (storefront fire-and-forget capture).
  // It deliberately does NOT send email here — an immediate send keyed only on a
  // request body field is an email-abuse/spoofing vector and would bypass the
  // marketing-consent gate. The daily `send-abandoned-cart-reminders` cron owns
  // delivery: it is consent-gated (`shouldSendMarketingEmail`), idempotent, and
  // rate-capped per run.

  getPostHog()?.capture({
    distinctId: email,
    event: "abandoned cart captured",
    properties: {
      cart_id: cartId,
      item_count: itemCount,
      cart_total: cartTotal,
      currency_code: currencyCode ?? null,
      country_code: countryCode ?? null,
      $set: { email },
    },
  })

  return res.status(200).json({
    success: true,
    message: "Cart follow-up details saved.",
  })
}
