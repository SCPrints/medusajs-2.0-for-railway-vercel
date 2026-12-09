import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  beginOrderEditOrderWorkflow,
  cancelBeginOrderEditWorkflow,
  confirmOrderEditRequestWorkflow,
  orderEditAddNewItemWorkflow,
  requestOrderEditRequestWorkflow,
} from "@medusajs/medusa/core-flows"
import { z } from "zod"

import { writeAudit } from "../../../../../lib/audit-log"
import { AUDIT_ACTION, AUDIT_ENTITY } from "../../../../../lib/audit-entities"
import {
  VECTORIZATION_FEE_TITLE,
  isVectorizationFeeLine,
  lineRequestsVectorization,
} from "../../../../../lib/vectorization-fee"

/**
 * Puts the artwork vectorization fee on a placed order with one Medusa order
 * edit (same shape as quote/add-lines-to-order.ts), so the invoice and the
 * amount owing follow and the job panel's payment link can collect it. Sends
 * nothing to the customer. One fee per order: a second call is refused.
 */

const paramsSchema = z.object({ id: z.string().min(1) })
const bodySchema = z.object({
  /** Dollars, GST-inclusive like every retail amount. */
  amount: z.coerce.number().min(1).max(2000),
  label: z.string().trim().max(60).optional(),
})

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id: orderId } = paramsSchema.parse(req.params ?? {})
  const body = bodySchema.parse(req.body ?? {})
  const actorId: string | undefined = (req as any).auth_context?.actor_id
  const amount = Math.round(body.amount * 100) / 100

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    fields: ["id", "display_id", "items.id", "items.title", "items.metadata"],
    filters: { id: orderId },
  })
  const order = data?.[0] as
    | { id: string; display_id?: number; items?: Array<{ id: string; title?: string; metadata?: Record<string, unknown> | null }> }
    | undefined
  if (!order) throw new MedusaError(MedusaError.Types.NOT_FOUND, `Order "${orderId}" not found.`)

  const items = order.items ?? []
  if (!items.some(lineRequestsVectorization)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "No line on this order asked for vectorization.")
  }
  if (items.some(isVectorizationFeeLine)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The vectorization fee is already on this order.")
  }

  await beginOrderEditOrderWorkflow(req.scope).run({ input: { order_id: order.id, created_by: actorId } })
  try {
    await orderEditAddNewItemWorkflow(req.scope).run({
      input: {
        order_id: order.id,
        items: [
          {
            title: body.label ? `${VECTORIZATION_FEE_TITLE} (${body.label})` : VECTORIZATION_FEE_TITLE,
            quantity: 1,
            unit_price: amount,
            // A variant-less line needs the flag, or the tax engine adds 10% on top (see quote/convert.ts).
            is_tax_inclusive: true,
            metadata: { vectorization_for_order: true, added_by_staff: true },
          },
        ] as any,
      },
    })
    await requestOrderEditRequestWorkflow(req.scope).run({ input: { order_id: order.id, requested_by: actorId } })
    await confirmOrderEditRequestWorkflow(req.scope).run({ input: { order_id: order.id, confirmed_by: actorId } })
  } catch (err) {
    try {
      await cancelBeginOrderEditWorkflow(req.scope).run({ input: { order_id: order.id } })
    } catch {
      /* already confirmed or nothing to cancel */
    }
    throw err
  }

  await writeAudit({
    container: req.scope,
    entity: AUDIT_ENTITY.ORDER,
    entity_id: order.id,
    action: AUDIT_ACTION.VECTORIZATION_FEE_ADDED,
    actor_id: actorId,
    details: { order_id: order.id, display_id: order.display_id ?? null, amount, label: body.label ?? null },
  })

  res.json({ order_id: order.id, amount })
}
