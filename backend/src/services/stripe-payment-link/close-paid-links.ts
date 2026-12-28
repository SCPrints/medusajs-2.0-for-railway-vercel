import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { STRIPE_PAYMENT_LINK_MODULE } from "../../modules/stripe-payment-link"
import { owingCents } from "../../lib/payment-link-amount"
import { createPaymentLink, deactivatePaymentLink } from "./create-link"

const num = (v: unknown): number => {
  const n = typeof v === "object" && v && "value" in (v as any) ? Number((v as any).value) : Number(v)
  return Number.isFinite(n) ? n : 0
}

/** Pure: the order's total is covered by what was paid, net of refunds. */
export function isOrderFullyPaid(summary: Record<string, unknown> | null | undefined): boolean {
  const s = summary ?? {}
  const total = num(s.raw_current_order_total ?? s.current_order_total)
  const paid = num(s.raw_paid_total ?? s.paid_total) - num(s.raw_refunded_total ?? s.refunded_total)
  return total > 0 && paid >= total - 0.01
}

/** Pure: open links to switch off, leaving the link that made this payment to its own webhook. */
export function linksToClose(
  links: { id: string; stripe_link_id: string; status: string }[],
  payingStripeLinkId: string | null
): string[] {
  return links.filter((l) => l.status === "open" && l.stripe_link_id !== payingStripeLinkId).map((l) => l.id)
}

/**
 * Once an order is fully paid (bank transfer marked paid, card checkout, another
 * link), switch off its other open Stripe links. They used to stay live, and the
 * invoice email kept their "Pay by card" button: 8 paid orders could be paid
 * twice (12 Dec 2026).
 */
export async function closeLinksForPaidPayment(container: MedusaContainer, paymentId: string): Promise<number> {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any
  const row = await knex
    .raw(
      `select opc.order_id, pc.metadata from payment p
         join payment_collection pc on pc.id = p.payment_collection_id
         join order_payment_collection opc on opc.payment_collection_id = pc.id and opc.deleted_at is null
       where p.id = ? limit 1`,
      [paymentId]
    )
    .then((r: any) => r.rows?.[0])
  if (!row?.order_id) return 0

  const order = await (container.resolve(Modules.ORDER) as any).retrieveOrder(row.order_id, { relations: ["summary"] })
  if (!isOrderFullyPaid(order?.summary)) return 0

  const service = container.resolve(STRIPE_PAYMENT_LINK_MODULE) as any
  const links = await service.listStripePaymentLinks({ order_id: row.order_id, status: "open" })
  const ids = linksToClose(links ?? [], row.metadata?.stripe_payment_link_id ?? null)
  for (const id of ids) await deactivatePaymentLink(container, id)
  return ids.length
}

/**
 * A cancelled order must not stay payable: switch off its open links, and the
 * open link of the quote it came from. One failure doesn't stop the rest.
 */
export async function closeLinksForCancelledOrder(container: MedusaContainer, orderId: string): Promise<number> {
  const order = await (container.resolve(Modules.ORDER) as any).retrieveOrder(orderId)
  const service = container.resolve(STRIPE_PAYMENT_LINK_MODULE) as any
  const quoteId = order?.metadata?.quote_id
  const links = [
    ...((await service.listStripePaymentLinks({ order_id: orderId, status: "open" })) ?? []),
    ...((quoteId ? await service.listStripePaymentLinks({ quote_id: quoteId, status: "open" }) : []) ?? []),
  ]
  let closed = 0
  for (const id of new Set<string>(links.map((l: any) => l.id))) {
    try {
      await deactivatePaymentLink(container, id)
      closed++
    } catch (error: any) {
      const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as any
      logger.error(`pay link ${id} is still live on cancelled order ${orderId}: ${error?.message ?? error}`)
    }
  }
  return closed
}

/** Pure: open full/balance links that no longer charge what's owed. Deposit and manual links are amounts staff chose: kept. */
export function staleAmountLinks(
  links: { id: string; status: string; scenario: string; amount: unknown }[],
  owing: number
): string[] {
  return links
    .filter((l) => l.status === "open" && (l.scenario === "full" || l.scenario === "balance") && Math.round(num(l.amount) * 100) !== owing)
    .map((l) => l.id)
}

/**
 * After an order's total changes (Update order, Enter sizes, a fee, a screen
 * reprice, Medusa's own order edit), its open full/balance link still charges
 * the old amount, and Email invoice sends the newest open link (order #184: a
 * $96.59 link after the $15 postage came off). Switch those off and open one
 * for what is owed now. An order with no such link gets none. Locked per
 * order: the order-edit subscriber and Email invoice can both call it at once,
 * and two runs must not each open a new link.
 */
export async function replaceStaleAmountLinks(container: MedusaContainer, orderId: string): Promise<number> {
  const locking = container.resolve(Modules.LOCKING) as any
  return locking.execute(`pay-link:${orderId}`, () => replaceStaleAmountLinks_(container, orderId), { timeout: 30 })
}

async function replaceStaleAmountLinks_(container: MedusaContainer, orderId: string): Promise<number> {
  const service = container.resolve(STRIPE_PAYMENT_LINK_MODULE) as any
  const links = (await service.listStripePaymentLinks({ order_id: orderId, status: "open" })) ?? []
  if (!links.length) return 0
  const order = await (container.resolve(Modules.ORDER) as any).retrieveOrder(orderId, { relations: ["summary"] })
  const { amountCents, paidSome } = owingCents(order?.summary)
  const stale = staleAmountLinks(links, amountCents)
  for (const id of stale) await deactivatePaymentLink(container, id)
  if (stale.length && amountCents >= 50) {
    await createPaymentLink(container, {
      amountCents,
      currency: String(order.currency_code ?? "aud").toLowerCase(),
      scenario: paidSome ? "balance" : "full",
      label: `${paidSome ? "Balance — " : ""}Order #${order.display_id ?? ""}`.trim(),
      orderId,
      quoteId: links.find((l: any) => l.id === stale[0])?.quote_id ?? null,
    })
  }
  return stale.length
}
