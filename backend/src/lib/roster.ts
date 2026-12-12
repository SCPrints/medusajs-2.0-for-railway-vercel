/**
 * Organisation roster ("People"): the garment groups a person has a size for,
 * the compact copy an order carries (`metadata.roster`), packing choices and
 * packing-label rows. Pure — no @medusajs/framework import — so the admin
 * bundle can use it too.
 */

/** The fixed set of size slots on a roster member. One file owns it. */
import { cleanNamesNumbers, type NamesNumbers } from "./names-numbers"

export const ROSTER_GARMENT_GROUPS = [
  { key: "tops", label: "Tops" },
  { key: "bottoms", label: "Bottoms" },
  { key: "headwear", label: "Headwear" },
] as const

export type RosterGarmentGroup = (typeof ROSTER_GARMENT_GROUPS)[number]["key"]
export type RosterSizes = Partial<Record<RosterGarmentGroup, string>>

const GROUP_KEYS = ROSTER_GARMENT_GROUPS.map((g) => g.key) as RosterGarmentGroup[]

export const PACKING_OPTIONS = [
  { key: "bulk", label: "All together" },
  { key: "by_size", label: "Sorted by size" },
  { key: "by_unit", label: "Sorted by unit / team" },
  { key: "individual", label: "Bagged and labelled per person" },
] as const

export type PackingChoice = (typeof PACKING_OPTIONS)[number]["key"]

export const isPackingChoice = (v: unknown): v is PackingChoice =>
  PACKING_OPTIONS.some((o) => o.key === v)

export const packingLabel = (v: unknown): string =>
  PACKING_OPTIONS.find((o) => o.key === v)?.label ?? "All together"

/**
 * Which size slot a garment uses, from its product type / title. null = no
 * per-person size (bags, bottles, stickers).
 * "shorts?(?!\s*sleeve)" so "Short Sleeve Tee" is a top, not shorts.
 */
export function garmentGroupFor(typeOrTitle: string | null | undefined): RosterGarmentGroup | null {
  const s = String(typeOrTitle ?? "").toLowerCase()
  if (!s.trim()) return "tops"
  if (/\b(caps?|hats?|beanies?|visors?|bucket|headwear|snapback|trucker)\b/.test(s)) return "headwear"
  if (/\b(bags?|totes?|backpacks?|bottles?|stickers?|towels?|aprons?|socks?|stubby|mugs?)\b/.test(s)) return null
  if (/\b(shorts?(?!\s*sleeve)|pants?|trousers?|skirts?|leggings?|joggers?|trackpants?|jeans|skorts?)\b/.test(s)) return "bottoms"
  return "tops"
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string" && typeof v !== "number") return null
  const s = String(v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max)
  return s || null
}

export function cleanRosterSizes(raw: unknown): RosterSizes {
  const out: RosterSizes = {}
  if (!raw || typeof raw !== "object") return out
  for (const key of GROUP_KEYS) {
    const v = text((raw as Record<string, unknown>)[key], 20)
    if (v) out[key] = v
  }
  return out
}

export type RosterMemberInput = {
  name: string
  unit: string | null
  number: string | null
  sizes: RosterSizes
  notes: string | null
  /** Where their order link is emailed. Lower-case; null = none. */
  email: string | null
  is_active: boolean
}

/** A plausible email address, lower-cased, or null. Not a full RFC check: Resend rejects the rest. */
export function cleanEmail(raw: unknown): string | null {
  const v = typeof raw === "string" ? raw.trim().toLowerCase() : ""
  return v.length <= 200 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/.test(v) ? v : null
}

/**
 * Clean one incoming roster row. null when it has neither a name nor an email
 * (someone added by email alone gives their name on their order link).
 */
export function cleanRosterMember(raw: unknown): RosterMemberInput | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const name = text(r.name, 120)
  const email = cleanEmail(r.email)
  if (!name && !email) return null
  return {
    name: name ?? "",
    unit: text(r.unit, 80),
    number: text(r.number, 12),
    sizes: cleanRosterSizes(r.sizes),
    notes: text(r.notes, 300),
    email,
    is_active: r.is_active !== false,
  }
}

export const ROSTER_MAX_MEMBERS = 1000

/**
 * Pair each uploaded row with the person already on the roster: same email,
 * or same name where either has no email. Each existing person pairs once.
 */
export function matchRoster(
  existing: Array<{ id: string; name: string; email: string | null }>,
  members: RosterMemberInput[]
): { updates: Array<RosterMemberInput & { id: string }>; creates: RosterMemberInput[]; removeIds: string[] } {
  const used = new Set<string>()
  const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase()
  const take = (pred: (e: (typeof existing)[number]) => boolean) => {
    const hit = existing.find((e) => !used.has(e.id) && pred(e))
    if (hit) used.add(hit.id)
    return hit
  }
  const updates: Array<RosterMemberInput & { id: string }> = []
  const creates: RosterMemberInput[] = []
  for (const m of members) {
    const hit =
      (m.email ? take((e) => norm(e.email) === norm(m.email)) : undefined) ??
      (norm(m.name) ? take((e) => (!e.email || !m.email) && norm(e.name) === norm(m.name)) : undefined)
    if (hit) updates.push({ ...m, id: hit.id })
    else creates.push(m)
  }
  return { updates, creates, removeIds: existing.filter((e) => !used.has(e.id)).map((e) => e.id) }
}

// ── The copy an order carries ───────────────────────────────────────────────

export type OrderRosterPerson = {
  name: string
  unit: string | null
  number: string | null
  sizes: RosterSizes
}

