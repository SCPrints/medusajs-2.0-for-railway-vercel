import { allowFields, authenticate, defineMiddlewares } from "@medusajs/framework/http"

import { smartVariantSearchMiddleware } from "./middlewares/smart-variant-search"
import { checkoutPriceInvariantMiddleware, paymentSessionPriceGuard } from "./middlewares/checkout-price-invariant"
import { supacolourMinimumMiddleware } from "./middlewares/supacolour-minimum"
import { stripVariantCostMetadataMiddleware } from "./middlewares/strip-variant-cost-metadata"
import { stripLineItemTrustMetadataMiddleware } from "./middlewares/strip-line-item-trust-metadata"
import { cleanCartPoNumberMiddleware } from "./middlewares/clean-cart-po-number"
import { forceTeamStoreBulkAddress, refuseAddsToTeamStoreCart } from "./middlewares/team-store-cart-guard"
import { refuseOtherAccountsCart } from "./middlewares/cart-transfer-guard"
import { cleanCartRushRequestMiddleware } from "./middlewares/clean-cart-rush-request"
import { cleanCartSplitDeliveryMiddleware } from "./middlewares/clean-cart-split-delivery"
import { orgCheckoutCompleteGuard, orgPaymentSessionGuard } from "./middlewares/org-checkout-guard"
import { dropStaleTeamCartMetadataMiddleware } from "./middlewares/drop-stale-team-cart-metadata"
import { stampSignupVerificationMiddleware, stripCustomerMetadataMiddleware } from "./middlewares/customer-metadata-guard"

/**
 * Default Express JSON limit is ~100kb; customizer render payloads include
 * base64 image data and exceed that. Without this, Medusa logs
 * "request entity too large" and returns 500 for render-print / render-mockup.
 */
const CUSTOMIZER_BODY_LIMIT = "32mb"

