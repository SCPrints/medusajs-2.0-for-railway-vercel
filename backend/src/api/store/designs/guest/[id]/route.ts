import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { DESIGNS_MODULE } from "../../../../../modules/designs"
import { guestKeyMatches } from "../../../../../lib/guest-designs"

/**
 * Opens a design saved by email: the link carries `?key=`, which must match.
 * Works with GUEST_DESIGN_EMAILS_ENABLED off too, so links already sent keep working.
 * Read-only (`can_edit: false`): saving it again makes a new design.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const svc = req.scope.resolve<any>(DESIGNS_MODULE)
  const [guest] = await svc.listGuestDesigns({ id: req.params.id }, { take: 1 })
  if (!guest || !guestKeyMatches(guest.key_hash, (req.query as any)?.key)) {
    return res.status(404).json({ message: "Design not found" })
  }
  res.json({
    design: {
      id: guest.id,
      name: guest.name,
      thumbnail_url: guest.thumbnail_url,
      base_product_id: guest.base_product_id,
      base_variant_id: guest.base_variant_id,
      customizer_metadata: guest.customizer_metadata,
      can_edit: false,
    },
  })
}
