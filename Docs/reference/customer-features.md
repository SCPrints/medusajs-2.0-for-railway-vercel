# Customer-facing features: approval, NPS, passwords, bundles, lookbook, team stores, group orders, organisations, quotes, open carts, lead forms, tiers, chatbot, ETA, menus, estimators

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## Customer-facing features beyond Phase 1-4

These layer on top of the Phase 1-4 portal. Most have their own module + migration; some are presentation-only and read from existing data.

### Artwork approval (HMAC-signed customer review)
After Phase 1's `awaiting_approval` stage email goes out, the customer follows an HMAC-signed link to `/[countryCode]/artwork-approval/[orderId]` to see mockups and approve or request changes. Approval auto-advances `production_stage`.

| Component | Path |
| --- | --- |
| Sign + verify helper | [backend/src/services/artwork-approval/sign.ts](../../backend/src/services/artwork-approval/sign.ts) |
| Store route | [backend/src/api/store/artwork-approval/route.ts](../../backend/src/api/store/artwork-approval/route.ts) |
| Subscriber that emails the link | [backend/src/subscribers/order-artwork-stage-changed.ts](../../backend/src/subscribers/order-artwork-stage-changed.ts) |
| Email template | [backend/src/modules/email-notifications/templates/artwork-approval.tsx](../../backend/src/modules/email-notifications/templates/artwork-approval.tsx) |
| Storefront page | [storefront/src/app/[countryCode]/(main)/artwork-approval/[orderId]/page.tsx](../../storefront/src/app/[countryCode]/(main)/artwork-approval/[orderId]/page.tsx) |
| Storefront components | [storefront/src/modules/artwork-approval/](../../storefront/src/modules/artwork-approval/) |

**Secret reuse**: links are signed with `NPS_LINK_SECRET` (same env var as NPS — same threat model: short-lived signed URLs). Signature is truncated to 24 hex chars but timing-safe.

### NPS feedback loop (post-delivery)
Email customers a 1-5 rating prompt N days after `delivered`. Score + comment land on `order.metadata.nps_*`; the admin order page surfaces them.

| Component | Path |
| --- | --- |
| Daily job (`0 22 * * *`) | [backend/src/jobs/send-nps-requests.ts](../../backend/src/jobs/send-nps-requests.ts) |
| Candidate builder + sender + signer | [backend/src/services/nps-requests/](../../backend/src/services/nps-requests/) |
| Email template | [backend/src/modules/email-notifications/templates/nps-request.tsx](../../backend/src/modules/email-notifications/templates/nps-request.tsx) |
| Store record route | [backend/src/api/store/nps/route.ts](../../backend/src/api/store/nps/route.ts) |
| Storefront thanks page | [storefront/src/app/[countryCode]/(main)/nps/page.tsx](../../storefront/src/app/[countryCode]/(main)/nps/page.tsx) |
| Admin widget | [backend/src/admin/components/job/widgets/order-nps.tsx](../../backend/src/admin/components/job/widgets/order-nps.tsx) |

**Env gate**: `NPS_REQUESTS_ENABLED=true`. **Tuning**: `NPS_REQUEST_DAYS_AFTER_DELIVERED` (default 14), `NPS_MIN_GAP_DAYS_PER_CUSTOMER` (default 90), `NPS_MAX_SENDS_PER_RUN` (default 25). **Idempotency**: stamped on `order.metadata.nps_request_sent_at` and `customer.metadata.last_nps_request_sent_at`.

### Passwords (forgot + change) — added 28 Nov 2026
Until 28 Nov 2026 nobody could reset a forgotten password (customers or staff: nothing listened for Medusa's `auth.password_reset` event) and the Profile page's password form was the starter stub.

| Component | Path |
| --- | --- |
| Reset link + email wording (pure, tested) | [backend/src/lib/password-reset.ts](../../backend/src/lib/password-reset.ts) |
| Sends the link (customers → shop page, staff → `/app/reset-password`) | [backend/src/subscribers/auth-password-reset.ts](../../backend/src/subscribers/auth-password-reset.ts) |
| Change password while signed in (checks the current one) | [backend/src/api/store/customers/me/password/route.ts](../../backend/src/api/store/customers/me/password/route.ts) |
| Shop actions `requestPasswordReset` / `resetPassword` / `changePassword` | [storefront/src/lib/data/customer.ts](../../storefront/src/lib/data/customer.ts) |
| "Forgot your password?" page (ask for a link / choose the new password) | [storefront/src/app/[countryCode]/(main)/reset-password/page.tsx](../../storefront/src/app/[countryCode]/(main)/reset-password/page.tsx) · [component](../../storefront/src/modules/account/components/reset-password/index.tsx) |

Medusa's own routes do the work: `POST /auth/customer/emailpass/reset-password` makes a token (one use, 15 minutes, stored server-side) and `POST /auth/customer/emailpass/update` accepts ONLY that token, never a sign-in token. The request route answers 201 whether or not the email has an account. The email reuses the `CUSTOMER_MESSAGE` template, like the confirm-your-email one. New passwords need 8 characters (sign-up itself has no minimum). Changing a password does not sign other devices out.

### Wishlist
Customers bookmark products from PDP and revisit them at `/account/wishlist`. Supports optional variant selection + notes.

**Hidden since 26 Nov 2026:** nothing on the site can add to it. The PDP's `wishlist-button` was deleted as dead code on 7 Jul 2026 (the Studio PDP had stopped using it on 9 Jun), and no item was ever saved. The account menu no longer links the page; the page, routes and `addToWishlist` still exist. Bring back a save button before re-adding the menu link.

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/wishlist/](../../backend/src/modules/wishlist/) |
| Migration | [backend/src/modules/wishlist/migrations/Migration20260616000000.ts](../../backend/src/modules/wishlist/migrations/Migration20260616000000.ts) |
| Module Link customer↔wishlist | [backend/src/links/customer-wishlist.ts](../../backend/src/links/customer-wishlist.ts) |
| Store CRUD routes | [backend/src/api/store/customers/me/wishlist/route.ts](../../backend/src/api/store/customers/me/wishlist/route.ts) + `[id]/route.ts` |
| Storefront data layer | [storefront/src/lib/data/wishlist.ts](../../storefront/src/lib/data/wishlist.ts) |
| Account page | [storefront/src/app/[countryCode]/(main)/account/@dashboard/wishlist/page.tsx](../../storefront/src/app/[countryCode]/(main)/account/@dashboard/wishlist/page.tsx) |
| Grid component | [storefront/src/modules/account/components/wishlist-grid/index.tsx](../../storefront/src/modules/account/components/wishlist-grid/index.tsx) |

