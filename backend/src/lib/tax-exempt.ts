/**
 * The order-metadata stamp for a tax-exempt customer, or null when they
 * aren't exempt. Written onto the order at order.placed
 * (subscribers/stamp-order-tax-exempt.ts) and read through by the first
 * invoice, which can be built before that stamp lands.
 */
export function taxExemptStamp(
  customerMeta: Record<string, unknown> | null | undefined
): { tax_exempt: true; tax_exempt_reason: unknown; tax_exempt_abn: unknown } | null {
  if (customerMeta?.tax_exempt !== true) return null
  return {
    tax_exempt: true,
    tax_exempt_reason: customerMeta.tax_exempt_reason ?? null,
    tax_exempt_abn: customerMeta.tax_exempt_abn ?? null,
  }
}