export default defineMiddlewares({
  routes: [
    {
      // Smart variant search: turns "staple black" or "dnc-4232" into a
      // matching variant-id filter so staff don't have to type SKUs to find
      // the variant they want. See ./middlewares/smart-variant-search.ts.
      matcher: "/admin/product-variants",
      methods: ["GET"],
      middlewares: [smartVariantSearchMiddleware],
    },
    {
      // Supplier cost never leaves the store API. Every store route that
      // emits `variants[].metadata` is listed here — add new ones.
      // See ./middlewares/strip-variant-cost-metadata.ts.
      matcher: "/store/products*",
      methods: ["GET"],
      // Medusa 2.21 silently drops store fields not on a route's allowlist.
      // The storefront needs the brand link and variant metadata (bulk pricing).
      middlewares: [allowFields("brand", "variants.metadata"), stripVariantCostMetadataMiddleware],
    },
    {
      // Account order pages read fulfilment tracking (2.21 allowlist, see above),
      // and the order's metadata: production tracker, proof approval, PO number,
      // cost centre, payment due. A single-order fetch doesn't include metadata
      // by default (the order list does), so without this the order page lost all
      // of them and an on-account order read "paid". canceled_at: "Cancelled on <date>".
      matcher: "/store/orders*",
      methods: ["GET"],
      middlewares: [allowFields("metadata", "canceled_at", "fulfillments.metadata", "fulfillments.labels", "shipping_methods.detail")],
    },
    {
      matcher: "/store/brands/:handle/products",
      methods: ["GET"],
      middlewares: [stripVariantCostMetadataMiddleware],
    },
    {
      matcher: "/store/bundles/:handle",
      methods: ["GET"],
      middlewares: [stripVariantCostMetadataMiddleware],
    },
    {
      // Creating a cart takes lines too (items[].metadata); same strip, or a
      // new cart could carry a forged price or team_store_delivery: "bulk".
      matcher: "/store/carts",
      methods: ["POST"],
      middlewares: [stripLineItemTrustMetadataMiddleware],
    },
    {
      // Medusa's core line-items routes accept arbitrary metadata; the
      // recompute + checkout invariant trust quote_locked_price /
      // price_override / decorationDesign / customizerDesign.pricing.server.
      // Delete them before the handler sees the body (review 1-4 / 1-5).
      // Medusa updates a line with POST (there is no PUT on this route).
      matcher: "/store/carts/:id/line-items",
      methods: ["POST"],
      middlewares: [stripLineItemTrustMetadataMiddleware, refuseAddsToTeamStoreCart],
    },
    {
      // Team-store carts hold only that store's items (Decision 4).
      matcher: "/store/carts/:id/scp-line-items",
      methods: ["POST"],
      middlewares: [refuseAddsToTeamStoreCart],
    },
    {
      matcher: "/store/carts/:id/scp-line-items-batch",
      methods: ["POST"],
      middlewares: [refuseAddsToTeamStoreCart],
    },
    {
      matcher: "/store/carts/:id/bundle-items",
      methods: ["POST"],
      middlewares: [refuseAddsToTeamStoreCart],
    },
    {
      matcher: "/store/carts/:id/sample-line",
      methods: ["POST"],
      middlewares: [refuseAddsToTeamStoreCart],
    },
    {
      matcher: "/store/carts/:id/sizing-kit",
      methods: ["POST"],
      middlewares: [refuseAddsToTeamStoreCart],
    },
    {
      matcher: "/store/carts/:id/line-items/:line_id",
      methods: ["POST"],
      middlewares: [stripLineItemTrustMetadataMiddleware],
    },
    {
      // Sign-up is stamped "email not confirmed yet"; profile updates can't
      // touch metadata (customer-metadata-guard.ts).
      matcher: "/store/customers",
      methods: ["POST"],
      middlewares: [stampSignupVerificationMiddleware],
    },
    {
      matcher: "/store/customers/me",
      methods: ["POST"],
      middlewares: [stripCustomerMetadataMiddleware],
    },
    {
      // Checkout's PO number field: trim + cap at 60 (lib/po-number.ts).
      matcher: "/store/carts/:id",
      methods: ["POST"],
      middlewares: [cleanCartPoNumberMiddleware, cleanCartRushRequestMiddleware, cleanCartSplitDeliveryMiddleware, forceTeamStoreBulkAddress],
    },
    {
      // Signing in claims the browser's cart: never one that belongs to another account.
      matcher: "/store/carts/:id/customer",
      methods: ["POST"],
      middlewares: [authenticate("customer", ["session", "bearer"]), refuseOtherAccountsCart],
    },
    {
      // Pricing invariant — last gate before a cart becomes an order.
      // Default mode "alert" only observes; see PRICING_INVARIANT_MODE.
      matcher: "/store/carts/:id/complete",
      methods: ["POST"],
      // Org guard first: it refuses the no-card payment path for anyone but an
      // approved organisation's buyer (./middlewares/org-checkout-guard.ts).
      middlewares: [orgCheckoutCompleteGuard, dropStaleTeamCartMetadataMiddleware, checkoutPriceInvariantMiddleware],
    },
    {
      // Same guard where the payment provider is chosen.
      matcher: "/store/payment-collections/:id/payment-sessions",
      methods: ["POST"],
      // Supacolour minimum blocks here, not at /complete: Stripe captures
      // automatically, so by /complete the money has moved.
      // The price guard too: an under-priced cart is refused before the charge.
      middlewares: [orgPaymentSessionGuard, supacolourMinimumMiddleware, paymentSessionPriceGuard],
    },
    {
      matcher: "/store/customizer/render-print",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      matcher: "/store/customizer/render-mockup",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      matcher: "/store/customizer/upload-original",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      // Studio "Save changes" on a cart line sends the whole design. Without a limit here
      // Medusa's 100kb default refused every design over ~100 KB with a 413 (found 11 Dec 2026).
      matcher: "/store/carts/:id/scp-update-design",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      // A big Studio design's layouts, straight from the browser (api/store/carts/[id]/design-layouts).
      matcher: "/store/carts/:id/design-layouts",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      // Save to My designs / update one: the whole design plus a picture of it (up to
      // ~120 KB alone). Refused over ~100 KB with a 413 until 12 Dec 2026.
      matcher: "/store/customers/me/designs",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      matcher: "/store/customers/me/designs/:id",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      // Save a design by email (signed-out shoppers): the whole design, like the route above.
      matcher: "/store/designs/guest",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      // A group order made from a saved design carries that design.
      matcher: "/store/group-orders",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      // BYO enquiry with mood-board photos (base64). The form shrinks them to fit
      // Vercel's 4.5 MB; before 12 Dec 2026 any photo over ~75 KB was refused here.
      matcher: "/store/quotes",
      methods: ["POST"],
      bodyParser: { sizeLimit: "8mb" },
    },
    {
      // Checkout PO document (PDF / image, ≤10MB decoded; lib/po-document.ts).
      matcher: "/store/carts/:id/po-document",
      methods: ["POST"],
      bodyParser: { sizeLimit: "16mb" },
    },
    {
      // Contact-form attachments — a single artwork file base64-encoded in the
      // JSON body. The route caps the decoded file at 20MB; base64 inflates by
      // ~1.33x so 32mb covers it. Without this the default ~100kb limit rejects
      // every real artwork file with a generic 500.
      matcher: "/store/contact/attachments",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      matcher: "/admin/orders/:id/revised-proof",
      methods: ["POST"],
      bodyParser: { sizeLimit: "12mb" },
    },
    {
      // Staff suggestion button: page screenshot as a base64 data URL.
      matcher: "/admin/suggestions",
      methods: ["POST"],
      bodyParser: { sizeLimit: "12mb" },
    },
    {
      matcher: "/admin/orders/:id/production-photos",
      methods: ["POST"],
      bodyParser: { sizeLimit: "12mb" },
    },
    {
      // Lookbook tile create — staff upload a photo as a base64 data URL in
      // the JSON body. Route caps the decoded image at 8MB (MAX_BYTES); base64
      // inflates by ~1.33x so 12mb covers it. Without this the default ~100kb
      // limit rejects every real photo with a generic "unknown_error" 500.
      matcher: "/admin/lookbook",
      methods: ["POST"],
      bodyParser: { sizeLimit: "12mb" },
    },
    {
      // Replacing a tile's photo: same upload. Refused over ~100 KB until 12 Dec 2026.
      matcher: "/admin/lookbook/:id",
      methods: ["POST"],
      bodyParser: { sizeLimit: "12mb" },
    },
    {
      // Staff add / edit an organisation range design: a picture and a print file
      // (≤8 MB each, lib/org-design-upload.ts) plus the design. Refused over ~100 KB
      // until 12 Dec 2026.
      matcher: "/admin/organisations/:id/designs",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      matcher: "/admin/organisations/:id/designs/:design_id",
      methods: ["POST"],
      bodyParser: { sizeLimit: CUSTOMIZER_BODY_LIMIT },
    },
    {
      matcher: "/store/carts/:id/scp-line-items",
      methods: ["POST"],
      bodyParser: { sizeLimit: "4mb" },
    },
    {
      // Bulk-order grid posts up to 300 lines in one request. Each line
      // carries a CustomizerMetadata payload (~5-15kb after sanitiseation)
      // so the worst case is ~5MB — keep headroom at 32mb to match the
      // customizer render limit.
      matcher: "/store/carts/:id/scp-line-items-batch",
      methods: ["POST"],
      bodyParser: { sizeLimit: "32mb" },
    },
    {
      // POS Studio line: the walk-in's whole customizerDesign rides in
      // `metadata` (the pos-bridge allows 6 MB). Without this a design over
      // Medusa's ~100 KB default was refused with a 413.
      matcher: "/store/pos-sessions/:id/items",
      methods: ["POST"],
      bodyParser: { sizeLimit: "8mb" },
    },
    {
      // Quote "Design in Studio" relay — the customiser posts the shared
      // (sanitised) customizerDesign once plus one small row per size. Vector
      // artwork serialises as Fabric path data (not a data: URL, so the
      // client-side sanitizer can't shrink it) and can run to a few MB on its
      // own — 8mb gives headroom while the Vercel bridge (~4.5mb platform cap)
      // bounds what actually arrives.
      matcher: "/store/quotes/:id/design-items",
      methods: ["POST"],
      bodyParser: { sizeLimit: "16mb" },
    },
    {
      // Customer POA auto-quote — same payload shape as the design-items relay
      // (lines carrying sanitised customizerDesign), same headroom. Optional
      // customer auth: a logged-in customer's forwarded bearer token stamps
      // quote.customer_id (guests pass through unauthenticated).
      matcher: "/store/quotes/poa-request",
      methods: ["POST"],
      middlewares: [
        authenticate("customer", ["session", "bearer"], {
          allowUnauthenticated: true,
        }),
      ],
      bodyParser: { sizeLimit: "4mb" },
    },
    {
      // Group order share page: names and sizes go only to the signed-in
      // organiser, so their token must reach the route (guests pass through).
      matcher: "/store/group-orders/:token",
      methods: ["GET"],
      middlewares: [
        authenticate("customer", ["session", "bearer"], {
          allowUnauthenticated: true,
        }),
      ],
    },
    {
      // Admin quote update — "Save line items" can re-send several lines each
      // carrying a customizerDesign payload, which blows the ~100kb default.
      matcher: "/admin/quotes/:id",
      methods: ["POST"],
      bodyParser: { sizeLimit: "8mb" },
    },
    {
      // Quote create takes the same lines (customizerDesign) as the update above.
      matcher: "/admin/quotes",
      methods: ["POST"],
      bodyParser: { sizeLimit: "8mb" },
    },
    {
      // Gildan supplier xlsx upload — base64-encoded in the request body.
      // The 2026-01 file is ~600KB on disk → ~2.1MB base64; headroom up to
      // 32mb covers future catalog growth without further config changes.
      matcher: "/admin/gildan/import",
      methods: ["POST"],
      bodyParser: { sizeLimit: "32mb" },
    },
    {
      // Organisation roster: a pasted / uploaded size list of up to 1,000
      // people is ~150kb of JSON, over the default 100kb.
      matcher: "/store/customers/me/organisations/:id/roster",
      methods: ["POST", "PUT"],
      bodyParser: { sizeLimit: "1mb" },
    },
    {
      // Stripe webhook for admin-created Payment Links. Stripe signs the raw
      // body, so we must preserve it for `stripe.webhooks.constructEvent`.
      matcher: "/hooks/stripe-payment-link",
      methods: ["POST"],
      bodyParser: {
        preserveRawBody: true,
        sizeLimit: "1mb",
      },
    },
    {
      // Resend webhook for bounce / spam-complaint / open / click events.
      // Svix signs the raw body — preserved verbatim for the signature
      // check in lib/resend-webhook.ts.
      matcher: "/hooks/resend",
      methods: ["POST"],
      bodyParser: {
        preserveRawBody: true,
        sizeLimit: "256kb",
      },
    },
  ],
})
