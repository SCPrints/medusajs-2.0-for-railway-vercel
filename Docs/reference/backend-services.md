# File storage, email templates, scheduled jobs, subscribers

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## File storage (MinIO module → Cloudflare R2)

Module name is historical — the underlying MinIO SDK speaks S3 so the same code talks to Cloudflare R2 in production. Registered as Medusa's `FileProviderService`; all images and customer-uploaded artwork go through it.

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/minio-file/](../../backend/src/modules/minio-file/) |

**Env**: `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET` (default `medusa-media`), `MINIO_PUBLIC_URL` (R2's Public Development URL or a CDN domain — used in generated file URLs so files load in the browser).

**Gotcha**: endpoint parsing strips protocol and extracts port; HTTPS implies 443, HTTP implies 80. The service calls `setBucketPolicy` on init — R2 returns "PutBucketPolicy not implemented", caught and logged as a warning, not fatal. Files keyed with ULID + extension; original filename in metadata.

**A shopper's file is stored with the type its name says** ([stored-mime.ts](../../backend/src/lib/stored-mime.ts)), never the type the sender claims, and an SVG containing script is stored as a plain download. Any new public upload route uses `storedMimeType`. The two public render routes answer 503 once 40 renders are waiting.

**Retention warning** (re-stated from Operational notes): if R2 lifecycle policies GC `customer_original_files` URLs, re-order will display but add-to-cart will fail to re-render print PNGs. Treat these as indefinite retention.

**`pnpm audit` shows 5 flags under `minio` that cannot be patched (checked 5 Dec 2026).** They are in `decode-uri-component` (via `query-string`) and `stream-json`. The fixed versions are ESM-only and `minio` 8.0.7 (the latest) loads them with `require`, so pinning them breaks the storage client. Neither is reachable here: `minio` only calls `query-string`'s `stringify` (the flagged code is the decoder), and `stream-json` is only loaded for bucket notifications, which we do not use. Re-check when `minio` releases a version that drops them.

## Email notifications (Resend)

All transactional + lifecycle emails go through the email-notifications module wrapping Resend.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/email-notifications/](../../backend/src/modules/email-notifications/) |
| Resend service wrapper | [backend/src/modules/email-notifications/services/resend.ts](../../backend/src/modules/email-notifications/services/resend.ts) |
| Templates dir | [backend/src/modules/email-notifications/templates/](../../backend/src/modules/email-notifications/templates/) |

