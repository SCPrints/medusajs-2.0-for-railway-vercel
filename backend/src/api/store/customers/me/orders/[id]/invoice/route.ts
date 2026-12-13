import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import {
  CONTACT_NOTIFICATION_EMAIL,
  SCP_COMPANY_ABN,
  SUPPORT_REPLY_TO_EMAIL,
} from "../../../../../../../lib/constants"
import { loadReceiptOrder } from "../../../../../../../services/order-receipt-pdf/service"
import { requireCustomer } from "../../../../../../../lib/require-customer"
import { poNumberFromMetadata } from "../../../../../../../lib/po-number"
import { lineVariantLabel } from "../../../../../../../lib/line-variant-label"
import { ORGANISATION_MODULE } from "../../../../../../../modules/organisation"

const INVOICE_BRAND = {
  siteName: "SC PRINTS",
  contactEmail:
    SUPPORT_REPLY_TO_EMAIL ?? CONTACT_NOTIFICATION_EMAIL ?? "info@scprints.com.au",
  abn: SCP_COMPANY_ABN,
}

/**
 * GET /store/customers/me/orders/:id/invoice → a self-contained HTML tax invoice.
 *
 * Why not server-side PDF? Sharp + headless Chrome adds a lot of weight
 * for what's essentially print-stylesheet HTML. The page's "Print / save
 * as PDF" button lets the browser produce a crisp PDF (fonts, page breaks,
 * paper sizes). It never opens the print dialog by itself: a customer
 * clicking "Tax invoice" wants to read it first.
 */
const formatMoney = (
  amount: number | string | null | undefined,
  currency: string
): string => {
  const n =
    typeof amount === "number"
      ? amount
      : typeof amount === "string"
        ? Number.parseFloat(amount)
        : 0
  if (!Number.isFinite(n)) return ""
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: (currency || "AUD").toUpperCase(),
  }).format(n)
}

