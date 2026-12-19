# Admin: reports, alerts, Jobs workspace, Send to DSP, admin workspace, product data hub, SEO page

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## Reports + alerts + admin workspace

The admin's analytical + ops layer. Hundreds of routes; the cheat sheet below is organised by surface.

### Reports dashboard
Single admin page rendering ~50 charts driven by ~60 backend routes under [backend/src/api/admin/reports/](../../backend/src/api/admin/reports/). Date-range filter (presets: 7d, 30d, this/last month, last quarter), region-aware currency.

**Order loading** (`fetchOrdersForReports` in [lib/reports/orders.ts](../../backend/src/lib/reports/orders.ts)):
- Line metadata comes from SQL without the Studio drawings (`customizerDesign.sideLayouts`), which were 46 of 47 MB.
- The charts that load at the same moment share one load for 30 s. Those orders are frozen: a report must never change the orders it gets.
- Pass `pg` (or go through `loadOrdersOr500`), or the slow full load runs.

The storage tile's bucket walk is kept for an hour. Everything else is live.

| Component | Path |
| --- | --- |
| Reports admin page | [backend/src/admin/routes/reports/page.tsx](../../backend/src/admin/routes/reports/page.tsx) |
| Chart components | [backend/src/admin/components/reports/](../../backend/src/admin/components/reports/) |
| Shared report utils (palette, date-range, CSV) | [backend/src/admin/lib/reports/](../../backend/src/admin/lib/reports/) |

Sub-route categories under `/admin/reports/`:
- **Sales & finance**: `sales-overview`, `aov-by-method`, `payment-mix`, `new-vs-returning`, `top-customers`, `top-products`, `cohort-ltv`, `cohorts`, `refund-rate`, `returns`
- **Acquisition + funnel**: `pdp-conversion`, `cart-conversion`, `time-to-purchase`, `first-order-affinity`, `site-search`, `ga4-acquisition`, `ga4-ecommerce`, `geo-heatmap`
- **Customizer funnel**: `customizer-adoption`, `customizer-funnel`, `customizer-iteration`, `saved-design-conversion`, `vectorization-funnel`, `designs-utilization`
- **Production / SLA**: `sla-breach`, `time-in-stage`, `flow-time`, `on-time-delivery`, `production-snapshot`, `print-tomorrow`, `stage-dwell-heatmap`, `capacity`, `staff-throughput`, `ascolour-throughput`, `decoration-mix`, `approval-turnaround`, `reprint-rate`, `order-edit-frequency`
- **Inventory & supply chain**: `inventory-status`, `variant-velocity`, `supplier-lead-time`, `supplier-mix`, `blanks-forecast`
- **Customer health**: `rfm`, `reorder-rate`, `reorder-reminders`, `churn-queue`, `email-channel-roi`
- **Ops**: `today`, `order-time-heatmap`, `cron-jobs`, `system-health`, `regions`, `storage`, `monthly-digest`, `posthog-stats`, `config`

### Report alerts
Threshold-based metric alerts evaluated nightly at `45 23 * * *`. Five live metrics: SLA breach %, currently-breaching count, reprint rate, capacity status, top-10 customer revenue share. (`dead_stock_units` is retired and always 0: all stock is supplier stock.)

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/report-alert/](../../backend/src/modules/report-alert/) |
| Evaluator + runner | [backend/src/services/report-alerts/](../../backend/src/services/report-alerts/) |
| Nightly job (`45 23 * * *`) | [backend/src/jobs/run-report-alerts.ts](../../backend/src/jobs/run-report-alerts.ts) |
| Admin REST | [backend/src/api/admin/reports/alerts/](../../backend/src/api/admin/reports/alerts/) |
| Email template | [backend/src/modules/email-notifications/templates/threshold-alert.tsx](../../backend/src/modules/email-notifications/templates/threshold-alert.tsx) |

Each alert has comparator + threshold + cooldown days. `last_value` is always written; `last_fired_at` only when alert fires (cooldown enforces). UI shows "still breaching" via `last_value`.

