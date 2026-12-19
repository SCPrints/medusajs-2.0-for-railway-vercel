import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { ulid } from "ulid"
import { z } from "zod"

import { QUOTE_MODULE } from "../../../../modules/quote"
import type QuoteModuleService from "../../../../modules/quote/service"
import { slimQuoteForAdmin } from "../../../../lib/quote-admin-slim"
import { convertQuoteToOrder } from "../../../../services/quote/convert"

const VALID_STATUSES = ["new", "quoted", "accepted", "lost", "expired"] as const
type QuoteStatus = (typeof VALID_STATUSES)[number]

const updateSchema = z.object({
  status: z.enum(VALID_STATUSES).optional(),
  assigned_to: z.string().max(120).nullable().optional(),
  subject: z.string().max(200).nullable().optional(),
  contact_name: z.string().max(120).nullable().optional(),
  contact_phone: z.string().max(40).nullable().optional(),
  company: z.string().max(120).nullable().optional(),
  message: z.string().max(8000).optional(),
  currency_code: z.string().max(8).optional(),
  total_estimate: z.coerce.number().nullable().optional(),
  line_items: z
    .array(
      z.object({
        id: z.string().max(80).optional(),
        title: z.string().max(200),
        description: z.string().max(500).nullable().optional(),
        quantity: z.coerce.number().int().min(0).nullable().optional(),
        unit_price: z.coerce.number().nullable().optional(),
        total: z.coerce.number().nullable().optional(),
        // Catalog linkage + Studio design payload (carried verbatim).
        product_id: z.string().max(80).nullable().optional(),
        variant_id: z.string().max(80).nullable().optional(),
        product_handle: z.string().max(200).nullable().optional(),
        // Colour of a garment whose size isn't chosen yet (lib/sizes-pending.ts).
        colour: z.string().max(100).nullable().optional(),
        thumbnail: z.string().max(2000).nullable().optional(),
        customizerDesign: z.any().nullable().optional(),
        print_size_id: z.string().max(40).nullable().optional(),
        group_id: z.string().max(80).nullable().optional(),
        // Restore the stored design from this OTHER line id (the Job pricer
        // taking over a customer Studio line). Never persisted.
        design_from: z.string().max(80).optional(),
      })
    )
    .max(200) // Job pricer writes one line per colour × size
    .optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  expires_at: z.string().datetime().nullable().optional(),
  /** The quote's updated_at as the client last read it; 409 if it moved since. */
  expected_updated_at: z.string().optional(),
})

