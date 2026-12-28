"use server"

import { MEDUSA_BACKEND_URL, sdk } from "@lib/config"
import medusaError from "@lib/util/medusa-error"
import { savedLinePrintSize } from "@modules/cart/lib/saved-cart"
import { leadRelayHeaders } from "@lib/util/lead-relay"
import {
  SCP_PRINT_PRICING_VERSION,
  type ScpPrintSizeId,
} from "@modules/customizer/lib/scp-dtf-print-pricing"
import { HttpTypes } from "@medusajs/types"
import { omit } from "lodash"
import { revalidateTag, updateTag } from "next/cache"
import { redirect } from "next/navigation"
import { getAuthHeaders, getCartId, removeCartId, setCartId } from "./cookies"
import { getProductsById } from "./products"
import { getRegion } from "./regions"
import { getTeamStorePassword } from "./team-stores"

const CART_DEBUG_TAG = "[DEBUG-CART-a91f]"
// Added 5 May 2026 for a lost-cart bug; it logged every cart read in production.
// Failures always log; the step-by-step trail only with CART_DEBUG=1.
const cartDebug = (message: string, extra?: Record<string, unknown>) => {
  if (process.env.CART_DEBUG !== "1" && !message.includes("failed")) return
  if (extra) {
    console.info(CART_DEBUG_TAG, message, extra)
    return
  }
  console.info(CART_DEBUG_TAG, message)
}

/**
 * Diagnostic: walks a freshly-fetched cart's line items and logs to the
 * server console if anything looks malformed. Catches the "fields query
 * pruned my data" class of regression early, before customers see "$0.00 /
 * Cart (0)" rows. Pure observation — never throws or mutates.
 */
function assertLineItemsLookHealthy(cart: unknown, source: string) {
  const c = cart as { id?: string; items?: Array<Record<string, unknown>> } | null
  const items = c?.items ?? []
  if (!Array.isArray(items) || items.length === 0) return

  const broken: Array<{
    line: string
    missing: string[]
  }> = []

  for (const item of items) {
    const missing: string[] = []
    if (typeof item.quantity !== "number" || !Number.isFinite(item.quantity) || item.quantity < 1) {
      missing.push("quantity")
    }
    if (typeof item.unit_price !== "number" || !Number.isFinite(item.unit_price)) {
      missing.push("unit_price")
    }
    if (typeof item.variant_id !== "string" || !item.variant_id) {
      missing.push("variant_id")
    }
    if (typeof item.product_title !== "string" || !item.product_title) {
      missing.push("product_title")
    }
    if (missing.length) {
      broken.push({ line: String(item.id ?? "?"), missing })
    }
  }

  if (broken.length) {
     
    console.error(
      `[cart-health] ${source} returned ${broken.length}/${items.length} line items missing critical fields. ` +
        `Cart will render as $0.00 / empty quantity / Cart (0). ` +
        `Most likely cause: a 'fields' parameter was added to retrieveCart that prunes scalar item fields. ` +
        `See the warning at the top of retrieveCart in storefront/src/lib/data/cart.ts. ` +
        `Cart ${c?.id ?? "?"}, broken lines: ${JSON.stringify(broken)}`
    )
  }
}

export async function retrieveCart() {
  const cartId = await getCartId()
  cartDebug("retrieveCart:start", { cartId: cartId ?? null })

  if (!cartId) {
    cartDebug("retrieveCart:no-cart-cookie")
    return null
  }

  // ⚠️ DO NOT pass a `fields` parameter to `sdk.store.cart.retrieve`.
  //
  // Background: in Medusa 2.12.x, specifying `fields` with sub-path syntax
  // like `*items.variant.manage_inventory` causes the server to prune
  // default scalar fields on the parent (`items.quantity`,
  // `items.unit_price`, `items.variant_title`, etc.). The cart then renders
  // as $0.00 / Cart (0) / Variant: <empty> — which is exactly the bug we
  // chased for many turns trying clever combinations of `*` and explicit
  // field lists. None of them worked; only "no fields config" works.
  //
  // If you need to ADD a non-default field, use `+fieldname` syntax (see
  // `lib/data/orders.ts` ORDER_FIELDS for the additive pattern). Never
  // re-introduce a `*items.X` config here without first verifying the
  // returned cart still has `quantity`, `unit_price`, and `variant_title`
  // populated on every line item. The `assertLineItemsLookHealthy` guard
  // below will warn you in the server logs if you break this.
  const authHeaders = await getAuthHeaders()

  try {
    const { cart } = await sdk.store.cart.retrieve(cartId, {}, {
      next: { tags: ["cart"] },
      ...authHeaders,
    })
    cartDebug("retrieveCart:success", {
      cartId: cart.id,
      itemCount: Array.isArray(cart.items) ? cart.items.length : null,
      authMode: "auth",
    })
    assertLineItemsLookHealthy(cart, "retrieveCart:auth")
    return cart
  } catch (error) {
    cartDebug("retrieveCart:auth-failed", {
      cartId,
      message: error instanceof Error ? error.message : "unknown",
    })
  }

  // Stale auth cookie recovery — retry as guest.
  if ("authorization" in authHeaders) {
    try {
      const { cart } = await sdk.store.cart.retrieve(cartId, {}, {
        next: { tags: ["cart"] },
      })
      cartDebug("retrieveCart:guest-retry-success", {
        cartId: cart.id,
        itemCount: Array.isArray(cart.items) ? cart.items.length : null,
      })
      assertLineItemsLookHealthy(cart, "retrieveCart:guest-retry")
      return cart
    } catch (error) {
      cartDebug("retrieveCart:guest-retry-failed", {
        cartId,
        message: error instanceof Error ? error.message : "unknown",
      })
    }
  }

  return null
}

