import { MetadataRoute } from "next"

import { listBrands } from "@lib/data/brands"
import { listBundles } from "@lib/data/bundles"
import { listLookbookJobs } from "@lib/data/lookbook"
import { listAllProductHandles } from "@lib/data/products"
import { listShopCategoriesMenu } from "@lib/data/shop-categories-menu"
import { getBaseURL } from "@lib/util/env"
import { industries } from "@modules/industries/data/industries"
import { locations } from "@modules/locations/data/locations"
import { GUIDES, guideHref } from "@modules/guides/guides"
import { services } from "@modules/services/data"

const defaultCountryCode = process.env.NEXT_PUBLIC_DEFAULT_REGION || "au"

const toAbsoluteUrl = (path: string) => new URL(path, getBaseURL()).toString()

/**
 * A page's real last change, or nothing. Google only trusts <lastmod> when it is "consistently
 * and verifiably accurate"; stamping every hand-written page with the build time (2026-11-12:
 * 139 URLs all dated the last deploy) taught it to ignore the real product dates too.
 */
const changed = (row: { updated_at?: string | Date | null } | null | undefined) =>
  row?.updated_at ? { lastModified: new Date(row.updated_at) } : {}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const cc = defaultCountryCode

  // Static marketing + tool pages worth crawling. Sandbox/hero experiments,
  // cart, search, standalone customizer, account, nps, email-preferences are
  // intentionally excluded (noindex or non-content).
  const staticPaths = [
    `/${cc}`,
    `/${cc}/store`,
    `/${cc}/explore`,
    `/${cc}/brands`,
    `/${cc}/services`,
    `/${cc}/industries`,
    `/${cc}/locations`,
    `/${cc}/best-sellers`,
    `/${cc}/bundles`,
    `/${cc}/lookbook`,
    `/${cc}/byo`,
    `/${cc}/contact`,
    `/${cc}/faq`,
    `/${cc}/guides`,
    ...GUIDES.map((g) => `/${cc}${guideHref(g)}`),
    `/${cc}/sitemap`,
    `/${cc}/shipping-policy`,
    `/${cc}/returns-policy`,
    `/${cc}/privacy-policy`,
  ]

  const servicePaths = services.map((s) => `/${cc}/services/${s.slug}`)
  const industryPaths = industries.map((i) => `/${cc}/industries/${i.slug}`)
  const locationPaths = locations.map((l) => `/${cc}/locations/${l.slug}`)

  // Dynamic sets. Every helper already swallows backend errors → [] so one
  // slow/failing set never empties the whole sitemap.
  const [products, menu, brands, bundles, lookbookJobs] =
    await Promise.all([
      listAllProductHandles(),
      listShopCategoriesMenu(),
      listBrands().catch(() => []),
      listBundles().catch(() => []),
      listLookbookJobs({ limit: 500 }),
    ])

  const staticEntries: MetadataRoute.Sitemap = [
    ...staticPaths,
    ...servicePaths,
    ...industryPaths,
    ...locationPaths,
  ].map((path) => ({
    url: toAbsoluteUrl(path),
    changeFrequency: "weekly",
    priority: path === `/${cc}` ? 1 : 0.7,
  }))

  // The shop menu's tree: every category with a published product, active and not hidden.
  // (The plain category list stopped at its first page of 50: 17 empty pages in, 75 live ones out.)
  const categoryEntries: MetadataRoute.Sitemap = menu
    .flatMap((a) => [a.handle, ...a.subs.map((s) => s.handle)])
    .map((handle) => ({
      url: toAbsoluteUrl(`/${cc}/categories/${encodeURIComponent(handle)}`),
      changeFrequency: "weekly",
      priority: 0.7,
    }))

  // Same rule as the brand page, which 404s a brand with nothing published:
  // list a brand only if it, or one of its child brands, has a live product.
  const liveBrandIds = new Set(
    brands.filter((b) => b.product_count > 0).flatMap((b) => [b.id, b.parent_id])
  )
  const brandEntries: MetadataRoute.Sitemap = brands
    .filter((b) => b?.handle && liveBrandIds.has(b.id))
    .map((b) => ({
      url: toAbsoluteUrl(`/${cc}/brands/${encodeURIComponent(b.handle)}`),
      ...changed(b as { updated_at?: string | null }),
      changeFrequency: "weekly",
      priority: 0.6,
    }))

  const bundleEntries: MetadataRoute.Sitemap = bundles
    .filter((b) => b?.status === "active" && b?.handle)
    .map((b) => ({
      url: toAbsoluteUrl(`/${cc}/bundles/${encodeURIComponent(b.handle)}`),
      ...changed(b as { updated_at?: string | null }),
      changeFrequency: "weekly",
      priority: 0.5,
    }))

  // Only industry-tagged jobs — the rest are noindex (see lookbook/[slug]).
  const industrySlugs = new Set(industries.map((i) => i.slug))
  const lookbookEntries: MetadataRoute.Sitemap = lookbookJobs
    .filter((j) => j.tags.some((t) => industrySlugs.has(t)))
    .map((j) => ({
      url: toAbsoluteUrl(`/${cc}/lookbook/${encodeURIComponent(j.slug)}`),
      ...changed(j),
      changeFrequency: "monthly",
      priority: 0.5,
    }))

  const productEntries: MetadataRoute.Sitemap = products.map((p) => ({
    url: toAbsoluteUrl(`/${cc}/products/${encodeURIComponent(p.handle)}`),
    ...changed(p),
    changeFrequency: "weekly",
    priority: 0.6,
  }))

  return [
    ...staticEntries,
    ...categoryEntries,
    ...brandEntries,
    ...bundleEntries,
    ...lookbookEntries,
    ...productEntries,
  ]
}
