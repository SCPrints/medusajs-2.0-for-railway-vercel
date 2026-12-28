import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { renderMockupAsset, renderQueueIsFull, withRenderSlot } from "../../../../services/customizer-render/service"
import { renderRequestSchema } from "../../../../services/customizer-render/types"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = renderRequestSchema.safeParse(req.body ?? {})

  if (!parsed.success) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid render-mockup payload: ${parsed.error.issues.map((issue) => issue.message).join(", ")}`
    )
  }

  if (renderQueueIsFull()) {
    return res.status(503).json({ message: "The design server is busy. Please try again in a minute." })
  }

  const result = await withRenderSlot(() => renderMockupAsset(parsed.data))
  return res.status(200).json({
    success: true,
    ...result,
  })
}
