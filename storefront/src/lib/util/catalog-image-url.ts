import storageHost from "@lib/data/storage-host.json"

/**
 * Catalog image optimization helpers.
 *
 * Next.js 16 defaults `images.qualities` to `[75]` only — requests with other `q`
 * values return 400 INVALID_IMAGE_OPTIMIZE_REQUEST on Vercel. Listing cards use
 * `quality={50}` (declared in next.config.js `qualities`) and swatch backgrounds
 * use `q=75`.
 *
 * Optimization is ON by default everywhere. The previous Vercel-detection branch
 * was a Hobby-plan workaround for 402 responses from `/_next/image`; Vercel Pro
 * includes optimization and the workaround silently turned 12-card brand pages
 * into ~150 MB of raw supplier JPEGs (one full-res garment photo per swatch ×
 * up to 6 swatches × 12 cards). Set NEXT_PUBLIC_UNOPTIMIZED_IMAGES=true to opt
 * out for a quick fallback if the monthly optimization quota gets hit.
 */

export function catalogImagesUnoptimized(): boolean {
  return process.env.NEXT_PUBLIC_UNOPTIMIZED_IMAGES === "true"
}

/**
 * Small swatch `background-image` URL for product listing cards (default
 * w=64) and PDP colour swatches (w=256: 44px circle × 235% zoom × 2 DPR).
 * `width` must be in Next's default imageSizes/deviceSizes or Vercel 400s.
 */
export function catalogSwatchBackgroundImageUrl(
  sourceUrl: string,
  width: 64 | 128 | 256 = 64
): string {
  if (catalogImagesUnoptimized()) {
    return sourceUrl
  }
  // `w` must match Vercel's allowed deviceSizes ∪ imageSizes. The previous w=80
  // wasn't in either list and silently returned 400 INVALID_IMAGE_OPTIMIZE_REQUEST,
  // which was hidden while the Vercel-bypass returned the raw URL. Listing
  // swatches are rendered at 20px (h-5 w-5) so DPR=2 → 40px target → 64 is the
  // smallest legal width that still covers retina without upscaling.
  const encoded = encodeURIComponent(sourceUrl)
  return `/_next/image?url=${encoded}&w=${width}&q=75`
}

/**
 * A picture kept in our storage bucket, served through this site's own image
 * service. Some customer networks (Defence, Dec 2026) block the bucket's shared
 * `r2.dev` host but allow scprints.com.au. SVG, PDF and the rest (the service
 * refuses them) come through the plain /files rewrite instead. Other hosts come
 * back unchanged: they are not known to be blocked.
 * `width` must be in Next's imageSizes/deviceSizes or Vercel 400s.
 */
export function ownDomainImageUrl<T extends string | null | undefined>(
  sourceUrl: T,
  width: 128 | 256 | 384 | 640 | 1080 | 1920
): T | string {
  const ours = !!sourceUrl && /^https:\/\/[^/]+\.r2\.dev\/[^?#]+\.(jpe?g|png|webp|avif)$/i.test(sourceUrl)
  if (!ours || catalogImagesUnoptimized()) return ownDomainFileUrl(sourceUrl)
  return `/_next/image?url=${encodeURIComponent(sourceUrl as string)}&w=${width}&q=75`
}

/**
 * Any file in our storage bucket (full-size picture, SVG, PDF, document) served
 * as-is from this site's /files rewrite (next.config.js), for links and for
 * pictures the image service can't take. Other URLs come back unchanged.
 */
export function ownDomainFileUrl<T extends string | null | undefined>(url: T): T | string {
  const base = `${storageHost.publicUrl}/`
  return url && url.startsWith(base) ? `${storageHost.ourPath}/${url.slice(base.length)}` : url
}