/** The cart id, making the cart if there's none: the Studio posts big designs straight to the backend. */
export async function getOrSetCartId(countryCode: string): Promise<string> {
  return (await getOrSetCart(countryCode)).id
}

export async function getOrSetCart(countryCode: string) {
  let cart = await retrieveCart()
  const region = await getRegion(countryCode)
  cartDebug("getOrSetCart:region", {
    countryCode,
    regionId: region?.id ?? null,
    existingCartId: cart?.id ?? null,
  })

  if (!region) {
    throw new Error(`Region not found for country code: ${countryCode}`)
  }

  // Pre-fetch auth headers ONCE — used for cart create AND cart transfer below.
  // Without these, a logged-in customer's cart was being created as a guest,
  // which meant the resulting order had no `customer_id` and never appeared
  // on /account/orders. (Bug surfaced when admin showed the order but
  // /au/account/orders showed "Nothing to see here".)
  const authHeaders = await getAuthHeaders()
  const isAuthed = "authorization" in authHeaders

  if (!cart) {
    const cartResp = await sdk.store.cart.create(
      { region_id: region.id },
      {},
      authHeaders
    )
    cart = cartResp.cart
    await setCartId(cart.id)
    cartDebug("getOrSetCart:created", {
      cartId: cart.id,
      regionId: region.id,
      authMode: isAuthed ? "auth" : "guest",
      customerId: (cart as { customer_id?: string | null }).customer_id ?? null,
    })
    updateTag("cart")
  } else if (isAuthed) {
    // Transfer an orphan guest cart (created before login) onto the now-authed
    // customer. Without this, the customer keeps their items but the order
    // they place still has `customer_id = null` and won't show up under
    // /account/orders. Idempotent: Medusa no-ops when the cart already belongs.
    const cartCustomerId =
      (cart as { customer_id?: string | null }).customer_id ?? null
    if (!cartCustomerId) {
      try {
        const { cart: transferred } = await sdk.store.cart.transferCart(
          cart.id,
          {},
          authHeaders
        )
        cart = transferred
        cartDebug("getOrSetCart:transferred", {
          cartId: cart.id,
          newCustomerId:
            (cart as { customer_id?: string | null }).customer_id ?? null,
        })
        updateTag("cart")
      } catch (err) {
        // Don't block checkout if transfer fails — log and proceed. The order
        // will still be a guest order; the customer can ask support to merge.
        cartDebug("getOrSetCart:transfer-failed", {
          cartId: cart.id,
          message: err instanceof Error ? err.message : "unknown",
        })
      }
    }
  }

  if (cart && cart?.region_id !== region.id) {
    await sdk.store.cart.update(
      cart.id,
      { region_id: region.id },
      {},
      authHeaders
    )
    cartDebug("getOrSetCart:region-updated", {
      cartId: cart.id,
      fromRegionId: cart.region_id,
      toRegionId: region.id,
    })
    updateTag("cart")
  }

  cartDebug("getOrSetCart:return", { cartId: cart?.id ?? null })
  return cart
}

/**
 * Associates the cookie-stored cart with the just-authenticated customer.
 *
 * Call this from `login` and `signup` immediately after the auth token is
 * persisted. Without it, a customer who built a guest cart, then logged in,
 * then checked out, ends up with an order that has `customer_id = null` and
 * never appears on `/account/orders`. Idempotent: Medusa no-ops when the
 * cart already belongs to the requesting customer.
 *
 * Silent on failure — auth has already succeeded, so we don't want to fail
 * the login UX. The next `getOrSetCart` will retry the transfer anyway.
 */
export async function transferGuestCartToCustomer(
  authHeaders: { authorization: string } | Record<string, string>
): Promise<void> {
  if (!("authorization" in authHeaders)) return
  const cartId = await getCartId()
  if (!cartId) return
  try {
    await sdk.store.cart.transferCart(cartId, {}, authHeaders)
    cartDebug("transferGuestCartToCustomer:success", { cartId })
    updateTag("cart")
  } catch (err) {
    cartDebug("transferGuestCartToCustomer:failed", {
      cartId,
      message: err instanceof Error ? err.message : "unknown",
    })
    // 403: the browser's cart belongs to another account (shared computer). Start a fresh one.
    if ((err as { status?: unknown } | null)?.status === 403) {
      await removeCartId()
      updateTag("cart")
    }
  }
}

export async function updateCart(data: HttpTypes.StoreUpdateCart) {
  const cartId = await getCartId()
  if (!cartId) {
    throw new Error("No existing cart found, please create one before updating")
  }

  return sdk.store.cart
    .update(cartId, data, {}, await getAuthHeaders())
    .then(({ cart }) => {
      updateTag("cart")
      return cart
    })
    .catch(medusaError)
}

