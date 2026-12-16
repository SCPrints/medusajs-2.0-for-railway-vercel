import type { MedusaContainer } from "@medusajs/framework/types"
import { ChangeActionType, MedusaError, Modules } from "@medusajs/framework/utils"
import {
  beginOrderEditOrderWorkflow,
  cancelBeginOrderEditWorkflow,
  confirmOrderEditRequestWorkflow,
  createOrderChangeActionsWorkflow,
  orderEditAddNewItemWorkflow,
  orderEditUpdateItemQuantityWorkflow,
  requestOrderEditRequestWorkflow,
  updateOrderTaxLinesWorkflow,
} from "@medusajs/medusa/core-flows"

import { QUOTE_MODULE } from "../../modules/quote"
import type QuoteModuleService from "../../modules/quote/service"
import { writeAudit } from "../../lib/audit-log"
import { AUDIT_ACTION, AUDIT_ENTITY } from "../../lib/audit-entities"
import {
  orderLinesChangedOnQuote,
  quoteLinesMissingFromOrder,
  shippingRemovedFromQuote,
  type OrderLineChange,
} from "../../lib/quote-order-lines"
import { quoteLineNeedsSizes } from "../../lib/sizes-pending"
import { freightAmount, isFreightLine } from "../../lib/quote-freight"
import { customLinePayload, freightShippingMethods, variantLinePayload } from "./convert"

/**
 * Quote lines staff added after the quote became an order (shipping, a late
 * fee, another garment) never reached the order: conversion runs once. This
 * puts them on the order with one Medusa order edit, at the quoted price, the
 * same shape conversion gives them, so the invoice and the amount owing
 * follow. The same edit carries price/quantity changes and deleted lines
 * across (orderLinesChangedOnQuote), so staff fix a price on the quote, not
 * nowhere: Medusa's own order edit can't change a price.
 */

export type MissingLine = { id: string; title: string; quantity: number; unit_price: number | null }

async function load(container: MedusaContainer, quoteId: string) {
  const quote: any = await container.resolve<QuoteModuleService>(QUOTE_MODULE).retrieveQuote(quoteId)
  const orderId = quote?.metadata?.order_id
  if (typeof orderId !== "string" || !orderId) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This quote hasn't become an order yet.")
  }
  const order = await (container.resolve(Modules.ORDER) as any).retrieveOrder(orderId, { relations: ["items", "shipping_methods"] })
  const lines: Array<Record<string, any>> = quote.line_items?.items ?? []
  // Pickup owes no postage: it isn't offered, and postage already on the order comes off.
  const pickup = order.metadata?.delivery_method === "pickup"
  const missing = quoteLinesMissingFromOrder(lines, order.items ?? [], order.shipping_methods ?? [], { pickup })
    // A garment line needs a price to land on the order (a SKU line without one would take catalog price; keep that to conversion).
    .filter((li) => li.id && (li.unit_price != null || (li.variant_id && !quoteLineNeedsSizes(li))))
  // Postage conversion made the order's shipping, deleted from the quote since or now pickup (order #184).
  const shippingGone = shippingRemovedFromQuote(lines, order.shipping_methods ?? [], { pickup })
  const changed = [...orderLinesChangedOnQuote(lines, order.items ?? [], { pickup }), ...shippingGone]
  // Shown, not hidden: quote postage a pickup order doesn't charge (no silent "saved and nothing happened").
  const onOrder = new Set(
    [...(order.items ?? []).map((i: any) => i.metadata?.quote_line_id), ...(order.shipping_methods ?? []).map((m: any) => m.data?.quote_line_id)]
  )
  const postageHeld = pickup ? lines.filter((l) => l.id && Number(l.quantity ?? 0) > 0 && isFreightLine(l) && !onOrder.has(l.id)) : []
  return { quote, order, missing, changed, postageHeld, shippingIds: new Set(shippingGone.map((c) => c.item_id)) }
}

export async function quoteLinesNotOnOrder(container: MedusaContainer, quoteId: string) {
  const { order, missing, changed, postageHeld } = await load(container, quoteId)
  return {
    order_id: order.id as string,
    display_id: (order.display_id as number | null) ?? null,
    lines: missing.map(
      (li): MissingLine => ({
        id: String(li.id),
        title: String(li.title),
        quantity: Number(li.quantity),
        unit_price: li.unit_price == null ? null : Number(li.unit_price),
      })
    ),
    changed,
    postage_held: postageHeld.map((l) => ({ id: String(l.id), title: String(l.title), amount: freightAmount(l) })),
  }
}

