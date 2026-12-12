import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { STRIPE_PAYMENT_LINK_MODULE } from "../modules/stripe-payment-link"
import { isOrderFullyPaid } from "../services/stripe-payment-link/close-paid-links"
import { deactivatePaymentLink } from "../services/stripe-payment-link/create-link"

/**
 * One-off: switch off open Stripe pay links on orders that are already fully
 * paid (paid before payment-captured-close-links existed). Dry run by default.
 *
 *   cd /app/.medusa/server && npx medusa exec src/scripts/close-paid-order-links.js            # list
 *   cd /app/.medusa/server && CLOSE_LINKS_APPLY=1 npx medusa exec src/scripts/close-paid-order-links.js  # switch off
 */
export default async function closePaidOrderLinks({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const apply = process.argv.includes("--apply") || process.env.CLOSE_LINKS_APPLY === "1"
  const links = (await (container.resolve(STRIPE_PAYMENT_LINK_MODULE) as any).listStripePaymentLinks({ status: "open" })) ?? []
  const orders = container.resolve(Modules.ORDER) as any

  let closed = 0
  for (const link of links) {
    if (!link.order_id) continue
    const order = await orders.retrieveOrder(link.order_id, { relations: ["summary"] }).catch(() => null)
    if (!order || !isOrderFullyPaid(order.summary)) continue
    logger.info(`[close-paid-order-links] #${order.display_id} ${link.scenario} $${link.amount} link ${link.id}${apply ? ": switching off" : " (dry run)"}`)
    if (apply) {
      await deactivatePaymentLink(container, link.id)
      closed += 1
    }
  }
  logger.info(`[close-paid-order-links] ${apply ? `switched off ${closed}` : "dry run, nothing changed"} (${links.length} open links checked)`)
}
