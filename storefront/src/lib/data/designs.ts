"use server"

import { sdk } from "@lib/config"
import { revalidateTag } from "next/cache"
import { cache } from "react"

import type { CustomizerMetadata } from "@modules/customizer/lib/types"
import { getAuthHeaders } from "./cookies"

export type SavedDesign = {
  id: string
  customer_id: string
  name: string
  thumbnail_url: string | null
  base_product_id: string | null
  base_variant_id: string | null
  customizer_metadata: CustomizerMetadata
  created_at: string
  updated_at: string
  /** Org the design is shared with (null = private). */
  organisation_id?: string | null
  /** False for designs shared to me by another org member. */
  can_edit?: boolean
  shared_from?: { organisation_id: string; organisation_name: string } | null
  /** Resolved from base_product_id; null when the product is gone. */
  base_product_handle?: string | null
  /** Used on an order whose artwork was approved (orders placed from a saved design only). */
  approved?: boolean
  approved_at?: string | null
}

const DESIGNS_TAG = "customer-designs"

// Per-customer data — deliberately uncached. (A previous version passed
// `next: { tags }` inside `headers`, which the Medusa SDK coerces to a junk
// HTTP header; it never did anything. DESIGNS_TAG is still used for
// router-cache revalidation after mutations below.)

export const listMyDesigns = cache(async function (
  options: { limit?: number; offset?: number } = {}
): Promise<{ designs: SavedDesign[]; count: number }> {
  const headers = await getAuthHeaders()
  if (!("authorization" in headers)) {
    return { designs: [], count: 0 }
  }

  try {
    const res = (await sdk.client.fetch("/store/customers/me/designs", {
      query: {
        limit: options.limit ?? 50,
        offset: options.offset ?? 0,
      },
      headers: { ...headers },
    })) as { designs?: SavedDesign[]; count?: number }
    return { designs: res.designs ?? [], count: res.count ?? 0 }
  } catch {
    return { designs: [], count: 0 }
  }
})

export const getMyDesign = cache(async function (
  id: string
): Promise<SavedDesign | null> {
  const headers = await getAuthHeaders()
  if (!("authorization" in headers)) {
    return null
  }
  try {
    const res = (await sdk.client.fetch(`/store/customers/me/designs/${encodeURIComponent(id)}`, {
      headers: { ...headers },
    })) as { design?: SavedDesign }
    return res.design ?? null
  } catch {
    return null
  }
})

/** Whether a signed-out shopper can save a design by email (backend GUEST_DESIGN_EMAILS_ENABLED). */
export async function guestDesignEmailsEnabled(): Promise<boolean> {
  try {
    const res = (await sdk.client.fetch("/store/designs/guest")) as { enabled?: boolean }
    return res.enabled === true
  } catch {
    return false
  }
}

/** A design saved by email (signed-out "Save to my designs"): opens with the link's key. */
export async function getGuestDesign(id: string, key: string): Promise<SavedDesign | null> {
  try {
    const res = (await sdk.client.fetch(`/store/designs/guest/${encodeURIComponent(id)}`, {
      query: { key },
    })) as { design?: SavedDesign }
    return res.design ?? null
  } catch {
    return null
  }
}

export async function createMyDesign(input: {
  name: string
  thumbnail_url?: string | null
  base_product_id?: string | null
  base_variant_id?: string | null
  customizer_metadata: CustomizerMetadata
}): Promise<{ ok: true; design: SavedDesign } | { ok: false; error: string }> {
  const headers = await getAuthHeaders()
  if (!("authorization" in headers)) {
    return { ok: false, error: "Sign in to save designs." }
  }
  try {
    const res = (await sdk.client.fetch("/store/customers/me/designs", {
      method: "POST",
      headers,
      body: {
        name: input.name,
        thumbnail_url: input.thumbnail_url ?? undefined,
        base_product_id: input.base_product_id ?? undefined,
        base_variant_id: input.base_variant_id ?? undefined,
        customizer_metadata: input.customizer_metadata,
      },
    })) as { design: SavedDesign }
    revalidateTag(DESIGNS_TAG, "max")
    return { ok: true, design: res.design }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to save design.",
    }
  }
}

export async function updateMyDesign(
  id: string,
  input: {
    name?: string
    thumbnail_url?: string | null
    customizer_metadata?: CustomizerMetadata
  }
): Promise<{ ok: true; design: SavedDesign } | { ok: false; error: string }> {
  const headers = await getAuthHeaders()
  if (!("authorization" in headers)) {
    return { ok: false, error: "Sign in to update designs." }
  }
  try {
    const res = (await sdk.client.fetch(
      `/store/customers/me/designs/${encodeURIComponent(id)}`,
      {
        method: "POST",
        headers,
        body: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.thumbnail_url !== undefined
            ? { thumbnail_url: input.thumbnail_url }
            : {}),
          ...(input.customizer_metadata !== undefined
            ? { customizer_metadata: input.customizer_metadata }
            : {}),
        },
      }
    )) as { design: SavedDesign }
    revalidateTag(DESIGNS_TAG, "max")
    return { ok: true, design: res.design }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update design.",
    }
  }
}

export async function renameMyDesign(
  id: string,
  name: string
): Promise<{ ok: true; design: SavedDesign } | { ok: false; error: string }> {
  const headers = await getAuthHeaders()
  if (!("authorization" in headers)) {
    return { ok: false, error: "Sign in to update designs." }
  }
  try {
    const res = (await sdk.client.fetch(
      `/store/customers/me/designs/${encodeURIComponent(id)}`,
      {
        method: "POST",
        headers,
        body: { name },
      }
    )) as { design: SavedDesign }
    revalidateTag(DESIGNS_TAG, "max")
    return { ok: true, design: res.design }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to rename design.",
    }
  }
}

export async function deleteMyDesign(
  id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const headers = await getAuthHeaders()
  if (!("authorization" in headers)) {
    return { ok: false, error: "Sign in to delete designs." }
  }
  try {
    await sdk.client.fetch(`/store/customers/me/designs/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers,
    })
    revalidateTag(DESIGNS_TAG, "max")
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to delete design.",
    }
  }
}

/** Share a design with one of my organisations, or pass null to make it private. Owner only. */
export async function shareMyDesign(
  id: string,
  organisationId: string | null
): Promise<{ ok: true; design: SavedDesign } | { ok: false; error: string }> {
  const headers = await getAuthHeaders()
  if (!("authorization" in headers)) {
    return { ok: false, error: "Sign in to share designs." }
  }
  try {
    const res = (await sdk.client.fetch(
      `/store/customers/me/designs/${encodeURIComponent(id)}`,
      { method: "POST", headers, body: { organisation_id: organisationId } }
    )) as { design: SavedDesign }
    revalidateTag(DESIGNS_TAG, "max")
    return { ok: true, design: res.design }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to share design.",
    }
  }
}