### Report annotations
Pin date-stamped notes (label + description + colour) over time-series charts. Apply globally to all charts that opt in.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/report-annotation/](../../backend/src/modules/report-annotation/) |
| Admin REST | [backend/src/api/admin/reports/annotations/](../../backend/src/api/admin/reports/annotations/) |

### Jobs workspace — the Jobs list, the Job page, attention (2026-10-21, Jobs list 2026-10-27)
The staff-facing consolidation from [Docs/ADMIN_WORKFLOW_CONSOLIDATION_2026_10.md](../ADMIN_WORKFLOW_CONSOLIDATION_2026_10.md), then [Docs/ADMIN_JOBS_LIST_2026_10.md](../ADMIN_JOBS_LIST_2026_10.md). A **job** is a read model over a quote and/or its order — no table. **Every enquiry is a job from the moment it lands**: the contact form creates a `new` quote (`startJobFromEnquiry`), as BYO / POA / cart quote requests already did. `/app/jobs` is the one list, with folders (New, Quoting, Quote sent, Payment, Artwork, Blanks, Production, Done, Lost; "Needs us" by default). It replaced Today, the Quotes list, Enquiries and Production's stage list; Open carts moved under Customers.

| Component | Path |
| --- | --- |
| Job state: phase steps, waiting-on, the ONE next action (pure, tested, admin-safe) | [backend/src/lib/job-state.ts](../../backend/src/lib/job-state.ts) |
| Folder rules: `queueFor` (pure, tested; New = a `new` quote nobody has emailed or logged a call on) | [backend/src/lib/job-today.ts](../../backend/src/lib/job-today.ts) |
| Read-model types served to the admin | [backend/src/lib/job-view.ts](../../backend/src/lib/job-view.ts) |
| Builder (`getJob`: quote + order + customer + owner + money/links + lines + tasks + unified activity) | [backend/src/services/jobs/build.ts](../../backend/src/services/jobs/build.ts) |
| List builder (open jobs + Done / Lost from the last 90 days, 60 s in-process cache) | [backend/src/services/jobs/today.ts](../../backend/src/services/jobs/today.ts) |
| Enquiry → job (contact form, "Start job", backfill script) | [backend/src/services/jobs/start-from-enquiry.ts](../../backend/src/services/jobs/start-from-enquiry.ts) · [backfill-enquiry-jobs.ts](../../backend/src/scripts/backfill-enquiry-jobs.ts) |
| `GET /admin/jobs` (the list) · `GET /admin/jobs/:id` · `POST /admin/jobs/:id/reply` | [backend/src/api/admin/jobs/](../../backend/src/api/admin/jobs/) |
| `raiseAttention` — THE way to flag a job (task for the owner, audit, staff email, PostHog; one open task per job+kind) | [backend/src/services/attention/notify.ts](../../backend/src/services/attention/notify.ts) |
| Accepted-quote-without-order sweep (inside the daily stale scan, not gated) | [backend/src/services/attention/accepted-quotes.ts](../../backend/src/services/attention/accepted-quotes.ts) |
| Inbound email → job activity + attention (Resend `email.received` on `/hooks/resend`; generic `/hooks/inbound-email`) | [backend/src/services/inbound-email/record.ts](../../backend/src/services/inbound-email/record.ts) + [backend/src/lib/order-inbox-alias.ts](../../backend/src/lib/order-inbox-alias.ts) |
| Inbound attachments → R2, links on the email in the diary (Resend route only; small inline images = signatures, skipped; runnable types and files over 50 MB named as "Not saved") | [backend/src/services/inbound-email/attachments.ts](../../backend/src/services/inbound-email/attachments.ts) |
| Delivery address on quote → order conversion | [backend/src/lib/delivery-address.ts](../../backend/src/lib/delivery-address.ts) + `shippingAddress`/`pickup` args of `convertQuoteToOrder` |
| Job window (header, phase strip, action bar, sections Lines / Quote / Artwork / Production / Delivery / Owner & CC, diary column). Opens beside the Jobs list at `/app/jobs?job=<id>` (list hidden below 2xl); `?pricer=1` opens the Job pricer over it in a FocusModal (`QuotePricerPage` with `onDone`). Classic view was removed 2026-10-27. The job number (`JobNumber`: order `#184`, or the quote ref before there's an order) is a large solid box left of the customer's name, and a smaller one on the Delivery row, for packing (16 Dec 2026) | [backend/src/admin/components/job/job-panel.tsx](../../backend/src/admin/components/job/job-panel.tsx) · loader [use-job.ts](../../backend/src/admin/components/job/use-job.ts) · `pricerHref` in [nav.tsx](../../backend/src/admin/lib/nav.tsx) |
| **Customer view** (7 Dec 2026): one switch per browser (localStorage `scp:customer-view`) that hides cost, margin, profit, tier markups and supplier-cost notes on the Job pricer, the job's Lines card and the Job breakdown card, for building a quote with the customer looking at the screen. Toggle in the pricer header and the Lines card footer; **Build with customer** (action bar, open quotes) turns it on and opens the pricer. Display only: prices, saves and the quote are unchanged. Anything new that shows cost or margin on those screens must check `useCustomerView()` | [backend/src/admin/lib/customer-view.tsx](../../backend/src/admin/lib/customer-view.tsx) · switch logic + tests [customer-view-store.ts](../../backend/src/admin/lib/customer-view-store.ts) |
| **Job pricer setups** are per design, shared across the garments carrying it (`priceGroupedJob`). **repeat** (reorder within 6 months): screens $39, Supacolour $35, no digitizing. **text only** (19 Dec 2026, names and plain lettering): digitizing $30 instead of $60 (`DIGITIZING_TEXT_ONLY_FEE_MAJOR`, staff-only, not mirrored to the storefront) | [backend/src/lib/quote-pricing.ts](../../backend/src/lib/quote-pricing.ts) · UI [quote-pricer/page.tsx](../../backend/src/admin/routes/quote-pricer/page.tsx) |
| Line grouping (one row per garment + colour) · folders, late / at-risk against `needed_by` | [backend/src/lib/job-lines.ts](../../backend/src/lib/job-lines.ts) · [backend/src/lib/job-today.ts](../../backend/src/lib/job-today.ts) |
| Next-action runner shared by the panel and the Jobs list | [backend/src/admin/components/job/actions.ts](../../backend/src/admin/components/job/actions.ts) |
| The former order widgets, mounted inside the sections / action-bar drawers (own fetches kept; never add their data to `getJob`, the list calls it per job) | [backend/src/admin/components/job/widgets/](../../backend/src/admin/components/job/widgets/) |
| One-line "Job #N · phase · next · Open job →" bar on Medusa's order page (`order.details.before`; no redirect — refunds / edits / cancel stay on that page) | [backend/src/admin/widgets/order-job-panel.tsx](../../backend/src/admin/widgets/order-job-panel.tsx) |
| `/app/jobs` (list, `?folder=` / `?new=1`) · `/app/jobs/:id` · New job drawer | [backend/src/admin/routes/jobs/page.tsx](../../backend/src/admin/routes/jobs/page.tsx) · [backend/src/admin/routes/jobs/[id]/page.tsx](../../backend/src/admin/routes/jobs/[id]/page.tsx) · [new-quote-drawer.tsx](../../backend/src/admin/components/quote/new-quote-drawer.tsx) |

**Close job** (7 Dec 2026; a visible action-bar button since 15 Dec, was More → Mark done: nothing to make): `closeJob` in actions.ts closes an order the customer collected (a gang sheet handed over at the counter) or one with nothing to print, buy or post (artwork fix, setup charge) through the normal stage route: artwork approved, blanks arrived, production delivered, `override_reason: "Closed: collected, or nothing to make or send"`. Moved out of More because staff couldn't find it and went through Change stage and its reason box instead. No new route, no customer email. It is a staff choice on purpose: custom lines with no product are normal on real print jobs (gangsheets, crystal transfers, BYO), so the lines can't tell a service job from a print job.

**Rules**: extend the next-action logic in `job-state.ts`, never in the UI. Queues come from `queueFor` in `job-today.ts` (next action / tracks), never from `phase`. Staff links go to `/app/jobs/:id`, never `/app/orders/:id` or `/app/quotes?id=`. `POST /admin/quotes/:id` takes `expected_updated_at` and 409s (`quote_changed`) on a stale save — send it from any new line/metadata editor. Plan + status: [Docs/ADMIN_JOB_WINDOW_2026_10.md](../ADMIN_JOB_WINDOW_2026_10.md). Flag a job with `raiseAttention`, never with ad-hoc `createTasks`. Don't recreate order widgets under `src/admin/widgets/` — they'd double-render. Every customer email about a job sets `replyTo` to `orderInboxAddress(orderId)` / `quoteInboxAddress(quoteId)` (falls back to `SUPPORT_REPLY_TO_EMAIL` while `ORDER_INBOX_DOMAIN` is unset). Inbound email is live (2026-10-26: `ORDER_INBOX_DOMAIN=jobs.scprints.com.au`, Resend receiving domain + webhook). A reply from our own domain (same as `RESEND_FROM_EMAIL`, i.e. staff answering from Gmail via the enquiry email's two-address reply-to) is recorded as our email, not the customer's (`isStaffSender`); a reply matching no job is forwarded to `CONTACT_NOTIFICATION_EMAIL`.

**Sidebar** (Phase 3): `nested: "/orders" | "/products" | "/customers"` on existing pages (Medusa only allows those core parents); custom parents (`routes/storefront/`, `routes/setup/`) nest children by file path; `rank` orders siblings; children of a core-nested page are dropped. **Stock Medusa only shows a group's children while you are inside that group** — which hid 15 pages the day Phase 3 shipped. The dashboard patch ([backend/patches/@medusajs__dashboard@2.23.2.patch](../../backend/patches/@medusajs__dashboard@2.23.2.patch), `NavItem` in `chunk-LRXBYYRH.mjs`) keeps a group open when it is an extension parent or has extension children (`alwaysOpen`). Carry that hunk forward on every Medusa bump, or every nested page disappears again. Moved pages keep a redirect stub at the old URL ([backend/src/admin/components/redirect-page.tsx](../../backend/src/admin/components/redirect-page.tsx)) — keep them, emails and cmd-K link there. `/app/today`, `/app/quotes` (`?id=` → the job's Quote section, `?new=1` → New job), `/app/enquiries` and `/app/contact-submissions` redirect into Jobs; Open carts is `/app/open-carts` (Customers); Fulfillment has no sidebar entry (never used) but its page stays; Dropship (`/app/dropship`) = AS Colour / Aussie Pacific / bottle-shop tabs; the Job pricer has no sidebar entry (it opens over the job; `/app/quote-pricer` still works for now). `/app/jobs/:id` forwards to `/app/jobs?job=<id>`. **Sidebar order** is a saved layout-editor default (zone `sidebar`, keys `core:Searchbar` / `core:nav:/jobs` / `core:nav:/pos` with negative `order`; everything else sits at 0 in natural order) — a row in `layout_configuration`, not code. Jobs and POS are top-level routes; a personal layout a user saves overrides it.

### Send to DSP (outsourced screen print / Supacolour → DSP's printIQ)
DSP (our screen-print + Supacolour supplier) runs printIQ, which has no file import for outside customers, so their staff key every job by hand. Order page → Production → **Send to DSP** emails them the job, built entirely from the **order** with nothing for staff to fill in:
- **Attached:** an art-proof PDF stamped onto DSP's own template ([backend/src/assets/dsp/art-proof-template.pdf](../../backend/src/assets/dsp/art-proof-template.pdf), their `J00000_ARTPROOF`), one page per position.
- **In the body:** the job details in their printIQ job-window wording, plus the print-file and customer-file links.

Where each detail comes from:
- **Garment, colour, sizes, qty:** the order lines.
- **Positions, colour counts, base on dark garments, artwork:** each line's `customizerDesign`.
- **Print size:** the staff-typed print dimension (`metadata.mockup_print_dimensions`) wins, else the size measured off the design.
- **Ink names:** parsed from the quote line's notes ("white + green ink"), else "see artwork".
- **Chest vs centre:** taken from the placement offset.
- **Garment image:** revised proofs win.

Only screen sides, and print sides on Supacolour garments, are included; the panel hides itself on orders with neither. Reply-To is the order's inbox alias, so DSP's answer lands on the job. Each send is logged on `order.metadata.dsp_sent`, as an order comment and as an audit row. `DSP_ORDER_EMAIL` (Fly secret) pre-fills the recipient.

| Component | Path |
| --- | --- |
| Pure pack builder + job text (unit-tested) | [backend/src/lib/dsp-job.ts](../../backend/src/lib/dsp-job.ts) |
| Data gathering from the order | [backend/src/services/dsp-pack/build.ts](../../backend/src/services/dsp-pack/build.ts) |
| Template stamper (pdf-lib; coordinates measured off the template) | [backend/src/services/dsp-pack/pdf.ts](../../backend/src/services/dsp-pack/pdf.ts) |
| `GET /admin/jobs/:id/dsp-pack` (`?format=pdf` = proof) · `POST` = send | [backend/src/api/admin/jobs/[id]/dsp-pack/route.ts](../../backend/src/api/admin/jobs/[id]/dsp-pack/route.ts) |
| Order page panel | [backend/src/admin/components/job/dsp-pack.tsx](../../backend/src/admin/components/job/dsp-pack.tsx) |

If DSP changes their template, replace the PDF and re-measure the `X()/Y()` pixel coordinates in `pdf.ts`.

### System map
Lazy-loaded Mermaid diagrams of stage flow, staff lanes, data ownership.

| Component | Path |
| --- | --- |
| Admin page | [backend/src/admin/routes/system-map/page.tsx](../../backend/src/admin/routes/system-map/page.tsx) |
| Chunk-reload safety widget | [backend/src/admin/widgets/chunk-reload-guard.tsx](../../backend/src/admin/widgets/chunk-reload-guard.tsx) |

The guard listens for 11 chunk-load-error signatures, debounces reloads via `sessionStorage` (key `LAST_RELOAD_KEY`), min 15s between reload attempts.

### Help admin page
Embedded staff guide reference (start-here, widget descriptions, keyboard shortcuts, integration walkthroughs). Source content tracked in `/Docs/STAFF_GUIDE.md`.

| Component | Path |
| --- | --- |
| Admin page | [backend/src/admin/routes/setup/help/page.tsx](../../backend/src/admin/routes/setup/help/page.tsx) (`/app/setup/help`; `/app/help` redirects) |

### Admin workspace module (cross-cutting admin state)
Centralises persistent admin state: customer tags + notes, order comments, audit log, admin bookmarks, presence, status banner.

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/admin-workspace/](../../backend/src/modules/admin-workspace/) |
| Migrations (4 over time) | [Migration20260516000000.ts](../../backend/src/modules/admin-workspace/migrations/Migration20260516000000.ts), [...100000](../../backend/src/modules/admin-workspace/migrations/Migration20260516100000.ts), [...200000](../../backend/src/modules/admin-workspace/migrations/Migration20260516200000.ts), [Migration20260622000000.ts](../../backend/src/modules/admin-workspace/migrations/Migration20260622000000.ts) |
| Bookmarks REST | [backend/src/api/admin/admin-workspace/bookmarks/](../../backend/src/api/admin/admin-workspace/bookmarks/) |
| Presence REST | [backend/src/api/admin/admin-workspace/presence/](../../backend/src/api/admin/admin-workspace/presence/) |
| Search REST | [backend/src/api/admin/admin-workspace/search/](../../backend/src/api/admin/admin-workspace/search/) |
| Status banner REST | [backend/src/api/admin/admin-workspace/status-banner/](../../backend/src/api/admin/admin-workspace/status-banner/) |
| Automation-rules REST (shared with the rules engine) | [backend/src/api/admin/admin-workspace/automation-rules/](../../backend/src/api/admin/admin-workspace/automation-rules/) |
| Command palette | [backend/src/admin/widgets/cmd-k-palette.tsx](../../backend/src/admin/widgets/cmd-k-palette.tsx) |
| Keyboard shortcuts overlay | [backend/src/admin/widgets/keyboard-shortcuts.tsx](../../backend/src/admin/widgets/keyboard-shortcuts.tsx) |
| Status banner display | [backend/src/admin/widgets/status-banner.tsx](../../backend/src/admin/widgets/status-banner.tsx) |