export async function addQuoteLinesToOrder(
  container: MedusaContainer,
  input: { quoteId: string; lineIds: string[]; itemIds?: string[]; actorId?: string | null }
): Promise<{ order_id: string; added: number; changed: number }> {
  const { quote, order, missing, changed, shippingIds } = await load(container, input.quoteId)
  const wanted = new Set(input.lineIds)
  const lines = missing.filter((li) => wanted.has(String(li.id)))
  const wantedItems = new Set(input.itemIds ?? [])
  const updates: OrderLineChange[] = changed.filter((c) => wantedItems.has(c.item_id))
  if (!lines.length && !updates.length) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The order already matches the quote.")
  const itemUpdates = updates.filter(
    (c) => !shippingIds.has(c.item_id) && (c.quantity !== c.from_quantity || c.unit_price !== c.from_unit_price)
  )
  const shippingRemovals = updates.filter((c) => shippingIds.has(c.item_id))
  const rewordings = updates.filter((c) => c.to_title || c.to_description != null)

  // Postage becomes the order's shipping, as at conversion (order #184 got it as an item).
  const isPostage = (li: Record<string, any>) => isFreightLine(li) && freightAmount(li) != null
  const items = lines
    .filter((li) => !isPostage(li))
    .map((li) =>
      li.variant_id && !quoteLineNeedsSizes(li) ? variantLinePayload(li) : customLinePayload(li, quoteLineNeedsSizes(li))
    )
  const shipping = await freightShippingMethods(container, lines.filter(isPostage))

  // Wording only moves no money: no order edit (Medusa refuses one with nothing in it).
  if (items.length || shipping.length || itemUpdates.length || shippingRemovals.length) {
    await runOrderEdit(container, order.id, input.actorId ?? undefined, items, shipping, itemUpdates, shippingRemovals)
  }
  await reword(container, order.id, rewordings)

  const details = {
    order_id: order.id,
    quote_id: quote.id,
    lines: lines.map((li) => ({ id: li.id, title: li.title, quantity: li.quantity, unit_price: li.unit_price })),
    changed: updates,
  }
  for (const [entity, entity_id] of [[AUDIT_ENTITY.ORDER, order.id], [AUDIT_ENTITY.QUOTE, quote.id]] as const) {
    await writeAudit({ container, entity, entity_id, action: AUDIT_ACTION.QUOTE_LINES_ADDED_TO_ORDER, actor_id: input.actorId ?? undefined, details })
  }
  // The pay link follows the new total in subscribers/order-edit-renew-pay-link.ts.
  return { order_id: order.id, added: lines.length, changed: updates.length }
}