export async function addToCart({
  variantId,
  quantity,
  countryCode,
  metadata,
}: {
  variantId: string
  quantity: number
  countryCode: string
  metadata?: Record<string, unknown>
}) {
  if (!variantId) {
    throw new Error("Missing variant ID when adding to cart")
  }

  const cart = await getOrSetCart(countryCode)
  if (!cart) {
    throw new Error("Error retrieving or creating cart")
  }
  cartDebug("addToCart:start", {
    cartId: cart.id,
    variantId,
    quantity,
    hasMetadata: !!metadata,
  })

  const payload = {
    variant_id: variantId,
    quantity,
    metadata,
  }
  const authHeaders = await getAuthHeaders()

  try {
    await sdk.store.cart.createLineItem(cart.id, payload, {}, authHeaders)
    cartDebug("addToCart:createLineItem-success", { cartId: cart.id, authMode: "auth" })
  } catch (error) {
    cartDebug("addToCart:createLineItem-auth-failed", {
      cartId: cart.id,
      message: error instanceof Error ? error.message : "unknown",
    })
    if ("authorization" in authHeaders) {
      await sdk.store.cart.createLineItem(cart.id, payload, {}, {}).catch(medusaError)
      cartDebug("addToCart:createLineItem-guest-retry-success", { cartId: cart.id })
    } else {
      medusaError(error)
    }
  }
  updateTag("cart")
  cartDebug("addToCart:done", { cartId: cart.id })
}

type AddToCartResult =
  | { ok: true }
  | {
      ok: false
      error: string
    }

/**
 * Use this from client components that should show inline errors instead of
 * triggering the PDP server-component error boundary when add-to-cart fails.
 */
export async function addToCartSafe(input: {
  variantId: string
  quantity: number
  countryCode: string
  metadata?: Record<string, unknown>
}): Promise<AddToCartResult> {
  try {
    await addToCart(input)
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Could not add this item to your cart right now.",
    }
  }
}

