import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  OrderStatus,
} from "@medusajs/framework/utils"
import {
  convertDraftOrderWorkflow,
  createOrderWorkflow,
} from "@medusajs/medusa/core-flows"

import { QUOTE_MODULE } from "../../modules/quote"
import type QuoteModuleService from "../../modules/quote/service"
import { buildStudioAddress, draftCustomer, relinkDraftCustomer } from "../pos-checkout/checkout"
import {
  normaliseDeliveryAddress,
  readStoredDeliveryAddress,
  type DeliveryAddress,
} from "../../lib/delivery-address"
import { writeAudit } from "../../lib/audit-log"
import { AUDIT_ACTION, AUDIT_ENTITY } from "../../lib/audit-entities"
import { captureEvent } from "../../lib/posthog"
import { findCustomerIdByEmail } from "../../lib/customer-fill"
import { onlyVariantFor, quoteLineNeedsSizes, sizesPendingFromQuoteLine } from "../../lib/sizes-pending"
import { freightAmount, isFreightLine } from "../../lib/quote-freight"

export type ConvertQuoteResult = {
  order_id: string
  display_id: number | string | null
  lines_added: number
  skipped_items: Array<Record<string, unknown>>
  idempotent?: boolean
}

/** What a quote line says about the job, kept on the order line whatever its shape. */
const quoteLineDetails = (li: Record<string, any>): Record<string, unknown> => ({
  // Links the order line back to its quote line (lib/quote-order-lines.ts).
  ...(li.id ? { quote_line_id: String(li.id) } : {}),
  ...(li.description ? { description: String(li.description) } : {}),
  ...(li.group_id ? { group_id: String(li.group_id) } : {}),
  ...(li.product_handle ? { product_handle: String(li.product_handle) } : {}),
  ...(li.print_size_id ? { print_size_id: String(li.print_size_id) } : {}),
  ...(li.customizerDesign && typeof li.customizerDesign === "object"
    ? { customizerDesign: li.customizerDesign }
    : {}),
})

/** Order line for a quote line with a real SKU. */
export const variantLinePayload = (li: Record<string, any>): Record<string, unknown> => {
  // Honour an explicit quoted price (incl. a deliberate 0); NULL/blank means
  // "not set" → omit so the line prices at catalog rate, never $0.
  const unitPrice = li.unit_price == null ? NaN : Number(li.unit_price)
  return {
    title: String(li.title ?? "Quoted item"),
    variant_id: String(li.variant_id),
    quantity: Number(li.quantity ?? 1),
    ...(Number.isFinite(unitPrice) && unitPrice >= 0 ? { unit_price: unitPrice } : {}),
    metadata: { quote_locked_price: true, ...quoteLineDetails(li) },
  }
}

/** Order line for a fee / custom quote line, or a garment still waiting on sizes. */
export const customLinePayload = (li: Record<string, any>, needsSizes: boolean): Record<string, unknown> => ({
  title: String(li.title),
  quantity: Number(li.quantity ?? 1),
  unit_price: Number(li.unit_price),
  // Quoted prices are GST-INCLUSIVE (HOLD). Variant lines inherit this from
  // the AUD price preference, but variant-less lines don't — without the
  // flag the tax engine adds 10% on top (order #78 showed $3,007.50 in
  // admin instead of $2,943 until the flags were repaired).
  is_tax_inclusive: true,
  ...(li.thumbnail ? { thumbnail: String(li.thumbnail) } : {}),
  metadata: {
    quote_locked_price: true,
    quote_custom_line: true,
    ...quoteLineDetails(li),
    ...(needsSizes ? { sizes_pending: sizesPendingFromQuoteLine(li) } : {}),
  },
})

/**
 * Postage quote lines as the order's shipping methods. Conversion and "Update
 * order" both use this, so pickup and delete find them by data.quote_line_id.
 */
export async function freightShippingMethods(container: MedusaContainer, lines: Array<Record<string, any>>) {
  if (!lines.length) return []
  // The website's Standard Shipping option (scp provider): the fulfilment
  // bridge takes its shipping option from the order's shipping method.
  let shippingOptionId: string | null = null
  try {
    const fulfillment = container.resolve(Modules.FULFILLMENT) as any
    const [opt] = await fulfillment.listShippingOptions({ provider_id: "scp_scp" }, { take: 1 })
    shippingOptionId = opt?.id ?? null
  } catch {
    /* the shipping method still records the charge */
  }
  return lines.map((li) => ({
    name: String(li.title).trim(),
    amount: freightAmount(li)!,
    // Quoted prices are GST-inclusive, same as the custom lines.
    is_tax_inclusive: true,
    ...(shippingOptionId ? { shipping_option_id: shippingOptionId } : {}),
    data: { source: "quote", quote_line_id: li.id ?? null },
  }))
}

