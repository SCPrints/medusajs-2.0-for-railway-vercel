import type { MedusaContainer } from "@medusajs/framework/types"
import { QUOTE_MODULE } from "../modules/quote"

/**
 * Open quotes for a customer email, so staff emails can say "this customer
 * also has a quote in the pipeline". Mirrors `findOpenCarts` for carts.
 *
 * Born 2026-10-19: a POA embroidery quote and an order from the same
 * customer landed an hour apart as two unrelated emails; staff assumed the
 * order replaced the quote and it sat unanswered for three weeks.
 */

export type OpenQuoteSummary = {
  id: string
  public_id: string
  status: "new" | "quoted"
  subject: string | null
  created_at: string
}

const OPEN_STATUSES = ["new", "quoted"] as const

/** Pure: shape raw quote rows into summaries (newest first, capped). */
export const summarizeOpenQuotes = (
  rows: Array<Record<string, any>>,
  opts: { excludeQuoteIds?: Array<string | null | undefined>; orderId?: string | null; limit?: number } = {}
): OpenQuoteSummary[] => {
  const limit = opts.limit ?? 5
  const excluded = new Set((opts.excludeQuoteIds ?? []).filter(Boolean))
  return rows
    .filter((q) => (OPEN_STATUSES as readonly string[]).includes(q.status))
    .filter((q) => !excluded.has(q.id))
    .filter((q) => !opts.orderId || q.metadata?.order_id !== opts.orderId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, limit)
    .map((q) => ({
      id: q.id,
      public_id: q.public_id,
      status: q.status,
      subject: q.subject ?? null,
      created_at: new Date(q.created_at).toISOString(),
    }))
}

/** Pure: subject prefix for staff emails, "" when there are none. */
export const openQuoteSubjectTag = (quotes: OpenQuoteSummary[]): string => {
  if (!quotes.length) return ""
  return quotes.length === 1
    ? `[Open quote ${quotes[0].public_id}] `
    : `[${quotes.length} open quotes] `
}

export const findOpenQuotes = async (
  container: MedusaContainer,
  opts: { email: string; excludeQuoteIds?: Array<string | null | undefined>; orderId?: string | null; limit?: number }
): Promise<OpenQuoteSummary[]> => {
  const email = opts.email.trim()
  if (!email) return []
  const quoteService = container.resolve(QUOTE_MODULE) as any
  // ponytail: exact-match filter on both spellings instead of ILIKE — quotes
  // are stored as typed, orders usually lowercased.
  const emails = Array.from(new Set([email, email.toLowerCase()]))
  const rows: Array<Record<string, any>> = await quoteService.listQuotes(
    { email: emails, status: [...OPEN_STATUSES] },
    { take: 20, order: { created_at: "DESC" } }
  )
  return summarizeOpenQuotes(rows, opts)
}

/**
 * Pure: should the cart's own quote (its "Download a quote" PDF, saved as a
 * `new` quote) be closed now that the cart became an order? Only while it is
 * still open and was made from a cart; a quote staff took over (quoted/priced
 * by hand, or converted) is theirs to close.
 */
export const shouldCloseCartQuote = (q: Record<string, any> | null | undefined): boolean =>
  !!q && q.status === "new" && typeof q.metadata?.source_cart_id === "string" && !q.metadata?.order_id

/**
 * Order #183 (13 Dec 2026): the staff "New order" email listed the customer's
 * own cart quote as an open quote, and it sat as `new` on the quotes board.
 * Closes it like "Handled elsewhere" (lost + closed_reason "duplicate"), so
 * it reads "Handled on #183", sits in Done and never counts as a lost sale.
 */
export const closeCartQuoteOnOrder = async (
  container: MedusaContainer,
  opts: { quoteId: string; orderId: string; label: string }
): Promise<boolean> => {
  const quotes = container.resolve(QUOTE_MODULE) as any
  const q = await quotes.retrieveQuote(opts.quoteId).catch(() => null)
  if (!shouldCloseCartQuote(q)) return false
  await quotes.updateQuotes([
    {
      id: q.id,
      status: "lost",
      lost_at: new Date(),
      metadata: { ...(q.metadata ?? {}), closed_reason: "duplicate", duplicate_of: opts.orderId, duplicate_of_label: opts.label },
    },
  ])
  await quotes
    .createQuoteEvents([{ quote_id: q.id, type: "status_changed", actor: "system", body: { from: q.status, to: "lost", reason: "duplicate", handled_on: opts.label } }])
    .catch(() => undefined)
  return true
}