async function postJsonMedusa(path: string, body: Record<string, unknown>, extraHeaders: Record<string, string> = {}) {
  const envKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY?.trim()
  let publishableKey = envKey
  if (!publishableKey) {
    try {
      const keyRes = await fetch(`${MEDUSA_BACKEND_URL}/key-exchange`, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
      })
      if (keyRes.ok) {
        const parsed = (await keyRes.json()) as {
          publishableApiKey?: string
          publishable_api_key?: string
        }
        publishableKey =
          parsed.publishableApiKey?.trim() || parsed.publishable_api_key?.trim() || ""
      }
    } catch {
      publishableKey = ""
    }
  }
  if (!publishableKey) {
    throw new Error("Missing publishable key for SCP cart pricing.")
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-publishable-api-key": publishableKey,
  }
  Object.assign(headers, await getAuthHeaders(), extraHeaders)

  const res = await fetch(`${MEDUSA_BACKEND_URL}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  })

  const rawText = await res.text()
  let parsed: Record<string, unknown> | null = null
  try {
    parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null
  } catch {
    parsed = null
  }

  if (!res.ok) {
    const message =
      (parsed?.message as string | undefined) ||
      (parsed?.type as string | undefined) ||
      rawText ||
      `Request failed (${res.status})`
    throw new Error(typeof message === "string" ? message : `Request failed (${res.status})`)
  }

  return parsed
}

async function getJsonMedusa(path: string): Promise<Record<string, unknown> | null> {
  const envKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY?.trim()
  let publishableKey = envKey
  if (!publishableKey) {
    try {
      const keyRes = await fetch(`${MEDUSA_BACKEND_URL}/key-exchange`, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
      })
      if (keyRes.ok) {
        const parsed = (await keyRes.json()) as {
          publishableApiKey?: string
          publishable_api_key?: string
        }
        publishableKey =
          parsed.publishableApiKey?.trim() || parsed.publishable_api_key?.trim() || ""
      }
    } catch {
      publishableKey = ""
    }
  }
  if (!publishableKey) return null

  const headers: Record<string, string> = {
    "x-publishable-api-key": publishableKey,
  }
  Object.assign(headers, await getAuthHeaders())

  const res = await fetch(`${MEDUSA_BACKEND_URL}${path}`, {
    method: "GET",
    headers,
    cache: "no-store",
  })

  if (!res.ok) return null
  try {
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export type ScpCartAggregate = {
  cart_id: string
  eligible_quantity: number
  excluded_quantity: number
  active_tier: { min_quantity: number; max_quantity?: number } | null
  next_tier: { min_quantity: number; max_quantity?: number } | null
  units_to_next_tier: number
  tiers: Array<{ min_quantity: number; max_quantity?: number }>
}

/**
 * Read the cart's cross-cart bulk-tier aggregation snapshot. Powers the
 * customizer pricing-panel projection and the cart-page banner. Returns
 * null when no cart exists or the request fails — callers fall back to
 * standalone per-product tier behavior.
 */
export async function getScpCartAggregate(): Promise<ScpCartAggregate | null> {
  const cartId = await getCartId()
  if (!cartId) return null
  const result = await getJsonMedusa(`/store/carts/${cartId}/scp-aggregate`)
  if (!result || typeof result !== "object") return null
  return result as unknown as ScpCartAggregate
}

/**
 * Trigger a synchronous bulk-tier recompute on the backend. Call this after
 * any cart mutation that goes through Medusa's vanilla endpoints (qty
 * update, delete) so eligible-line `unit_price` stays aligned with the
 * aggregated tier. Soft-fails: a recompute error never blocks the caller —
 * the cart mutation itself already succeeded.
 */
async function recomputeScpCart(
  cartId: string,
  body: Record<string, unknown> = {}
): Promise<boolean> {
  try {
    await postJsonMedusa(`/store/carts/${cartId}/scp-recompute`, body)
    return true
  } catch (error) {
    // Recompute is value-add — never let it crash the calling action.
     
    console.warn("scp-recompute failed (non-fatal):", error)
    return false
  }
}

/**
 * Server-priced customizable line (garment bulk tier + SCP print matrix). Prefer over `addToCart`
 * for fabric customizer / PDP placements that carry print artifacts.
 */
export async function addScpLineItemToCart(input: {
  variantId: string
  quantity: number
  countryCode: string
  metadata?: Record<string, unknown>
  printSizeId: ScpPrintSizeId
}) {
  const { variantId, quantity, countryCode, metadata, printSizeId } = input

  if (!variantId) {
    throw new Error("Missing variant ID when adding to cart")
  }

  const cart = await getOrSetCart(countryCode)
  if (!cart?.id) {
    throw new Error("Error retrieving or creating cart")
  }
  cartDebug("addScpLineItemToCart:start", {
    cartId: cart.id,
    variantId,
    quantity,
    printSizeId,
  })

  try {
    await postJsonMedusa(`/store/carts/${cart.id}/scp-line-items`, {
      variant_id: variantId,
      quantity,
      metadata: metadata ?? {},
      scp_print: {
        version: SCP_PRINT_PRICING_VERSION,
        print_size_id: printSizeId,
      },
    })
    cartDebug("addScpLineItemToCart:scp-route-success", { cartId: cart.id })
  } catch (error) {
    cartDebug("addScpLineItemToCart:scp-route-failed", {
      cartId: cart.id,
      message: error instanceof Error ? error.message : "unknown",
    })
    // Previously fell back to `sdk.store.cart.createLineItem` without
    // `unit_price`, which created phantom $0.00 lines whenever the SCP route
    // failed — accumulating broken rows in the cart that the customer
    // couldn't easily clean up. Now we surface the actual error so the user
    // can retry instead of polluting their cart.
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Could not add this customized item to your cart. Please try again."
    throw new Error(message)
  }

  updateTag("cart")
  cartDebug("addScpLineItemToCart:done", { cartId: cart.id })
}

export async function addScpLineItemToCartSafe(input: {
  variantId: string
  quantity: number
  countryCode: string
  metadata?: Record<string, unknown>
  printSizeId: ScpPrintSizeId
}): Promise<AddToCartResult> {
  try {
    await addScpLineItemToCart(input)
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Could not add this item to your cart right now.",
    }
  }
}

/**
 * Bulk add: N customizer lines in one request. Used by the bulk-order grid
 * when the customer commits a colour×size matrix. Routes to the
 * /store/carts/:id/scp-line-items-batch endpoint which runs ONE
 * addToCartWorkflow + ONE recomputeScpCartPricing for the whole batch —
 * cutting the per-line O(N²) recompute storm down to O(N).
 *
 * `safe` variant returns a discriminated union so the caller can render the
 * failure inline rather than throwing across the customizer's submit
 * boundary.
 */
export async function addScpLineItemsBatchSafe(input: {
  countryCode: string
  items: Array<{
    variantId: string
    quantity: number
    metadata?: Record<string, unknown>
    printSizeId: ScpPrintSizeId
  }>
  /** The design's sideLayouts, sent once for every line (left out of each line's customizerDesign). */
  sharedSideLayouts?: unknown[]
}): Promise<
  | { ok: true; itemsAdded: number; itemsAfter: number }
  | { ok: false; error: string }
> {
  const { countryCode, items, sharedSideLayouts } = input

  if (items.length === 0) {
    return { ok: false, error: "No items to add." }
  }
  if (items.some((it) => !it.variantId)) {
    return { ok: false, error: "Missing variant id on one or more items." }
  }

  const cart = await getOrSetCart(countryCode)
  if (!cart?.id) {
    return { ok: false, error: "Error retrieving or creating cart." }
  }

  cartDebug("addScpLineItemsBatch:start", {
    cartId: cart.id,
    item_count: items.length,
  })

  try {
    const raw = await postJsonMedusa(`/store/carts/${cart.id}/scp-line-items-batch`, {
      items: items.map((it) => ({
        variant_id: it.variantId,
        quantity: it.quantity,
        metadata: it.metadata ?? {},
        scp_print: {
          version: SCP_PRINT_PRICING_VERSION,
          print_size_id: it.printSizeId,
        },
      })),
      ...(sharedSideLayouts ? { shared_side_layouts: sharedSideLayouts } : {}),
    })
    const response = (raw ?? {}) as {
      ok?: boolean
      cart_id?: string
      items_added?: number
      items_after?: number
    }
    const itemsAdded = typeof response.items_added === "number" ? response.items_added : items.length
    const itemsAfter = typeof response.items_after === "number" ? response.items_after : itemsAdded
    cartDebug("addScpLineItemsBatch:success", {
      cartId: cart.id,
      itemsAdded,
    })
    updateTag("cart")
    return { ok: true, itemsAdded, itemsAfter }
  } catch (error) {
    cartDebug("addScpLineItemsBatch:failed", {
      cartId: cart.id,
      message: error instanceof Error ? error.message : "unknown",
    })
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Could not add these items to your cart right now.",
    }
  }
}

/**
 * Add a configured bundle. The backend builds every line's decoration +
 * pricing from the bundle row (POST /store/carts/:id/bundle-items) — the
 * wizard only says which item, which garment choice, and which variants.
 */
export async function addBundleToCartSafe(input: {
  countryCode: string
  bundleHandle: string
  artworkUrl: string | null
  notes: string | null
  items: Array<{
    bundleItemId: string
    productHandle: string
    lines: Array<{ variantId: string; quantity: number }>
  }>
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const cart = await getOrSetCart(input.countryCode)
  if (!cart?.id) {
    return { ok: false, error: "Error retrieving or creating cart." }
  }
  try {
    await postJsonMedusa(`/store/carts/${cart.id}/bundle-items`, {
      bundle_handle: input.bundleHandle,
      artwork_url: input.artworkUrl,
      notes: input.notes,
      items: input.items.map((it) => ({
        bundle_item_id: it.bundleItemId,
        product_handle: it.productHandle,
        lines: it.lines.map((l) => ({ variant_id: l.variantId, quantity: l.quantity })),
      })),
    })
    updateTag("cart")
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Could not add this pack to your cart right now.",
    }
  }
}

/**
 * Add team-store items at the store's fixed price. The backend reads price,
 * design and store from its own rows (POST /store/carts/:id/team-store-items)
 * and refuses a cart that holds anything else.
 */
export async function addTeamStoreItemsToCart(input: {
  countryCode: string
  teamStoreId: string
  handle: string
  lines: Array<{ itemId: string; variantId: string; quantity: number; names?: string[] }>
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const cart = await getOrSetCart(input.countryCode)
  if (!cart?.id) return { ok: false, error: "Error retrieving or creating cart." }
  try {
    const password = await getTeamStorePassword(input.handle)
    await postJsonMedusa(`/store/carts/${cart.id}/team-store-items`, {
      team_store_id: input.teamStoreId,
      ...(password ? { password } : {}),
      lines: input.lines.map((l) => ({
        item_id: l.itemId,
        variant_id: l.variantId,
        quantity: l.quantity,
        ...(l.names?.length ? { names: l.names } : {}),
      })),
    }, await leadRelayHeaders({ botCheck: false })) // the shopper's IP, for the password guess limit
    updateTag("cart")
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.message ? error.message : "Could not add these to your cart right now.",
    }
  }
}

/**
 * In-place design update for a set of existing cart lines that share a
 * customizer design-group. The artwork/text/positions change but the line
 * ids, variants, and quantities are preserved — so created_at, manual
 * adjustments, and downstream order references stay intact.
 *
 * Backed by POST /store/carts/:id/scp-update-design which rewrites
 * `customizerDesign` + `customizerDesign.pricing.server` on each line and
 * then triggers cross-cart bulk-tier aggregation. Use this from the
 * "Edit design from cart" flow instead of the delete-and-recreate path.
 */
export async function updateScpDesignInCart(input: {
  lineIds: string[]
  /** Full new CustomizerMetadata payload (no variantId — that stays on the line). */
  customizerDesign: Record<string, unknown>
  printSizeId: ScpPrintSizeId
  productHandle?: string
  productTitle?: string
}): Promise<{
  ok: true
  updated_line_ids: string[]
  skipped_line_ids: string[]
} | { ok: false; error: string }> {
  const { lineIds, customizerDesign, printSizeId, productHandle, productTitle } =
    input

  if (!lineIds.length) {
    return { ok: false, error: "No cart lines to update." }
  }

  const cartId = await getCartId()
  if (!cartId) {
    return { ok: false, error: "Missing cart — open the cart and try again." }
  }

  try {
    const result = await postJsonMedusa(
      `/store/carts/${cartId}/scp-update-design`,
      {
        line_ids: lineIds,
        customizer_design: customizerDesign,
        scp_print: {
          version: SCP_PRINT_PRICING_VERSION,
          print_size_id: printSizeId,
        },
        ...(productHandle ? { product_handle: productHandle } : {}),
        ...(productTitle ? { product_title: productTitle } : {}),
      }
    )
    updateTag("cart")
    return {
      ok: true,
      updated_line_ids: ((result as { updated_line_ids?: unknown })
        ?.updated_line_ids as string[] | undefined) ?? [],
      skipped_line_ids: ((result as { skipped_line_ids?: unknown })
        ?.skipped_line_ids as string[] | undefined) ?? [],
    }
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Could not update the design on these cart lines.",
    }
  }
}

/**
 * Server-priced embroidery line. Mirrors `addScpLineItemToCart` — pricing
 * comes from the rate card (single price level), unit_price is the per-
 * garment decoration cost plus an amortised slice of the per-design
 * digitizing fee. Designs above the auto-priced cap are rejected by the
 * backend; callers should also gate the UI on `requiresQuote` so the user
 * sees a quote CTA instead of a 400.
 */
export async function addEmbroideryLineItemToCart(input: {
  variantId: string
  quantity: number
  countryCode: string
  metadata?: Record<string, unknown>
  stitchCount: number
  /** Defaults to true; set false on reorders so the digitizing fee isn't re-charged. */
  includeDigitizing?: boolean
  /** Where the embroidery sits — "both" doubles the decoration cost. Defaults to "front". */
  placement?: "front" | "back" | "left" | "right" | "both"
}) {
  const {
    variantId,
    quantity,
    countryCode,
    metadata,
    stitchCount,
    includeDigitizing = true,
    placement = "front",
  } = input

  if (!variantId) throw new Error("Missing variant ID when adding to cart")

  const cart = await getOrSetCart(countryCode)
  if (!cart?.id) throw new Error("Error retrieving or creating cart")

  cartDebug("addEmbroideryLineItemToCart:start", {
    cartId: cart.id,
    variantId,
    quantity,
    stitchCount,
    placement,
  })

  try {
    await postJsonMedusa(`/store/carts/${cart.id}/embroidery-line-items`, {
      variant_id: variantId,
      quantity,
      metadata: metadata ?? {},
      embroidery: {
        version: 1,
        stitch_count: stitchCount,
        include_digitizing: includeDigitizing,
        placement,
      },
    })
    cartDebug("addEmbroideryLineItemToCart:success", { cartId: cart.id })
  } catch (error) {
    cartDebug("addEmbroideryLineItemToCart:failed", {
      cartId: cart.id,
      message: error instanceof Error ? error.message : "unknown",
    })
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Could not add this embroidery item to your cart. Please try again."
    throw new Error(message)
  }

  updateTag("cart")
  cartDebug("addEmbroideryLineItemToCart:done", { cartId: cart.id })
}

export async function addEmbroideryLineItemToCartSafe(input: {
  variantId: string
  quantity: number
  countryCode: string
  metadata?: Record<string, unknown>
  stitchCount: number
  includeDigitizing?: boolean
  placement?: "front" | "back" | "left" | "right" | "both"
}): Promise<AddToCartResult> {
  try {
    await addEmbroideryLineItemToCart(input)
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Could not add this embroidery item to your cart right now.",
    }
  }
}

export async function updateLineItem({
  lineId,
  quantity,
}: {
  lineId: string
  quantity: number
}) {
  if (!lineId) {
    throw new Error("Missing lineItem ID when updating line item")
  }

  const cartId = await getCartId()
  if (!cartId) {
    throw new Error("Missing cart ID when updating line item")
  }

  const refused = await sdk.store.cart
    .updateLineItem(cartId, lineId, { quantity }, {}, await getAuthHeaders())
    .then(() => null)
    .catch(actionError)
  if (refused) return refused.error
  // Re-aggregate after the qty change so other eligible lines reflect the
  // new tier (e.g. crossing the 50→100 boundary by bumping a line). Runs
  // synchronously before revalidation so the cart refetch sees the new
  // prices in the same request cycle.
  //
  // Medusa core keeps the custom unit_price at the new quantity, so if the
  // full recompute fails (lock timeout) a reduce 100→5 would leave 5 units at
  // the 100+ price. Fall back to re-pricing just this line at its own
  // quantity; if that fails too, tell the customer (review 1-7). Returned as
  // a message, not thrown: Next masks thrown messages in production.
  let message: string | undefined
  if (!(await recomputeScpCart(cartId))) {
    const ok = await recomputeScpCart(cartId, { line_ids: [lineId], per_line: true })
    if (!ok) {
      message =
        "Quantity updated, but the price could not be refreshed. Reload the cart to see the current price."
    }
  }
  updateTag("cart")
  return message
}

export async function deleteLineItem(lineId: string) {
  if (!lineId) {
    throw new Error("Missing lineItem ID when deleting line item")
  }

  const cartId = await getCartId()
  if (!cartId) {
    throw new Error("Missing cart ID when deleting line item")
  }

  const deleteResp = await sdk.store.cart
    .deleteLineItem(cartId, lineId, {}, await getAuthHeaders())
    .catch((error) => {
      // Already gone (a second save of a Studio edit, another tab): that is what the caller wanted.
      if ((error as { status?: unknown } | null)?.status === 404) return "gone" as const
      return medusaError(error)
    })
  if (deleteResp === "gone") {
    updateTag("cart")
    return
  }
  // After removing a line the aggregated tier may drop (e.g. 101 → 41 units
  // moves the cart back to the 20-49 tier). Recompute synchronously so the
  // cart UI sees the updated unit prices on the next fetch.
  //
  // Skip the recompute round-trip entirely when the delete emptied the cart.
  // With zero remaining items there's nothing to aggregate or re-tier, so the
  // backend recompute would do 2 graph queries and return an empty result.
  // Saves ~1 round-trip + 2 graph queries on the common "remove the last item"
  // path. Any non-empty remaining cart must still recompute because a single
  // surviving line may need to drop tier (e.g. was priced at the 100+ tier
  // when aggregated with the deleted line).
  const remainingItems = Array.isArray(
    (deleteResp as { parent?: { items?: unknown[] } } | undefined)?.parent?.items
  )
    ? (deleteResp as { parent: { items: unknown[] } }).parent.items.length
    : null
  if (remainingItems === null || remainingItems > 0) {
    await recomputeScpCart(cartId)
  }
  updateTag("cart")
}

export async function enrichLineItems(
  lineItems:
    | HttpTypes.StoreCartLineItem[]
    | HttpTypes.StoreOrderLineItem[]
    | null,
  regionId: string
) {
  if (!lineItems) return []

  // One row per size/design can repeat the same product_id 100+ times. Passing
  // duplicate ids balloons the list API query and can 414/fail checkout RSC.
  const uniqueIds = Array.from(
    new Set(
      lineItems
        .map((lineItem) => lineItem.product_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  )

  let products: Awaited<ReturnType<typeof getProductsById>> | null = null
  try {
    if (uniqueIds.length && regionId) {
      products = await getProductsById({ ids: uniqueIds, regionId })
    }
  } catch {
    products = null
  }

  if (!lineItems.length) {
    return []
  }

  // If the catalog fetch failed, keep checkout alive with unenriched lines
  // rather than returning [] (which would wipe the cart UI).
  if (!products || products.length === 0) {
    return lineItems as HttpTypes.StoreCartLineItem[]
  }

  // Const-bind for the closure: TS doesn't carry `let`-narrowing into the
  // map callback since the binding is technically reassignable from outside.
  const productCatalog = products

  // Enrich line items with product and variant information
  const enrichedItems = lineItems.map((item) => {
    const product = productCatalog.find((p: any) => p.id === item.product_id)
    const variant = product?.variants?.find(
      (v: any) => v.id === item.variant_id
    )

    // If product or variant is not found, return the original item
    if (!product || !variant) {
      return item
    }

    // If product and variant are found, enrich the item
    return {
      ...item,
      variant: {
        ...variant,
        product: omit(product, "variants"),
      },
    }
  }) as HttpTypes.StoreCartLineItem[]

  // Safeguard: check serialized size to catch regressions early.
  // If enrichedItems exceed 5MB when serialized, the RSC serialization
  // will likely fail when Next.js tries to send this to the client.
  // Root cause: commit 6a66793 added experimental.serverActions.bodySizeLimit
  // to 10mb to handle large carts. If this warning triggers frequently, the
  // 10mb config may need to be increased further.
  try {
    const serialized = JSON.stringify(enrichedItems)
    const sizeInBytes = Buffer.byteLength(serialized, "utf-8")
    const sizeInMb = sizeInBytes / (1024 * 1024)

    if (sizeInMb > 5) {
       
      console.warn(
        `[cart-serialization-warning] enrichLineItems returned ${lineItems.length} items ` +
          `serializing to ${sizeInMb.toFixed(2)}MB (threshold: 5MB). ` +
          `Cart page may hit RSC serialization limit (10MB). ` +
          `If this occurs frequently, increase experimental.serverActions.bodySizeLimit in next.config.js. ` +
          `Line count: ${lineItems.length}, Product count (unique): ${uniqueIds.length}`
      )
    }
  } catch {
    // Serialization check itself failed; continue anyway (don't break the cart)
  }

  return enrichedItems
}

export async function setShippingMethod({
  cartId,
  shippingMethodId,
}: {
  cartId: string
  shippingMethodId: string
}) {
  return sdk.store.cart
    .addShippingMethod(
      cartId,
      { option_id: shippingMethodId },
      {},
      await getAuthHeaders()
    )
    .then(() => {
      updateTag("cart")
      revalidateTag("shipping", "max")
    })
    .catch((err) => {
      console.error("[setShippingMethod] failed", {
        cartId,
        shippingMethodId,
        message: err?.message,
        status: err?.status,
      })
      return medusaError(err)
    })
}

/**
 * A server action's thrown message is hidden in production ("Minified React
 * error #441"), so the backend's reason (PO balance, account limit, minimums)
 * never reached the customer. Checkout actions return it instead; callers
 * wrap them in `orThrow` (lib/util/action-result.ts).
 */
function actionError(error: unknown): { error: string } {
  try {
    medusaError(error)
  } catch (e) {
    return { error: e instanceof Error && e.message ? e.message : "Something went wrong. Please try again." }
  }
  return { error: "Something went wrong. Please try again." }
}

/**
 * Takes only the two ids the SDK reads. The whole cart (every line's design
 * data) used to ride along as the action argument, and a big cart could pass
 * the server-action body limit (413).
 */
export async function initiatePaymentSession(
  cart: { id: string; payment_collection?: { id: string } | null },
  data: {
    provider_id: string
    context?: Record<string, unknown>
  }
) {
  return sdk.store.payment
    .initiatePaymentSession(cart as HttpTypes.StoreCart, data, {}, await getAuthHeaders())
    .then((resp) => {
      updateTag("cart")
      return resp
    })
    .catch((error) => {
      // A refused price is repriced by the backend: show the new total.
      updateTag("cart")
      return actionError(error)
    })
}

/** null, or { error } with the reason: a thrown message is hidden in production. */
export async function applyPromotions(codes: string[]): Promise<{ error: string } | null> {
  try {
    // updateCart refreshes the cart and turns the API refusal into a clean message.
    await updateCart({ promo_codes: codes })
    return null
  } catch (e) {
    return { error: e instanceof Error && e.message ? e.message : "We couldn't apply that code. Please try again." }
  }
}

function trimFormField(entry: FormDataEntryValue | null): string {
  if (typeof entry !== "string") {
    return ""
  }
  return entry.trim()
}

// TODO: Pass a POJO instead of a form entity here
export async function setAddresses(currentState: unknown, formData: FormData) {
  try {
    if (!formData) {
      throw new Error("No form data found when setting addresses")
    }
    const cartId = await getCartId()
    if (!cartId) {
      throw new Error("No existing cart found when setting addresses")
    }

    const data = {
      shipping_address: {
        first_name: formData.get("shipping_address.first_name"),
        last_name: formData.get("shipping_address.last_name"),
        address_1: formData.get("shipping_address.address_1"),
        address_2: trimFormField(formData.get("shipping_address.address_2")),
        company: formData.get("shipping_address.company"),
        postal_code: formData.get("shipping_address.postal_code"),
        city: formData.get("shipping_address.city"),
        country_code: formData.get("shipping_address.country_code"),
        province: formData.get("shipping_address.province"),
        phone: formData.get("shipping_address.phone"),
      },
      email: formData.get("email"),
    } as any

    const sameAsBilling = formData.get("same_as_billing")
    if (sameAsBilling === "on") data.billing_address = data.shipping_address

    if (sameAsBilling !== "on")
      data.billing_address = {
        first_name: formData.get("billing_address.first_name"),
        last_name: formData.get("billing_address.last_name"),
        address_1: formData.get("billing_address.address_1"),
        address_2: trimFormField(formData.get("billing_address.address_2")),
        company: formData.get("billing_address.company"),
        postal_code: formData.get("billing_address.postal_code"),
        city: formData.get("billing_address.city"),
        country_code: formData.get("billing_address.country_code"),
        province: formData.get("billing_address.province"),
        phone: formData.get("billing_address.phone"),
      }
    await updateCart(data)
  } catch (e: any) {
    return e.message
  }

  redirect(
    `/${formData.get("shipping_address.country_code")}/checkout?step=delivery`
  )
}

export async function placeOrder() {
  const cartId = await getCartId()
  if (!cartId) {
    throw new Error("No existing cart found when placing an order")
  }

  const cartRes = await sdk.store.cart
    .complete(cartId, {}, await getAuthHeaders())
    .then((cartRes) => {
      updateTag("cart")
      return cartRes
    })
    .catch(actionError)
  if (!("type" in cartRes)) return cartRes

  if (cartRes.type === "order") {
    const countryCode =
      cartRes.order.shipping_address?.country_code?.toLowerCase()
    await removeCartId()
    redirect(`/${countryCode}/order/confirmed/${cartRes?.order.id}`)
  }

  // Not an order (e.g. the payment wasn't authorised): say why instead of nothing.
  return { error: cartRes.error?.message || "We couldn't place your order. Please check your payment and try again." }
}

/**
 * Updates the countrycode param and revalidates the regions cache
 * @param regionId
 * @param countryCode
 */
export async function updateRegion(countryCode: string, currentPath: string) {
  const cartId = await getCartId()
  const region = await getRegion(countryCode)

  if (!region) {
    throw new Error(`Region not found for country code: ${countryCode}`)
  }

  if (cartId) {
    await updateCart({ region_id: region.id })
    updateTag("cart")
  }

  revalidateTag("regions", "max")
  revalidateTag("products", "max")

  redirect(`/${countryCode}${currentPath}`)
}

export type SavedCartLineInput = {
  variant_id: string
  quantity: number
  metadata?: Record<string, unknown>
}

export async function replaceCartWithSavedItems({
  countryCode,
  items,
}: {
  countryCode: string
  items: SavedCartLineInput[]
}) {
  if (!countryCode) {
    throw new Error("Missing country code when restoring a saved cart")
  }

  const sanitizedItems = items
    .filter((item) => item?.variant_id && Number(item.quantity) > 0)
    .map((item) => ({
      variant_id: item.variant_id,
      quantity: Math.max(1, Math.floor(item.quantity)),
      metadata: item.metadata ?? {},
    }))

  if (!sanitizedItems.length) {
    throw new Error("No valid items found in saved cart")
  }

  const cart = await getOrSetCart(countryCode)
  const cartId = cart?.id

  if (!cartId) {
    throw new Error("Unable to load cart for saved cart restoration")
  }

  const currentCart = await sdk.store.cart.retrieve(cartId, {}, await getAuthHeaders())
  const currentItems = currentCart.cart.items ?? []

  for (const lineItem of currentItems) {
    await sdk.store.cart
      .deleteLineItem(cartId, lineItem.id, {}, await getAuthHeaders())
      .catch(medusaError)
  }

  for (const item of sanitizedItems) {
    const printSizeId = savedLinePrintSize(item.metadata)
    if (printSizeId) {
      await postJsonMedusa(`/store/carts/${cartId}/scp-line-items`, {
        variant_id: item.variant_id,
        quantity: item.quantity,
        metadata: item.metadata,
        scp_print: { version: SCP_PRINT_PRICING_VERSION, print_size_id: printSizeId },
      })
      continue
    }
    await sdk.store.cart
      .createLineItem(
        cartId,
        {
          variant_id: item.variant_id,
          quantity: item.quantity,
          metadata: item.metadata,
        },
        {},
        await getAuthHeaders()
      )
      .catch(medusaError)
  }

  updateTag("cart")

  return {
    success: true,
    restored_items: sanitizedItems.length,
  }
}

/**
 * Saves the customer's PO number / order reference on the cart
 * (`cart.metadata.po_number`, max 60 chars; empty clears it). Medusa's cart
 * update REPLACES metadata, so merge with what's there (`shipping_decision`
 * and friends live on the same object).
 */
export async function setCartPoNumber(
  poNumber: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cart = await retrieveCart()
  if (!cart?.id) return { ok: false, error: "Your cart has expired." }
  const value = poNumber.trim().slice(0, 60)
  const current = ((cart.metadata ?? {}) as Record<string, unknown>)
  if ((current.po_number ?? "") === value) return { ok: true }
  try {
    // "" (not omitting the key) so a clear works whether Medusa merges or replaces.
    await updateCart({ metadata: { ...current, po_number: value } })
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not save the PO number.",
    }
  }
}
