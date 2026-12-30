import { readLeadRelay } from "../../lib/lead-relay"
import { verifyStorePassword } from "./sign"

/**
 * Wrong team store passwords: 10 in 15 minutes from one visitor locks that
 * visitor (not the store) out until the 15 minutes are up. Checked before
 * scrypt, which holds the event loop for every guess.
 * shortcut: in memory on our one backend machine, cleared by a deploy; move it to Redis if the backend runs more machines.
 */
export const PASSWORD_GUESS_LIMIT = 10
export const PASSWORD_LOCKED_MESSAGE = "Too many wrong passwords. Try again in 15 minutes."
const WINDOW_MS = 15 * 60_000
const MAX_KEYS = 50_000
const wrong = new Map<string, { count: number; resetAt: number }>()

const header = (req: any, name: string): string => {
  const v = req?.headers?.[name]
  const s = Array.isArray(v) ? v[0] : v
  return typeof s === "string" ? s.trim().slice(0, 100) : ""
}

/**
 * The shopper's IP: forwarded by our storefront relay, else the header our host writes (x-forwarded-for is
 * caller-written). Only the current host's header is read: a caller could write the other one.
 */
function visitor(req: any): string {
  const hostHeader = process.env.FLY_APP_NAME ? "fly-client-ip" : "do-connecting-ip"
  return (readLeadRelay(req).ok && header(req, "x-scp-client-ip")) || header(req, hostHeader) || req?.ip || "unknown"
}

export type PasswordCheck = "ok" | "missing" | "wrong" | "locked"

export function checkStorePassword(
  store: { id: string; password_hash?: string | null },
  password: unknown,
  req: any,
  now = Date.now()
): PasswordCheck {
  if (!store.password_hash) return "ok"
  if (typeof password !== "string" || !password) return "missing"
  const key = `${store.id}|${visitor(req)}`
  const entry = wrong.get(key)
  if (entry && now >= entry.resetAt) wrong.delete(key)
  else if (entry && entry.count >= PASSWORD_GUESS_LIMIT) return "locked"

  if (verifyStorePassword(store.password_hash, password)) {
    wrong.delete(key)
    return "ok"
  }
  const current = wrong.get(key)
  if (current) current.count += 1
  else {
    if (wrong.size >= MAX_KEYS) for (const [k, v] of wrong) if (now >= v.resetAt) wrong.delete(k)
    // Still full of live entries (a flood from that many IPs): start over rather than grow without end.
    if (wrong.size >= MAX_KEYS) wrong.clear()
    wrong.set(key, { count: 1, resetAt: now + WINDOW_MS })
  }
  return "wrong"
}
