import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import {
  INotificationModuleService,
  IOrderModuleService,
} from "@medusajs/framework/types"
import { SubscriberArgs, SubscriberConfig } from "@medusajs/medusa"
import {
  ADMIN_PUBLIC_URL,
  BACKEND_URL,
  CONTACT_NOTIFICATION_EMAIL,
  FULFILLMENT_NOTIFICATION_EMAIL,
  ORDER_NOTIFICATION_EMAIL,
  SUPPORT_REPLY_TO_EMAIL,
} from "../lib/constants"
import { parseNotificationEmailList } from "../lib/notification-recipients"
import { cleanRushRequest } from "../api/middlewares/clean-cart-rush-request"
import { closeCartQuoteOnOrder, findOpenQuotes, openQuoteSubjectTag } from "../lib/open-quotes"
import { orderInboxAddress } from "../lib/order-inbox-alias"
import { orderSource, orderSourceSubjectTag, resolveOrderSource } from "../lib/order-source"
import { resolveOrderPoNumber } from "../lib/po-number"
import { getPostHog } from "../lib/posthog"
import { ORGANISATION_MODULE } from "../modules/organisation"
import type OrganisationModuleService from "../modules/organisation/service"
import { EmailTemplates } from "../modules/email-notifications/templates"
import {
  generateReceiptPdf,
  loadReceiptOrder,
} from "../services/order-receipt-pdf/service"
import { openPaymentLinkUrl } from "../services/stripe-payment-link/open-link"

