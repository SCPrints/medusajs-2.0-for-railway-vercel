# Environment variables (backend + storefront), search, Redis, first-time setup

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## Required environment variables

### Backend (`backend/.env`)

| Variable | Purpose | Default |
| --- | --- | --- |
| `STOREFRONT_URL` | Used in stage-change emails to build the "View order" link. | none — emails still send, just without a CTA button |
| `STOREFRONT_DEFAULT_COUNTRY_CODE` | Country-code prefix to inject into the storefront URL (e.g. `au` → `/au/account/orders/...`). | none |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Full JSON key for a service account with read access to GSC + GA4. Powers the `/app/seo-analytics` admin page. | none — page shows "empty" state |
| `GSC_SITE_URL` | GSC property URL (exact form from Search Console, e.g. `https://sc-prints.com.au/` or `sc-domain:sc-prints.com.au`). | none |
| `GA4_PROPERTY_ID` | Numeric GA4 property ID (not the measurement ID). | none |
| `SEO_IMPERSONATION_USER` | Optional. Workspace user to impersonate via Domain-Wide Delegation (e.g. `info@scprints.com.au`). Use when Google's IAM rejects adding the SA directly to GSC/GA4. Requires DWD enabled on the SA in GCP and the SA's Client ID authorized in admin.google.com → Security → API Controls → Domain-wide Delegation with scopes `webmasters.readonly` + `analytics.readonly`. When set, the SA inherits the impersonated user's permissions and no direct grant is needed on either property. | unset — SA authenticates as itself |
| `GOOGLE_DRIVE_JOBS_FOLDER_ID` | Optional. ID of the Google Drive "Jobs" parent folder (URL part after `/folders/`). Enables the "Create job folder" widget on the admin order detail page — creates `Company \| Customer \| Order#` with `Files` (customer original uploads) + `Mockups` (customizer mockups + revised proofs) subfolders and uploads the order's artwork into them, via the same service account/DWD as SEO analytics (DWD entry needs the `auth/drive` scope + Drive API enabled in GCP). Stamped on `order.metadata.drive_folder` with `uploaded_urls` sync tracking, idempotent; "Sync files to Drive" pushes late-arriving files. | unset — widget hidden |
| `POSTHOG_PERSONAL_API_KEY` | Optional. PostHog **Personal** API Key (Settings → Personal API keys). Required for the Reports page PostHog tile to render live numbers. Different from `POSTHOG_API_KEY` (which is the Project key used to *send* events). | unset — tile shows setup hint |
| `POSTHOG_PROJECT_ID` | Optional. Numeric PostHog project ID (visible in URLs like `app.posthog.com/project/12345/...`). Required alongside `POSTHOG_PERSONAL_API_KEY`. | unset |
| `POSTHOG_HOST` | Optional. PostHog instance host. Use `https://us.i.posthog.com` (default), `https://eu.i.posthog.com`, or your self-hosted URL. | `https://us.i.posthog.com` |
| `STRIPE_PAYMENT_LINK_WEBHOOK_SECRET` | Signing secret for the dedicated Stripe webhook that handles admin-created Payment Links. Configure a **second** Stripe webhook endpoint at `{backend}/hooks/stripe-payment-link` subscribed to `checkout.session.completed`. Distinct from `STRIPE_WEBHOOK_SECRET` (Medusa's checkout flow). When unset, the admin "Create payment link" button is hidden and the webhook returns 503. | unset — payment-link feature disabled |

| `FASHIONBIZ_API_TOKEN` | Optional. FashionBiz Public API v3 token (Authorization: `Token <token>`). Required to enable the FashionBiz importer + nightly stock sync. When unset, the FashionBiz module is not registered and the cron is a no-op. | unset |
| `FASHIONBIZ_BRANCH` | Optional. FashionBiz country shorthand: `au`, `nz`, or `ca`. | `au` |
| `FASHIONBIZ_BASE_URL` | Optional. FashionBiz API base URL — only override for staging or proxy. | `https://www.fashionbizapis.com/api/v3` |
| `FASHIONBIZ_COST_ADJUSTMENT` | Multiplier applied to the API "1-99" tier price before it's fed into the bulk-price ladder. The FashionBiz public API exposes a published "1-99" wholesale tier, but the distributor storefront (`au-store.fashionbizapps.com`) charges SC Prints **~15% above that tier** (observed 2026-05-13 across P400MS/BP2616MS/BP2610MS/P515MS, ratios 1.1505/1.1498/1.1498/1.1541). Production should set this to `1.15` so the retail ladder is calculated from the cost we'll actually be billed. | `1.0` (no adjustment — undercharges by ~15% if left at default) |

| `AUSSIE_PACIFIC_API_TOKEN` | Optional. Aussie Pacific Public API v1 bearer token (Authorization: `Bearer <token>`). Required to enable the AP importer + daily stock sync + dropship-order send. When unset, the AP module is not registered and the cron is a no-op. | unset |
| `AUSSIE_PACIFIC_BASE_URL` | Optional. Aussie Pacific API base URL — only override for staging or proxy. | `https://api.aussiepacific.com.au` |
| `AUSSIE_PACIFIC_COST_ADJUSTMENT` | Multiplier applied to the API `price` field before it's fed into the bulk-price ladder. We currently assume AP's `price` is ex-GST cost (same convention as AS Colour and the FashionBiz "1-99" tier), so default is `1.0`. Calibrate against the first real invoice — if AP returns inc-GST prices, set `0.909`; if AP's published price sits below the trade rate (like FashionBiz's distributor storefront), set the observed ratio. The first 5 styles emit a calibration log line during import so the operator can sanity-check before scaling up. | `1.0` |
| `AUSSIE_PACIFIC_DEFAULT_SHIPPING_METHOD` | Optional. Default shipping method embedded in dropship order payloads. Falls back to the form input on the admin widget when unset. | unset |
| `GILDAN_XLSX_PATH` | Optional. Default absolute path to the Gildan Brands Australia data file for the CLI `import-gildan-from-xlsx` script. Ignored by the admin upload UI. | unset |
| `GILDAN_COST_ADJUSTMENT` | Multiplier applied to Gildan's `Classic` cost column before it's fed into the bulk-price ladder. The Classic tier is SC Prints' assigned wholesale tier per Gildan (ex GST). Calibrate against the first invoice — set above 1.0 if Gildan's actual billing rate exceeds the column value. | `1.0` |
| `GILDAN_IMAGE_SCRAPE_CACHE_DIR` | Disk cache directory for the BigCommerce image scraper. Cached file contains a filename→URL map per `(brand, style)`. Point at a persistent volume (e.g. Fly volume mount) so the cache survives deploys. | `/tmp/gildan-image-cache` |
| `QUOTE_EXPIRY_CRON_ENABLED` | Daily cron that transitions `status = quoted` quotes whose `expires_at` is past to `status = expired`, appending a `QuoteEvent` + audit row. Off by default so dry-running quote workflows in dev doesn't auto-expire stale test data. See [backend/src/jobs/expire-quotes.ts](../../backend/src/jobs/expire-quotes.ts). | `false` |
| `OWNER_AUTOSTAMP_ENABLED` | Auto-assigns ownership on every new order — inheriting the customer's owner first, falling back to `pickNextOwner()` from the rotation table. Off by default so existing orders aren't disrupted before the rotation is populated. See [backend/src/subscribers/order-placed-stamp-owner.ts](../../backend/src/subscribers/order-placed-stamp-owner.ts). | `false` |
| `TASKS_OVERDUE_CRON_ENABLED` | Daily 09:00 UTC cron that walks active tasks with `due_at` in the past, stamps `last_overdue_notified_at`, writes audit rows on every anchored entity, and emits `task_overdue_notified` PostHog events. Email/Slack delivery is deferred to a follow-up. Off by default so dev/staging doesn't spam during testing. See [backend/src/jobs/notify-overdue-tasks.ts](../../backend/src/jobs/notify-overdue-tasks.ts). | `false` |
| `UNSUBSCRIBE_LINK_SECRET` | HMAC key used to sign the one-click unsubscribe URL embedded in marketing emails. Same shape as `NPS_LINK_SECRET`: must be set in prod (so links can't be forged), dev placeholder used otherwise so links verify locally. | `unsubscribe-dev-secret-do-not-use-in-prod` |
| `MARKETING_PREFERENCE_CENTER_URL` | Where one-click unsubscribe redirects after writing the suppression row. Storefront page that confirms the action / lets the customer toggle per-stream prefs. Falls back to `/` if unset. | unset (recommend `${STOREFRONT_URL}/email-preferences`) |
| `AUTOMATION_EXPANDED_TRIGGERS_ENABLED` | Gates the Phase 10 trigger expansion (`customer.created`, `order.delivered`) and the new actions (`create_task`, `assign_owner`). Off by default so existing rules using only `order.placed` + `order.production_stage_changed` keep working unchanged until staff opt in. | `false` |
| `IMAGE_AUDIT_ENABLED` | Gates the weekly product-image liveness cron ([backend/src/jobs/audit-product-images.ts](../../backend/src/jobs/audit-product-images.ts)), which HEAD-checks every thumbnail **and every gallery image** and stamps `metadata.image_audit = { status: "broken", broken_urls, … }` on dead URLs to power the "Broken image" data-quality flag in `/app/product-data`. Off by default because a full sweep hits external supplier CDNs — **ON in production since 2026-06-10**. The on-demand "Scan images" button in the admin works regardless of this gate. | `false` |
| `IMAGE_AUTO_REPAIR_ENABLED` | Gates the weekly supplier-image **self-heal** cron ([backend/src/jobs/repair-supplier-images.ts](../../backend/src/jobs/repair-supplier-images.ts)) — runs the AS Colour repair + website-scrape scripts and purges the storefront cache, so external CDN rot is fixed without a human in the loop. **ON in production since 2026-06-10.** | `false` |
| `QUOTE_CONVERSION_ENABLED` | Master switch for the quote-on-order-placed / quote-on-order-cancelled subscribers (Phase 11). ON by default — closing the quote loop is the desired behaviour in production. Set to `false` to disable the loop closure without removing the subscribers. | `true` |
| `STALE_ORDER_ESCALATION_DAYS` | How many days an order stays in `metadata.is_stale = true` before the manager-escalation path fires (Phase 11). Distinct from `STALE_ORDER_THRESHOLD_DAYS` (which controls when "stale" is flagged in the first place). | `3` |
| `STALE_ORDER_MANAGER_EMAIL` | Comma-separated inboxes that get the manager escalation when an order has been stale longer than `STALE_ORDER_ESCALATION_DAYS`. Unset = no escalation (the owner task + audit still fire). | unset |
| `PROOF_REMINDERS_ENABLED` | Gates the weekday proof-reminder cron ([send-proof-reminders.ts](../../backend/src/jobs/send-proof-reminders.ts)). `true` in production since 12 Dec 2026. | `false` |
| `GUEST_DESIGN_EMAILS_ENABLED` | Lets a signed-out Studio shopper save a design by email ([store/designs/guest](../../backend/src/api/store/designs/guest/route.ts)). Off: Save asks them to sign in, as before. Emailed links keep opening either way. | `false` |
| `PROOF_REMINDER_BUSINESS_DAYS` | Business days a proof waits before the customer gets its one reminder. | `2` |
| `PRODUCTION_LEAD_BUSINESS_DAYS` | Business days from artwork approval to the automatic production due date. | `7` |
| `PRODUCTION_LEAD_BUSINESS_DAYS_PRIORITY` / `_EXPRESS` | Same, for orders whose quote sold a rush tier in the Job pricer (`order.metadata.rush_tier`, stamped at convert with `is_rush`). Defaults follow the storefront's DTF promise. | `3` / `1` |
| `TEAM_STORES_ENABLED` | Team stores on/off. Off: store routes 404, the hourly close job no-ops, and no team-store email is sent. Admin pages work either way. | `false` |
| `PRICING_INVARIANT_MODE` | Checkout pricing invariant ([backend/src/lib/checkout-price-invariant.ts](../../backend/src/lib/checkout-price-invariant.ts)) — middleware on `POST /store/carts/:id/complete` re-derives every line's expected price via the canonical decoration pricing and flags mismatches, $0-decoration lines, POA embroidery, and below-cost lines. `off` = never runs; `alert` = log + PostHog only (shadow mode); `block` = 409 the checkout on block-severity findings (flip only after a clean shadow run). Exempt: `quote_locked_price`, `decorationDesign`, `metadata.price_override` lines. Fail-open on internal errors. | `alert` |

#### Customer-lifecycle send-gate flags (CRM)

Every reminder/digest job is gated behind an `*_ENABLED` flag so accidental boots don't mass-email customers. All default OFF.

| Variable | Purpose | Default |
| --- | --- | --- |
| `NPS_LINK_SECRET` | **Shared** HMAC secret for NPS rating links, artwork-approval links, and quote-accept links. Required in prod for any of those features. | unset — features fall back to dev no-op |
| `NPS_REQUESTS_ENABLED` | Gate the daily NPS-request cron. | `false` |
| `NPS_REQUEST_DAYS_AFTER_DELIVERED` | Days after `delivered` before sending NPS prompt. | `14` |
| `NPS_MIN_GAP_DAYS_PER_CUSTOMER` | Don't re-NPS the same customer within this many days. | `90` |
| `NPS_MAX_SENDS_PER_RUN` | Cap per cron tick to limit blast radius. | `25` |
| `ABANDONED_CART_REMINDERS_ENABLED` | Gate the daily abandoned-cart cron. | `false` |
| `ABANDONED_CART_AGE_MIN_HOURS` / `ABANDONED_CART_AGE_MAX_HOURS` | Send window relative to cart-created. | `6` / `72` |
| `ABANDONED_CART_MAX_SENDS_PER_RUN` | Cap per cron tick. | `50` |
| `REORDER_REMINDERS_ENABLED` | Gate the daily reorder-reminder cron. | `false` |
| `WINBACK_EMAILS_ENABLED` | Gate the weekly win-back cron. | `false` |
| `MONTHLY_DIGEST_RECIPIENTS` | Comma-separated admin emails for the 2nd-of-month internal digest. Empty disables. | unset |
| `WEEKLY_REPORT_ENABLED` | `true` turns on the Wednesday weekly search + traffic report email. | `false` |
| `WEEKLY_REPORT_RECIPIENTS` | Comma-separated inboxes for the weekly report. Empty = nothing sent. | unset |
| `STALE_ORDER_ALERTS_ENABLED` | Gate the daily stale-order scan. | `false` |
| `STALE_ORDER_THRESHOLD_DAYS` | Days a `production_stage` can sit before being flagged stale. | `3` |
| `SLACK_PRODUCTION_WEBHOOK_URL` | Optional. Webhook for newly-stale orders digest. | unset — logged only |
| `POSTHOG_COHORT_SYNC_ENABLED` | Gate the daily PostHog → tags sync. | `false` |
| `POSTHOG_COHORT_SYNC_LIST` | `cohort_id:tag_label:color` comma-separated config. | unset |
| `LTV_VIP_THRESHOLD_AUD` | LTV threshold for VIP-tag suggestion in admin. | `1500` |
| `CROSS_SELL_MAX_PER_PRODUCT` / `CROSS_SELL_MIN_CO_OCCURRENCE` | Tuning for the nightly cross-sell job. | see constants.ts |

#### AI features

| Variable | Purpose | Default |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Required for the storefront chatbot AND backend AI copy generator (when `AI_PROVIDER=anthropic`). | unset — both routes return 503 |
| `ANTHROPIC_MODEL` | Override the Anthropic model id. | `claude-haiku-4-5` |
| `AI_PROVIDER` | Backend AI copy provider switch (`openai` \| `anthropic`). | `openai` |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | OpenAI credentials for AI copy. | unset / `gpt-4o-mini` |
| `AI_REQUEST_TIMEOUT_MS` | Hard timeout for AI provider requests. | sensible default |

#### Notification routing

| Variable | Purpose | Default |
| --- | --- | --- |
| `RESEND_API_KEY` | Required to send any email. | unset — emails silently dropped |
| `RESEND_FROM_EMAIL` (or `RESEND_FROM`) | Verified sender address. | unset |
| `SUPPORT_REPLY_TO_EMAIL` | Reply-to header on customer-facing emails (NPS, quotes, contact responses). | unset — falls back to from-address |
| `CONTACT_NOTIFICATION_EMAIL` | Admin inbox for contact-form + quote submissions. | unset — submissions still persist |
| `NEWSLETTER_NOTIFICATION_EMAIL` | Admin inbox for new newsletter signups. | unset |
| `ORDER_NOTIFICATION_EMAIL` | Admin inbox for order-placed notification. | unset |
| `FULFILLMENT_NOTIFICATION_EMAIL` | Comma-separated inboxes for internal "new fulfillment order" alerts (Phase 2 customer portal restocks). Falls back to `ORDER_NOTIFICATION_EMAIL` then `CONTACT_NOTIFICATION_EMAIL` so production gets notified even if this is unset. | unset |
| `ADMIN_PUBLIC_URL` | Origin for every staff link in emails (jobs, quotes, tasks, reports, supplier sync). Set in [fly.toml](../../backend/fly.toml) `[env]` to `https://api.scprints.com.au` since 19 Dec 2026: unset, `BACKEND_URL` fell back to `sc-prints-backend.fly.dev`, because the running image doesn't carry `BACKEND_PUBLIC_URL` (only the build stage does). | falls back to `BACKEND_URL` |

#### Shipping (weight-based + AusPost + dropship)

| Variable | Purpose | Default |
| --- | --- | --- |
| `SHIPPING_PACKAGING_OVERHEAD_GRAMS` | Added to item weight for accurate rates. | `150` |
| `SHIPPIT_API_KEY` | Optional. Shippit API key (app.shippit.com → Settings → API keys, **Retrieve Quote** permission only, no IP whitelist). When set, "Standard Shipping (AU)" is priced from Shippit's cheapest standard carrier quote for the customer's address (`ceil(AusPost single-parcel price × parcel count)` — the website quotes **AusPost MyPost Business only** (`WEBSITE_COURIER`), Shippit's price is already inc-GST; postage only); unset, or on any failure, the weight ladder prices it. `SHIPPIT_BASE_URL` overrides the host (staging: `https://app.staging.shippit.com/api/3`). See "Customer-facing rate" below + [shippit-quote.ts](../../backend/src/lib/shippit-quote.ts). | unset — ladder |
| `SHIPPING_DEFAULT_ITEM_WEIGHT_GRAMS` | Per-unit fallback weight for line items with no real weight (no variant/product weight, no `metadata.weight_grams`). Makes the weight-based "Standard Shipping" rate scale with order size before products have weights set. Bump toward 350 for a hoodie-heavy mix. See "Customer-facing rate" above + [shipping-rate.ts](../../backend/src/lib/shipping-rate.ts). | `300` |
| `FULFILLMENT_BRIDGE_ENABLED` | Gates the subscriber that creates the Medusa fulfillment when the production stage reaches `shipped` / `delivered`, so staff don't maintain two systems by hand. On by default — closing this loop is the desired behaviour. See "Fulfilment: stock locations…" below. | `true` |
| `FULFILLMENT_BRIDGE_NOTIFY` | Lets that bridge email customers. **Off by default.** The ORDER_SHIPPED email is delegated to `shipment.created` and has never fired in production, so switching it on while back-filling historical orders would tell customers about parcels they received weeks ago. Turn on only once the backlog is reconciled. | `false` |

#### File storage (S3-compatible)

The MinIO module name is historical — we run against Cloudflare R2 in production. The MinIO SDK speaks the S3 API so it works against R2 with no code change.

| Variable | Purpose | Default |
| --- | --- | --- |
| `MINIO_ENDPOINT` | S3 host. For R2: `<account-id>.r2.cloudflarestorage.com` (no protocol). For self-hosted MinIO: `minio.example.com:9000` or `https://minio.example.com`. Protocol parsed for port; default 443 for https, 80 for http. | unset — file uploads broken |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` | Credentials. For R2: from the bucket's API token. | unset |
| `MINIO_BUCKET` | Bucket name. R2 buckets don't accept the MinIO `setBucketPolicy` call; the service catches that error gracefully. | `medusa-media` |
| `MINIO_PUBLIC_URL` | Public URL used in generated file URLs. Without it, URLs point at the (private) S3 endpoint and don't load in the browser. For R2: the bucket's Public Development URL, e.g. `https://pub-<hash>.r2.dev`. | unset — falls back to S3 endpoint |

#### Search (Meilisearch)

| Variable | Purpose | Default |
| --- | --- | --- |
| `MEILISEARCH_HOST` | Base URL of the Meilisearch instance. Production: self-hosted on Fly at `https://sc-prints-meili-v160.fly.dev` (v1.60.2 since 2026-12-18). Staging: `https://sc-prints-search-staging.fly.dev`. | unset — Search Module not registered, search bar broken |
| `MEILISEARCH_ADMIN_KEY` | Master key (or scoped admin key). Required for the Search Module to write the index. | unset |

**How indexing works (since Medusa 2.21.2, 2026-10):** Medusa's **Search Module** owns the index; `@rokmohar/medusa-plugin-meilisearch` 2.5.x is its Meilisearch provider (registered in `modules` in [backend/medusa-config.js](../../backend/medusa-config.js)). The index is declared in [backend/src/search/products.ts](../../backend/src/search/products.ts) and the document is built by `toProductSearchDocument` in [backend/src/lib/search-product-document.ts](../../backend/src/lib/search-product-document.ts) (unit-tested). `db:migrate` creates/migrates the index, boot seeds it when its declaration changed or it's empty, and events keep it fresh — product/variant/category/tag/type events from the plugin, plus price, inventory-item, inventory-level and reservation events routed in `products.ts` so `min_price_aud` and `in_stock` stay current. **No custom freshness job.**

- **Versioned index names.** Each build is a separate Meili index (`products_v1`, `products_v2`, …) and the module swaps the active one in Postgres (`search_index` / `search_index_version`). Anything querying Meili directly must ask which is live: `activeSearchIndexName()` ([search-index.ts](../../backend/src/lib/search-index.ts)) on the backend, `GET /store/search-index` → `{ products: "products_vN" }` for the storefront (`getProductIndexName()` in [search-client.ts](../../storefront/src/lib/search-client.ts), falls back to `products`). Never hard-code `products`.
- **Reindex** = `cd /app/.medusa/server && npx medusa exec src/scripts/reindex-meilisearch.js`: builds a fresh version, catches up, then swaps. A failed or interrupted build leaves the live version untouched, which is why the old orphan-sweep guard patch is gone. A changed index declaration rebuilds itself on deploy; code-only changes to the document (e.g. `toProductSearchDocument`) need this script.
- **`in_stock`** mirrors the store API's `inventory_quantity`: stocked minus reserved at the sales channels' stock locations, divided by `required_quantity`. `query.graph` has no `inventory_quantity`, so before 2026-10 every product indexed as in stock.
- **Relevance (2026-10-28):** searchable fields are weighted title → type name → category names → brand → tags → colours (from "Colour / Size" variant titles) → material → description → SKU. Synonyms live in [search-synonyms.ts](../../backend/src/lib/search-synonyms.ts) (tee/t-shirt/tshirt, hoodie/hood, hi vis/hi viz/hv, …). Ranking rules: `sort` first (an explicit price sort is strict), then words → typo → proximity → attribute → `popularity:desc` → exactness (staples beat literal-title matches, e.g. "hoodie" → Supply Hood). `popularity` = staple boost (`product.metadata.search_boost`: `true` or 1-9, set by staff in the product's metadata) × 100k + units sold in 90 days (`metadata.sales_90d`, written nightly by [refresh-search-popularity.ts](../../backend/src/jobs/refresh-search-popularity.ts); one-off fill: `npx medusa exec src/scripts/refresh-search-popularity.js`). `/results/[query]` filters, sorts and pages inside Meili (`searchProducts` in [listing-search.ts](../../storefront/src/lib/data/listing-search.ts)) with every word required first, relaxing only on zero hits; its brand/type dropdowns are Meili facets of the current results.
- **`batch_size: 25`** is deliberate: seeding runs in the web process, and 200-product pages of stock levels blocked the event loop for over a minute (lost the seed lock on staging).
- **Compatibility is exact per Medusa minor:** plugin 2.5.x supports Medusa 2.23.x only (2.4.x was 2.22.x, 2.3.x was 2.21.x) and needs Meilisearch server ≥ 1.20. Check the plugin's README table before any Medusa bump.

#### Listing via search (Meili as the listing engine)

Category / store / collection / brand product grids can sort + filter + paginate **in Meilisearch**, then hydrate the page's product IDs via Medusa for live region pricing — replacing the in-memory catalog scan in [`getProductsListWithSort`](../../storefront/src/lib/data/products.ts) that ran for every non-`created_at` sort and every brand/fabric/price/stock filter (the cause of the "sorting looks frozen" rage-click sessions). Gated by `LISTING_VIA_SEARCH` (default off), with graceful fallback to the legacy scan on any Meili miss/error.

**Why one indexed price sorts correctly for everyone:** the catalog is AUD-only and customer tiers are a *uniform* multiplier (platinum 1.30× … member 1.65×, applied identically to every product via `applyTierMultiplier`) — a positive constant preserves ordering, so the guest base `min_price_aud` orders identically for every tier. `min_price_aud` mirrors the tile headline-price rule in [listing-summary.ts](../../backend/src/lib/listing-summary.ts).

| Component | Path |
| --- | --- |
| Meili document (`min_price_aud`, `category_ids`, `brand_handle`, `type_id`, `tag_ids`, `fabric[]`, `in_stock`, `created_at_ts`) | [backend/src/lib/search-product-document.ts](../../backend/src/lib/search-product-document.ts) |
| Index declaration (fields, settings, events) | [backend/src/search/products.ts](../../backend/src/search/products.ts) |
| Server-side Meili listing query + flag | [storefront/src/lib/data/listing-search.ts](../../storefront/src/lib/data/listing-search.ts) |
| Delegation + ID hydration (order-preserving) | `getListingViaSearch` in [storefront/src/lib/data/products.ts](../../storefront/src/lib/data/products.ts) |

**Cutover runbook:** (1) deploy backend with the new config; (2) reindex so the new fields + sortable/filterable settings apply (`cd /app/.medusa/server && npx medusa exec src/scripts/reindex-meilisearch.js`); (3) verify in the Meili dashboard that products carry `min_price_aud` / `category_ids` / `in_stock`; (4) set `LISTING_VIA_SEARCH=true` on the storefront. `created_at`/`title` with no filters intentionally stay on the fast Medusa API path (they never scanned) — to fully unify, also route them through `getListingViaSearch`.

#### Redis (event bus + workflow engine + locking)

| Variable | Purpose | Default |
| --- | --- | --- |
| `REDIS_URL` | Redis connection URL. Production: `redis://default:<password>@sc-prints-redis.internal:6379` (self-hosted Redis 7 on Fly, private 6PN). Use `rediss://` only if you swap in a managed provider with TLS. | unset — Medusa falls back to in-process event bus + in-memory workflow engine + in-memory locking (only works on one machine, loses events on restart, prints warning on every boot) |

The system-health check (`/admin/reports/system-health`) auto-detects scheme: `tls.connect()` for `rediss://`, raw `net` TCP for `redis://`. Both branches verify with `AUTH` + `PING`.

**Why self-hosted instead of a managed Redis provider**: Medusa uses Redis as infrastructure (BullMQ queues + workflow engine + locks), not as a cache — even an idle backend burns ~50-100k commands/day on BullMQ worker polling alone. Add the hourly importers + cache-invalidation fan-out and a managed free tier (e.g. Upstash's 500k cmd/day) gets blown in under 24h. Self-hosted on Fly is a flat ~$3/mo with no command quota and sub-ms latency over the private 6PN network. The original Upstash database `super-fawn-131470.upstash.io` was retired on 2026-05-21 after burning its daily quota in the first 18h of production traffic.

**Three Redis-dependent modules in [backend/medusa-config.js](../../backend/medusa-config.js), all gated behind the same `REDIS_URL ? [...] : []` conditional**: `Modules.EVENT_BUS` → `@medusajs/event-bus-redis` (flat `options.redisUrl`), `Modules.WORKFLOW_ENGINE` → `@medusajs/workflow-engine-redis` (nested `options.redis.redisUrl` — the two packages have inconsistent option shapes, see the comment in the file), and `Modules.LOCKING` → the built-in locking module with `@medusajs/locking-redis` provider (added 2026-05-25; before that locks silently fell back to in-memory). Without all three, multi-machine deployments will see event-loss, workflow drift, and lock-coordination bugs.

**pnpm strict-mode gotcha when adding new Medusa module providers**: provider strings in `medusa-config.js` (e.g. `resolve: '@medusajs/locking-redis'`) are resolved at runtime by Medusa's loader using `require()`. pnpm's default strict mode hides transitive deps from the consumer's `node_modules`, so even if a provider package is present via another route (e.g. as a peer of `@medusajs/locking`), the loader will throw `Cannot find module '@medusajs/X'` at boot. **Always declare provider packages as direct deps in [backend/package.json](../../backend/package.json)** — `pnpm add @medusajs/<provider>@<version>` — even if `node_modules` already has them. Same trap applies to notification providers, file providers, payment providers, fulfillment providers, and any future module the storefront or admin layer reaches via dynamic resolve.

All other env vars (Medusa core, AS Colour, Stripe, etc.) are documented in [backend/src/lib/constants.ts](../../backend/src/lib/constants.ts).

### Storefront (`storefront/.env`)

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_MEDUSA_BACKEND_URL` | Required. Public origin of the Medusa backend, e.g. `https://api.scprints.com.au`. Server-side fetchers and client components read this. |
| `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` | Required. Medusa store API publishable key (`pk_…`); scopes responses to the storefront's sales channel. |
| `NEXT_PUBLIC_DEFAULT_REGION` | Optional. Country code (e.g. `au`) used as fallback when the URL has no country prefix and the `x-vercel-ip-country` header is missing. Defaults to `us`. |
| `NEXT_PUBLIC_SEARCH_ENDPOINT` | Required. Origin of the Meilisearch instance. Production: `https://search.scprints.com.au` (Meilisearch 1.60.2 on a DigitalOcean Droplet since 2026-12-30, set with `scripts/do-search-switch.mjs`; Vercel only accepts it as Config, not Secret; local `.env.production.local` still has the retired `sc-prints-search` host + an old key). A changed value only reaches the site on a new storefront build: an env-only redeploy is skipped by the ignore step. Used by both the server `search()` action and the client search overlay (plain fetch, no search library) — must be the SAME Meili the backend writes to, otherwise the storefront returns IDs that no longer exist in Medusa. |
| `NEXT_PUBLIC_SEARCH_API_KEY` | Required. Meilisearch **search-scoped** API key (the "Default Search API Key" Meili generates — `actions: ["search"]`, all indexes). Safe to expose client-side. Distinct from the admin/master key used by the backend. |
| `REVALIDATE_SECRET` | Required for backend → storefront cache invalidation. Must match `REVALIDATE_SECRET` set on the Medusa backend so signed POSTs to `/api/revalidate-products` are accepted. If empty/missing, the route returns 503 and every backend cache-tag purge silently fails. |
| `NEXT_PUBLIC_VECTORIZATION_VARIANT_ID` | Variant ID of the vectorization service product. Without it, the modal still works but the service line isn't auto-added — your team adds it via Order Edit. |
| `NEXT_PUBLIC_VECTORIZATION_DISPLAY_PRICE` | Optional. Free-form string (e.g. `$15`) shown in the modal CTA copy. |
| `ANTHROPIC_API_KEY` | Required for the storefront chatbot (`/api/chat`). Returns 503 when unset. |
| `LISTING_VIA_SEARCH` | Optional. `true` routes category/store/collection/brand product **listings** (price sort + brand/fabric/price/stock/type/tag filters) through Meilisearch instead of the in-memory catalog scan. Default off. **Only flip to `true` after a reindex** has run against the target Meili (so the `min_price_aud` / `category_ids` / `in_stock` fields + sortable/filterable settings exist) — a premature flip 400s and silently falls back to the legacy scan. `NEXT_PUBLIC_LISTING_VIA_SEARCH` is an accepted alias. See "Listing via search" below. |
| `PRINT_PROFILES_ENABLED` | Optional. `true` makes the customizer read each product's explicit **print profile** (printable areas + techniques + sizes) instead of inferring them from the title/tags. Default off. **Only flip to `true` after** seeding profiles + running `backfill-print-profiles.ts` so every product is assigned — otherwise unassigned products fall back to the legacy heuristics. `NEXT_PUBLIC_PRINT_PROFILES_ENABLED` is an accepted alias. See "Print profiles" above. |

## Shop-to-backend retries (`storefront/src/lib/util/fetch-retry.ts`)

`config.ts` wraps the server's `fetch` once. A fetch that throws (the connection never opened) is retried up to 3 times, even for writes. A read (GET/HEAD) to our backend answered 502/503/504 by Fly's proxy is retried once after 300 ms (12 Dec 2026: shoppers saw "Bad Gateway" on product pages, Aug–Nov). Writes answered 5xx are never repeated, because the backend may have done the work. The middleware's `/store/regions` fetch has its own 5 s timeout and a minute's back-off.

## First-time setup checklist

1. `cd backend && pnpm install && cd ../storefront && pnpm install`
2. **Run migrations**: `cd backend && npx medusa db:migrate` — runs every module's migrations (designs, wishlist, bundles, lookbook, quote, group-order, organisation, print-recipe, production-reject, automation-rule, admin-workspace (now incl. Phase 6 `crm_owner_assignment` + `crm_owner_rotation` and Phase 8 `email_suppression`), report-alert, report-annotation, search-log, stripe-payment-link, task (Phase 7), pos-session (POS), …).
3. **Sync module links**: `cd backend && npx medusa db:sync-links` — materialises customer↔design, customer↔wishlist, product↔brand AND the new CRM links: customer↔crm_owner_assignment, order↔crm_owner_assignment (Phase 6), customer↔task, order↔task, quote↔task, organisation↔task (Phase 7).
4. **Seed customer tiers** (B2B pricing): `cd backend && npx medusa exec src/scripts/seed-customer-tiers.ts` — creates the 8 "Tier: X" customer groups + matching price-list overrides.
5. **Bootstrap shop categories** (mega-menu): `cd backend && npx medusa exec src/scripts/setup-shop-categories.ts` — creates the audience × garment-type tree and back-fills existing products.
6. **Create the vectorization service product** in Medusa admin (Phase 4):
   - Title: "Artwork Vectorization Service"
   - Make it digital (no shipping, no inventory)
   - Hide from storefront catalog (tag it `internal` or whatever convention you use)
   - Set price (e.g. $15 AUD)
   - Copy the **variant ID** (not product ID) into `NEXT_PUBLIC_VECTORIZATION_VARIANT_ID`
7. Add the env vars from the tables above (at minimum: Resend, NPS_LINK_SECRET, STOREFRONT_URL).
8. Configure the **second** Stripe webhook endpoint for payment links if used (see "Stripe payment links" section below).
9. **Populate the owner rotation table** (Phase 6) at `/app/rotation` — add at least one teammate so `pickNextOwner()` has a target before flipping `OWNER_AUTOSTAMP_ENABLED=true`.
10. **Activate the CRM phase env gates** as you're ready (all default OFF except `QUOTE_CONVERSION_ENABLED`): `QUOTE_EXPIRY_CRON_ENABLED`, `OWNER_AUTOSTAMP_ENABLED`, `TASKS_OVERDUE_CRON_ENABLED`, `AUTOMATION_EXPANDED_TRIGGERS_ENABLED`. Set `UNSUBSCRIBE_LINK_SECRET` in prod before sending any marketing email containing the new footer.
11. Restart both apps.