const escape = (s: string): string =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) {
  const customerId = requireCustomer(req)
  const orderId = req.params.id
  if (!orderId) {
    return res.status(400).json({ error: "id required" })
  }

  const order = (await loadReceiptOrder(req.scope, orderId)) as any
  // Your own order, or one placed for an organisation you belong to (the
  // organisation's Invoices list opens these). Anything else is "not found".
  let allowed = !!order && order.customer_id === customerId
  const orgId = order?.metadata?.organisation_id
  if (order && !allowed && typeof orgId === "string" && orgId) {
    const members = await (req.scope.resolve(ORGANISATION_MODULE) as any).listOrganisationMembers(
      { organisation_id: orgId, customer_id: customerId },
      { take: 1 }
    )
    allowed = members.length > 0
  }
  if (!allowed) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order not found.")
  }

  const currency = String(order.currency_code ?? "AUD").toUpperCase()
  const meta = (order.metadata ?? {}) as Record<string, unknown>
  const taxExempt = meta.tax_exempt === true
  const taxExemptReason =
    typeof meta.tax_exempt_reason === "string" ? meta.tax_exempt_reason : null
  const taxExemptAbn =
    typeof meta.tax_exempt_abn === "string" ? meta.tax_exempt_abn : null
  const poNumber = poNumberFromMetadata(meta)

  const placed = order.created_at ? new Date(order.created_at) : new Date()
  const dateStr = placed.toLocaleDateString("en-AU", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "long",
    day: "numeric",
  })
  // loadReceiptOrder already zeroes the balance (so no "Payment due" row); say why.
  const cancelledNote = order.cancelled
    ? `Cancelled${
        order.canceled_at
          ? ` ${new Date(order.canceled_at).toLocaleDateString("en-AU", { timeZone: "Australia/Sydney", year: "numeric", month: "long", day: "numeric" })}`
          : ""
      } · no payment due`
    : ""

  const shipping = (order.shipping_address ?? {}) as Record<string, any>
  const billing = (order.billing_address ?? shipping) as Record<string, any>

  const items = (order.items as Array<Record<string, any>>) ?? []
  const itemRows = items
    .map((it) => {
      const rawTitle = String(it.title ?? it.product_title ?? "Item")
      const title = escape(rawTitle)
      const details = [
        lineVariantLabel(rawTitle, it.variant_title),
        it.variant_sku ? `SKU ${it.variant_sku}` : "",
      ].filter(Boolean)
      const sku = details.length ? `<div class="sku">${escape(details.join(" · "))}</div>` : ""
      const qty = Number(it.quantity ?? 0)
      const unit = formatMoney(it.unit_price, currency)
      const total = formatMoney(it.total ?? Number(it.unit_price ?? 0) * qty, currency)
      return `<tr><td>${title}${sku}</td><td class="num">${qty}</td><td class="num">${unit}</td><td class="num">${total}</td></tr>`
    })
    .join("")

  // item_subtotal / shipping_subtotal are ex-GST and reconcile against the
  // separate GST line; `subtotal` includes shipping and `shipping_total` is
  // tax-inclusive once GST applies, so don't use them here.
  // GST-included (embedded 1/11) for taxable orders with no itemised GST;
  // GST added on top otherwise.
  const gstIncluded = order.gst_included === true && !taxExempt
  const exLabel = gstIncluded ? "" : " (ex GST)"
  const itemsSubtotalValue = order.item_subtotal ?? order.subtotal
  const shippingSubtotalValue = order.shipping_subtotal ?? order.shipping_total
  const subtotal = formatMoney(itemsSubtotalValue, currency)
  const shippingTotal = formatMoney(shippingSubtotalValue, currency)
  const gstAmount = formatMoney(order.tax_total, currency)
  // A promo code's saving (review 2-26): without it the lines don't add up to the total.
  const discountRow =
    Number(order.discount_total ?? 0) > 0
      ? `<tr><td>Discount</td><td class="amount">-${formatMoney(order.discount_total, currency)}</td></tr>`
      : ""

  const taxAndTotalRows = taxExempt
    ? `<tr><td>GST (exempt)</td><td class="amount">${formatMoney(0, currency)}</td></tr>
    <tr class="grand"><td>Total ${currency}</td><td class="amount">${formatMoney(Number(order.total ?? 0) - Number(order.tax_total ?? 0), currency)}</td></tr>`
    : `<tr><td>GST</td><td class="amount">${gstAmount}</td></tr>
    <tr class="grand"><td>Total ${currency}${gstIncluded ? " (inc. GST)" : ""}</td><td class="amount">${formatMoney(order.total, currency)}</td></tr>`

  // On-account / terms orders: what is still owing and when.
  const dueRow =
    Number(order.balance_due ?? 0) > 0.005 && order.due_at
      ? `<tr><td><strong>Payment due ${escape(
          new Date(order.due_at).toLocaleDateString("en-AU", { timeZone: "Australia/Sydney", year: "numeric", month: "long", day: "numeric" })
        )}</strong></td><td class="amount"><strong>${formatMoney(order.balance_due, currency)}</strong></td></tr>`
      : ""

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Tax invoice ${escape(String(order.display_id ?? ""))}</title>
<style>
  @page { size: A4; margin: 18mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #111; font-size: 12px; line-height: 1.45; margin: 0; }
  .wrap { max-width: 800px; margin: 0 auto; padding: 24px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .muted { color: #555; }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 24px; }
  .label { text-transform: uppercase; letter-spacing: 0.6px; font-size: 10px; color: #666; margin-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 24px; }
  th, td { padding: 8px 10px; border-bottom: 1px solid #eee; vertical-align: top; }
  th { font-size: 10px; text-transform: uppercase; text-align: left; color: #666; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  .sku { font-size: 10px; color: #999; }
  .totals { margin-top: 16px; margin-left: auto; width: 280px; }
  .totals td { border-bottom: none; padding: 4px 0; }
  .totals td.amount { text-align: right; font-variant-numeric: tabular-nums; }
  .totals tr.grand td { border-top: 2px solid #111; padding-top: 8px; font-weight: 700; font-size: 14px; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; background: #fef3c7; color: #92400e; font-size: 11px; font-weight: 600; }
  .badge.cancelled { background: #ffe4e6; color: #9f1239; font-size: 12px; }
  .footer { margin-top: 32px; font-size: 10px; color: #777; }
  .print-cta { display: block; margin: 16px auto 0; padding: 10px 18px; background: #111; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 600; }
  @media print { .print-cta { display: none; } }
</style>
</head>
<body>
<div class="wrap">
  <div style="display:flex; justify-content:space-between; align-items:flex-start;">
    <div>
      <h1>Tax Invoice</h1>
      <div class="muted">Order ${escape(String(order.display_id ?? orderId))} · ${escape(dateStr)}</div>
      ${cancelledNote ? `<div style="margin-top:6px;"><span class="badge cancelled">${escape(cancelledNote)}</span></div>` : ""}
    </div>
    <div style="text-align:right;">
      <div style="font-size:14px;font-weight:700;">${escape(INVOICE_BRAND.siteName)}</div>
      ${INVOICE_BRAND.contactEmail ? `<div class="muted">${escape(INVOICE_BRAND.contactEmail)}</div>` : ""}
      ${INVOICE_BRAND.abn ? `<div class="muted">ABN ${escape(INVOICE_BRAND.abn)}</div>` : ""}
      ${taxExempt ? `<div style="margin-top:6px;"><span class="badge">No-GST invoice (tax-exempt)</span></div>` : ""}
    </div>
  </div>

  <div class="grid-2">
    <div>
      <div class="label">Bill to</div>
      <div>${escape(String(billing.first_name ?? order.email ?? ""))} ${escape(String(billing.last_name ?? ""))}</div>
      ${billing.company ? `<div>${escape(String(billing.company))}</div>` : ""}
      ${billing.address_1 ? `<div>${escape(String(billing.address_1))}</div>` : ""}
      ${billing.address_2 ? `<div>${escape(String(billing.address_2))}</div>` : ""}
      <div>${escape(String(billing.city ?? ""))} ${escape(String(billing.province ?? ""))} ${escape(String(billing.postal_code ?? ""))}</div>
      <div class="muted">${escape(String(order.email ?? ""))}</div>
      ${taxExemptAbn ? `<div class="muted" style="margin-top:6px;">ABN ${escape(taxExemptAbn)}</div>` : ""}
      ${poNumber ? `<div style="margin-top:6px;"><strong>PO number:</strong> ${escape(poNumber)}</div>` : ""}
    </div>
    <div>
      <div class="label">Ship to</div>
      <div>${escape(String(shipping.first_name ?? ""))} ${escape(String(shipping.last_name ?? ""))}</div>
      ${shipping.address_1 ? `<div>${escape(String(shipping.address_1))}</div>` : ""}
      ${shipping.address_2 ? `<div>${escape(String(shipping.address_2))}</div>` : ""}
      <div>${escape(String(shipping.city ?? ""))} ${escape(String(shipping.province ?? ""))} ${escape(String(shipping.postal_code ?? ""))}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Item</th>
        <th class="num">Qty</th>
        <th class="num">Unit</th>
        <th class="num">Total</th>
      </tr>
    </thead>
    <tbody>${itemRows || `<tr><td colspan="4" class="muted">No line items.</td></tr>`}</tbody>
  </table>

  <table class="totals">
    <tr><td>Subtotal${exLabel}</td><td class="amount">${subtotal}</td></tr>
    ${Number(shippingSubtotalValue ?? 0) > 0 ? `<tr><td>Shipping${exLabel}</td><td class="amount">${shippingTotal}</td></tr>` : ""}
    ${discountRow}
    ${taxAndTotalRows}
    ${dueRow}
  </table>

  ${taxExempt
    ? `<p class="muted" style="margin-top:24px;">This is a no-GST tax invoice issued to a tax-exempt customer${taxExemptReason ? `: ${escape(taxExemptReason)}` : ""}.</p>`
    : ""}

  <div class="footer">Generated ${escape(new Date().toLocaleString("en-AU", { timeZone: "Australia/Sydney" }))} · SC PRINTS · ${escape(String(orderId))}</div>

  <button type="button" class="print-cta" onclick="window.print()">Print / save as PDF</button>
</div>
</body>
</html>`

  res.setHeader("Content-Type", "text/html; charset=utf-8")
  res.send(html)
}