`customer_id` + `product_id` denormalised on the row (indexed for fast list/check), plus a Module Link for admin graph queries. POST returns `duplicate: true` if the item is already wishlisted.

### Bundles (curated multi-product gift sets)
Admin curates bundles (e.g. "Coach Starter Pack"); storefront displays them at `/bundles/[handle]` with a wizard.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/bundles/](../../backend/src/modules/bundles/) |
| Migration | [backend/src/modules/bundles/migrations/Migration20260515000000.ts](../../backend/src/modules/bundles/migrations/Migration20260515000000.ts) |
| Admin REST | [backend/src/api/admin/bundles/](../../backend/src/api/admin/bundles/) |
| Store REST | [backend/src/api/store/bundles/](../../backend/src/api/store/bundles/) |
| Admin CRUD page | [backend/src/admin/routes/bundles/page.tsx](../../backend/src/admin/routes/bundles/page.tsx) |
| Storefront UI | [storefront/src/modules/bundles/](../../storefront/src/modules/bundles/) |
| Storefront page | [storefront/src/app/[countryCode]/(main)/bundles/[handle]/page.tsx](../../storefront/src/app/[countryCode]/(main)/bundles/[handle]/page.tsx) |

**Key choice**: bundle items reference products by `handle`, not `product_id` — survives re-imports without manual relink. Unique constraint on bundle `handle`.

### Lookbook (social-proof gallery)
Tag-filterable masonry grid of past client jobs at `/lookbook` (plus the prototype WebGL `/lookbook-sphere` + `/lookbook-cube` galleries). Staff curate via admin.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/lookbook/](../../backend/src/modules/lookbook/) |
| Migration (table) | [backend/src/modules/lookbook/migrations/Migration20260623000000.ts](../../backend/src/modules/lookbook/migrations/Migration20260623000000.ts) |
| Migration (`product_handles` column) | [backend/src/modules/lookbook/migrations/Migration20270710000000.ts](../../backend/src/modules/lookbook/migrations/Migration20270710000000.ts) |
| Admin REST | [backend/src/api/admin/lookbook/](../../backend/src/api/admin/lookbook/) |
| Store REST (resolves linked handles → live PDPs) | [backend/src/api/store/lookbook/route.ts](../../backend/src/api/store/lookbook/route.ts) |
| Admin CRUD page (create **+ edit**) | [backend/src/admin/routes/storefront/lookbook/tabs/lookbook.tsx](../../backend/src/admin/routes/storefront/lookbook/tabs/lookbook.tsx) (Lookbook tab of `/app/studio-and-lookbook`) |
| Product picker (handle-based, reorderable) | [backend/src/admin/components/lookbook/product-picker.tsx](../../backend/src/admin/components/lookbook/product-picker.tsx) |
| Combined dashboard (studio + lookbook) | [backend/src/admin/routes/studio-and-lookbook/page.tsx](../../backend/src/admin/routes/studio-and-lookbook/page.tsx) |
| Storefront page + gallery lightbox | [storefront/src/app/[countryCode]/(main)/lookbook/page.tsx](../../storefront/src/app/[countryCode]/(main)/lookbook/page.tsx) + [lookbook-gallery.tsx](../../storefront/src/modules/lookbook/components/lookbook-gallery.tsx) |

Sort by `weight` ascending; `is_published = false` hides from storefront. Each tile can be fully **edited** in admin (details, photo swap, weight) and **linked to the actual garment(s)** it features. Products are referenced **by handle** (`product_handles` jsonb `{ handles: string[] }`, ordered — same convention as bundles + home-sections, survives re-imports). The store route batch-resolves those handles to live published product summaries (`products: [{ handle, title, thumbnail }]`); the storefront "Start a job like this" CTA (gallery lightbox + sphere + cube detail) deep-links to the **first** linked product's PDP (the studio/customizer), falling back to `/contact` when none is linked. Handles that no longer resolve (deleted/draft/un-imported) are silently dropped — never a dead link. The legacy `product_ids` column is deprecated/unused.

### Home page sections (curated product rails)
Staff curate any number of named product rails shown on the storefront home page from `/app/home-sections`. Each section has a title, optional subtitle (rendered as the eyebrow), a hand-picked **ordered** product list, a publish toggle, and a `weight` (lower = higher on the page). The home page renders every published section in weight order; "Popular products" is just section #1, curated by hand. Replaces the old hardcoded "popular hoodies" inference in `getHomeFeaturedRangeProducts` — which is now the **fallback** when no sections are curated (so the page is never empty mid-rollout).

| Component | Path |
| --- | --- |
| Module + model (`product_handles` jsonb, ordered) + migration | [backend/src/modules/home-section/](../../backend/src/modules/home-section/) |
| Admin REST (list/create + [id] update/delete) | [backend/src/api/admin/home-sections/route.ts](../../backend/src/api/admin/home-sections/route.ts) + [\[id\]/route.ts](../../backend/src/api/admin/home-sections/[id]/route.ts) |
| Admin handle-resolution (chips + unresolved flag) | [backend/src/api/admin/home-sections/resolve/route.ts](../../backend/src/api/admin/home-sections/resolve/route.ts) |
| Store REST (published, weight-ordered) | [backend/src/api/store/home-sections/route.ts](../../backend/src/api/store/home-sections/route.ts) |
| Admin CRUD page `/app/home-sections` | [backend/src/admin/routes/home-sections/page.tsx](../../backend/src/admin/routes/home-sections/page.tsx) |
| Product picker (search + reorder + unresolved badge) | [backend/src/admin/components/home-section/product-picker.tsx](../../backend/src/admin/components/home-section/product-picker.tsx) |
| Storefront data layer | [storefront/src/lib/data/home-sections.ts](../../storefront/src/lib/data/home-sections.ts) |
| By-handle product hydrator | `getProductsByHandle` in [storefront/src/lib/data/products.ts](../../storefront/src/lib/data/products.ts) |
| Home page render + fallback | [storefront/src/app/\[countryCode\]/(main)/page.tsx](../../storefront/src/app/[countryCode]/(main)/page.tsx) |

