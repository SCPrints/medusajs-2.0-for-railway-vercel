import type { CustomizerMetadata } from "@modules/customizer/lib/types"

/**
 * Big vector designs keep their full `sideLayouts` in R2 and a light copy
 * inline (backend lib/side-layouts-archive.ts). Bring the full layouts back
 * for re-editing, without the archive fields so a re-save can't carry a stale
 * link. Server-side only: the bucket sends no CORS headers. Soft-fails to the
 * design as given (vector art blank on the canvas, nothing else affected).
 */
export async function restoreArchivedSideLayouts(design: CustomizerMetadata): Promise<CustomizerMetadata> {
  const url = design.sideLayouts_archived_url
  if (typeof url !== "string" || !isOwnArchiveUrl(url)) return design
  const inline = design.sideLayouts
  // Archives before 11 Dec 2026 left `[]`; later ones a light copy flagged sideLayouts_light.
  if (Array.isArray(inline) && inline.length > 0 && design.sideLayouts_light !== true) return design
  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(15_000) })
    if (!resp.ok) return design
    const parsed: unknown = await resp.json()
    const layouts = Array.isArray(parsed) ? parsed : (parsed as { sideLayouts?: unknown })?.sideLayouts
    if (!Array.isArray(layouts)) return design
    const { sideLayouts_archived_url: _url, sideLayouts_light: _light, ...rest } = design
    return { ...rest, sideLayouts: layouts as CustomizerMetadata["sideLayouts"] }
  } catch {
    return design
  }
}

/** Only our own bucket: the link sits in line metadata the shopper's browser writes. */
function isOwnArchiveUrl(url: string): boolean {
  try {
    const u = new URL(url)
    const env = process.env.NEXT_PUBLIC_MINIO_PUBLIC_URL
    const ours = env ? new URL(env).host : null
    return u.protocol === "https:" && (u.host === ours || u.hostname.endsWith(".r2.dev"))
  } catch {
    return false
  }
}
