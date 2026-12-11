import type {
  INotificationModuleService,
  MedusaContainer,
} from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { ADMIN_PUBLIC_URL, BACKEND_URL, CONTACT_NOTIFICATION_EMAIL } from "./constants"
import { EmailTemplates } from "../modules/email-notifications/templates"
import {
  quoteCustomerActionSubject,
  type QuoteCustomerActionKind,
} from "../modules/email-notifications/templates/quote-customer-action"

/**
 * Email staff when a customer acts on a quote (approves / requests changes on
 * the design, or accepts the quote). Recipients: the quote's `assigned_to`
 * (a staff user id, so their email) plus `CONTACT_NOTIFICATION_EMAIL`.
 * Best-effort — a notification failure never blocks the customer's action.
 */
export async function notifyQuoteCustomerAction(
  container: MedusaContainer,
  input: {
    quote: {
      id: string
      public_id?: string | null
      email?: string | null
      company?: string | null
      assigned_to?: string | null
    }
    action: QuoteCustomerActionKind
    comment?: string | null
  }
): Promise<void> {
  try {
    const wanted = [input.quote.assigned_to, CONTACT_NOTIFICATION_EMAIL]
      .map((e) => (typeof e === "string" ? e.trim() : ""))
      .filter(Boolean)
    // assigned_to holds a staff user id (user_…); sending to the id itself failed every time.
    const userIds = wanted.filter((e) => e.startsWith("user_"))
    const userEmails = userIds.length
      ? (await container.resolve(Modules.USER).listUsers({ id: userIds }, { select: ["email"] })).map((u) => u.email)
      : []
    const recipients = Array.from(
      new Set([...wanted, ...userEmails].filter((e) => e.includes("@")).map((e) => e.toLowerCase()))
    )
    if (recipients.length === 0) return

    const notificationModuleService: INotificationModuleService =
      container.resolve(Modules.NOTIFICATION)
    const adminBase = (ADMIN_PUBLIC_URL || BACKEND_URL || "").replace(/\/$/, "")
    const quoteUrl = adminBase ? `${adminBase}/app/jobs/${input.quote.id}` : null

    const alert = {
      publicId: input.quote.public_id ?? input.quote.id,
      customerEmail: input.quote.email ?? null,
      company: input.quote.company ?? null,
      action: input.action,
      comment: input.comment ?? null,
      quoteUrl,
    }
    await Promise.all(
      recipients.map((to) =>
        notificationModuleService.createNotifications({
          to,
          channel: "email",
          template: EmailTemplates.QUOTE_CUSTOMER_ACTION,
          data: { emailOptions: { subject: quoteCustomerActionSubject(alert) }, alert },
        })
      )
    )
  } catch {
    // best-effort — never fail the customer's action over a staff notification
  }
}
