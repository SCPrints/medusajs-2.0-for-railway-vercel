import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IOrderModuleService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { z } from "zod"

import { ASCOLOUR_MODULE } from "../../../../../modules/ascolour"
import AsColourService from "../../../../../modules/ascolour/service"
import {
  AsColourCreateOrderItem,
  AsColourCreateOrderRequest,
} from "../../../../../modules/ascolour/types"
import { getPostHog } from "../../../../../lib/posthog"
import { markBlanksOrdered } from "../../../../../lib/mark-blanks-ordered"
import { isAsColourLine } from "../../../../../lib/sizes-pending"
import { mergeOrderMetadata } from "../../../../../lib/order-metadata"

const paramsSchema = z.object({ id: z.string().min(1) })

const bodySchema = z
  .object({
    shippingMethod: z.string().min(1).optional(),
    orderNotes: z.string().optional(),
    courierInstructions: z.string().optional(),
    // Restrict the send to a subset of the order's AS Colour line items (by
    // line-item id). Used by the dropship queue to hold back lines the studio
    // already has in stock. Warehouse resolution still happens server-side for
    // the included lines. Omitted/empty = send every AS Colour line (default).
    includeLineItemIds: z.array(z.string().min(1)).optional(),
    overrideItems: z
      .array(
        z.object({
          sku: z.string(),
          warehouse: z.string(),
          quantity: z.number().int().positive(),
        })
      )
      .optional(),
  })
  .partial()

/**
 * GET /admin/orders/:id/send-to-ascolour
 *
 * Returns the AS Colour order metadata that has already been recorded against
 * the Medusa order plus a "preview" of what would be sent if POSTed now.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const params = paramsSchema.safeParse(req.params ?? {})
  if (!params.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, params.error.message)
  }

  const { order, ascolour } = await loadOrderAndModule(req, params.data.id)
  const meta = (order.metadata ?? {}) as Record<string, any>
  const preview = await buildOrderPreview({ order, ascolour })

  return res.json({
    sent: Boolean(meta.ascolour_order_id),
    ascolour_order_id: meta.ascolour_order_id ?? null,
    ascolour_status: meta.ascolour_status ?? null,
    ascolour_sent_at: meta.ascolour_sent_at ?? null,
    ascolour_shipments: Array.isArray(meta.ascolour_shipments)
      ? meta.ascolour_shipments
      : [],
    ascolour_last_synced_at: meta.ascolour_last_synced_at ?? null,
    last_sync_error: meta.ascolour_last_sync_error ?? null,
    last_error: meta.ascolour_last_error ?? null,
    preview,
  })
}

/**
 * POST /admin/orders/:id/send-to-ascolour
 *
 * Builds the AS Colour dropship order payload for the AS Colour line items in
 * this Medusa order and POSTs it to /v1/orders. Stores the returned order id
 * + status in `metadata.ascolour_*`. Idempotent: refuses to send twice.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const params = paramsSchema.safeParse(req.params ?? {})
  if (!params.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, params.error.message)
  }
  const body = bodySchema.parse(req.body ?? {})
  // One send at a time per order. Without the lock two clicks (or two staff)
  // both passed the "already sent" check and placed two real supplier orders.
  const locking = req.scope.resolve(Modules.LOCKING) as any
  return locking.execute(
    `supplier-send:ascolour:${params.data.id}`,
    () => sendOnce(req, res, params.data.id, body),
    { timeout: 90 }
  )
}

/** Runs inside the lock: reads the order fresh, so a second click finds the first one's AS Colour id. */
async function sendOnce(req: MedusaRequest, res: MedusaResponse, orderId: string, body: z.infer<typeof bodySchema>) {
  const { order, ascolour } = await loadOrderAndModule(req, orderId)
  const meta = (order.metadata ?? {}) as Record<string, any>

  if (meta.ascolour_order_id) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `Order already sent to AS Colour as ${meta.ascolour_order_id}.`
    )
  }

  const opts = ascolour.getOptions()
  const items: AsColourCreateOrderItem[] =
    body.overrideItems ??
    (await buildItems(order, ascolour, body.includeLineItemIds))

  if (!items.length) {
    const filtered = body.includeLineItemIds?.length
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      filtered
        ? "None of the selected line items are AS Colour items to send."
        : "No AS Colour line items found on this order."
    )
  }

  const shippingMethod =
    body.shippingMethod ?? opts.default_shipping_method
  if (!shippingMethod) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "No shippingMethod provided and ASCOLOUR_DEFAULT_SHIPPING_METHOD is unset."
    )
  }

  const reference = String((order as any).display_id ?? order.id)

  const payload: AsColourCreateOrderRequest = {
    reference,
    shippingMethod,
    orderNotes:
      body.orderNotes ?? `Decoration order — ship to SC Prints workshop. Medusa order ${reference}.`,
    courierInstructions: body.courierInstructions,
    shippingAddress: opts.workshop_address,
    items,
  }

  try {
    const ascolourOrder = await ascolour.createDropshipOrder(payload)
    // Only our own keys: writing back everything read above undid any change
    // made to the order while AS Colour was answering.
    await mergeOrderMetadata(req.scope, order.id, {
      ascolour_order_id: ascolourOrder.id,
      ascolour_status: ascolourOrder.status ?? "Pending",
      ascolour_sent_at: new Date().toISOString(),
      ascolour_last_error: null,
    })
    const adminId =
      (req as any).auth_context?.actor_id ??
      (req as any).auth_context?.app_metadata?.user_id ??
      "admin"
    await markBlanksOrdered(req.scope, order.id, {
      actor: adminId,
      note: `AS Colour order ${ascolourOrder.id} sent`,
    })
    getPostHog()?.capture({
      distinctId: adminId,
      event: "order sent to ascolour",
      properties: {
        order_id: order.id,
        ascolour_order_id: ascolourOrder.id,
        ascolour_status: ascolourOrder.status ?? "Pending",
        item_count: items.length,
        shipping_method: shippingMethod,
        reference,
      },
    })
    return res.json({
      ok: true,
      ascolour_order_id: ascolourOrder.id,
      ascolour_status: ascolourOrder.status ?? "Pending",
      payload,
    })
  } catch (err: any) {
    await mergeOrderMetadata(req.scope, order.id, { ascolour_last_error: String(err?.message ?? err) })
    throw err
  }
}