**Key choice**: products are referenced by **handle**, not id (same as bundles) — curation survives supplier re-imports. Handles that no longer resolve are silently skipped on the storefront and flagged with an **"Unresolved"** badge in the admin picker so staff can fix stale curation. No env gate (additive, fallback-safe); no module link to products (soft handle pointer). `sdk.store.product.list` accepts `handle: string[]`, so one call hydrates every section's products with region pricing.

### Team stores (club / school / company pre-order stores) — built 23 Nov 2026, OFF
A private store link (`/team-store/<handle>`, noindex, optional password) with an organisation's own garments at fixed prices. Each buyer pays for their own order; the store's orders print as one run when it closes. Spec + Sean's eight decisions: `Docs/TEAM_STORES_SPEC.md` (kept untracked: the repo is public). Everything 404s / no-ops / sends nothing until `TEAM_STORES_ENABLED=true` (backend); the admin pages work regardless.

| Component | Path |
| --- | --- |
| Module (`team_store` + `team_store_item`) + migration | [backend/src/modules/team-store/](../../backend/src/modules/team-store/) |
| Pure rules (cart mix, bulk cart, variants, open/close timing, run summary) + tests | [backend/src/lib/team-store.ts](../../backend/src/lib/team-store.ts) · [team-store.spec.ts](../../backend/src/lib/__tests__/team-store.spec.ts) |
| Close / run / housekeeping, emails | [backend/src/services/team-store/run.ts](../../backend/src/services/team-store/run.ts) |
| Hourly job (opens at `opens_at`, closes at `closes_at`, completes delivered runs) | [backend/src/jobs/close-team-stores.ts](../../backend/src/jobs/close-team-stores.ts) |
| Admin REST | [backend/src/api/admin/team-stores/](../../backend/src/api/admin/team-stores/) |
| Cart route (fixed price, `team_store_locked_price`) | [backend/src/api/store/carts/[id]/team-store-items/route.ts](../../backend/src/api/store/carts/[id]/team-store-items/route.ts) |
| Cart-mix guard + bulk-delivery address | [backend/src/api/middlewares/team-store-cart-guard.ts](../../backend/src/api/middlewares/team-store-cart-guard.ts) |
| Admin pages `/app/team-stores` (under Customers) | [backend/src/admin/routes/team-stores/](../../backend/src/admin/routes/team-stores/) |
| Storefront store + approval pages | [storefront/src/app/[countryCode]/(main)/team-store/](../../storefront/src/app/[countryCode]/(main)/team-store/) · [storefront/src/modules/team-store/](../../storefront/src/modules/team-store/) · [storefront/src/lib/data/team-stores.ts](../../storefront/src/lib/data/team-stores.ts) |

Rules that matter:
- **Studio reuse**: an item's "Design in Studio" opens the staff Studio in quote mode with `quote_id=<tsitem_…>` and a `team-store-design:` signature; `/store/quotes/:id/design-items` hands `tsitem_` ids to [design-items.ts](../../backend/src/services/team-store/design-items.ts). No customiser changes.
- **Price lock**: lines carry `team_store_locked_price: true`, exempt in `isLineEligible` (recompute) and `isExempt` (checkout invariant). `team_store_*` keys are server-trust keys (stripped from core line-item routes).
- **One store per cart**: judged from the lines, not `cart.metadata`. Every add route refuses a team-store cart (middleware + `addScpLinesToCart`); the team-store route refuses a cart with anything else.
- **Bulk delivery**: every line `team_store_delivery: "bulk"` → $0 shipping (scp provider + `cart-shipping-options`), and the shipping address is replaced with the store's `organisation_destination` (buyer's name + phone kept).
- **The run is a job**: at close a quote with `source: "team_store"`, status `accepted`, one line per item × size. It is never converted (guard in `convertQuoteToOrder`, skipped by the accepted-quote sweep); its next action is "Run production on the team store". Buyer orders (`order.metadata.team_store_id`) are hidden from the Jobs list.
- **Password guesses** ([password-guesses.ts](../../backend/src/services/team-store/password-guesses.ts), 11 Dec 2026): 10 wrong passwords in 15 minutes lock that visitor (not the store) out of it, on the store page (429 `locked`) and the cart route. Keyed per store + shopper IP: the storefront forwards it with `leadRelayHeaders({ botCheck: false })`; direct callers fall back to `Fly-Client-IP` (never `x-forwarded-for`, which callers write). In memory on the one backend machine, so a deploy clears it.
- **Run job page**: run lines ("<item> — <size>", `group_id` `ts_<item>`) fold into one row per item with size totals in `lineGroup` (`lib/job-lines.ts`); names read "Names (M): …" so every size's names survive the fold.
- **Production**: "Start the run" stamps artwork `approved` on every order with the organiser's store approval as the override reason (no proof emails; the due-date subscriber fires). Blanks and production then move with the bulk stage route.

