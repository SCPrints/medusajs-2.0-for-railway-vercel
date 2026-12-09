/**
 * The artwork vectorization fee, added to a placed order by staff from the
 * job panel. The storefront was meant to add it at checkout
 * (NEXT_PUBLIC_VECTORIZATION_VARIANT_ID), but that variant was never set up,
 * so no order has carried it. Admin-reachable: no @medusajs/framework imports.
 */

/** Mirrors the prices the customer is shown in the Studio's low-resolution modal (inc GST). */
export const VECTORIZATION_FEE_PRESETS = [
  { label: "Quick fix", amount: 30 },
  { label: "Full redraw", amount: 80 },
] as const

export const VECTORIZATION_FEE_TITLE = "Artwork vectorization service"

type LineLike = { title?: string | null; metadata?: Record<string, unknown> | null }

/** The storefront's cart marker, or a line staff added with the job panel button. */
export const isVectorizationFeeLine = (line: LineLike): boolean =>
  line.metadata?.vectorization_for_order === true

export const lineRequestsVectorization = (line: LineLike): boolean =>
  Boolean((line.metadata?.customizerDesign as Record<string, unknown> | undefined)?.requiresVectorization)