Preview templates locally: `cd backend && pnpm email:dev` (boots [react-email](https://react.email) at `localhost:3002`).

### Templates

| Template | Triggered by | Recipient | Notes |
| --- | --- | --- | --- |
| `order-placed.tsx` | `order.placed` subscriber | Customer + `ORDER_NOTIFICATION_EMAIL` | Staff copy: an amber / green banner says how the order was made; `[Staff]` / `[Online]` and `[Open quote …]` lead the inbox preview line but are kept out of the subject (since 12 Dec 2026: replyTo is the customer, so a staff reply would send them) (`lib/order-source.ts`: a cart = online; POS, quote converted in admin, admin fulfilment and admin draft orders = staff; quote accepted by the customer and portal restocks = online). Same on `fulfillment-order-placed.tsx`. Open quotes listed leave out the quote the order was accepted from and the cart's own quote (`order.metadata.requested_quote_id`); that cart quote, if still `new`, is closed at order time like "Handled elsewhere" (`closeCartQuoteOnOrder` in `lib/open-quotes.ts`: lost + `closed_reason: "duplicate"`, reads "Handled on #183", never a lost sale). A cart rush request (`metadata.rush_request`) shows as "Rush asked for: Priority, needed by … Price not agreed yet." (19 Dec 2026, order #183). |
| `order-shipped.tsx` | `order.shipment_created` subscriber | Customer | Tracking parcels from fulfillment metadata or native labels |
| `order-production-stage.tsx` | `production_stage_changed` subscriber (Phase 1) | Customer | Sent only for forward transitions through `awaiting_approval` and `in_production` |
| `artwork-approval.tsx` | `order-artwork-stage-changed` subscriber | Customer | HMAC-signed link to `/artwork-approval/[orderId]` |
| `cart-reminder.tsx` | `send-abandoned-cart-reminders` job | Customer (consent-gated) | One per cart per lifetime |
| `reorder-reminder.tsx` | `send-reorder-reminders` job | Customer | Targets repeat customers near their median order gap |
| `nps-request.tsx` | `send-nps-requests` job | Customer | 1-5 score, HMAC-signed |
| `winback.tsx` | `send-winback-emails` job | Lapsed customer | Three severity tiers (drifting / at_risk / lost) |
| `monthly-digest.tsx` | `send-monthly-digest` job | Internal staff | 2nd of month at 22:00 UTC |
| `weekly-report.tsx` | `send-weekly-report` job | `WEEKLY_REPORT_RECIPIENTS` | Wednesday morning; Google, GA4 and online-order numbers for the last week with four charts sent as inline PNG attachments (`cid:`) |
| `threshold-alert.tsx` | `run-report-alerts` job | Staff | Stock / SLA / capacity threshold breach |
| `contact-submission.tsx` | `POST /contact` route | `CONTACT_NOTIFICATION_EMAIL` | Quote submissions also use this path |
| `invite-user.tsx` | `invite.created` / `invite.resent` | Admin invitee | Branded SC Prints copy + token link |
| `quote-customer-action.tsx` | `lib/notify-quote-action.ts` (design approved / changes requested / quote accepted) | The quote's assigned staff member (`assigned_to` is a user id: looked up to their email) + `CONTACT_NOTIFICATION_EMAIL` | Failed every send from 10 Oct to 9 Dec 2026 (no subject block, and the user id used as an address); fixed 12 Dec, check `t26-quote-alerts.mjs` |
| `guest-design.tsx` | `POST /store/designs/guest` | Signed-out Studio shopper | Link back to their design; see customer-portal.md |
| `base.tsx` | (utility) | — | Layout primitives shared by all templates |
| `index.tsx` | (utility) | — | Template registry / barrel export |

**Subject**: pass `data.emailOptions.subject`. An email sent without `emailOptions` now goes out as "You have a new notification" (it used to crash the sender); give every new email its own subject.

**Idempotency**: Resend's v6 API handles request dedup server-side. Some senders also add `notification.create({ idempotency_key })` belt-and-braces (e.g. artwork-approval flow).

## Background jobs (cron) — at-a-glance

All schedules in UTC. Hours shown also as AEST (+10) since the studio is in NSW.

| Schedule (UTC) | AEST | Job | What it does |
| --- | --- | --- | --- |
| `*/15 * * * *` | every 15 min | [sync-ascolour-order-status.ts](../../backend/src/jobs/sync-ascolour-order-status.ts) | Poll AP and AS Colour order status |
| `30 * * * *` | hourly :30 | [expire-pos-sessions.ts](../../backend/src/jobs/expire-pos-sessions.ts) | Auto-expire abandoned POS sessions (always-on housekeeping) |
| `*/10 * * * *` | every 10 min | [drain-pending-stage-events.ts](../../backend/src/jobs/drain-pending-stage-events.ts) | Re-emit stage events that failed to reach the bus (`metadata.pending_stage_events`, queued by `emitStageEvents` — always-on, no-op when empty) |
| `30 1 * * *` | 11:30 | [refresh-search-popularity.ts](../../backend/src/jobs/refresh-search-popularity.ts) | Write units sold (90 days) to `metadata.sales_90d` for the search popularity tiebreaker (always on, writes only changed rows) |
| `0 2 * * *` | 12:00 | [refresh-cross-sell-recommendations.ts](../../backend/src/jobs/refresh-cross-sell-recommendations.ts) | Recompute top-K co-purchased products |
| `0 3 * * *` | 13:00 | [sync-ascolour-inventory.ts](../../backend/src/jobs/sync-ascolour-inventory.ts) | Delta inventory pull from AS Colour |
| `30 3 * * *` | 13:30 | [sync-posthog-cohorts.ts](../../backend/src/jobs/sync-posthog-cohorts.ts) | PostHog cohort → customer tag |
| `0 4 * * *` | 14:00 | [sync-fashionbiz-inventory.ts](../../backend/src/jobs/sync-fashionbiz-inventory.ts) | Full sweep of FashionBiz stock |
| `0 5 * * *` | 15:00 | [sync-aussie-pacific-inventory.ts](../../backend/src/jobs/sync-aussie-pacific-inventory.ts) | Full sweep of AP stock |
| `0 5 * * *` | 15:00 | [refresh-seo-analytics.ts](../../backend/src/jobs/refresh-seo-analytics.ts) | Pull 28-day GSC + GA4 metrics into cache |
| `30 5 * * *` | 15:30 | [sync-legendlife-inventory.ts](../../backend/src/jobs/sync-legendlife-inventory.ts) | Legend Life stock per imported style (no-op without `LEGENDLIFE_API_TOKEN`) |
| `0 6 * * *` | 16:00 | [regenerate-tier-prices.ts](../../backend/src/jobs/regenerate-tier-prices.ts) | Rebuild B2B tier price-list overrides |
| `30 6 * * *` | 16:30 | [backfill-ascolour-variants.ts](../../backend/src/jobs/backfill-ascolour-variants.ts) | Reconcile new AS Colour colours/sizes added since last import (no-ops without API token) |
| `0 7 * * *` | 17:00 | [sync-supplier-catalogs.ts](../../backend/src/jobs/sync-supplier-catalogs.ts) | Add new AS Colour / FashionBiz / AP styles, hide discontinued ones, email the report (gated by `SUPPLIER_CATALOG_SYNC`) |
| `0 8 * * *` | 18:00 | [scan-stale-orders.ts](../../backend/src/jobs/scan-stale-orders.ts) | Flag orders not progressed in N days |
| `0 9 * * *` | 19:00 | [notify-overdue-tasks.ts](../../backend/src/jobs/notify-overdue-tasks.ts) | Surface overdue tasks via audit + PostHog (gated by `TASKS_OVERDUE_CRON_ENABLED`) |
| `0 22 * * *` | 08:00 next day | [send-nps-requests.ts](../../backend/src/jobs/send-nps-requests.ts) | Daily NPS prompt batch |
| `30 22 * * *` | 08:30 next day (weekdays) | [send-proof-reminders.ts](../../backend/src/jobs/send-proof-reminders.ts) | One reminder per unanswered proof round (gated by `PROOF_REMINDERS_ENABLED`) |
| `0 23 * * *` | 09:00 next day | [expire-quotes.ts](../../backend/src/jobs/expire-quotes.ts) | Transition `quoted` quotes past their `expires_at` to `expired` (gated by `QUOTE_EXPIRY_CRON_ENABLED`) |
| `15 23 * * *` | 09:15 next day | [send-abandoned-cart-reminders.ts](../../backend/src/jobs/send-abandoned-cart-reminders.ts) | Cart reminder batch |
| `30 23 * * *` | 09:30 next day | [send-reorder-reminders.ts](../../backend/src/jobs/send-reorder-reminders.ts) | Repeat-customer nudge |
| `45 23 * * *` | 09:45 next day | [run-report-alerts.ts](../../backend/src/jobs/run-report-alerts.ts) | Evaluate threshold alerts and email staff |
| `0 20 * * 2` | Wed 07:00 (06:00 in winter) | [send-weekly-report.ts](../../backend/src/jobs/send-weekly-report.ts) | Weekly search + traffic report: last Monday-to-Sunday week against the one before, 12-week charts drawn as SVG and turned into PNGs with sharp ([services/weekly-report/](../../backend/src/services/weekly-report/)). Wednesday because Search Console days run on US Pacific time and Sunday is only complete by Tuesday night Sydney time. Gated by `WEEKLY_REPORT_ENABLED`; send now with `npx medusa exec src/scripts/send-weekly-report.js` (`WEEKLY_REPORT_TO=` overrides recipients) |
| `0 0 * * 1` | Mon 10:00 | [send-winback-emails.ts](../../backend/src/jobs/send-winback-emails.ts) | Weekly dormant-customer email |
| `0 17 * * 0` | Mon 03:00 | [audit-product-images.ts](../../backend/src/jobs/audit-product-images.ts) | HEAD-check every product thumbnail + gallery image; flag dead URLs as `metadata.image_audit.status = "broken"` (gated by `IMAGE_AUDIT_ENABLED`) |
| `0 19 * * 0` | Mon 05:00 | [repair-supplier-images.ts](../../backend/src/jobs/repair-supplier-images.ts) | Self-heal supplier CDN rot: AS Colour repair + website scrape + storefront cache purge (gated by `IMAGE_AUTO_REPAIR_ENABLED`) |
| `0 22 * * *` | daily 08:00 (runs on 2nd only) | [send-monthly-digest.ts](../../backend/src/jobs/send-monthly-digest.ts) | Internal monthly performance digest. Daily cron gated to the 2nd in-handler — a monthly `0 22 2 * *` cron overflows Node's setTimeout (>24.85 days → 1ms → tight loop). |
| `* * * * *` | every minute | [watch-backend-health.ts](../../backend/src/jobs/watch-backend-health.ts) | Backend health alarms: a restart without a deploy (usually out of memory), and memory above 80 % of the machine (sampled every 2 s, 30-minute cooldown), and any email that failed to send (checked every 15 minutes, named by type and count, never by address; added 13 Dec 2026 after the staff quote alert failed 55 times unseen). Emails `OPS_ALERT_EMAIL` |
| `5 * * * *` | hourly :05 | [close-team-stores.ts](../../backend/src/jobs/close-team-stores.ts) | Team-store housekeeping: open approved stores at `opens_at`, close open ones at `closes_at` (run quote, summary emails, under-minimum flag). No-op until `TEAM_STORES_ENABLED` |
| `0 */4 * * *` | every 4 h | [sync-auspost-tracking.ts](../../backend/src/jobs/sync-auspost-tracking.ts) | Poll AusPost tracking into `fulfillment.metadata.parcels[]`; on the first tracking event runs `createOrderShipmentWorkflow`, which marks the order shipped (no-op without `AUSPOST_API_KEY`) |
| `0 7 * * *` | 17:00 | [audit-order-pricing.ts](../../backend/src/jobs/audit-order-pricing.ts) | Read-only pricing audit of the last 48 h of orders: stamps `order.metadata.pricing_audit` only when an order is flagged or cleared (a clean order gets no stamp, so no stamps = nothing flagged), sends `order_pricing_audit_flagged` to PostHog (always on; emails a digest only when something is flagged) |
| `30 21 * * *` | 07:30 (08:30 in summer) | [send-staff-jobs-today.ts](../../backend/src/jobs/send-staff-jobs-today.ts) | Weekday "Your jobs today" email to each admin who owns open jobs. Off with `STAFF_JOBS_EMAIL_ENABLED=false` |

Cron jobs that depend on optional integrations (AS Colour, FashionBiz, AP, AusPost, PostHog, Google) no-op silently when their token/key env vars are unset.

**Outside alarm**: [.github/workflows/server-up.yml](../../.github/workflows/server-up.yml) calls `api.scprints.com.au/health` about every 15 minutes; a failed run emails the repo owner.

## Subscribers — at-a-glance

| Subscriber | Event | Purpose |
| --- | --- | --- |
| [order-placed.ts](../../backend/src/subscribers/order-placed.ts) | `order.placed` | Dispatch ORDER_PLACED email to customer + `ORDER_NOTIFICATION_EMAIL`; PostHog identify |
| [order-placed-stamp-production-stage.ts](../../backend/src/subscribers/order-placed-stamp-production-stage.ts) | `order.placed` | Stamp initial `production_stage = "received"` so the Phase 1 tracker renders |
| [order-placed-stamp-shipping-decision.ts](../../backend/src/subscribers/order-placed-stamp-shipping-decision.ts) | `order.placed` | Mirror `cart.metadata.shipping_decision` → `order.metadata` |
| [stamp-order-tax-exempt.ts](../../backend/src/subscribers/stamp-order-tax-exempt.ts) | `order.placed` | Snapshot customer's tax-exempt state onto the order so invoices stay correct |
| [order-shipment-created.ts](../../backend/src/subscribers/order-shipment-created.ts) | `order.shipment_created` | Dispatch ORDER_SHIPPED email with tracking parcels |
| [order-production-stage-changed.ts](../../backend/src/subscribers/order-production-stage-changed.ts) | `production_stage_changed` | Dispatch milestone email (Phase 1) |
| [order-stage-audit.ts](../../backend/src/subscribers/order-stage-audit.ts) | `production_stage_changed` | Append stage change to audit log + production_stage_history metadata |
| [order-stage-sync-fulfillment.ts](../../backend/src/subscribers/order-stage-sync-fulfillment.ts) | `production_stage_changed` | Create the Medusa fulfillment + shipment so `fulfillment_status` follows the stage (see "Fulfilment" above) |
| [order-artwork-stage-changed.ts](../../backend/src/subscribers/order-artwork-stage-changed.ts) | `artwork_stage_changed` | Build mockup PDF + email customer the HMAC-signed approval link |
| [order-artwork-approved-due-date.ts](../../backend/src/subscribers/order-artwork-approved-due-date.ts) | `artwork_stage_changed` | On `approved`, set the production due date to approval + lead time (manual dates kept) |
| [automation-on-order-placed.ts](../../backend/src/subscribers/automation-on-order-placed.ts) | `order.placed` | Hydrate LTV + order count, evaluate automation rules |
| [automation-on-stage-changed.ts](../../backend/src/subscribers/automation-on-stage-changed.ts) | `production_stage_changed` | Evaluate stage-triggered automation rules |
| [abandoned-cart-mark-converted.ts](../../backend/src/subscribers/abandoned-cart-mark-converted.ts) | `order.placed` | Stamp `converted_at` on matching abandoned_cart_followups |
| [newsletter-sync-on-customer-created.ts](../../backend/src/subscribers/newsletter-sync-on-customer-created.ts) | `customer.created` | Back-fill `marketing_consent_email` from pre-existing newsletter row |
| [invite-created.ts](../../backend/src/subscribers/invite-created.ts) | `invite.created` + `invite.resent` | Send SC-Prints-branded admin invite email |
| [auth-password-reset.ts](../../backend/src/subscribers/auth-password-reset.ts) | `auth.password_reset` | Email the password-reset link (customers and staff). Never logs the token |
| [customer-created-send-verification.ts](../../backend/src/subscribers/customer-created-send-verification.ts) | `customer.created` | Send the confirm-your-email link to new sign-ups flagged `email_verification_required` |
| [automation-on-customer-created.ts](../../backend/src/subscribers/automation-on-customer-created.ts) | `customer.created` | Evaluate automation rules for new customers (gated by `AUTOMATION_EXPANDED_TRIGGERS_ENABLED`) |
| [automation-on-order-delivered.ts](../../backend/src/subscribers/automation-on-order-delivered.ts) | `PRODUCTION_STAGE_EVENT` | Evaluate automation rules when a job reaches `delivered` |
| [customer-email-fill-walkin-jobs.ts](../../backend/src/subscribers/customer-email-fill-walkin-jobs.ts) | `customer.updated` | When staff add a real email to a walk-in customer, copy it onto their orders and quotes |
| [fulfillment-on-order-placed.ts](../../backend/src/subscribers/fulfillment-on-order-placed.ts) | `order.placed` | Fulfilment orders: reserve held stock on the organisation's inventory |
| [fulfillment-on-order-cancelled.ts](../../backend/src/subscribers/fulfillment-on-order-cancelled.ts) | `order.canceled` | Fulfilment orders: release the held-stock reservation |
| [fulfillment-on-shipment-created.ts](../../backend/src/subscribers/fulfillment-on-shipment-created.ts) | `shipment.created` | Fulfilment orders: take shipped held stock off on-hand and reserved |
| [order-artwork-clear-change-request.ts](../../backend/src/subscribers/order-artwork-clear-change-request.ts) | `ARTWORK_STAGE_EVENT` | Close the "Revise the proof" task once a proof goes back to the customer or is approved |
| [order-edit-carry-customizer-design.ts](../../backend/src/subscribers/order-edit-carry-customizer-design.ts) | `order-edit.confirmed` | Carry `metadata.customizerDesign` onto the new line when staff swap a garment in Edit Order |
| [order-placed-fill-customer.ts](../../backend/src/subscribers/order-placed-fill-customer.ts) | `order.placed` | Fill the customer's blank name / phone / company and first address from the order |
| [order-placed-mark-organisation-cart.ts](../../backend/src/subscribers/order-placed-mark-organisation-cart.ts) | `order.placed` | Mark the organisation cart `ordered` so it leaves Drafts & approvals |
| [order-placed-stamp-owner.ts](../../backend/src/subscribers/order-placed-stamp-owner.ts) | `order.placed` | Stamp the order's owner (the customer's owner, else the next in the rotation) |
| [order-placed-stamp-po-number.ts](../../backend/src/subscribers/order-placed-stamp-po-number.ts) | `order.placed` | Clean `po_number` from the cart onto the order (trimmed, max 60 characters). **Orders have no `cart_id` column**: read an order's cart as `cart.metadata` on the order (the order-cart link) or the `order_cart` entity. Until 12 Dec 2026 this fallback and the shipping-decision and quote-on-order-placed ones read `order.cart_id` and never ran (no harm: Medusa copies cart metadata onto the order, checked on all 43 linked orders) |
| [order-placed-stamp-team-order.ts](../../backend/src/subscribers/order-placed-stamp-team-order.ts) | `order.placed` | Clean a team order's roster, packing and personalisation details onto the order |
| [order-placed-stamp-team-store.ts](../../backend/src/subscribers/order-placed-stamp-team-store.ts) | `order.placed` | Stamp `team_store_id` (+ title, closing date) on a team-store order |
| [product-cache-invalidate.ts](../../backend/src/subscribers/product-cache-invalidate.ts) | `product.created` / `updated` / `deleted` | Purge the storefront's product cache tags |
| [product-category-cache-invalidate.ts](../../backend/src/subscribers/product-category-cache-invalidate.ts) | `product-category.created` / `updated` / `deleted` | Purge the storefront's `categories` cache tag |
| [product-created-pricing-class.ts](../../backend/src/subscribers/product-created-pricing-class.ts) | `product.created` | Set a new product's decoration pricing class from its fabric (never overwrites one) |
| [quote-on-order-placed.ts](../../backend/src/subscribers/quote-on-order-placed.ts) | `order.placed` | Quote → order loop: stamp `quote.metadata.order_id`, move a still-`quoted` quote to `accepted`, add a quote event and audit rows |
| [quote-on-order-cancelled.ts](../../backend/src/subscribers/quote-on-order-cancelled.ts) | `order.canceled` | Append a cancellation event to the quote; the quote stays `accepted` |