**Ready-made garments in a team store (AAF party shirt and shorts, 7 Dec 2026).** A garment we don't decorate (cut and sewn by the party shirt maker) is a hidden product: published, only in the "Internal Services" sales channel, `metadata.internal_service: true`, `manage_inventory: false`, one variant per size (`Navy / <size>`). Its store item is a normal `team_store_item` whose `customizer_design` has no prints, only `artifacts[].mockupUrl` pictures (garment, then pattern). Because the product is outside the Webshop channel, the cart's catalogue lookup returns no variant, so the "Variant:" line falls back to the line's own `variant_title` for team-store lines (`savedVariantTitle` in `storefront/src/modules/common/components/line-item-options/index.tsx`). **Measurements:** a store item shows its product's `metadata.size_guide` (the product page's shape: `tips`, `table {header, rows}`, `images`) behind a "Size guide and measurements" button that opens it in a popup in large type (`team-store/components/size-guide-button.tsx`; a table in the card itself was too small to read); `publicStoreView` passes it through, so any product with a size guide gets it. The party garments' tables were saved by `scripts/illustrator/party-shirt/stamp-size-guides.js`; their diagrams are static files in `storefront/public/images/size-guides/`. **Pictures:** the store card loads its pictures through `SafeImage` (the site's image optimiser), not straight from `r2.dev`: the Defence network allows scprints.com.au but blocks `r2.dev`, which left the store with no pictures (7 Dec 2026). Defence IT will not unblock `r2.dev`, so the same day the rest followed: account, organisation portal and production-photo pictures go through `ownDomainImageUrl` (`storefront/src/lib/util/catalog-image-url.ts`: keeps the plain `<img>`, swaps a bucket JPG/PNG link for the site's `/_next/image` address), and proof emails through `emailImageUrl` (`backend/src/lib/email-image-url.ts`). A new picture from the bucket shown to customers uses one of the two; `portal.spec.ts` fails if the range page links `r2.dev` directly. Links that open a picture full size, SVG/PDF previews and documents go through the `/files` rewrite since 12 Dec 2026 (`ownDomainFileUrl`, see storefront-and-studio.md). Not handled: a per-item minimum (20 for party garments) is not enforced. (Since 11 Dec 2026 a team store cart's delivery box says "Made after the store closes on <date>" from the lines' `team_store_closes_at`, with no proof wording or rush request.)

### Group orders (team / club bulk buys)
A customer creates a "group order" off a base product + design, shares a public token, and parents/players submit individual sizes. The owner closes the order; the converter builds one cart with line items per participant.

| Component | Path |
| --- | --- |
| Module + models | [backend/src/modules/group-order/](../../backend/src/modules/group-order/) |
| Migration | [backend/src/modules/group-order/migrations/Migration20260621000000.ts](../../backend/src/modules/group-order/migrations/Migration20260621000000.ts) |
| Store create + roster + status | [backend/src/api/store/group-orders/](../../backend/src/api/store/group-orders/) + [me/group-orders/[id]/status/route.ts](../../backend/src/api/store/customers/me/group-orders/[id]/status/route.ts) |
| Convert-to-cart (idempotent) | [backend/src/api/store/customers/me/group-orders/[id]/convert-to-cart/route.ts](../../backend/src/api/store/customers/me/group-orders/[id]/convert-to-cart/route.ts) |
| Public join page | [storefront/src/app/[countryCode]/(main)/group-order/[token]/page.tsx](../../storefront/src/app/[countryCode]/(main)/group-order/[token]/page.tsx) |
| Account list | [storefront/src/app/[countryCode]/(main)/account/@dashboard/group-orders/page.tsx](../../storefront/src/app/[countryCode]/(main)/account/@dashboard/group-orders/page.tsx) |
| Create-from-design | [storefront/src/app/[countryCode]/(main)/account/@dashboard/designs/[id]/group-order/page.tsx](../../storefront/src/app/[countryCode]/(main)/account/@dashboard/designs/[id]/group-order/page.tsx) |
| Storefront components | [storefront/src/modules/group-order/](../../storefront/src/modules/group-order/) |

**Size matching**: participants type free-text size labels (e.g. "Mens Large"); the converter matches case-insensitively against variant titles/options. Mismatches are skipped and reported back to the owner — coaches don't need to know SKUs. **Idempotency**: re-calling convert-to-cart returns the existing cart (`converted_order_ids.cart_id`). The share page offers only the base colour's sizes (`sizesForBaseColour` in [group-order-lines.ts](../../backend/src/lib/group-order-lines.ts)); the cart is created on the owner's login (`customer_id`, or Medusa files it under a new guest record) and the storefront makes it the active cart. Each cart line's picture is its colour's front photo (`colour_thumbnail`, as on range orders).

**Privacy**: the share page (`GET /store/group-orders/:token`) returns names, sizes and notes only to the signed-in organiser (optional customer auth in middlewares.ts). Everyone else with the link gets `participant_count` and an empty `participants` list.

### Organisations (schools, clubs, businesses)
Top-level grouping of customers. Members have a role (owner / purchaser / viewer). Tax-exempt + default pricing tier are properties of the org.

| Component | Path |
| --- | --- |
| Module + models | [backend/src/modules/organisation/](../../backend/src/modules/organisation/) |
| Migration | [backend/src/modules/organisation/migrations/Migration20260624000000.ts](../../backend/src/modules/organisation/migrations/Migration20260624000000.ts) |
| Admin REST | [backend/src/api/admin/organisations/](../../backend/src/api/admin/organisations/) |
| Admin CRUD page | [backend/src/admin/routes/organisations/page.tsx](../../backend/src/admin/routes/organisations/page.tsx) |
| Account page | [storefront/src/app/[countryCode]/(main)/account/@dashboard/organisations/page.tsx](../../storefront/src/app/[countryCode]/(main)/account/@dashboard/organisations/page.tsx) |

**Handle**: auto-slugified (lowercased, non-alphanumeric → dashes, deduped). One customer can belong to multiple orgs.

**Feature freeze (from 28 Nov 2026):** no new portal features until the first organisation's first order has been delivered. Bug fixes only, each with a check (see Tests). "Ready" means `pnpm test:portal` and the portal browser journey pass after the last deploy, not another open-ended review round.

**Prices page hidden (28 Nov 2026):** `/account/prices` (the downloadable price list from the portal extras) is no longer linked from the account menu or the Documents page; for tier customers it repeated one flat price across every quantity column. The page and `/api/account/prices` still exist. Garments show the signed-in customer's own price.

**Prices on the range order form (28 Nov 2026):** each row of Our range shows what one garment costs the signed-in member before any quantity is typed ("$20.43 each · 10+ $19.43 · 50+ $17.93"). `GET …/organisations/:id/range/price-breaks` → `rangeItemPriceBreaks` in [services/org-range/index.ts](../../backend/src/services/org-range/index.ts) prices one garment (smallest size of the saved colour) alone at 1, 10, 20, 50 and 100 with `priceLinesInCart`, the same code the running price and the cart use, so the two can't disagree (checked in `t2-range.mjs`). Cached 5 minutes per organisation + customer in the backend's memory; designs are priced one at a time because their payloads can be megabytes.

**Optional tabs:** Uniform allowance and Brand kit are hidden on the customer's organisation page until staff switch them on for that organisation (admin → Organisations; stored in `organisation.metadata.portal_extras`). Drafts & approvals stays visible: checkout's "Save as a draft" / "Send for approval" and member spend limits lead to it.

**Order links (built 2 Dec 2026 on the uniform allowance, tab renamed "Order links"):** the organisation pays; each person gets their own no-login link (`/allowance/<token>`), so we know who ordered what, and "Add everything to cart" makes one order on the account. People can be added by email alone (`organisation_roster_member.email`; they type their name on first opening, never overwriting a name the organisation set). The owner pastes addresses (`…/allowances/:aid/people { emails }`), and we email each link and reminders (`…/allowances/:aid/send { kind: "links" | "reminders" }`, wording in [order-link-email.ts](../../backend/src/lib/order-link-email.ts), one send per 600 ms for Resend's limit, stamps `emailed_at` / `reminded_at`). Items with `ask_name` take a name per garment (`print_name`), which rides on `allowance_people` to the job window. Same-named designs on different colours show as one choice with a colour picker. Checks: `t20-order-links.mjs`. Members paying for their own order is the **team store**, not this.

**Members added before they have a login** are guest records, and sign-up makes a separate account (Medusa never merges). Confirming the email moves the guest record's memberships onto the account (`claimGuestMemberships`, called from `/store/customers/verify-email`), and staff adding a guest record when a confirmed login exists get the login instead (`preferAccountCustomerId`): [organisation-guest-claim.ts](../../backend/src/services/organisation-guest-claim.ts).

### Quotes (sales pipeline)
Lead capture from BYO + contact form + admin-created leads. Statuses: `new` → `quoted` → `accepted` / `lost` / `expired`. Line items live as JSON until acceptance, then become a real Medusa **order** — accepting IS ordering. The customer's HMAC-signed accept link, staff setting the status to Accepted, and the admin "Convert to order" button all run the same `convertQuoteToOrder` ([services/quote/convert.ts](../../backend/src/services/quote/convert.ts)): unpaid order at the quoted prices, tax invoice emailed, and (customer path) a Stripe Payment Link for the total so they can pay by card on the spot. Until 2026-10-16 acceptance only built a cart, so an unpaid cart meant the quote never became an order. Staff build a quote's lines two ways: pick **real catalog products** (variant search with live region price) or **design artwork per line in the real Studio** (the storefront customiser opened in a popup — see "Studio quote mode" below). On acceptance each line lands on the order at the **quoted** `unit_price` (negotiation honoured) carrying its `customizerDesign`, so the order line is a full customizer line (mockup PDF / downloads / print-details all work).

| Component | Path |
| --- | --- |
| Module + models (`quote` + `quote-event`) | [backend/src/modules/quote/](../../backend/src/modules/quote/) |
| Migration | [backend/src/modules/quote/migrations/Migration20260618000000.ts](../../backend/src/modules/quote/migrations/Migration20260618000000.ts) |
| Admin REST | [backend/src/api/admin/quotes/](../../backend/src/api/admin/quotes/) |
| Store submission | [backend/src/api/store/quotes/route.ts](../../backend/src/api/store/quotes/route.ts) |
| Accept-link generator | [backend/src/api/admin/quotes/[id]/accept-link/route.ts](../../backend/src/api/admin/quotes/[id]/accept-link/route.ts) |
| Accept signing helper | [backend/src/services/quote-accept/sign.ts](../../backend/src/services/quote-accept/sign.ts) |
| **Studio design-link generator** | [backend/src/api/admin/quotes/[id]/design-link/route.ts](../../backend/src/api/admin/quotes/[id]/design-link/route.ts) |
| **Studio design relay (store)** | [backend/src/api/store/quotes/[id]/design-items/route.ts](../../backend/src/api/store/quotes/[id]/design-items/route.ts) |
| **Studio design signing helper** | [backend/src/services/quote-design/sign.ts](../../backend/src/services/quote-design/sign.ts) |
| **Storefront bridge** | [storefront/src/app/api/quote-bridge/items/route.ts](../../storefront/src/app/api/quote-bridge/items/route.ts) |
| **Customiser quote-mode branch** | [storefront/src/modules/customizer/templates/index.tsx](../../storefront/src/modules/customizer/templates/index.tsx) — search `isQuoteMode` |
| **Product+variant picker** | [backend/src/admin/components/quotes/product-line-picker.tsx](../../backend/src/admin/components/quotes/product-line-picker.tsx) |
| **Poll-merge helper (pure, tested)** | [backend/src/admin/lib/quote-line-merge.ts](../../backend/src/admin/lib/quote-line-merge.ts) |
| Quotes are listed in Jobs (`/app/jobs`); `/app/quotes` only redirects (`?id=` → the job). New job drawer | [backend/src/admin/components/quote/new-quote-drawer.tsx](../../backend/src/admin/components/quote/new-quote-drawer.tsx) |
| **Quote tools inside the job window** (email customer, status, assignee, estimate, message, mood board, breakdown, line editor, Studio popup/polling) | [backend/src/admin/components/quote/quote-detail.tsx](../../backend/src/admin/components/quote/quote-detail.tsx) (`QuoteTools`) |
| Accept → cart (honours quoted price + carries design) | [backend/src/api/store/quotes/[id]/accept/route.ts](../../backend/src/api/store/quotes/[id]/accept/route.ts) |
| Customer acceptance page | [storefront/src/app/[countryCode]/(main)/quote-accept/[id]/page.tsx](../../storefront/src/app/[countryCode]/(main)/quote-accept/[id]/page.tsx) |
| Storefront accept form | [storefront/src/modules/quote-accept/](../../storefront/src/modules/quote-accept/) |

**Studio quote mode** (mirrors POS): admin "Design in Studio" → `design-link` mints a signed `…/customizer?quote_id=&qsig=&group=&handle=` URL → popup → the customiser's `isQuoteMode` add-to-cart branch POSTs one request (a `group_id` + array of per-size lines) to the storefront `quote-bridge`, which forwards to `/store/quotes/:id/design-items`. That route verifies the `qsig`, **replaces every line with the incoming `group_id`** then appends the new set (so re-editing a design cleanly replaces it, never duplicates), and persists to the `quote.line_items` JSON (no migration — the per-line shape just grew: `id, product_id, variant_id, product_handle, thumbnail, customizerDesign, print_size_id, group_id`). The admin page polls every 2s while the popup is open and merges via `mergeServerRows` (server owns design/linkage fields; local owns in-progress qty/price/title/description edits); "Save line items" is disabled while the popup is open to avoid a lost-update race.

**Pricing gotchas**: the customiser's `discountedUnitPriceCents` is **major units (dollars)** despite the suffix — quote mode ×100s it to cents before posting (see comment in the `isQuoteMode` branch). Accept-route lines are stamped `metadata.quote_locked_price = true` so a later cart-wide SCP recompute (triggered when the customer edits their cart) can't re-tier the negotiated price — [recompute-scp-cart-pricing.ts](../../backend/src/lib/recompute-scp-cart-pricing.ts) `isLineEligible` skips locked lines. A line with a NULL `unit_price` falls back to catalog price on acceptance (not $0).

**Quote edits after conversion** (11 Dec 2026): conversion runs once, so later quote edits don't touch the order by themselves, and Medusa's own order edit can't change a price. The orange bar under the quote's line editor (`OrderLinesCallout`, `GET/POST /admin/quotes/:id/order-lines`, [add-lines-to-order.ts](../../backend/src/services/quote/add-lines-to-order.ts)) lists quote lines not on the order (`quoteLinesMissingFromOrder`) and order lines whose quote line was repriced, requantified or deleted (`orderLinesChangedOnQuote` in [quote-order-lines.ts](../../backend/src/lib/quote-order-lines.ts), linked by `metadata.quote_line_id` only); **Update order** applies both in one order edit. A quote line Enter sizes split into several order lines is only ever taken off whole, never repriced. Check: `scripts/portal-e2e/t22-quote-order-sync.mjs`. Found on order #180: $44.99 changed to $45 on the quote, the order kept $44.99. Postage that conversion made the order's shipping counts as on the order through the shipping method's `data.quote_line_id` (13 Dec 2026: before that, the bar offered it again and Add to order would have charged it twice; a postage price changed on the quote doesn't reach the order's shipping). Postage added after conversion goes on as the order's shipping too (16 Dec 2026, `freightShippingMethods` in convert.ts, shared by conversion and Update order; until then it landed as an item, so shipping read $0 and reports counted it as sales: order #184, whose $15 is still an item). On a paid order the edit leaves the difference owing (checked in t22). **Review of every post-order change, 13 Dec 2026** (order #184: customer accepted as pickup, was charged the quote's $15 postage, staff deleted the line and no bar showed; the open $96.59 pay link would have been re-sent by Email invoice). Staff process and the full table of changes: STAFF_GUIDE "Changing a job after it's an order". What now holds, each checked in t22:
- **Postage follows the delivery choice.** Conversion with pickup charges no postage (`chargedFreight` in convert.ts); the line stays on the quote. On a pickup order quote postage isn't "missing", and postage on the order comes off with reason "customer picks up" (`shippingRemovedFromQuote` for the shipping method, `orderLinesChangedOnQuote` for postage added as a line), both with `{ pickup }` from `order.metadata.delivery_method`. Switching the job to delivery offers it again. The job panel remounts the quote tools on a delivery switch so the bar refreshes.
- **Postage deleted from the quote comes off**: `SHIPPING_REMOVE` action in the same order edit (Medusa's own recipe from `removeDraftOrderShippingMethodWorkflow`). Repricing postage is not carried (`SHIPPING_UPDATE` is a no-op in Medusa): delete and re-add.
- **Quantity 0 = off** (was silently ignored), reason "quantity 0 on the quote".
- **Title/description changes carry** (`to_title` / `to_description`), written with `updateOrderLineItems` + `updateOrderItem` (description lives in line metadata on both tables). No order edit when only wording changed. Lines Enter sizes replaced (variant differs from the quote line) are skipped: own title and prices.
- **Pay link follows every total change**: `subscribers/order-edit-renew-pay-link.ts` on `order-edit.confirmed` (Update order, Enter sizes, vectorization fee, screen reprice, Medusa's own edit) runs `replaceStaleAmountLinks` ([close-paid-links.ts](../../backend/src/services/stripe-payment-link/close-paid-links.ts)): open `full`/`balance` links whose amount isn't what's owed are switched off and one for the new amount opened; deposit/manual links kept; an order with no link gets none. Locked per order (`pay-link:<id>`). Email invoice runs it again before reading the link and sends no card button if it fails, never a stale one.
- Not handled: edits made only on Medusa's own order page don't flow back to the quote, so the bar offers to undo them. The guide says to edit through the quote.

**Event log**: every status change / assignment / message / design attach lands as a `quote_event` row — append-only audit (design saves reuse `line_items_updated`). **Public ID**: ULID last-10 chars upper-cased for shareable refs. **Mood-board uploads**: base64 in POST, soft-fails if upload fails so the quote still creates. **Emails**: triggers `CONTACT_NOTIFICATION_EMAIL` on submission; `SUPPORT_REPLY_TO_EMAIL` is the reply-to. **Secrets**: signs accept-links AND Studio design-links with `NPS_LINK_SECRET` (distinct message prefixes — `quote:` vs `quote-design:` — so the two tokens aren't interchangeable).

### Open carts (enquiry ↔ cart link, staff cart view)
Medusa's admin has no cart view, so a customer who designs in the Studio and then enquires ("my designs are in the cart") was invisible without a DB query. One read helper, `findOpenCarts(container, { q })` in [backend/src/lib/open-carts.ts](../../backend/src/lib/open-carts.ts), takes an email, name, `cart_…`, `cali_…` (cart **line** id — customers/AI agents quote these back as "saved design" ids) or `cus_…`, and returns unfinished carts with each line's mockup / print-file / customer-upload URLs (raw SQL pulling only those jsonb fragments, never the multi-MB Fabric payload). It powers: the **contact-form notification** (open carts for the sender's email appended in the body; the `[Has cart $X]` subject prefix was removed 12 Dec 2026, see below), the **`/app/open-carts`** admin page, the **customer-detail widget** ([customer-open-carts.tsx](../../backend/src/admin/widgets/customer-open-carts.tsx)), and **cmd-K** (ids or emails). `createQuoteFromCart` copies a cart into a `new` quote (`source: "cart"`, designs intact, cart prices) — idempotent via `cart.metadata.requested_quote_id`, which the order inherits: when that cart is checked out, a still-`new` cart quote is closed as handled on the order (see `order-placed.tsx` in backend-services); used by the admin "Convert to quote" button (`POST /admin/open-carts/:id/quote`) and the storefront cart's **"Email me a proof / quote instead"** button ([request-quote](../../storefront/src/modules/cart/components/request-quote/index.tsx) → [`POST /store/cart-quote-requests`](../../backend/src/api/store/cart-quote-requests/route.ts), which emails staff only on first creation).

### Lead-form spam protection (relay-only + honeypot + BotID flag)
The backend lead routes that email staff — `POST /contact`, `POST /store/quotes`, `/store/quotes/poa-request`, `/store/cart-quote-requests` — 403 anything not relayed by the storefront: the Vercel relays send `x-scp-relay: <REVALIDATE_SECRET>` (already shared by both apps; checked by [backend/src/lib/lead-relay.ts](../../backend/src/lib/lead-relay.ts), open when unset for local dev). The relays ([storefront/src/lib/util/lead-relay.ts](../../storefront/src/lib/util/lead-relay.ts)) also forward the visitor's real IP / user agent (the backend used to log Vercel's `node` + AWS IP for every submission) and Vercel **BotID**'s verdict as `x-scp-bot: 1`, which **flags** (`metadata.bot_flagged` on the job, shown as a "Possible bot" badge in the Jobs list; never in the email) rather than blocks. **A staff alert whose replyTo is the customer carries nothing internal, in the subject or the body**: staff reply from Gmail, the reply quotes the whole alert, and Outlook shows it in full (a school enquirer got "Re: [⚠ Possible bot] …" on 11 Dec 2026). BotID flagged 2 of 40 enquiries in Oct-Dec 2026, both real people on Windows Edge 158 — AI shopping agents acting for real customers still reach staff. Contact / BYO / hats forms carry a hidden honeypot ([honeypot-field](../../storefront/src/modules/common/components/honeypot-field/index.tsx)); filled = relay returns fake success and forwards nothing. **Any new path that calls `leadRelayHeaders()` with the bot check must be listed in [storefront/src/instrumentation-client.ts](../../storefront/src/instrumentation-client.ts)**, else every visitor reads as a bot. If `REVALIDATE_SECRET` is ever rotated, rotate it on Fly AND Vercel together or every form 403s. Contact-form attachment uploads (`/store/contact/attachments`) are NOT gated (browser posts direct for size; they don't email staff).

### Customer tiers, tax-exempt (B2B pricing & invoicing)
Tier system overrides the quantity-ladder with a flat rate via Medusa price-list rules. Tax-exempt status is snapshotted onto the order at `order.placed` so historical invoices stay correct even if customer state changes later.

| Component | Path |
| --- | --- |
| Tier constants (backend) | [backend/src/lib/customer-tiers.ts](../../backend/src/lib/customer-tiers.ts) |
| Tier constants (storefront mirror) | [storefront/src/lib/customer-tiers.ts](../../storefront/src/lib/customer-tiers.ts) |
| Bootstrap script | [backend/src/scripts/seed-customer-tiers.ts](../../backend/src/scripts/seed-customer-tiers.ts) |
| Tax-exempt snapshot | [backend/src/subscribers/stamp-order-tax-exempt.ts](../../backend/src/subscribers/stamp-order-tax-exempt.ts) |
| Customer-tier widget | [backend/src/admin/widgets/customer-tier.tsx](../../backend/src/admin/widgets/customer-tier.tsx) |
| Customer tax-exempt widget | [backend/src/admin/widgets/customer-tax-exempt.tsx](../../backend/src/admin/widgets/customer-tax-exempt.tsx) |
| Customer tags & notes widget | [backend/src/admin/widgets/customer-tags-notes.tsx](../../backend/src/admin/widgets/customer-tags-notes.tsx) |
| Tier regen job (`0 6 * * *`) | [backend/src/jobs/regenerate-tier-prices.ts](../../backend/src/jobs/regenerate-tier-prices.ts) |

**Tier ladder**: 8 ranks from platinum (1.30×) to member (1.65×), applied to ex-GST supplier cost to give a GST-inclusive flat price (rebased 2026-08 from 1.10–1.45 after the inc-GST cutover left Platinum at 0% margin — [customer-tiers.ts](../../backend/src/lib/customer-tiers.ts) is authoritative). Customers are assigned by adding them to the matching "Tier: X" customer group.

**No free shipping, for anyone**: SC Prints doesn't offer free delivery. The tag-based free-shipping perk (`FREE_SHIPPING_TAGS`, the "Free shipping on this order" checkout banner, `order.metadata.applied_perks`) was removed on 28 Nov 2026. Don't bring it back, and don't offer free delivery in quotes. Older orders may still carry an empty `applied_perks`; nothing reads it.

**Sync**: backend and storefront tier constants must agree; `pnpm check-customer-tiers-sync` checks it.

### Chatbot (pre-sale AI assistant)
Claude Haiku-powered storefront widget answering decoration/pricing questions. Session-persistent via `sessionStorage`.

| Component | Path |
| --- | --- |
| Widget | [storefront/src/modules/chatbot/components/chat-widget.tsx](../../storefront/src/modules/chatbot/components/chat-widget.tsx) |
| API proxy | [storefront/src/app/api/chat/route.ts](../../storefront/src/app/api/chat/route.ts) |
| System prompt | [storefront/src/lib/chatbot/system-prompt.ts](../../storefront/src/lib/chatbot/system-prompt.ts) |

**Env**: `ANTHROPIC_API_KEY` (route returns 503 if unset). **Model**: `claude-haiku-4-5` with prompt caching (`cache_control: ephemeral`); max 600 output tokens.

**Gotcha**: pricing is hard-coded in the system prompt. Whenever the decoration estimators or pricing-panel change, also update the prompt — there is no shared pricing module the prompt reads from.

### Production ETA (live delivery window)
Computes a customer-facing lead-time range (e.g. "4-7 business days") from current queue depth per stage. Surfaces on PDP.

| Component | Path |
| --- | --- |
| Pure ETA math | [backend/src/services/production-eta/compute-eta.ts](../../backend/src/services/production-eta/compute-eta.ts) |
| Container wrapper | [backend/src/services/production-eta/get-eta.ts](../../backend/src/services/production-eta/get-eta.ts) |
| Store route | [backend/src/api/store/production-eta/route.ts](../../backend/src/api/store/production-eta/route.ts) |
| Storefront fetcher | [storefront/src/lib/data/production-eta.ts](../../storefront/src/lib/data/production-eta.ts) |

**Config**: all hard-coded in `compute-eta.ts` (baseline days per stage, daily throughput, congestion multiplier `1.4`, min range `2` days, min ETA `4` days). No env overrides yet — promote to env before multi-shop deployments.

The cart's **Estimated delivery** dates ([delivery-window.ts](../../storefront/src/modules/cart/lib/delivery-window.ts)) skip weekends and NSW public holidays. The holiday list is typed in per year and ends at 2027: add 2028 before December 2027.

### Best Sellers (live top-N)
Live top-selling products query for nav + home rails. Computed on each request from non-cancelled order lines in a rolling window (default 30 days).

| Component | Path |
| --- | --- |
| Store route | [backend/src/api/store/products/top-selling/route.ts](../../backend/src/api/store/products/top-selling/route.ts) |

**Defensive**: returns 204 on any error so the rail doesn't break the page. Capped at 5000 line items per query — promote to a materialised view if volume exceeds that.

### Shop categories + Industries + Services + Brands menus
Hierarchical mega-menu nav: audience × garment-type (Mens / Womens / Kids / Accessories × T-shirts / Hoodies / Polos / ...). Categories are inferred from product metadata during import; staff override via admin. Industries + Services menus are static-data-driven; Brands menu reads from the Brand module.

| Component | Path |
| --- | --- |
| Category tree + inference helpers | [backend/src/lib/shop-categories.ts](../../backend/src/lib/shop-categories.ts) |
| One-shot bootstrap | [backend/src/scripts/setup-shop-categories.ts](../../backend/src/scripts/setup-shop-categories.ts) |
| Storefront category module | [storefront/src/modules/categories/](../../storefront/src/modules/categories/) |
| Category landing | [storefront/src/app/[countryCode]/(main)/categories/[...category]/page.tsx](../../storefront/src/app/[countryCode]/(main)/categories/[...category]/page.tsx) |
| Industries module + pages | [storefront/src/modules/industries/](../../storefront/src/modules/industries/) + [pages](../../storefront/src/app/[countryCode]/(main)/industries/) |
| Services data + pages | [storefront/src/modules/services/](../../storefront/src/modules/services/) + [pages](../../storefront/src/app/[countryCode]/(main)/services/) |
| Brand menu cards | [storefront/src/modules/brands/components/](../../storefront/src/modules/brands/components/) |

**Importer wiring**: `ensureCategoryTree()` + `assignCategoriesToProducts()` are called by the AS Colour, FashionBiz, and AP importers — new product imports land in the right categories automatically.

### Decoration estimators (price + rush)
Per-method (screen / DTF / embroidery / UV-DTF) live price + rush calculators. Used on PDP and in the customizer's pricing panel.

| Component | Path |
| --- | --- |
| Storefront estimators | [storefront/src/modules/decoration/](../../storefront/src/modules/decoration/) |
| Embroidery canvas + stitch estimator | [storefront/src/modules/embroidery/](../../storefront/src/modules/embroidery/) |
| Backend embroidery pricing | [backend/src/lib/embroidery-pricing.ts](../../backend/src/lib/embroidery-pricing.ts) |
| Backend DTF pricing | [backend/src/lib/scp-dtf-print-pricing.ts](../../backend/src/lib/scp-dtf-print-pricing.ts) |
| Cart-decoration serialiser | [storefront/src/lib/util/cart-decorations.ts](../../storefront/src/lib/util/cart-decorations.ts) |
| BYO (bring-your-own garments) | [storefront/src/app/[countryCode]/(main)/byo/page.tsx](../../storefront/src/app/[countryCode]/(main)/byo/page.tsx) |

**Sync risk**: pricing constants live in TS files on both sides. If you bump a price band, also update the storefront mirror (`pnpm check-sync` catches DTF, embroidery, screen and Supacolour drift) and the chatbot system prompt, which nothing checks.

**Studio per-print prices**: anything in the Studio that shows one print's price goes through `fullColourUnitMajor(card, sizeId, tierIndex)` in [storefront/src/modules/customizer/lib/pricing.ts](../../storefront/src/modules/customizer/lib/pricing.ts), the same helper `calculatePricing` uses for the total, so DTF and Supacolour (poly/blend) garments can't show different numbers in the rows and the total. Until 12 Dec 2026 the Price breakdown rows read the DTF table directly and showed DTF prices on poly garments.

### Guides (static content pages)
Reference docs (CMYK ↔ DTF colour chart, etc.) live as TS data + page templates.

| Component | Path |
| --- | --- |
| Guides module | [storefront/src/modules/guides/](../../storefront/src/modules/guides/) |
| Guide pages | [storefront/src/app/[countryCode]/(main)/guides/](../../storefront/src/app/[countryCode]/(main)/guides/) |