**Status banner**: severities `info` / `warning` / `critical`, optional `expires_at`. Dismiss state lives in `localStorage` (`sc:status_banner_dismissed_id`) — one-shot per banner per browser session.

### Config endpoint for cross-domain admin links
| Component | Path |
| --- | --- |
| Read-only `{storefront_url, country_code}` | [backend/src/api/admin/scp-config/route.ts](../../backend/src/api/admin/scp-config/route.ts) |

### Product data hub
One admin page consolidating five spreadsheet/import workflows into tabs: import-new, update-existing, bulk-delete, types-and-tags, plus per-supplier importer tabs (AS Colour, FashionBiz, AP).

| Component | Path |
| --- | --- |
| Product data hub | [backend/src/admin/routes/product-data/page.tsx](../../backend/src/admin/routes/product-data/page.tsx) |
| Spreadsheet-sync (import) | [backend/src/admin/routes/product-data/tabs/spreadsheet-sync.tsx](../../backend/src/admin/routes/product-data/tabs/spreadsheet-sync.tsx) |
| Spreadsheet-sync (update) | [backend/src/admin/routes/product-data/tabs/spreadsheet-sync-update.tsx](../../backend/src/admin/routes/product-data/tabs/spreadsheet-sync-update.tsx) |
| Bulk-delete | [backend/src/admin/routes/product-bulk-delete/page.tsx](../../backend/src/admin/routes/product-bulk-delete/page.tsx) |
| Types & tags manager | [backend/src/admin/routes/product-type-tag-manage/page.tsx](../../backend/src/admin/routes/product-type-tag-manage/page.tsx) |
| Per-supplier importer UIs | [backend/src/admin/routes/ascolour-import/](../../backend/src/admin/routes/ascolour-import/), [fashionbiz-import/](../../backend/src/admin/routes/fashionbiz-import/), [aussie-pacific-import/](../../backend/src/admin/routes/aussie-pacific-import/) |
| Spreadsheet sync libs | [spreadsheet-sync-brands.ts](../../backend/src/admin/lib/spreadsheet-sync-brands.ts), [-categories.ts](../../backend/src/admin/lib/spreadsheet-sync-categories.ts), [-import.ts](../../backend/src/admin/lib/spreadsheet-sync-import.ts), [-preview.ts](../../backend/src/admin/lib/spreadsheet-sync-preview.ts), [-tags.ts](../../backend/src/admin/lib/spreadsheet-sync-tags.ts), [-update-import.ts](../../backend/src/admin/lib/spreadsheet-sync-update-import.ts) |
| CSV import / export helpers | [csv-import.ts](../../backend/src/admin/lib/csv-import.ts) + [csv-export.ts](../../backend/src/admin/lib/csv-export.ts) |