export default async function orderPlacedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const notificationModuleService: INotificationModuleService = container.resolve(
    Modules.NOTIFICATION
  )
  const orderModuleService: IOrderModuleService = container.resolve(Modules.ORDER)

  const order = await orderModuleService.retrieveOrder(data.id, {
    relations: [
      "items",
      "summary",
      "shipping_address",
      "billing_address",
      "shipping_methods",
    ],
  })

  const shippingAddress = order.shipping_address
  if (!shippingAddress) {
    logger.warn(
      `order.placed: order ${data.id} has no shipping_address; skipping order emails.`
    )
    return
  }

  // Identify the customer and track the order placement
  const distinctId = (order as any).customer_id ?? order.email ?? data.id
  const posthog = getPostHog()
  if (posthog && order.email) {
    posthog.identify({
      distinctId,
      properties: {
        email: order.email,
        $set: { email: order.email },
        $set_once: { first_order_id: data.id },
      },
    })
  }
  posthog?.capture({
    distinctId,
    event: "order placed",
    properties: {
      order_id: data.id,
      display_id: (order as any).display_id ?? null,
      item_count: (order.items ?? []).length,
      currency_code: order.currency_code ?? null,
      total: (order as any).summary?.current_order_total ?? null,
      email: order.email ?? null,
      country_code: shippingAddress.country_code ?? null,
      fulfillment_order: ((order as any).metadata?.fulfillment_order ?? false) === true,
    },
  })

  const displayId = (order as { display_id?: string | number }).display_id ?? data.id
  // Per-order inbox alias when ORDER_INBOX_DOMAIN is set, so a reply lands on
  // the order's activity instead of a shared mailbox.
  const replyToSupport = orderInboxAddress(order.id) ?? SUPPORT_REPLY_TO_EMAIL

  const meta = ((order as any).metadata ?? {}) as Record<string, unknown>
  const isFulfillmentOrder = meta.fulfillment_order === true
  // May not be stamped yet (sibling order.placed subscriber) — reads the cart.
  const poNumber = await resolveOrderPoNumber(container, data.id, meta)

  // ────────────────────────────────────────────────────────────────────
  // FULFILLMENT ORDER BRANCH (Phase 2 customer portal restocks)
  // ────────────────────────────────────────────────────────────────────
  if (isFulfillmentOrder) {
    const orgId = meta.organisation_id as string | undefined
    const destinationId = meta.organisation_destination_id as string | undefined
    const placedById = meta.placed_by_customer_id as string | undefined
    const externalRef = (meta.external_ref ?? null) as string | null
    const requestedShipBy = (meta.requested_ship_by ?? null) as string | null

    // Hydrate org + destination + placed-by customer (best-effort, all
    // failures fall through to a degraded email — the customer still
    // gets something useful even if a side lookup fails).
    let organisationName = "Your organisation"
    let destinationName: string | null = null
    let destinationDeliveryNotes: string | null = null
    let placedByName: string | null = null
    try {
      const orgService =
        container.resolve<OrganisationModuleService>(ORGANISATION_MODULE)
      if (orgId) {
        const org = (await orgService.retrieveOrganisation(orgId)) as any
        organisationName = org?.name ?? organisationName
      }
      if (destinationId) {
        const dest = (await orgService.retrieveOrganisationDestination(
          destinationId
        )) as any
        if (dest) {
          destinationName = dest.name ?? null
          destinationDeliveryNotes = dest.delivery_notes ?? null
        }
      }
    } catch (err) {
      logger.warn(
        `order.placed (fulfillment): could not hydrate org/destination on ${data.id}: ${(err as Error).message}`
      )
    }

    if (placedById) {
      try {
        const customerService = container.resolve(Modules.CUSTOMER)
        const placedBy = await customerService.retrieveCustomer(placedById)
        const parts = [
          (placedBy as any)?.first_name,
          (placedBy as any)?.last_name,
        ]
          .filter(Boolean)
          .join(" ")
        placedByName = parts.trim() || (placedBy as any)?.email || null
      } catch {
        /* placed_by may have been removed — leave null */
      }
    }

    // Customer-facing confirmation
    if (order.email) {
      try {
        await notificationModuleService.createNotifications({
          to: order.email,
          channel: "email",
          template: EmailTemplates.FULFILLMENT_ORDER_PLACED,
          // If the event is delivered twice the customer still gets one email.
          idempotency_key: `restock-placed:${order.id}`,
          data: {
            emailOptions: {
              replyTo: replyToSupport,
              subject: `Restock confirmed — order #${displayId}`,
            },
            order,
            shippingAddress,
            audience: "customer",
            organisationName,
            destinationName,
            destinationDeliveryNotes,
            externalRef,
            requestedShipBy,
            placedByName,
            preview: `Restock #${displayId} is in — we'll keep you posted on production.`,
          },
        })
      } catch (error) {
        logger.error(
          `order.placed (fulfillment): customer confirmation failed for ${data.id}: ${
            (error as Error).message
          }`
        )
      }
    } else {
      logger.warn(
        `order.placed (fulfillment): order ${data.id} has no customer email; skipping customer confirmation.`
      )
    }

    // Internal alert — uses FULFILLMENT_NOTIFICATION_EMAIL with fallback to ORDER_NOTIFICATION_EMAIL
    const fulfillmentSource = orderSource(meta, null)
    const internalInboxes = parseNotificationEmailList(
      FULFILLMENT_NOTIFICATION_EMAIL ||
        ORDER_NOTIFICATION_EMAIL ||
        CONTACT_NOTIFICATION_EMAIL
    )
    for (const inbox of internalInboxes) {
      try {
        await notificationModuleService.createNotifications({
          to: inbox,
          channel: "email",
          template: EmailTemplates.FULFILLMENT_ORDER_PLACED,
          data: {
            emailOptions: {
              replyTo: order.email ?? replyToSupport,
              // No [Staff]/[Online] tag: replies go to the customer (the banner says it).
              subject: `New fulfillment order from ${organisationName} — #${displayId}`,
            },
            order,
            shippingAddress,
            audience: "merchant",
            organisationName,
            destinationName,
            destinationDeliveryNotes,
            externalRef,
            requestedShipBy,
            placedByName,
            orderSource: fulfillmentSource,
            preview: `New fulfillment order from ${organisationName} — #${displayId}`,
          },
        })
      } catch (error) {
        logger.error(
          `order.placed (fulfillment): internal notification to ${inbox} failed: ${(error as Error).message}`
        )
      }
    }

    return
  }

  // ────────────────────────────────────────────────────────────────────
  // STANDARD ORDER BRANCH (existing storefront orders)
  // ────────────────────────────────────────────────────────────────────
  const merchantInboxes = parseNotificationEmailList(
    ORDER_NOTIFICATION_EMAIL || CONTACT_NOTIFICATION_EMAIL
  )

  // Generate the tax-invoice PDF once and reuse it for both the order
  // confirmation attachment (A) and the dedicated tax-invoice email (B).
  // A PDF failure must never block the confirmation — it degrades to a
  // no-attachment confirmation and skips the dedicated invoice email.
  let invoiceAttachments:
    | Array<{
        filename: string
        content: string
        content_type: string
        disposition: "attachment"
      }>
    | undefined
  if (order.email) {
    try {
      // Reload with computed order-level totals — the event's order (from
      // retrieveOrder) has $0 subtotal/tax/total, which would render a $0
      // invoice. loadReceiptOrder pulls the graph-computed totals.
      const receiptOrder = await loadReceiptOrder(container, data.id, { readThroughTaxExempt: true })
      if (receiptOrder) {
        const pdf = await generateReceiptPdf(receiptOrder)
        invoiceAttachments = [
          {
            filename: `tax-invoice-${displayId}.pdf`,
            content: pdf.toString("base64"),
            content_type: "application/pdf",
            disposition: "attachment",
          },
        ]
      }
    } catch (error) {
      logger.error(
        `order.placed: tax-invoice PDF generation failed for order ${data.id}: ${
          (error as Error).message
        }`
      )
    }
  }

  if (order.email) {
    try {
      await notificationModuleService.createNotifications({
        to: order.email,
        channel: "email",
        template: EmailTemplates.ORDER_PLACED,
        // If the event is delivered twice (a later step failed and the bus
        // retried) the customer still gets one confirmation.
        idempotency_key: `order-placed:${order.id}`,
        ...(invoiceAttachments ? { attachments: invoiceAttachments } : {}),
        data: {
          emailOptions: {
            replyTo: replyToSupport,
            subject: "Your order has been placed",
          },
          order,
          shippingAddress,
          audience: "customer",
          poNumber,
          preview: "Thank you for your order!",
        },
      })
    } catch (error) {
      logger.error(
        `order.placed: customer confirmation failed for order ${data.id}: ${
          (error as Error).message
        }`
      )
    }

    // Dedicated tax-invoice email (B). Only sent when the PDF actually
    // generated — the cover copy says "attached", so no attachment = no email.
    if (invoiceAttachments) {
      const currency = String(order.currency_code ?? "AUD").toUpperCase()
      const totalValue =
        (order as any).summary?.raw_current_order_total?.value ??
        (order as any).total ??
        0
      const orderTotalFormatted = new Intl.NumberFormat("en-AU", {
        style: "currency",
        currency,
      }).format(Number(totalValue))
      const orderDateFormatted = new Date(order.created_at).toLocaleDateString(
        "en-AU",
        { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" }
      )
      // An organisation's accounts-payable inbox gets the invoice too.
      let apEmail: string | null = null
      if (typeof meta.organisation_id === "string" && meta.organisation_id) {
        try {
          const org = (await container
            .resolve<OrganisationModuleService>(ORGANISATION_MODULE)
            .retrieveOrganisation(meta.organisation_id)) as any
          const ap = typeof org?.ap_email === "string" ? org.ap_email.trim() : ""
          if (ap && ap.toLowerCase() !== order.email.toLowerCase()) apEmail = ap
        } catch {
          /* no AP copy; the customer's own invoice still goes */
        }
      }
      // Customer + their accounts inbox both pay, so both get the card button.
      const payLinkUrl = await openPaymentLinkUrl(container, order.id)
      for (const to of [order.email, ...(apEmail ? [apEmail] : [])]) {
        try {
          await notificationModuleService.createNotifications({
            to,
            channel: "email",
            template: EmailTemplates.TAX_INVOICE,
            attachments: invoiceAttachments,
            data: {
              emailOptions: {
                replyTo: replyToSupport,
                subject: `Tax invoice for order #${displayId}`,
              },
              customerFirstName: to === order.email ? (shippingAddress.first_name ?? null) : null,
              orderDisplayId: displayId,
              orderDateFormatted,
              orderTotalFormatted,
              payLinkUrl,
              preview: `Your tax invoice for order #${displayId} (PDF attached).`,
            },
          })
        } catch (error) {
          logger.error(
            `order.placed: tax-invoice email to ${to} failed for order ${data.id}: ${
              (error as Error).message
            }`
          )
        }
      }
    }
  } else {
    logger.warn(
      `order.placed: order ${data.id} has no customer email; skipping customer confirmation.`
    )
  }

  // A quote request and an order from the same customer arrive as two
  // unrelated emails — surface the open quotes on the staff copy so nobody
  // assumes the order replaced the quote. Never blocks the email.
  const openQuotes = order.email
    ? await findOpenQuotes(container, {
        email: order.email,
        // The quote this order was accepted from, and the cart's own quote PDF (same items).
        excludeQuoteIds: [meta.quote_id, meta.requested_quote_id].filter((v): v is string => typeof v === "string"),
        orderId: data.id,
      }).catch((error) => {
        logger.warn(
          `order.placed: open-quote lookup failed for order ${data.id}: ${(error as Error).message}`
        )
        return []
      })
    : []
  if (typeof meta.requested_quote_id === "string") {
    await closeCartQuoteOnOrder(container, { quoteId: meta.requested_quote_id, orderId: data.id, label: `#${displayId}` }).catch((error) =>
      logger.warn(`order.placed: closing cart quote ${meta.requested_quote_id} failed for order ${data.id}: ${(error as Error).message}`)
    )
  }
  const quoteTag = openQuoteSubjectTag(openQuotes)
  const source = await resolveOrderSource(container, data.id, meta)
  const sourceTag = orderSourceSubjectTag(source)
  const adminQuotesUrl = `${(ADMIN_PUBLIC_URL || BACKEND_URL).replace(/\/$/, "")}/app/jobs`

  for (const inbox of merchantInboxes) {
    try {
      await notificationModuleService.createNotifications({
        to: inbox,
        channel: "email",
        template: EmailTemplates.ORDER_PLACED,
        data: {
          emailOptions: {
            replyTo: order.email ?? replyToSupport,
            // Tags stay out of the subject: replyTo is the customer, so a staff
            // reply would send them. The body shows both; the preview line keeps them for the inbox.
            subject: `New order #${displayId}`,
          },
          order,
          shippingAddress,
          audience: "merchant",
          poNumber,
          openQuotes,
          adminQuotesUrl,
          rushRequest: cleanRushRequest(meta.rush_request),
          orderSource: source,
          preview: `${sourceTag}${quoteTag}New order #${displayId}${source ? ` · ${source.label}` : ""}`,
        },
      })
    } catch (error) {
      logger.error(
        `order.placed: merchant notification to ${inbox} failed: ${(error as Error).message}`
      )
    }
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
