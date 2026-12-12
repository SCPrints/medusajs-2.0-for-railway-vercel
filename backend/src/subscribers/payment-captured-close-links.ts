import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { SubscriberArgs, SubscriberConfig } from "@medusajs/medusa"

import { closeLinksForPaidPayment } from "../services/stripe-payment-link/close-paid-links"

/** A fully paid order's leftover Stripe pay links are switched off (no paying twice). */
export default async function paymentCapturedCloseLinks({ event: { data }, container }: SubscriberArgs<{ id: string }>) {
  if (!data?.id) return
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const closed = await closeLinksForPaidPayment(container, data.id)
    if (closed) logger.info(`payment-captured-close-links: switched off ${closed} pay link(s) after payment ${data.id}`)
  } catch (err: any) {
    logger.warn(`payment-captured-close-links: payment ${data.id}: ${err?.message ?? err}`)
  }
}

export const config: SubscriberConfig = { event: "payment.captured" }
