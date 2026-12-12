/**
 * What a one-click payment link (job "Send payment link", Chase) should charge.
 * Pure, admin-safe. A job with an unpaid deposit asks for the deposit only;
 * before 24 Nov 2026 both buttons asked for the whole order.
 */
export type PaymentLinkMoney = {
  /** Dollars still owing on the order. */
  outstanding: number | null
  deposit_required_cents?: number | null
  deposit_paid?: boolean | null
}

export function paymentLinkAmount(
  m: PaymentLinkMoney,
  displayId: number | null
): { amount_cents: number; scenario: "deposit" | "balance" | "full"; label: string } | null {
  const owing = Math.round((m.outstanding ?? 0) * 100)
  const deposit = Math.max(0, Math.round(m.deposit_required_cents ?? 0))
  const order = `Order #${displayId ?? ""}`.trim()
  if (deposit > 0 && !m.deposit_paid) {
    const cents = Math.min(deposit, owing)
    return cents >= 50 ? { amount_cents: cents, scenario: "deposit", label: `Deposit — ${order}` } : null
  }
  if (owing < 50) return null
  return deposit > 0
    ? { amount_cents: owing, scenario: "balance", label: `Balance — ${order}` }
    : { amount_cents: owing, scenario: "full", label: order }
}

/** Cents still owed on an order, from its summary (total minus what's been paid). */
export function owingCents(summary: Record<string, any> | null | undefined): {
  amountCents: number
  paidSome: boolean
} {
  const s = summary ?? {}
  const total = Number(s.raw_current_order_total?.value ?? s.current_order_total ?? 0)
  const paid = Number(s.raw_paid_total?.value ?? s.paid_total ?? 0) || 0
  return { amountCents: Math.round((total - paid) * 100), paidSome: paid > 0.005 }
}
