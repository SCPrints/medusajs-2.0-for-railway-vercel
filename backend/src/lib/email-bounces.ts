import { ADMIN_WORKSPACE_MODULE } from "../modules/admin-workspace"

/**
 * When each address last bounced, from the suppressions Resend's bounce webhook
 * writes (api/hooks/resend). Lower-cased keys. Never throws: no answer means
 * "not bounced", so a lookup failure can't break the page asking.
 */
export async function lastBounces(container: { resolve: (k: string) => unknown }, emails: Array<string | null | undefined>): Promise<Map<string, Date>> {
  const wanted = Array.from(new Set(emails.filter((e): e is string => !!e).map((e) => e.trim().toLowerCase())))
  const out = new Map<string, Date>()
  if (!wanted.length) return out
  try {
    const rows = (await (container.resolve(ADMIN_WORKSPACE_MODULE) as any).listEmailSuppressions(
      { email: wanted, reason: "bounce" },
      { take: wanted.length * 4 }
    )) as Array<{ email: string; created_at: string | Date }>
    for (const r of rows) {
      const at = new Date(r.created_at)
      const key = r.email.toLowerCase()
      if (!out.has(key) || out.get(key)! < at) out.set(key, at)
    }
  } catch {
    // Treated as no bounces.
  }
  return out
}

/** Bounced since `since` (an invite sent or an account made before an older bounce isn't flagged). */
export const bouncedSince = (bounces: Map<string, Date>, email: string | null | undefined, since: string | Date | null | undefined): boolean => {
  const at = email ? bounces.get(email.trim().toLowerCase()) : undefined
  return !!at && (!since || at >= new Date(since))
}
