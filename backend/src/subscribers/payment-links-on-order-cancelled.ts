import { SubscriberArgs, SubscriberConfig } from "@medusajs/medusa"

import { closeLinksForCancelledOrder } from "../services/stripe-payment-link/close-paid-links"

export default async function paymentLinksOnOrderCancelled({ event: { data }, container }: SubscriberArgs<{ id: string }>) {
  if (data?.id) await closeLinksForCancelledOrder(container, data.id)
}

export const config: SubscriberConfig = { event: "order.canceled" }