/**
 * Quote → order conversion — no customer checkout involved. Runs when the
 * customer clicks Accept on the signed link, when staff set the status to
 * Accepted, and from the admin "Convert to order" button.
 *
 * Marries the two existing halves:
 *  - line mapping from the customer accept route (quoted unit_price honoured,
 *    customizerDesign carried, quote_locked_price stamped)
 *  - order creation from the POS checkout recipe:
 *    createOrderWorkflow(is_draft_order) → convertDraftOrderWorkflow
 *
 * The order lands UNPAID on purpose: the order-placed subscriber emails the
 * customer the tax invoice, which (Phase 1) shows the balance due, the due
 * date, and bank-transfer details. EFT lands → staff click "Record payment
 * received" on the order. That's the on-account billing loop.
 *
 * Due date: if the quote's customer carries `metadata.payment_terms_days`,
 * `metadata.balance_due_at` is stamped now + terms so the invoice prints
 * "Due by …" automatically.
 *
 * Idempotent — a quote with `metadata.order_id` already set returns that
 * order untouched.
 */
export const convertQuoteToOrder = async (
  container: MedusaContainer,
  args: {
    quoteId: string
    actorId: string | null
    /** "customer" = the customer clicked Accept on the signed link. */
    via?: "admin" | "customer"
    approverName?: string | null
    /** Status before the caller's transient "converting" claim, for the event log. */
    fromStatus?: string
    /**
     * Where the job ships. Given by the customer on the accept page or by
     * staff on Convert; stored on the quote so a retry reuses it. Precedence:
     * this → quote.metadata.delivery_address → customer's saved default →
     * studio geo (tax only). `pickup` = collected from the studio.
     */
    shippingAddress?: DeliveryAddress | null
    pickup?: boolean
  }
): Promise<ConvertQuoteResult> => {
  // One conversion per quote at a time. Staff "Convert", staff "Accepted" and
  // the customer's Accept all come through here; two at the same moment each
  // found no order yet and made one. The second now waits, then is handed the
  // first one's order by the check below.
  const locking = container.resolve(Modules.LOCKING) as any
  return locking.execute(`quote-convert:${args.quoteId}`, () => convertOnce(container, args), { timeout: 120 })
}

type ConvertArgs = Parameters<typeof convertQuoteToOrder>[1]