const STATUS_TIMESTAMP: Partial<Record<QuoteStatus, string>> = {
  quoted: "quoted_at",
  accepted: "accepted_at",
  lost: "lost_at",
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const id = req.params.id
  const quoteService = req.scope.resolve<QuoteModuleService>(QUOTE_MODULE)
  let quote: any
  try {
    quote = await quoteService.retrieveQuote(id)
  } catch {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Quote not found")
  }
  const events = await quoteService.listQuoteEvents(
    { quote_id: id },
    { order: { created_at: "DESC" }, take: 200 }
  )
  return res.json({ quote: slimQuoteForAdmin(quote), events })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const id = req.params.id
  const body = updateSchema.parse(req.body ?? {})

  const quoteService = req.scope.resolve<QuoteModuleService>(QUOTE_MODULE)
  let current: any
  try {
    current = await quoteService.retrieveQuote(id)
  } catch {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Quote not found")
  }

  // Two staff in one quote: a save made from a stale read is refused rather
  // than silently overwriting the other person's lines (the update replaces
  // line_items and metadata wholesale).
  if (body.expected_updated_at && current.updated_at) {
    const seen = Date.parse(body.expected_updated_at)
    const now = new Date(current.updated_at).getTime()
    if (Number.isFinite(seen) && now > seen + 1000) {
      const last = await quoteService
        .listQuoteEvents({ quote_id: id }, { order: { created_at: "DESC" }, take: 1 })
        .then((r: any[]) => r[0]?.actor ?? null)
        .catch(() => null)
      return res.status(409).json({
        code: "quote_changed",
        error: `This quote was changed${last ? ` by ${String(last).replace(/@.*$/, "")}` : ""} at ${new Date(current.updated_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", timeZone: "Australia/Sydney" })}. Reload before saving.`,
        updated_at: new Date(current.updated_at).toISOString(),
      })
    }
  }

  const actor = (req as any).auth_context?.actor_id ?? null
  type EventType =
    | "created"
    | "status_changed"
    | "assigned"
    | "message"
    | "note"
    | "line_items_updated"
  const events: Array<{ type: EventType; body: Record<string, unknown> }> = []
  const updatePayload: Record<string, unknown> = { id }

  if (body.status && body.status !== current.status) {
    updatePayload.status = body.status
    const ts = STATUS_TIMESTAMP[body.status]
    if (ts) updatePayload[ts] = new Date()
    events.push({
      type: "status_changed",
      body: { from: current.status, to: body.status },
    })
  }
  if (body.assigned_to !== undefined && body.assigned_to !== current.assigned_to) {
    updatePayload.assigned_to = body.assigned_to
    events.push({
      type: "assigned",
      body: { from: current.assigned_to, to: body.assigned_to },
    })
  }
  const directFields = [
    "subject",
    "contact_name",
    "contact_phone",
    "company",
    "message",
    "currency_code",
    "total_estimate",
    "metadata",
  ] as const
  for (const field of directFields) {
    if (body[field] !== undefined && body[field] !== current[field]) {
      ;(updatePayload as any)[field] = body[field]
    }
  }
  if (body.expires_at !== undefined) {
    updatePayload.expires_at = body.expires_at ? new Date(body.expires_at) : null
  }
  if (body.line_items !== undefined) {
    // Normalise: stamp a stable id on every line and keep `total` consistent
    // with qty × unit_price. The admin receives SLIMMED lines (design replaced
    // with `true` — see lib/quote-admin-slim.ts) and echoes them back, so
    // restore the STORED design for any incoming line whose design isn't a
    // real object — a qty/price edit must never drop an attached design.
    const storedById = new Map<string, Record<string, any>>(
      (Array.isArray(current.line_items?.items)
        ? (current.line_items.items as Array<Record<string, any>>)
        : []
      )
        .filter((li) => li?.id)
        .map((li) => [String(li.id), li])
    )
    const items = body.line_items.map(({ design_from, ...li }) => {
      const quantity = li.quantity ?? null
      const unit_price = li.unit_price ?? null
      const total =
        quantity != null && unit_price != null
          ? Math.round(quantity * unit_price * 100) / 100
          : li.total ?? null
      const restored = li.customizerDesign && typeof li.customizerDesign !== "object"
        ? // The line's own saved design is the fallback when the line it was copied from is gone.
          (storedById.get(String(design_from ?? li.id)) ?? storedById.get(String(li.id)))?.customizerDesign ?? null
        : null
      const customizerDesign =
        li.customizerDesign && typeof li.customizerDesign === "object"
          ? li.customizerDesign
          : restored
            // Borrowed from another line (a new size): point it at this line's variant.
            ? design_from && li.variant_id ? { ...restored, variantId: li.variant_id } : restored
            : null
      return { ...li, id: li.id || ulid(), total, customizerDesign }
    })
    updatePayload.line_items = { items }
    events.push({ type: "line_items_updated", body: { count: items.length } })
  }

  // The stamp after this save, so the page's next save isn't read as someone else's change.
  let savedAt: unknown = current.updated_at
  if (Object.keys(updatePayload).length > 1) {
    const saved = await quoteService.updateQuotes([updatePayload])
    savedAt = (Array.isArray(saved) ? saved[0] : saved)?.updated_at ?? new Date()
  }

  if (events.length > 0) {
    await quoteService.createQuoteEvents(
      events.map((e) => ({ quote_id: id, type: e.type, actor, body: e.body }))
    )
  }

  // Accepted means the customer said yes — that's an order. Convert now
  // (idempotent: a quote that already has an order is left alone). Failure
  // (e.g. no convertible lines yet) keeps the status and reports why, so
  // staff can fix the lines and hit "Convert to order".
  let order: { order_id: string; display_id: number | string | null } | null = null
  let orderError: string | null = null
  const existingOrderId = (current.metadata as Record<string, unknown> | null)
    ?.order_id
  if (body.status === "accepted" && current.status !== "accepted" && !existingOrderId) {
    try {
      const r = await convertQuoteToOrder(req.scope, {
        quoteId: id,
        actorId: actor,
        fromStatus: current.status,
      })
      order = { order_id: r.order_id, display_id: r.display_id }
    } catch (err: any) {
      orderError = String(err?.message ?? err)
    }
  }
  if (order) {
    const fresh = await quoteService.retrieveQuote(id)
    return res.json({ quote: slimQuoteForAdmin(fresh), order })
  }

  // Merge in-memory rather than re-retrieving — the row can be tens of MB
  // with Studio designs, and this response is slimmed anyway.
  return res.json({
    quote: slimQuoteForAdmin({ ...current, ...updatePayload, updated_at: savedAt }),
    ...(orderError ? { order_error: orderError } : {}),
  })
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const id = req.params.id
  const quoteService = req.scope.resolve<QuoteModuleService>(QUOTE_MODULE)
  try {
    await quoteService.deleteQuotes([id])
  } catch {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Quote not found")
  }
  return res.json({ ok: true })
}
