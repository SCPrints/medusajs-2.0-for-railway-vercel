type AddressLike = {
  address_1?: string | null
  address_2?: string | null
  city?: string | null
  province?: string | null
  postal_code?: string | null
  country_code?: string | null
}

/**
 * The unit on the street line, first, the Australian way: "3" + "12 Smith St"
 * → "3/12 Smith St", "Unit 3" → "Unit 3, 12 Smith St". On its own line under
 * the street, staff missed it (Collins, 11 Dec 2026).
 */
export function streetLine(a: AddressLike): string {
  const street = (a.address_1 ?? "").trim()
  const unit = (a.address_2 ?? "").trim()
  if (!unit || !street) return street || unit
  return /^\d+[a-z]?$/i.test(unit) ? `${unit}/${street}` : `${unit}, ${street}`
}

/** Google Maps search for the whole address, to check it before sending. */
export function mapsUrl(a: AddressLike): string {
  const q = [streetLine(a), a.city, a.province, a.postal_code, a.country_code?.toUpperCase()]
    .map((s) => (s ?? "").trim())
    .filter(Boolean)
    .join(", ")
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
}