async function loadOrderAndModule(req: MedusaRequest, orderId: string) {
  const orderModuleService = req.scope.resolve<IOrderModuleService>(Modules.ORDER)
  let ascolour: AsColourService
  try {
    ascolour = req.scope.resolve(ASCOLOUR_MODULE) as AsColourService
  } catch {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "AS Colour module not configured. Set ASCOLOUR_* env vars and restart."
    )
  }

  let order: any
  try {
    order = await orderModuleService.retrieveOrder(orderId, {
      relations: ["items", "shipping_address"],
    })
  } catch {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Order "${orderId}" was not found.`)
  }

  return { order, ascolour, orderModuleService }
}

async function buildOrderPreview({
  order,
  ascolour,
}: {
  order: any
  ascolour: AsColourService
}) {
  try {
    const items = await buildItems(order, ascolour)
    return {
      items,
      shippingAddress: ascolour.getOptions().workshop_address,
      defaultShippingMethod: ascolour.getOptions().default_shipping_method ?? null,
    }
  } catch (err: any) {
    return { error: String(err?.message ?? err) }
  }
}

async function buildItems(
  order: any,
  ascolour: AsColourService,
  includeLineItemIds?: string[]
): Promise<AsColourCreateOrderItem[]> {
  const lineItems: any[] = order.items ?? []
  if (!lineItems.length) return []

  // Identify AS Colour line items first so we only look up inventory for them.
  let ascolourLineItems = lineItems.filter(isAsColourLine)

  // Narrow to the explicitly-selected lines when the caller passes a filter —
  // lets the dropship queue hold back lines the studio already stocks.
  if (includeLineItemIds && includeLineItemIds.length) {
    const include = new Set(includeLineItemIds)
    ascolourLineItems = ascolourLineItems.filter((li) => include.has(li.id))
  }

  // Inventory lookup per SKU using the list endpoint (same shape as the cron).
  // The real AS Colour API returns one row per (sku, location) — the single-item
  // endpoint GET /inventory/items/{sku} is unreliable; the list with skuFilter works.
  const uniqueSkus = [
    ...new Set(
      ascolourLineItems.map(
        (li) => (li.variant_sku ?? li.metadata?.ascolour?.sku) as string
      )
    ),
  ]

  const skuToInventoryRows = new Map<string, any[]>()
  const skuToLookupError = new Map<string, string>()
  for (const sku of uniqueSkus) {
    try {
      const resp = await ascolour.getClient().getInventoryItems({ skuFilter: sku, pageSize: 50 })
      const rows: any[] = Array.isArray(resp)
        ? resp
        : (resp?.items ?? resp?.data ?? resp?.results ?? [])
      // Filter to exact SKU match in case skuFilter does prefix matching.
      skuToInventoryRows.set(sku, rows.filter((r: any) => r?.sku === sku))
    } catch (err: any) {
      // Don't swallow silently — a failed lookup (auth, rate-limit, network)
      // otherwise surfaces only as the generic "could not resolve a warehouse"
      // below, hiding the real cause. Caller may still pass overrideItems.
      skuToLookupError.set(sku, String(err?.message ?? err))
    }
  }

  const items: AsColourCreateOrderItem[] = []
  for (const li of ascolourLineItems) {
    const sku: string = li.variant_sku ?? li.metadata?.ascolour?.sku

    const invRows = skuToInventoryRows.get(sku) ?? []
    const warehouse = ascolour.pickWarehouseFromInventoryList(invRows)
    if (!warehouse) {
      const lookupErr = skuToLookupError.get(sku)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        lookupErr
          ? `Could not resolve an AS Colour warehouse for SKU ${sku}: inventory lookup failed — ${lookupErr}. Pass overrideItems with explicit warehouse codes.`
          : `Could not resolve an AS Colour warehouse for SKU ${sku} (AS Colour returned no stock rows for it). Pass overrideItems with explicit warehouse codes.`
      )
    }

    const quantity = Number(li.quantity ?? 0)
    if (!Number.isFinite(quantity) || quantity <= 0) continue

    items.push({ sku, warehouse, quantity })
  }
  return items
}
