import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { SubscriberArgs, SubscriberConfig } from "@medusajs/medusa"

import { replaceStaleAmountLinks } from "../services/stripe-payment-link/close-paid-links"

/** Any confirmed order edit can change the total: the open pay link follows it (order #184). */
export default async function orderEditRenewPayLink({ event: { data }, container }: SubscriberArgs<{ order_id: string }>) {
  if (!data?.order_id) return
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const n = await replaceStaleAmountLinks(container, data.order_id)
    if (n) logger.info(`order-edit-renew-pay-link: renewed ${n} pay link(s) on ${data.order_id}`)
  } catch (err: any) {
    // Email invoice tries again before it sends, and won't send a stale link.
    logger.warn(`order-edit-renew-pay-link: ${data.order_id}: ${err?.message ?? err}`)
  }
}

export const config: SubscriberConfig = { event: "order-edit.confirmed" }