/** One Medusa order edit: new lines, new postage, quantity/price changes and postage removals together. */
async function runOrderEdit(
  container: MedusaContainer,
  orderId: string,
  actorId: string | undefined,
  items: Array<Record<string, unknown>>,
  shipping: Array<Record<string, unknown>>,
  itemUpdates: OrderLineChange[],
  shippingRemovals: OrderLineChange[]
) {
  const { result: change } = await beginOrderEditOrderWorkflow(container).run({ input: { order_id: orderId, created_by: actorId } })
  try {
    if (items.length) await orderEditAddNewItemWorkflow(container).run({ input: { order_id: orderId, items: items as any } })
    // createOrderEditShippingMethodWorkflow's steps, with conversion's method:
    // that workflow names it after the option and drops data.quote_line_id.
    if (shipping.length) {
      const orders = container.resolve(Modules.ORDER) as any
      const methods: Array<{ id: string; amount: unknown }> = await orders.createOrderShippingMethods(
        shipping.map((m) => ({ ...m, order_id: orderId, version: (change as any).version }))
      )
      const ids = methods.map((m) => m.id)
      try {
        await createOrderChangeActionsWorkflow(container).run({
          input: methods.map((m) => ({
            action: ChangeActionType.SHIPPING_ADD,
            reference: "order_shipping_method",
            reference_id: m.id,
            amount: m.amount as any,
            order_change_id: (change as any).id,
            order_id: orderId,
          })),
        })
      } catch (err) {
        // Without the action, cancelling the edit wouldn't find these methods to delete.
        await orders.deleteOrderShippingMethods(ids).catch(() => undefined)
        throw err
      }
      await updateOrderTaxLinesWorkflow(container).run({ input: { order_id: orderId, shipping_method_ids: ids } })
    }
    if (itemUpdates.length) {
      await orderEditUpdateItemQuantityWorkflow(container).run({
        input: {
          order_id: orderId,
          items: itemUpdates.map((c) => ({
            id: c.item_id,
            quantity: c.quantity,
            unit_price: c.unit_price,
            internal_note: c.quantity ? "Changed on the quote" : c.reason ?? "Deleted from the quote",
          })),
        },
      })
    }
    // Medusa's own recipe (removeDraftOrderShippingMethodWorkflow): confirming
    // the edit leaves the method off the new order version and its total.
    if (shippingRemovals.length) {
      await createOrderChangeActionsWorkflow(container).run({
        input: shippingRemovals.map((c) => ({
          action: ChangeActionType.SHIPPING_REMOVE,
          reference: "order_shipping_method",
          reference_id: c.item_id,
          order_change_id: (change as any).id,
          order_id: orderId,
          internal_note: c.reason ?? "Deleted from the quote",
        })),
      })
    }
    await requestOrderEditRequestWorkflow(container).run({ input: { order_id: orderId, requested_by: actorId } })
    await confirmOrderEditRequestWorkflow(container).run({ input: { order_id: orderId, confirmed_by: actorId } })
  } catch (err) {
    try {
      await cancelBeginOrderEditWorkflow(container).run({ input: { order_id: orderId } })
    } catch {
      /* already confirmed or nothing to cancel */
    }
    throw err
  }
}

/**
 * New title / description from the quote onto the order line. The description
 * sits in line metadata, which Medusa keeps on the line AND its order_item
 * snapshot (the one admin pages read), so both are written. Metadata merges:
 * "" removes the description.
 */
async function reword(container: MedusaContainer, orderId: string, changes: OrderLineChange[]) {
  const orders = container.resolve(Modules.ORDER) as any
  for (const c of changes) {
    if (c.to_title) await orders.updateOrderLineItems(c.item_id, { title: c.to_title })
    if (c.to_description != null) {
      const metadata = { description: c.to_description }
      await orders.updateOrderLineItems(c.item_id, { metadata })
      await orders.updateOrderItem({ item_id: c.item_id, order_id: orderId }, { metadata })
    }
  }
}

/**
 * A change made on the order itself (screen reprice) copied onto its quote
 * line, so the orange bar doesn't offer to put the old figure back, and Update
 * order for something else doesn't quietly undo it. Only quote lines with
 * exactly one order line (a line Enter sizes split keeps its own prices).
 */
export async function mirrorOrderLinesToQuote(
  container: MedusaContainer,
  orderId: string,
  changes: Array<{ item_id: string; quantity?: number; unit_price?: number }>
): Promise<number> {
  const order = await (container.resolve(Modules.ORDER) as any).retrieveOrder(orderId, { relations: ["items"] })
  const quoteId = order?.metadata?.quote_id
  if (typeof quoteId !== "string" || !quoteId) return 0
  const linkOf = (id: string) => order.items?.find((i: any) => i.id === id)?.metadata?.quote_line_id as string | undefined
  const linkedCount = (qid: string) => (order.items ?? []).filter((i: any) => i.metadata?.quote_line_id === qid).length
  const byLine = new Map(
    changes.map((c) => [linkOf(c.item_id), c] as const).filter(([qid]) => qid && linkedCount(qid) === 1) as Array<[string, (typeof changes)[number]]>
  )
  if (!byLine.size) return 0
  const quotes = container.resolve<QuoteModuleService>(QUOTE_MODULE)
  const quote: any = await quotes.retrieveQuote(quoteId)
  let n = 0
  const items = (quote.line_items?.items ?? []).map((li: Record<string, any>) => {
    const c = byLine.get(String(li.id))
    if (!c) return li
    n++
    const quantity = c.quantity ?? li.quantity
    const unit_price = c.unit_price ?? li.unit_price
    return { ...li, quantity, unit_price, total: quantity != null && unit_price != null ? Math.round(quantity * unit_price * 100) / 100 : li.total }
  })
  if (n) await (quotes as any).updateQuotes([{ id: quoteId, line_items: { ...quote.line_items, items } }])
  return n
}