const convertOnce = async (container: MedusaContainer, args: ConvertArgs): Promise<ConvertQuoteResult> => {
  const via = args.via ?? "admin"
  const service = container.resolve<QuoteModuleService>(QUOTE_MODULE)
  const query = container.resolve(ContainerRegistrationKeys.QUERY) as any

  const quote: any = await service.retrieveQuote(args.quoteId)

  const meta = ((quote.metadata as Record<string, unknown>) ?? {})
  if (typeof meta.order_id === "string" && meta.order_id) {
    return {
      order_id: meta.order_id,
      display_id: (meta.order_display_id as number | string) ?? null,
      lines_added: 0,
      skipped_items: [],
      idempotent: true,
    }
  }
  if (quote.status === "lost" || quote.status === "expired") {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `Quote is ${quote.status} — reopen it before converting.`
    )
  }
  if (quote.source === "team_store") {
    // The buyers' orders already exist; the run quote is a Jobs-list record only.
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This is a team store's production run. Its orders already exist, so it can't be converted."
    )
  }

  // ── Region + sales channel (same resolution as the accept route) ────────
  const { data: regions } = await query.graph({
    entity: "region",
    fields: ["id", "currency_code"],
    pagination: { take: 50, skip: 0 },
  })
  const region = (regions as any[])?.find(
    (r) =>
      String(r.currency_code).toLowerCase() ===
      String(quote.currency_code ?? "aud").toLowerCase()
  )
  if (!region?.id) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `No region matches the quote currency "${quote.currency_code}".`
    )
  }
  let salesChannelId: string | undefined
  try {
    const { data: channels } = await query.graph({
      entity: "sales_channel",
      fields: ["id", "is_disabled"],
      pagination: { take: 20, skip: 0 },
    })
    salesChannelId =
      ((channels as any[])?.find((c) => c.is_disabled !== true) ??
        (channels as any[])?.[0])?.id ?? undefined
  } catch {
    /* optional */
  }

  // ── Line mapping (accept-route logic) ────────────────────────────────────
  const lineItems: Array<Record<string, any>> =
    (quote.line_items as { items?: Array<Record<string, any>> })?.items ?? []

  // A garment with no size chosen must not pick one: a default variant is a
  // real SKU that Dropship would happily send. It converts as a custom line
  // marked sizes_pending, until staff enter the sizes. The exception is a
  // product with a single size in the line's colour (bags, caps): that one
  // variant IS the answer, so the line converts as a normal SKU.
  const sizeless = lineItems.filter((li) => Number(li?.quantity ?? 0) > 0 && quoteLineNeedsSizes(li))
  const oneSize = new Set<Record<string, any>>()
  if (sizeless.length) {
    try {
      const ids = [...new Set(sizeless.map((li) => li.product_id).filter((v): v is string => typeof v === "string"))]
      const handles = [...new Set(sizeless.filter((li) => !li.product_id && li.product_handle).map((li) => String(li.product_handle)))]
      const fields = ["id", "handle", "variants.id", "variants.title", "variants.variant_rank"]
      const found: any[] = []
      if (ids.length) found.push(...(((await query.graph({ entity: "product", fields, filters: { id: ids } })) as any).data ?? []))
      if (handles.length) found.push(...(((await query.graph({ entity: "product", fields, filters: { handle: handles } })) as any).data ?? []))
      for (const li of sizeless) {
        const product = found.find((p) => p?.id === li.product_id || (!li.product_id && p?.handle === li.product_handle))
        const variants = [...(product?.variants ?? [])].sort((a: any, b: any) => (a?.variant_rank ?? 0) - (b?.variant_rank ?? 0))
        const only = onlyVariantFor(variants, sizesPendingFromQuoteLine(li).colour)
        if (only) {
          li.variant_id = only
          oneSize.add(li)
        }
      }
    } catch {
      /* lookup failed: the lines stay sizes pending, which never orders a wrong size */
    }
  }
  const needsSizes = (li: Record<string, any>) => quoteLineNeedsSizes(li) && !oneSize.has(li)

  // Postage lines ("Postage", "Freight to customer") become the order's
  // shipping, not items: shipping total and reports match website orders.
  const freightLines = lineItems.filter(
    (li) => Number(li?.quantity ?? 0) > 0 && isFreightLine(li) && freightAmount(li) != null
  )
  const goods = lineItems.filter((li) => !freightLines.includes(li))

  const addable = goods.filter(
    (li) =>
      typeof li?.variant_id === "string" &&
      Number(li?.quantity ?? 0) > 0 &&
      !needsSizes(li)
  )
  // Custom fee lines (screen setup, artwork redraw, colour change…) have no
  // variant but a title + priced quantity. A draft order accepts variant-less
  // lines (the POS manual-discount line is exactly this shape), so carry them
  // onto the order instead of silently dropping billable amounts. The
  // customer's accept link converts through here too, so it keeps them.
  const customAddable = goods.filter(
    (li) =>
      !addable.includes(li) &&
      typeof li?.title === "string" &&
      li.title.trim() &&
      Number(li?.quantity ?? 0) > 0 &&
      li?.unit_price != null &&
      Number.isFinite(Number(li.unit_price))
  )
  const skipped = goods.filter(
    (li) => !addable.includes(li) && !customAddable.includes(li)
  )
  if (addable.length === 0 && customAddable.length === 0) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Quote has no convertible line items — every line needs a product/variant or a title + price."
    )
  }

  const itemPayloads: Array<Record<string, unknown>> = addable.map(variantLinePayload)
  itemPayloads.push(...customAddable.map((li) => customLinePayload(li, needsSizes(li))))

  // ── Payer: addresses + payment terms ─────────────────────────────────────
  // Geo fields default to the studio address so the tax engine computes AU
  // GST (POS pattern); the customer's own default address wins when present.
  // Geo ONLY: the studio's contact identity (owner name, company, phone) must
  // never land on a customer's order — #114 (21 Oct) went out as "Customer:
  // Sean Mudie". The identity comes from the quote below.
  const {
    first_name: _sf,
    last_name: _sl,
    company: _sc,
    phone: _sp,
    ...studioGeo
  } = buildStudioAddress()
  let billing: Record<string, unknown> = studioGeo
  let shipping: Record<string, unknown> = billing
  let termsDays: number | null = null
  // Pick up chosen earlier (New job drawer / job Delivery section) stands
  // unless this conversion passes an address of its own.
  const pickup = !!args.pickup || (!args.shippingAddress && meta.delivery_method === "pickup")
  const givenAddress = pickup
    ? null
    : args.shippingAddress
      ? normaliseDeliveryAddress(args.shippingAddress)
      : readStoredDeliveryAddress(meta.delivery_address)
  const deliveryMethod: "pickup" | "delivery" | null = pickup
    ? "pickup"
    : givenAddress
      ? "delivery"
      : null
  // Most jobs start from a form or the New job drawer with only an email —
  // find the customer so their saved address and payment terms still apply.
  // quote-on-order-placed links the job to the order's customer afterwards.
  const customerId: string | null =
    quote.customer_id ?? (await findCustomerIdByEmail(container, quote.email))
  let customerEmail: string | null = null
  if (customerId) {
    try {
      const { data: customers } = await query.graph({
        entity: "customer",
        filters: { id: customerId },
        fields: [
          "id",
          "email",
          "metadata",
          "addresses.first_name",
          "addresses.last_name",
          "addresses.company",
          "addresses.address_1",
          "addresses.address_2",
          "addresses.city",
          "addresses.province",
          "addresses.postal_code",
          "addresses.country_code",
          "addresses.phone",
          "addresses.is_default_billing",
          "addresses.is_default_shipping",
        ],
      })
      const customer = (customers as any[])?.[0]
      customerEmail = customer?.email ?? null
      const addresses = (customer?.addresses ?? []) as any[]
      const pick = (flag: string) =>
        addresses.find((a) => a?.[flag]) ?? addresses[0] ?? null
      const toAddr = (a: any) =>
        a
          ? {
              first_name: a.first_name ?? undefined,
              last_name: a.last_name ?? undefined,
              company: a.company ?? undefined,
              address_1: a.address_1 ?? "",
              address_2: a.address_2 ?? undefined,
              city: a.city ?? "",
              province: a.province ?? "",
              postal_code: a.postal_code ?? "",
              country_code: String(a.country_code ?? "au").toLowerCase(),
              phone: a.phone ?? undefined,
            }
          : null
      billing = toAddr(pick("is_default_billing")) ?? billing
      shipping = toAddr(pick("is_default_shipping")) ?? billing
      const t = (customer?.metadata as Record<string, unknown>)
        ?.payment_terms_days
      const n = typeof t === "string" ? Number.parseInt(t, 10) : Number(t)
      if (Number.isFinite(n) && n > 0) termsDays = n
    } catch {
      /* studio fallback stands */
    }
  }
  // Identity: the quote's contact, else whoever accepted it on the signed link
  // (guest quotes from the job pricer carry no contact_name). Always overlays
  // billing so the invoice "Bill to" is right; overlays shipping only when the
  // address has no name of its own (studio geo, or a nameless saved address).
  const contactName = String(
    quote.contact_name || args.approverName || meta.accepted_by_name || ""
  ).trim()
  const [first, ...rest] = contactName.split(/\s+/).filter(Boolean)
  const identity: Record<string, unknown> = {
    ...(first ? { first_name: first, last_name: rest.join(" ") || "" } : {}),
    ...(quote.company ? { company: quote.company } : {}),
    ...(quote.contact_phone ? { phone: quote.contact_phone } : {}),
  }
  if (givenAddress) {
    // The address given for THIS job beats the saved default; the bill-to
    // follows it unless the customer has a saved billing address.
    shipping = { ...givenAddress }
    if (billing === studioGeo) billing = { ...givenAddress }
  }
  if (!shipping.first_name) shipping = { ...shipping, ...identity }
  billing = { ...billing, ...identity }

  const pricerRush = (meta.job_pricer as any)?.state?.rush
  const rushTier = pricerRush === "priority" || pricerRush === "express" ? pricerRush : null

  const balanceDueAt = termsDays
    ? new Date(Date.now() + termsDays * 86_400_000).toISOString()
    : null

  // Picking up owes no postage (order #184: the accept page offered pickup and
  // the quote's $15 postage was charged anyway). The line stays on the quote;
  // switching the job to delivery offers it again under "Not on order yet".
  const shippingMethods = await freightShippingMethods(container, pickup ? [] : freightLines)

  // ── Create draft → convert (POS recipe) ──────────────────────────────────
  // A job with no email sits on the walk-in placeholder; draftCustomer swaps in
  // the linked customer's real email if they have one, else keeps the order on
  // the job's (email-less) customer.
  const who = draftCustomer(customerId, quote.email, customerEmail)
  const draftResult = await createOrderWorkflow(container).run({
    input: {
      region_id: region.id,
      sales_channel_id: salesChannelId,
      currency_code: String(quote.currency_code ?? "aud").toLowerCase(),
      customer_id: who.customer_id,
      email: who.email,
      billing_address: billing,
      shipping_address: shipping,
      status: OrderStatus.DRAFT,
      is_draft_order: true,
      no_notification: true,
      metadata: {
        source: "quote_convert",
        quote_id: quote.id,
        quote_public_id: quote.public_id,
        converted_by: args.actorId,
        // The staff new-order email reads this: Staff vs Online (lib/order-source.ts).
        converted_via: via,
        ...(balanceDueAt ? { balance_due_at: balanceDueAt } : {}),
        ...(deliveryMethod ? { delivery_method: deliveryMethod } : {}),
        // Rush sold in the Job pricer: shortens the due date, flags the job,
        // and feeds the on-time report's rush bucket (is_rush).
        ...(rushTier ? { rush_tier: rushTier, is_rush: true } : {}),
        ...(typeof meta.needed_by === "string" && meta.needed_by ? { needed_by: meta.needed_by } : {}),
      },
      items: itemPayloads,
      ...(shippingMethods.length ? { shipping_methods: shippingMethods } : {}),
    } as any,
  })
  const orderId = (draftResult as any)?.result?.id
  if (!orderId) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Draft order creation returned no id."
    )
  }
  await relinkDraftCustomer(container, orderId, who.relinkTo)
  await convertDraftOrderWorkflow(container).run({ input: { id: orderId } })

  const { data: orders } = await query.graph({
    entity: "order",
    filters: { id: orderId },
    fields: ["id", "display_id"],
  })
  const displayId = (orders as any[])?.[0]?.display_id ?? null

  // ── Stamp the quote (direct — no cart, so the Phase 11 correlation
  // subscriber won't fire for this path) ───────────────────────────────────
  await service.updateQuotes([
    {
      id: quote.id,
      // Placeholder swapped for the customer's real email: keep the job in step.
      ...(who.email && who.email !== quote.email ? { email: who.email } : {}),
      status: "accepted",
      accepted_at: quote.accepted_at ?? new Date(),
      metadata: {
        ...meta,
        order_id: orderId,
        order_display_id: displayId,
        converted_by: args.actorId,
        converted_via: via,
        ...(args.approverName ? { accepted_by_name: args.approverName } : {}),
        ...(givenAddress ? { delivery_address: givenAddress } : {}),
        ...(deliveryMethod ? { delivery_method: deliveryMethod } : {}),
      },
    },
  ])
  await service.createQuoteEvents([
    {
      quote_id: quote.id,
      type: "status_changed",
      actor: args.actorId ?? args.approverName ?? via,
      body: {
        from: args.fromStatus ?? quote.status,
        to: "accepted",
        order_id: orderId,
        via: via === "customer" ? "customer_accept" : "admin_convert",
      },
    },
  ])

  await writeAudit({
    container: container as any,
    entity: AUDIT_ENTITY.QUOTE,
    entity_id: quote.id,
    action: AUDIT_ACTION.CONVERTED,
    actor_id: args.actorId,
    details: { order_id: orderId, display_id: displayId, lines: itemPayloads.length },
  })
  try {
    captureEvent(args.actorId ?? "system", "quote_converted_to_order", {
      quote_id: quote.id,
      order_id: orderId,
      lines_added: itemPayloads.length,
      lines_skipped: skipped.length,
      has_terms: !!balanceDueAt,
    })
  } catch {
    /* best-effort */
  }

  return {
    order_id: orderId,
    display_id: displayId,
    lines_added: itemPayloads.length,
    skipped_items: skipped,
  }
}
