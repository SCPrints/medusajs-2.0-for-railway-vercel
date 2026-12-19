import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { ADMIN_WORKSPACE_MODULE } from "../../../../../modules/admin-workspace"

/**
 * DELETE /admin/admin-workspace/bookmarks/:id
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const id = req.params.id
  if (!id) return res.status(400).json({ error: "id required" })
  const service = req.scope.resolve(ADMIN_WORKSPACE_MODULE) as any
  const userId = (req as any).auth_context?.actor_id ?? null
  try {
    // Bookmarks are per person (the list filters by user_id); so is the delete.
    const [own] = await service.listAdminBookmarks({ id, user_id: userId }, { take: 1 })
    if (!userId || !own) return res.status(404).json({ error: "Bookmark not found" })
    await service.deleteAdminBookmarks([id])
    return res.json({ id, deleted: true })
  } catch (err: any) {
    return res.status(500).json({
      error: "Failed to delete bookmark",
      detail: String(err?.message ?? err),
    })
  }
}
