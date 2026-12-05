import { getImageProps } from "next/image"

/**
 * A brand logo's address through the image optimiser (WebP, at most 384px
 * wide). The logo files are 1200-2000px PNGs shown at ~140px; a plain <img>
 * downloaded 780 KB of them on /brands and /explore. Only the address changes,
 * so every logo keeps its own CSS sizing. SVGs and remote addresses (a host
 * outside remotePatterns makes next/image throw) pass through untouched.
 */
export function optimisedLogoSrc(src: string): string {
  if (!src.startsWith("/") || src.endsWith(".svg")) return src
  return getImageProps({ src, alt: "", width: 192, height: 192 }).props.src
}
