import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { Modules } from "@medusajs/framework/utils"

import { DESIGNS_MODULE } from "../modules/designs"
import { findCustomerIdByEmail } from "./customer-fill"

/**
 * "Save to my designs" for a shopper who isn't signed in: they give an email
 * and we send a private link back to the design (store/designs/guest). 4 of
 * the 24 Studio shoppers who left the quantity step between 18 Nov and
 * 12 Dec 2026 clicked Save, were told to sign in, and left.
 *
 * Anyone can type any address, so: only through the storefront relay, flagged
 * bots get nothing, and the caps below.
 */
export const GUEST_DESIGNS_PER_EMAIL_PER_DAY = 5
export const GUEST_DESIGNS_PER_IP_PER_HOUR = 10

export const normGuestEmail = (v: unknown): string =>
  typeof v === "string" ? v.trim().toLowerCase() : ""

export const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex")

/** The link's key and the hash we keep (the link itself is never stored). */
export function newGuestKey(): { key: string; hash: string } {
  const key = randomBytes(24).toString("base64url")
  return { key, hash: sha256(key) }
}

export function guestKeyMatches(hash: string | null | undefined, key: unknown): boolean {
  if (!hash || typeof key !== "string" || !key) return false
  const a = Buffer.from(sha256(key), "hex")
  const b = Buffer.from(hash, "hex")
  return a.length === b.length && timingSafeEqual(a, b)
}

/** The design on its garment page. Null when STOREFRONT_URL is unset. */
export function guestDesignUrl(handle: string, id: string, key: string): string | null {
  const shop = process.env.STOREFRONT_URL?.replace(/\/+$/, "")
  if (!shop || !handle) return null
  const cc = process.env.STOREFRONT_DEFAULT_COUNTRY_CODE
  return `${shop}${cc ? `/${cc}` : ""}/products/${encodeURIComponent(handle)}?design=${encodeURIComponent(id)}&key=${encodeURIComponent(key)}`
}

/** Why this send is refused, or null. */
export function guestSendBlocked(sentToEmailLastDay: number, sentFromIpLastHour: number): string | null {
  if (sentToEmailLastDay >= GUEST_DESIGNS_PER_EMAIL_PER_DAY) {
    return "We've already emailed a few designs to this address today. Check your inbox, or try again tomorrow."
  }
  if (sentFromIpLastHour >= GUEST_DESIGNS_PER_IP_PER_HOUR) {
    return "Too many designs sent from here in the last hour. Please try again later."
  }
  return null
}

/**
 * Copies this customer's unclaimed guest designs into their designs. Only a
 * confirmed account collects them (`findCustomerIdByEmail` skips unconfirmed
 * sign-ups), the same rule as quotes. Returns how many were copied.
 */
export async function claimGuestDesigns(scope: any, customerId: string): Promise<number> {
  const customer = await scope.resolve(Modules.CUSTOMER).retrieveCustomer(customerId)
  const email = normGuestEmail(customer?.email)
  if (!email || (await findCustomerIdByEmail(scope, email)) !== customerId) return 0
  const svc = scope.resolve(DESIGNS_MODULE)
  const waiting: any[] = await svc.listGuestDesigns({ email, claimed_design_id: null }, { take: 50 })
  // shortcut: two My designs loads at the same moment could copy a row twice; upgrade to a row lock if that shows up
  for (const g of waiting) {
    const [design] = await svc.createDesigns([
      {
        customer_id: customerId,
        name: g.name,
        thumbnail_url: g.thumbnail_url,
        base_product_id: g.base_product_id,
        base_variant_id: g.base_variant_id,
        customizer_metadata: g.customizer_metadata,
      },
    ])
    await svc.updateGuestDesigns({ id: g.id, claimed_design_id: design.id })
  }
  return waiting.length
}
