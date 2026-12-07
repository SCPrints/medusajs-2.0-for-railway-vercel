/**
 * A picture kept in our storage bucket, linked through the storefront's image
 * service. Some customer networks (Defence, Dec 2026) block the bucket's shared
 * `r2.dev` host but allow scprints.com.au, so an email that links the bucket
 * directly shows no pictures there. Other hosts, SVG and PDF stay as they are:
 * the image service refuses them. Mirrors the storefront's `ownDomainImageUrl`.
 */
export const emailImageUrl = (url: string): string =>
  /^https:\/\/[^/]+\.r2\.dev\/[^?#]+\.(jpe?g|png|webp|avif)$/i.test(url ?? "")
    ? `https://www.scprints.com.au/_next/image?url=${encodeURIComponent(url)}&w=1080&q=75`
    : url
