import { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import legacyHandles from "@lib/data/legacy-handles.json"
import { Suspense } from "react"
import { HttpTypes } from "@medusajs/types"
import { getCustomerTier } from "@lib/data/customer-tier"
import { getCustomer } from "@lib/data/customer"
import { toCustomerContact } from "@modules/customizer/lib/customer-contact"
import { getMyDesign } from "@lib/data/designs"
import { retrieveOrder } from "@lib/data/orders"
import { getProductsList } from "@lib/data/products"
import { getPrintProfileForProduct } from "@lib/data/print-profiles"
import { getRegion } from "@lib/data/regions"
import { toClientProduct } from "@lib/util/client-product"
import EmbeddedProductCustomizer from "@modules/customizer/components/embedded-product-customizer"
import PdpCustomizerBoundary from "@modules/products/components/pdp-customizer-boundary"
import PdpLayoutGrid from "@modules/products/components/pdp-layout-grid"
import ProductActions from "@modules/products/components/product-actions"
import { CustomizeModeProvider } from "@modules/products/context/customize-mode-context"
import { PrintPlacementProvider } from "@modules/products/context/print-placement-context"
import { ProductOptionsProvider } from "@modules/products/context/product-options-context"
import ProductActionsWrapper from "@modules/products/templates/product-actions-wrapper"


export async function generateStaticParams() {
  return [{ countryCode: "au" }]
}

type CustomizerPageProps = {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<{
    handle?: string | string[]
    /** Alias for `handle` used by the admin "Create revised proof" widget. */
    product?: string | string[]
    /** "<orderId>:<lineItemId>" — re-order from order history. */
    reorder?: string | string[]
    /** Saved-design id for the "Edit / re-order" link from /account/designs. */
    design?: string | string[]
    /** Admin "Create revised proof": "<orderId>:<lineItemId>:<side>". When set,
     *  the page renders a chromeless internal editor (no storefront nav/footer/
     *  chat, no PDP gallery/info/tabs) so staff can adjust + Save Proof. */
    adminProof?: string | string[]
    proofArtwork?: string | string[]
    variant?: string | string[]
    /** Staff Studio popups (quote "Design in Studio", POS) — same chromeless editor. */
    quote_id?: string | string[]
    qsig?: string | string[]
    pos_session?: string | string[]
  }>
}

const SHIRT_KEYWORDS = ["t-shirt", "t shirt", "tee", "shirt", "singlet", "polo"]

/** Picks a sensible default garment product when no env handle or query is set. */
const findDefaultProduct = (
  products: HttpTypes.StoreProduct[]
): HttpTypes.StoreProduct | null => {
  const shirtProduct = products.find((product) => {
    const title = (product.title ?? "").toLowerCase()
    const handle = (product.handle ?? "").toLowerCase()
    return SHIRT_KEYWORDS.some((keyword) => title.includes(keyword) || handle.includes(keyword))
  })

  if (shirtProduct) {
    return shirtProduct
  }

  return products[0] ?? null
}

const getConfiguredCustomizerHandle = () => {
  const envHandle =
    process.env.CUSTOMIZER_DEFAULT_PRODUCT_HANDLE ??
    process.env.NEXT_PUBLIC_CUSTOMIZER_DEFAULT_PRODUCT_HANDLE

  return typeof envHandle === "string" && envHandle.trim() ? envHandle.trim() : null
}

const firstString = (value: string | string[] | undefined): string | null => {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === "string" && raw.trim() ? raw.trim() : null
}

/**
 * Resolves the product handle to load when the customer arrives via
 * `?reorder=<orderId>:<lineItemId>`. Without this, the customizer page would
 * fall back to the configured default product (or the first shirt-like one)
 * and the customer would see — for example — a duffel bag when they were
 * trying to re-order a Staple Tee. The actual canvas state still hydrates
 * client-side via the rehydration effect, but it has to land on the right
 * product first.
 */
async function resolveReorderHandle(reorderRef: string): Promise<string | null> {
  const [orderId, lineItemId] = reorderRef.split(":")
  if (!orderId || !lineItemId) return null
  try {
    const order = await retrieveOrder(orderId)
    const items = (order as { items?: Array<{ id: string; product_handle?: string | null }> })
      ?.items
    const line = items?.find((i) => i.id === lineItemId)
    return line?.product_handle ?? null
  } catch {
    return null
  }
}

/**
 * Same as the reorder resolver but for `?design=<id>` (re-edit a design saved
 * from "My Designs"). Looks up the design's `base_product_id` and converts to
 * a handle via the products API.
 */
async function resolveDesignProduct(
  designId: string,
  countryCode: string
): Promise<HttpTypes.StoreProduct | null> {
  try {
    const design = await getMyDesign(designId)
    if (!design?.base_product_id) return null
    const {
      response: { products },
    } = await getProductsList({
      countryCode,
      queryParams: {
        id: design.base_product_id,
        limit: 1,
      } as HttpTypes.StoreProductParams,
    })
    return products[0] ?? null
  } catch {
    return null
  }
}

export async function generateMetadata(): Promise<Metadata> {
  // Staff-only editor; customers are redirected to the product's Studio.
  return { title: "Studio editor", robots: { index: false, follow: false } }
}

export default async function CustomizerPage({ params, searchParams }: CustomizerPageProps) {
  const { countryCode } = await params
  const sp = await searchParams
  // `product` is the param the admin "Create revised proof" widget sends; the
  // rest of the app uses `handle`. Accept both so the proof opens on the right
  // garment regardless of which side has deployed.
  const handleFromQuery = firstString(sp.handle) ?? firstString(sp.product)
  const reorderRef = firstString(sp.reorder)
  const designId = firstString(sp.design)
  // Staff mode = the admin "Create revised proof" iframe, a quote's "Design in
  // Studio" popup or the POS till popup. All render the same clean,
  // internal-only editor (no storefront chrome / PDP content).
  const isProofMode =
    !!firstString(sp.adminProof) ||
    !!(firstString(sp.quote_id) && firstString(sp.qsig)) ||
    !!firstString(sp.pos_session)

  const configuredHandle = getConfiguredCustomizerHandle()

  let customizerProduct: HttpTypes.StoreProduct | null = null

  // Resolution order:
  //   1. Explicit ?handle= (deep link / "Change product" picker)
  //   2. ?reorder=<orderId>:<lineItemId> → original line's product
  //   3. ?design=<savedId> → saved design's base product
  //   4. Configured env default
  //   5. First shirt-like product in catalog
  // Old-style AS Colour handles in saved links/emails map to the renamed ones.
  let effectiveHandleFromUrl: string | null = handleFromQuery
    ? (legacyHandles as Record<string, string>)[handleFromQuery] ?? handleFromQuery
    : null
  if (!effectiveHandleFromUrl && reorderRef) {
    effectiveHandleFromUrl = await resolveReorderHandle(reorderRef)
  }

  if (effectiveHandleFromUrl) {
    const {
      response: { products: byQuery },
    } = await getProductsList({
      countryCode,
      queryParams: {
        handle: effectiveHandleFromUrl,
        limit: 1,
      } as HttpTypes.StoreProductParams,
    })
    customizerProduct = byQuery[0] ?? null
  }

  if (!customizerProduct && designId) {
    customizerProduct = await resolveDesignProduct(designId, countryCode)
  }

  if (!customizerProduct && configuredHandle) {
    const {
      response: { products: byEnv },
    } = await getProductsList({
      countryCode,
      queryParams: {
        handle: configuredHandle,
        limit: 1,
      } as HttpTypes.StoreProductParams,
    })
    customizerProduct = byEnv[0] ?? null
  }

  if (!customizerProduct) {
    const {
      response: { products: catalog },
    } = await getProductsList({
      countryCode,
      queryParams: {
        limit: 48,
      },
    })
    customizerProduct = findDefaultProduct(catalog)
  }

  if (!customizerProduct) {
    notFound()
  }

  // Customers design in the Studio on the product page; this page is only the
  // staff editor now. Old links (re-order / saved-design fallbacks, bookmarks)
  // land on the resolved product with their params, and the Studio auto-opens
  // for `reorder` / `design`.
  if (!isProofMode) {
    const qs = new URLSearchParams()
    for (const [key, value] of Object.entries(sp)) {
      if (key === "handle" || key === "product") continue
      for (const v of Array.isArray(value) ? value : [value]) {
        if (typeof v === "string") qs.append(key, v)
      }
    }
    const query = qs.toString()
    redirect(`/${countryCode}/products/${customizerProduct.handle}${query ? `?${query}` : ""}`)
  }

  // Everything below hands `customizerProduct` to client components (gallery,
  // pickers, the studio itself). Slim the per-variant payload once here — the
  // full StoreProduct is ~2.6KB/variant and a 70-colour tee has 570 of them.
  customizerProduct = toClientProduct(customizerProduct)

  // Region, picker catalog, customer tier, and print profile are independent
  // of one another — resolve them in parallel. The previous waterfall (region
  // → 60-product picker → tier → print profile) pushed the hero image's
  // preload discovery seconds later on every cold render.
  const [region, pickerResult, tier, printProfile, customer] = await Promise.all([
    getRegion(countryCode),
    // Catalog list for the in-customizer "Change product" picker — same
    // behavior as before so customers who land here directly can switch
    // garments without back-buttoning to the catalog.
    getProductsList({
      countryCode,
      queryParams: {
        limit: 60,
        fields: "id,handle,title,thumbnail",
      } as HttpTypes.StoreProductParams,
    }).catch(() => ({ response: { products: [] as HttpTypes.StoreProduct[] } })),
    getCustomerTier(),
    getPrintProfileForProduct(customizerProduct),
    getCustomer(),
  ])

  if (!region) {
    notFound()
  }

  const pickerProducts = pickerResult.response.products
    .map((p) => ({
      id: p.id,
      handle: p.handle ?? "",
      title: p.title ?? "Untitled",
      thumbnail: p.thumbnail ?? null,
    }))
    .filter((p) => p.handle.length > 0)

  const variantPickersSlot = (
    <Suspense
      fallback={
        <ProductActions
          disabled={true}
          product={customizerProduct}
          region={region}
          hideInlinePurchaseControls
        />
      }
    >
      <ProductActionsWrapper
        id={customizerProduct.id}
        region={region}
        hideInlinePurchaseControls
      />
    </Suspense>
  )

  // ── Staff editor (revised proof, quote "Design in Studio", POS): chromeless ──
  // A fixed full-viewport overlay covers the (main) layout's nav/footer/chat
  // (which this page cannot unmount — they're rendered by an ancestor layout),
  // so staff see ONLY the customizer.
  return (
    <div
      // z-70: above the storefront chrome this shell has to cover (nav/footer/
      // chat top out at z-50) but BELOW every customizer overlay, which portals
      // to document.body and therefore stacks as a sibling of this shell — at
      // z-9999 the shell painted over the delete-upload confirm, the product
      // picker, the POA + low-res modals, so staff saw "nothing happens".
      className="fixed inset-0 z-70 overflow-y-auto bg-ui-bg-base"
      data-testid="customizer-proof-shell"
    >
      <div className="mx-auto max-w-[1400px] px-3 py-4">
        <PrintPlacementProvider>
          <ProductOptionsProvider product={customizerProduct}>
            <CustomizeModeProvider>
              <PdpLayoutGrid
                customizerSlot={
                  <PdpCustomizerBoundary>
                    <EmbeddedProductCustomizer
                      product={customizerProduct}
                      integratedPdpSlots={{
                        gallery: null,
                        variantPickers: variantPickersSlot,
                      }}
                      pickerProducts={pickerProducts}
                      tier={tier}
                      customerContact={toCustomerContact(customer)}
                      printProfile={printProfile}
                    />
                  </PdpCustomizerBoundary>
                }
              />
            </CustomizeModeProvider>
          </ProductOptionsProvider>
        </PrintPlacementProvider>
      </div>
    </div>
  )
}