export type OrderRoster = { people: OrderRosterPerson[]; total: number; truncated: boolean }

/** A cart / order must stay small: at most this many people ride along. */
export const ORDER_ROSTER_MAX_PEOPLE = 400

/**
 * Compact roster for `cart.metadata.roster` / `order.metadata.roster`. Also
 * the cleaner for a value read back from a cart (the browser can write cart
 * metadata, so it is never trusted as-is). null when there is nobody.
 */
export function compactOrderRoster(people: unknown): OrderRoster | null {
  const list = Array.isArray(people)
    ? people
    : Array.isArray((people as { people?: unknown } | null)?.people)
    ? ((people as { people: unknown[] }).people)
    : []
  const cleaned: OrderRosterPerson[] = []
  for (const raw of list) {
    const m = cleanRosterMember(raw)
    if (m) cleaned.push({ name: m.name, unit: m.unit, number: m.number, sizes: m.sizes })
  }
  if (cleaned.length === 0) return null
  return {
    people: cleaned.slice(0, ORDER_ROSTER_MAX_PEOPLE),
    total: cleaned.length,
    truncated: cleaned.length > ORDER_ROSTER_MAX_PEOPLE,
  }
}

/**
 * The cart's list plus new people, without repeats. A cart can hold several
 * team adds (a range order, gift links, starter packs): each must keep the
 * people the others brought.
 */
export function mergeOrderRoster(existing: unknown, people: unknown): OrderRoster | null {
  const key = (p: OrderRosterPerson) => `${p.name.toLowerCase()}|${p.unit ?? ""}|${p.number ?? ""}`
  const kept = compactOrderRoster(existing)?.people ?? []
  const seen = new Set(kept.map(key))
  const fresh = (compactOrderRoster(people)?.people ?? []).filter((p) => !seen.has(key(p)) && seen.add(key(p)))
  return compactOrderRoster([...kept, ...fresh])
}

export type TeamOrderMeta = {
  organisation_id: string | null
  roster: OrderRoster | null
  packing: PackingChoice | null
  personalisation_requested: boolean
  /** Names / numbers the customer chose and paid for (sizes). null = none / unpriced request. */
  names_numbers: NamesNumbers | null
}

/** The team-order keys of a cart's / order's metadata, cleaned. */
export function teamOrderFromMetadata(meta: unknown): TeamOrderMeta {
  const m = meta && typeof meta === "object" ? (meta as Record<string, unknown>) : {}
  const roster = compactOrderRoster(m.roster)
  // "Bagged per person" needs people; without them it falls back to bulk.
  const packing = isPackingChoice(m.packing) ? (m.packing === "individual" && !roster ? "bulk" : m.packing) : null
  return {
    organisation_id: typeof m.organisation_id === "string" && m.organisation_id ? m.organisation_id.slice(0, 80) : null,
    roster,
    packing,
    personalisation_requested: m.personalisation_requested === true,
    names_numbers: cleanNamesNumbers(m.names_numbers),
  }
}

// ── Packing labels ──────────────────────────────────────────────────────────

const SIZE_ORDER = ["4xs", "3xs", "xxs", "2xs", "xs", "s", "m", "l", "xl", "xxl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl"]
export const sizeRank = (s: string | undefined): number => {
  const k = String(s ?? "").trim().toLowerCase()
  const i = SIZE_ORDER.indexOf(k)
  if (i >= 0) return i
  const n = Number.parseFloat(k)
  return Number.isFinite(n) ? 100 + n : 1000
}

export const PACKING_LABEL_HEADERS = ["Name", "Unit / team", "Number", ...ROSTER_GARMENT_GROUPS.map((g) => g.label)]

/**
 * One row per person for the packing-label CSV, in the order the packer
 * works: by unit then name (by_unit / individual), by top size then name
 * (by_size), or as entered (bulk).
 */
/**
 * Who a cart / order line is for, as "Name", "Name (#7)" or "Name ×2":
 * uniform allowance picks and group order sizes. [] for an ordinary line.
 */
export function lineNamesFromMetadata(meta: unknown): string[] {
  const m = meta && typeof meta === "object" ? (meta as Record<string, unknown>) : {}
  const list = Array.isArray(m.allowance_people)
    ? m.allowance_people
    : Array.isArray(m.group_order_participants)
    ? m.group_order_participants
    : []
  return list.flatMap((p) => {
    const r = p && typeof p === "object" ? (p as Record<string, unknown>) : {}
    const name = text(r.name, 120)
    if (!name) return []
    const qty = Math.max(1, Math.floor(Number(r.quantity) || 1))
    const no = text(r.player_number, 12)
    const onIt = text(r.print_name, 30)
    return [`${name}${no ? ` (#${no})` : ""}${onIt ? `: "${onIt}"` : ""}${qty > 1 ? ` ×${qty}` : ""}`]
  })
}

export function packingLabelRows(roster: OrderRoster | null, packing: PackingChoice | null): string[][] {
  const people = [...(roster?.people ?? [])]
  const byName = (a: OrderRosterPerson, b: OrderRosterPerson) => a.name.localeCompare(b.name)
  if (packing === "by_unit" || packing === "individual") {
    people.sort((a, b) => (a.unit ?? "~").localeCompare(b.unit ?? "~") || byName(a, b))
  } else if (packing === "by_size") {
    people.sort((a, b) => sizeRank(a.sizes.tops) - sizeRank(b.sizes.tops) || byName(a, b))
  }
  return people.map((p) => [p.name, p.unit ?? "", p.number ?? "", ...GROUP_KEYS.map((k) => p.sizes[k] ?? "")])
}
