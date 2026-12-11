import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { addToCartWorkflow } from "@medusajs/medusa/core-flows"
import { z } from "zod"

import { classifyCartAddError, extractWorkflowErrorMessage } from "../../../../../lib/cart-workflow-error"
import { captureEvent } from "../../../../../lib/posthog"
import {
  buyerState,
  buyerUnitPrice,
  isTeamStoresEnabled,
  storeFundraising,
  teamStoreCartMixError,
  variantItemError,
  variantSize,
} from "../../../../../lib/team-store"
import { printSizeIdForDesign } from "../../../../../lib/group-order-lines"
import { colourFrontImage } from "../../../../../lib/sizing-kit"
import { designMockups, itemVariants, namedLineUnits, sizeSurcharges } from "../../../../../lib/team-store"
import { loadProductsByHandle, loadVariantBasePrices } from "../../../../../services/team-store/catalog"
import { TEAM_STORE_MODULE } from "../../../../../modules/team-store"
import { PASSWORD_LOCKED_MESSAGE, checkStorePassword } from "../../../../../services/team-store/password-guesses"

const schema = z.object({
  team_store_id: z.string().min(1),
  password: z.string().max(100).optional(),
  lines: z
    .array(
      z.object({
        item_id: z.string().min(1),
        variant_id: z.string().min(1),
        quantity: z.coerce.number().int().min(1).max(200),
        /** Items that ask for a name: one per garment (blank = no name on that one). */
        names: z.array(z.string().max(60)).max(200).optional(),
      })
    )
    .min(1)
    .max(40),
})

/**
 * POST /store/carts/:id/team-store-items
 *
 * Adds team-store items at the store's fixed price. The client sends only
 * which item, variant and quantity; price, design and store membership come
 * from the DB (bundle-items pattern). `team_store_locked_price` keeps the
 * cart recompute and the checkout invariant away from these lines, so a
 * qty-1 buyer pays the store price, never the small-order ladder.
 *
 * Refuses a cart that holds anything else (Decision 4).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!isTeamStoresEnabled()) return res.status(404).json({ message: "Not found" })
  const parsed = schema.safeParse(req.body ?? {})
  if (!parsed.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.issues.map((i) => i.message).join(", "))
  }
  const body = parsed.data
  const cartId = req.params.id

  const service = req.scope.resolve(TEAM_STORE_MODULE) as any
  const store = await service.retrieveTeamStore(body.team_store_id).catch(() => null)
  if (!store) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Team store not found.")
  if (buyerState(store, new Date()) !== "open") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This team store isn't taking orders right now.")
  }
  const check = checkStorePassword(store, body.password, req)
  if (check === "locked") throw new MedusaError(MedusaError.Types.NOT_ALLOWED, PASSWORD_LOCKED_MESSAGE)
  if (check !== "ok") throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This team store needs its password.")

  const itemIds = [...new Set(body.lines.map((l) => l.item_id))]
  const items: any[] = await service.listTeamStoreItems({ id: itemIds, team_store_id: store.id, is_active: true }, { take: itemIds.length })
  const itemById = new Map(items.map((i) => [i.id, i]))

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY) as any
  const [{ data: carts }, { data: variants }] = await Promise.all([
    query.graph({ entity: "cart", filters: { id: cartId }, fields: ["id", "completed_at", "metadata", "items.id", "items.metadata"] }),
    query.graph({
      entity: "variant",
      filters: { id: [...new Set(body.lines.map((l) => l.variant_id))] },
      fields: ["id", "title", "options.value", "options.option.title", "product.handle", "product.images.url"],
    }),
  ])
  const cart = carts?.[0]
  if (!cart) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Cart not found.")
  if (cart.completed_at) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Cannot modify a completed cart.")
  const mix = teamStoreCartMixError(cart.items ?? [], store.id)
  if (mix) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, mix)

  const variantById = new Map((variants as any[]).map((v) => [v.id, v]))
  // Bigger sizes: the store price plus what the size's cost marks up to (same rule as the store page).
  const catalog = await loadProductsByHandle(req.scope, [...new Set(items.map((i) => i.product_handle))])
  const colourVariantIds = new Map(
    items.map((i) => [i.id, (catalog.get(i.product_handle) ? itemVariants({ ...i, allowed_sizes: null }, catalog.get(i.product_handle)!.variants) : []).map((v) => v.id)])
  )
  const basePrices = await loadVariantBasePrices(req.scope, [...new Set([...colourVariantIds.values()].flat())])
  const closesAt = new Date(store.closes_at).toISOString()
  const fundraising = storeFundraising(store)
  const toAdd = body.lines.flatMap((line) => {
    const item = itemById.get(line.item_id)
    if (!item || !item.customizer_design || item.unit_price == null) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "That item isn't available in this store.")
    }
    const variant = variantById.get(line.variant_id)
    const why = variant ? variantItemError(item, variant) : "That size isn't available."
    if (why) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, why)
    // The design's own `pricing` is the Studio's price, not the store's: the cart would show it.
    const { pricing: _stale, ...design } = item.customizer_design as Record<string, unknown>
    // The design picture first, else this colour's own photo (never the product's default colour).
    const images = ((variant.product?.images ?? []) as any[]).map((i) => i?.url).filter(Boolean)
    const thumbnail = designMockups(design)[0] ?? colourFrontImage(images, item.colour)
    return namedLineUnits(line.quantity, line.names, item.ask_name === true).map((unit) => ({
      variant_id: variant.id,
      quantity: unit.quantity,
      unit_price: buyerUnitPrice(
        Number(item.unit_price) + (sizeSurcharges(colourVariantIds.get(item.id) ?? [], basePrices).get(variant.id) ?? 0),
        fundraising
      ),
      ...(thumbnail ? { thumbnail } : {}),
      metadata: {
        ...(thumbnail ? { colour_thumbnail: true } : {}),
        ...(unit.name ? { team_store_name: unit.name } : {}),
        customizerDesign: { ...design, variantId: variant.id },
        print_size_id: printSizeIdForDesign(design),
        product_handle: item.product_handle,
        team_store_id: store.id,
        team_store_item_id: item.id,
        team_store_title: store.title,
        team_store_size: variantSize(variant),
        team_store_closes_at: closesAt,
        team_store_delivery: store.delivery_mode,
        team_store_locked_price: true,
        // Part of the price raised for the club; paid back after the run.
        ...(fundraising ? { team_store_fundraising: fundraising } : {}),
      },
    }))
  })

  try {
    await addToCartWorkflow(req.scope as never).run({ input: { cart_id: cartId, items: toAdd } })
  } catch (err) {
    const { type, message } = classifyCartAddError(extractWorkflowErrorMessage(err))
    throw new MedusaError(type, message)
  }

  const cartModule = req.scope.resolve(Modules.CART) as any
  await cartModule.updateCarts(cartId, {
    metadata: { ...(cart.metadata ?? {}), team_store_id: store.id, team_store_delivery: store.delivery_mode },
  })

  captureEvent((req as any).auth_context?.actor_id ?? `cart_${cartId}`, "team_store_item_added", {
    team_store_id: store.id,
    cart_id: cartId,
    lines: toAdd.length,
    units: toAdd.reduce((n, l) => n + l.quantity, 0),
  })
  res.json({ ok: true, cart_id: cartId, items_added: toAdd.length })
}
