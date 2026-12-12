import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { STRIPE_PAYMENT_LINK_MODULE } from "../../modules/stripe-payment-link"
import { deactivatePaymentLink } from "./create-link"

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