**Broken-image audit** (Browse & manage). The "Missing image" data-quality flag only checks `product.thumbnail` is a non-empty *string* — it never loads the URL, so a populated-but-dead thumbnail (supplier CDN rotated the file, a scraped/guessed URL was wrong, hotlinking blocked, R2 object GC'd) renders a broken icon yet reads as "has image". The separate **"Broken image"** flag catches those: a periodic scan HEAD-checks each thumbnail (HEAD, with a ranged-GET fallback for HEAD-hostile hosts) and stamps `metadata.image_audit.status = "broken"`; the filter + an orange "Broken image" badge in the data-quality column read that stamp. The scan only writes products whose broken-ness *changed* (no first-run reindex storm over the healthy catalog). Combine with a Brand filter to sweep one supplier's range. All the data-quality flags run in SQL over every matching product (`missingProductsQuery`); until 27 Nov 2026 they checked only the newest 600.

| Component | Path |
| --- | --- |
| Liveness check + classifiers (unit-tested) | [backend/src/services/image-audit/check.ts](../../backend/src/services/image-audit/check.ts) |
| Scan runner + in-process state | [backend/src/services/image-audit/run.ts](../../backend/src/services/image-audit/run.ts) |
| Weekly cron (`0 17 * * 0`, gated by `IMAGE_AUDIT_ENABLED`) | [backend/src/jobs/audit-product-images.ts](../../backend/src/jobs/audit-product-images.ts) |
| On-demand trigger + status (background fire-and-forget) | [backend/src/api/admin/products-manager/image-audit/route.ts](../../backend/src/api/admin/products-manager/image-audit/route.ts) |
| Filter + badge wiring | `broken_image` flag in [backend/src/api/admin/products-manager/list/route.ts](../../backend/src/api/admin/products-manager/list/route.ts) + [products-manager-tab.tsx](../../backend/src/admin/routes/product-data/components/products-manager-tab.tsx) + ["Scan images" control](../../backend/src/admin/routes/product-data/components/image-scan-control.tsx) |

**Scope (v2, 2026-06-10)**: checks the thumbnail **and every gallery image** — per-colour CDN rot leaves the thumbnail healthy while that colour's PDP gallery + customizer canvas break, so thumbnail-only auditing misses the failure mode that actually bites. Stamps `broken_count` + `broken_urls` (capped at 20) alongside `status`. Emits a `image_audit_completed` PostHog event per run.

**Picture sizes for Google Merchant Center**: the scan also stamps `image_audit.sizes` (url → [w, h]) and the feed ([feed-images.ts](../../storefront/src/app/api/google-merchant-feed/feed-images.ts)) leads with a picture of at least 500×500, as Google requires from 31 Jan 2027. At most 60 pictures are measured per product: the main picture plus the NEWEST (`sizedUrls` in check.ts, since 12 Dec 2026; before that the oldest 60, so a bigger photo appended to a full gallery was never measured). To give a product a bigger main picture for Google, append one with [append-product-images.ts](../../backend/src/scripts/append-product-images.ts) (goes through `writeProductImages`, keeps every picture and the thumbnail). Use a photo whose file name has no colour NAME in it, so it stays out of every colour's gallery on the product page. Done 12 Dec 2026 for the seven Comfort Colors styles (brand-site photos, 1024×1280); Gildan Hammer H000 has only 386×483 photos (gildan.com blocks automated reads), so it got its own front photo enlarged to 520×651 (slightly soft; a real photo from the Gildan rep would be better), uploaded by the same script with a `file:` entry.

**Self-heal cron** ([backend/src/jobs/repair-supplier-images.ts](../../backend/src/jobs/repair-supplier-images.ts), `0 19 * * 0`, gated by `IMAGE_AUTO_REPAIR_ENABLED`): runs `repair-ascolour-images` (removes confirmed-dead URLs, recovers live size-variants) + `scrape-ascolour-website-images` (append-only fill from ascolour.com) and purges the storefront product cache — so supplier CDN rot is repaired automatically every week instead of by a human after a customer finds it. Both scripts are idempotent + skip-healthy; all writes go through the `writeProductImages` guard.

### Export widgets (CSV download from list pages)
| Widget | Purpose |
| --- | --- |
| [orders-export-csv.tsx](../../backend/src/admin/widgets/orders-export-csv.tsx) | Order list snapshot |
| [product-tags-export-csv.tsx](../../backend/src/admin/widgets/product-tags-export-csv.tsx) | Catalog tags |
| [product-types-export-csv.tsx](../../backend/src/admin/widgets/product-types-export-csv.tsx) | Catalog types |
| [products-import-template-export.tsx](../../backend/src/admin/widgets/products-import-template-export.tsx) | Empty product-import CSV template |
| [variant-bulk-pricing.tsx](../../backend/src/admin/widgets/variant-bulk-pricing.tsx) | Per-variant bulk-pricing ladder editor |
| [variant-bulk-aggregation-flag.tsx](../../backend/src/admin/widgets/variant-bulk-aggregation-flag.tsx) | Mark a variant as a "bulk aggregator" for ladder display |
| [variant-weights.tsx](../../backend/src/admin/widgets/variant-weights.tsx) | Per-variant weight (shipping-rate inputs) |

### Misc admin widgets
| Widget | Purpose |
| --- | --- |
| [product-brand.tsx](../../backend/src/admin/widgets/product-brand.tsx) | Brand picker on product detail (see "Brands" section) |
| [product-ai-description.tsx](../../backend/src/admin/widgets/product-ai-description.tsx) | AI copy widget on product detail |

## SEO analytics page (GSC + GA4)

Admin sidebar entry at `/app/seo-analytics` showing 28-day Search Console + GA4 metrics. Service-account auth (read-only). A daily cron pulls metrics into the container cache (48h TTL) so the page loads instantly; a "Refresh now" button re-runs the same workload on demand.

| Component | Path |
| --- | --- |
| Service code (auth, GSC client, GA4 client, summary builder, cache) | [backend/src/services/seo-analytics/](../../backend/src/services/seo-analytics/) |
| Daily cron (`schedule: "0 5 * * *"`) | [backend/src/jobs/refresh-seo-analytics.ts](../../backend/src/jobs/refresh-seo-analytics.ts) |
| Admin GET / POST refresh | [backend/src/api/admin/seo-analytics/route.ts](../../backend/src/api/admin/seo-analytics/route.ts) + [refresh/route.ts](../../backend/src/api/admin/seo-analytics/refresh/route.ts) |
| Admin page | [backend/src/admin/routes/seo-analytics/page.tsx](../../backend/src/admin/routes/seo-analytics/page.tsx) |

If `GOOGLE_SERVICE_ACCOUNT_JSON` is unset the cron and routes no-op silently — dev environments without Google credentials still boot.

### Weekly report email

Every Wednesday morning (Sydney) [send-weekly-report.ts](../../backend/src/jobs/send-weekly-report.ts) emails the last Monday-to-Sunday week against the one before: eight headline boxes (Google clicks, impressions, average position, engaged visits, ChatGPT and AI visits, enquiries, online orders, online sales), four 12-week charts, last week's online orders with the GA4 source of each, and Google rank movers. Code in [backend/src/services/weekly-report/](../../backend/src/services/weekly-report/): `collect.ts` (Search Console with `dataState: "all"`, GA4, orders via `fetchOrdersForReports`), `build.ts` (pure; the spec runs it on fixed rows), `charts.ts` (SVG → PNG with sharp; email apps don't show SVG). Things to know:
- Channels count **engaged** sessions: raw sessions are swamped by bot traffic on Direct (a desktop source in Singapore, ~160 sessions a week, none engaged, Nov 2026).
- The Google Maps listing is the `utm_campaign=gbp` link; AI is any source naming chatgpt, openai, perplexity, claude, gemini or copilot, or medium `ai-assistant`.
- Online orders = checkout orders (`isCheckoutOrder`, `isNotProceeding`), Sydney dates. GA4 misses some (both team-store orders in the week of 30 Nov), so the order list comes from the database and says "not tracked" where GA4 has no purchase.
- Rank movers: non-brand searches seen 10+ times in both weeks and within position 30 in one of them.
- A note appears when Google's last day has under half the usual impressions (data still filling in).
