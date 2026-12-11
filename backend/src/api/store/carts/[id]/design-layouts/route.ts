import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { z } from "zod"

import { archiveSideLayoutsIfLarge, restoreSideLayouts } from "../../../../../lib/side-layouts-archive"

const bodySchema = z.object({
  side_layouts: z.array(z.record(z.string(), z.unknown())).min(1).max(12),
})

/**
 * POST /store/carts/:id/design-layouts { side_layouts } → { side_layouts, side_layouts_archived_url }
 * GET  /store/carts/:id/design-layouts?line_id= → { customizer_design } with the full layouts back
 *
 * A big vector design's layouts can't reach the cart through the storefront
 * (Vercel takes 4.5 MB a request), so the Studio sends them here straight
 * from the browser, as quotes do. They go to R2; the light copy comes back for
 * the cart add (it prices the same: lib/side-layouts-archive.ts). GET is the
 * Studio's edit-from-cart load, for the same reason (R2 sends no CORS headers,
 * so the browser can't read the archive itself). The cart id is the key, as on
 * every store cart route.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = bodySchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.issues.map((i) => i.message).join(", "))
  }
  const cartModule = req.scope.resolve(Modules.CART) as any
  const cart = await cartModule.retrieveCart(req.params.id).catch(() => null)
  if (!cart || cart.completed_at) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Cart not found.")

  const out = await archiveSideLayoutsIfLarge(req.scope, { sideLayouts: parsed.data.side_layouts }, `cart-${cart.id}`)
  const url = typeof out.sideLayouts_archived_url === "string" ? out.sideLayouts_archived_url : null
  // Small layouts stay inline (nothing to do); big ones that failed to upload would echo MBs back.
  if (!url && JSON.stringify(parsed.data.side_layouts).length > 256 * 1024) {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Couldn't store this design right now. Please try again.")
  }
  res.json({ side_layouts: out.sideLayouts, side_layouts_archived_url: url })
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const lineId = typeof req.query.line_id === "string" ? req.query.line_id : ""
  const cartModule = req.scope.resolve(Modules.CART) as any
  const lines = lineId
    ? await cartModule.listLineItems({ id: lineId, cart_id: req.params.id }, { select: ["id", "metadata"] })
    : []
  const design = lines[0]?.metadata?.customizerDesign
  if (!design || typeof design !== "object") throw new MedusaError(MedusaError.Types.NOT_FOUND, "Design not found.")
  res.json({ customizer_design: await restoreSideLayouts(design) })
}
