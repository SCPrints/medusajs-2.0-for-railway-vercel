# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# SC Prints — Medusa.js + Next.js storefront

Custom-print e-commerce platform built on Medusa v2 (`backend/`) and Next.js 15 (`storefront/`). Customers design garments in a Fabric.js canvas, save them to a personal "My Designs" library, re-order from past orders, and see live production status as their job moves through the shop.

## Commands

Each app has its own `node_modules` — always `cd` into the app first, or use `pnpm --filter`.

### Backend (`cd backend`)

```bash
pnpm dev                  # start Medusa dev server (hot reload)
pnpm build                # production build: medusa build + postBuild.js (needs DATABASE_URL set)
pnpm test                 # run all Jest tests
pnpm test -- --testPathPattern=src/lib/__tests__/production-stage  # single test file
pnpm email:dev            # preview Resend email templates at localhost:3002
```

### Storefront (`cd storefront`)

```bash
pnpm dev                  # start Next.js dev server (run the backend separately — `pnpm --filter backend dev`)
pnpm build                # production build (`next build`)
pnpm build:next           # alias for `next build`
pnpm lint                 # ESLint (eslint.config.mjs: Next's rules minus style + React Compiler rules)
pnpm test                 # run all Jest tests
pnpm test -- --testPathPattern=src/modules/customizer/lib/dpi  # single test file
pnpm test-studio          # Playwright browser journeys (Studio + portal), against the live site
```

### Repo root

```bash
pnpm check-production-stage-sync   # validate backend & storefront production-stage files are in sync
```

### One-off backend scripts (run via Fly SSH or local medusa exec)

```bash
# Local
cd backend && npx medusa exec src/scripts/import-as-colour-from-api.ts
# Fly.io production (fly ssh console --app sc-prints-backend)
cd /app/.medusa/server && npx medusa exec src/scripts/<name>.js
```

Always use the `.medusa/server` path on the server image — other forms fail. See [Docs/HOSTING.md](Docs/HOSTING.md) for the full stack (Fly + DigitalOcean + Cloudflare R2 + Vercel).

## Hosting (production)

Migrated off Railway in May 2026 after a multi-day Railway outage. The new stack is cheaper, Australian-resident, and split into single-purpose services. See [Docs/HOSTING.md](Docs/HOSTING.md) for the full migration playbook.

**LIVE domains (cut over 2026-07-09 — the site is public and selling):**
- **Storefront/shop**: `https://scprints.com.au` (and `www.`), served by Vercel Sydney. This is the real, customer-facing shop — a Medusa Next.js storefront, NOT a separate marketing site. The old `medusajs-2-0-for-railway-vercel.vercel.app` now **301-redirects** here.
- **Backend + admin**: `https://api.scprints.com.au` (Fly app `sc-prints-backend`, syd). Admin SPA at `/app`. The old `sc-prints-backend.fly.dev` still resolves but `api.scprints.com.au` is canonical.
- There is **no** Webflow marketing site and **no** `shop.` subdomain any more — it's one unified domain. When reasoning about SEO, ads, or customer journey, assume `scprints.com.au` is where everything lives. Do not describe the shop as being on a `.vercel.app` URL.

| Service | Provider | Region | Address / app | Cost |
| --- | --- | --- | --- | --- |
| Backend (Medusa server + admin SPA) | Fly.io | Sydney (`syd`) | `api.scprints.com.au` (Fly app `sc-prints-backend`; `.fly.dev` still resolves) | one performance-2x · 4GB machine (checked 5 Dec 2026; the old shared-cpu-4x ~$22/mo figure is out of date) |
| Storefront (Next.js) | Vercel | global (Sydney edge) | `scprints.com.au` + `www.` (live; old `.vercel.app` 301s here) | **Pro plan** (NOT Hobby — unrestricted cron schedules + usage-billed image optimization apply) |
| Postgres 18 | DigitalOcean Managed Postgres | SYD1 | `sc-prints-db-do-user-37546044-0.i.db.ondigitalocean.com:25060` (cluster `sc-prints-db`, Basic 1 vCPU / 2 GB / 30 GiB, primary only, user `doadmin`, db `defaultdb`) | ~$30/mo |
| File storage (S3-compatible) | Cloudflare R2 | Oceania | bucket `sc-prints-media`, public dev URL `https://pub-4b98c1b8d55d4d9597ff5cfac6aa611a.r2.dev` | free tier |
| Search index | self-hosted Meilisearch v1.57 | Fly.io Sydney | `sc-prints-meili-v157.fly.dev` (Fly app `sc-prints-meili-v157`, see [meilisearch/fly.toml](meilisearch/fly.toml); replaced `sc-prints-meili` v1.55 on 2026-11-21) | shared-cpu-1x 512MB + 3GB volume · ~$3/mo |
| Event bus + workflow engine + locking | self-hosted Redis 7.4.12 on Fly.io (image tag pinned; bump it in `redis/fly.toml` for security releases, a floating tag never updated itself) | Sydney (`syd`) | `sc-prints-redis.internal:6379` (private 6PN, no public exposure, see [redis/fly.toml](redis/fly.toml)) | shared-cpu-1x 512MB + 1GB volume · ~$3/mo |
| Transactional email | Resend | — | sender domain `scprints.com.au` (verified), default From `orders@scprints.com.au` | free tier |
| Payments | Stripe (**live mode** + Payment Links; no test backend, and Vercel previews have no Stripe key, so checkout tests are real payments) | — | two webhook endpoints: `/hooks/payment/stripe_stripe` and `/hooks/stripe-payment-link` | per-transaction |
| Analytics | PostHog Cloud US, GA4, Google Search Console | — | reads via service account (DWD impersonates `info@scprints.com.au`) | free / per-event |

**Deploy pipeline:**
- **Backend**: `cd backend && fly deploy --app sc-prints-backend` from a clean working tree. The Dockerfile bakes `BACKEND_PUBLIC_URL=https://api.scprints.com.au` into the admin SPA at build time so the SPA hits the right backend from the browser. fly.toml's `release_command` runs `db:migrate` once per deploy (not on every boot) — it syncs module links too, so no separate `db:sync-links`. `min_machines_running = 1` keeps it warm. `strategy = 'bluegreen'` (5 Dec 2026) starts the new machine and waits for `/health` before stopping the old one; with one machine the default stopped it first and gave shoppers ~1 min of 503s per deploy.
- **Storefront**: `git push origin master` — Vercel auto-deploys.
- **Meilisearch**: `cd meilisearch && fly deploy --app sc-prints-meili-v157`. Image-only deploy (no Dockerfile), pulls `getmeili/meilisearch:v1.57.0`. Upgrading the server: build a new app beside the old one and let the Search Module seed it (the index is derived data), rather than migrating Meili's files in place.

**Secrets:** stored as Fly secrets on each app. Never committed. See [Docs/HOSTING.md](Docs/HOSTING.md) for the full list + how to rotate. Rotate by `fly secrets set --app <app> KEY=value` — secret change auto-triggers a rolling redeploy.

**Constants resolution** ([backend/src/lib/constants.ts](backend/src/lib/constants.ts)):
- `BACKEND_URL`: `process.env.BACKEND_PUBLIC_URL` → `https://${FLY_APP_NAME}.fly.dev` (auto-detected on Fly) → `http://localhost:9000`.
- **Certificate checking is ON (since 4 Dec 2026).** DigitalOcean Postgres signs with its own project CA, committed at [backend/certs/do-postgres-ca.crt](backend/certs/do-postgres-ca.crt) and trusted via `NODE_EXTRA_CA_CERTS` in [backend/fly.toml](backend/fly.toml). `DATABASE_URL` uses `sslmode=verify-full`, and `databaseDriverOptions` in [medusa-config.js](backend/medusa-config.js) sets `rejectUnauthorized: true`, because Medusa's modules ignore the URL's sslmode. Never bring back `NODE_TLS_REJECT_UNAUTHORIZED=0`: it switched off certificate checking for every outside call (Stripe, Resend, suppliers), not just the database. If the database is replaced and connections fail with `SELF_SIGNED_CERT_IN_CHAIN`, download the new CA from DigitalOcean and replace the file.

## Repo layout

- `backend/` — Medusa v2.23.2 server. Custom modules in `src/modules/`. Custom routes in `src/api/`. Admin widgets in `src/admin/widgets/`. Email templates (Resend) in `src/modules/email-notifications/templates/`.
- `storefront/` — Next.js 15 App Router. Country-code prefixed routes (`[countryCode]`). Customer account dashboard at `account/@dashboard/`. Fabric.js customizer at `/customizer`.
- `scripts/` — Repo-level utilities (CSV transforms + the production-stage sync check).

The two apps are sibling packages, **not** a workspace — separate `node_modules`, separate `tsconfig.json`. Code that needs to live in both must be hand-mirrored (see "Production-stage sync" below).

## Brands (single source of truth)

One `Brand` entity owns every product's brand identity. Storefront filtering, brand landing pages (`/brands/[handle]`), and reporting all read from it.

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/brand/](backend/src/modules/brand/) |
| Model | [backend/src/modules/brand/models/brand.ts](backend/src/modules/brand/models/brand.ts) |
| Migration | [backend/src/modules/brand/migrations/Migration20260511000000.ts](backend/src/modules/brand/migrations/Migration20260511000000.ts) |
| Product↔Brand link | [backend/src/links/product-brand.ts](backend/src/links/product-brand.ts) |
| Admin REST | [backend/src/api/admin/brands/route.ts](backend/src/api/admin/brands/route.ts) + [\[id\]/route.ts](backend/src/api/admin/brands/[id]/route.ts) |
| Store REST | [backend/src/api/store/brands/route.ts](backend/src/api/store/brands/route.ts) + [\[handle\]/route.ts](backend/src/api/store/brands/[handle]/route.ts) |
| Per-product assignment | [backend/src/api/admin/products/\[id\]/brand/route.ts](backend/src/api/admin/products/[id]/brand/route.ts) |
| Admin CRUD page | [backend/src/admin/routes/brands/page.tsx](backend/src/admin/routes/brands/page.tsx) |
| Admin product widget | [backend/src/admin/widgets/product-brand.tsx](backend/src/admin/widgets/product-brand.tsx) |
| Brand picker (reusable) | [backend/src/admin/components/brands/brand-picker.tsx](backend/src/admin/components/brands/brand-picker.tsx) |
| Spreadsheet importer resolver | [backend/src/admin/lib/spreadsheet-sync-brands.ts](backend/src/admin/lib/spreadsheet-sync-brands.ts) |
| Storefront data layer | [storefront/src/lib/data/brands.ts](storefront/src/lib/data/brands.ts) |
| Storefront presentation (logo/colour by handle) | [storefront/src/modules/brands/data/brands.ts](storefront/src/modules/brands/data/brands.ts) |
| `/brands/[handle]` landing | [storefront/src/app/\[countryCode\]/(main)/brands/\[handle\]/page.tsx](storefront/src/app/[countryCode]/(main)/brands/[handle]/page.tsx) |
| One-shot migration script | [backend/src/scripts/migrate-products-to-brand-entity.ts](backend/src/scripts/migrate-products-to-brand-entity.ts) |

**Hierarchy**: brands optionally have a `parent_id` (one level). FashionBiz is the parent of Biz Care, Biz Collection, Syzmik, and Biz Corporates — enables supplier-mix reporting at multiple grain levels.

**Importer**: the spreadsheet sync uses a single "Product Brand" column (back-compat reads "Product Supplier" too). Values are resolved by name or `external_code` (case-insensitive) and missing brands are auto-created. New brands default to `parent_id = null` — staff re-parent in admin.

**Preview UI**: both spreadsheet-sync flows (the "Import new products" and "Update existing" tabs of `/app/product-data`) show a per-product checklist before submitting the batch. Products with validation warnings start unchecked. Unchecking skips the product entirely (no metadata writes, no link).

**Read-path single source of truth**: every brand read goes through the Product↔Brand Module Link. Legacy `metadata.brand` / `metadata.supplier` / `metadata.manufacturer` / `metadata.label` fallbacks were removed from the catalog graph route + `/store/brands/[handle]/products` route on 2026-05-23 after `verify-brand-links` confirmed zero orphans. Drift is now surfaced explicitly by `verify-brand-links` and repaired by `relink-supplier-brands` — never silently masked at read time. Old metadata values may still sit on product rows; they're harmless dead weight.

## Types & tags convention (mandatory for every supplier importer)

Brands aren't enough — the storefront also groups products by **product_type** (Polos, T-Shirts, Bags, …) and by **demographic tag** (Men / Women / Kids / Unisex). Without those two signals a product is invisible to the mega-menu drill-down, the chatbot's recommendations, and most reports. With ~20 suppliers in the pipeline, getting this consistent is mission-critical.

**The contract for every supplier importer:**

1. **Classifier per supplier** — `classify<Supplier>Product(product, unknownLog)` in [backend/src/lib/product-taxonomy.ts](backend/src/lib/product-taxonomy.ts). Reads supplier-specific API fields (gender, fit, category, tags…) and produces canonical type + tags via `normalizeProductType` + `normalizeTags`. Existing classifiers: `classifyAsColourProduct`, `classifyFashionBizProduct`, `classifyAussiePacificProduct`.
2. **Title fallback after the classifier** — every importer **MUST** wrap the classifier result in `applyTitleFallbacks(result, productTitle, unknownLog)` ([product-taxonomy.ts](backend/src/lib/product-taxonomy.ts)). This fills missing type by right-to-left scanning the title against `PRODUCT_TYPE_ALIASES` and adds a demographic tag if the title contains a "Mens"/"Womens"/"Kids" cue. Defends against APIs that return null/empty source fields (common for accessories on AS Colour, large stretches of FashionBiz's catalog).
3. **Shop categories** — call `ensureCategoryTree(container)` + `assignCategoriesToProducts(container, byHandle, { productIds })` from [shop-categories.ts](backend/src/lib/shop-categories.ts). Idempotent; reads `product.type.value` + title-based audience inference to assign `<audience>-<sub>` category handles (e.g. `mens-polos`).
4. **No silent failures** — if a product exits the importer with no type, the audit panel at `/app/product-data` → "Taxonomy audit" will surface it. Run after every supplier import.

**Bulk-fix script**: [backend/src/scripts/backfill-product-taxonomy.ts](backend/src/scripts/backfill-product-taxonomy.ts) re-runs `applyTitleFallbacks` on every existing product, then re-assigns Shop categories. Run after expanding alias maps or fixing the title-inference algorithm. `DRY_RUN=1` previews.

**Alias maps live in one place**: `PRODUCT_TYPE_ALIASES` and `TAG_ALIASES` in `product-taxonomy.ts`. Extending these is the right way to handle a supplier that uses unfamiliar vocabulary — never branch in the classifier. Unknown values flow into `unknownLog` (visible in import logs) so the alias map can be grown over time.

**Shop category TREE** in [shop-categories.ts](backend/src/lib/shop-categories.ts): 8 top-level audiences — **Mens, Womens, Kids, Workwear, Corporates, Healthcare, Accessories, Spirits**. Mens/Womens share a 28-sub APPAREL_SUBS list (T-Shirts, Pocket Tees, V-Necks, Active Tees, Polos, Active Polos, Business Shirts, Drill Shirts, Hoodies, Quarter Zips, Active Hoods, Softshell/Rain/Puffer/Active Jackets, Puffer/Softshell Vests, Active Shorts, Casual Shorts, Track Pants, Casual Pants, Tanks, Singlets, Active Singlets, Long Sleeves, Casual Shirts, Crewneck Sweatshirts, Zip Up Hoodies). Workwear has 32 subs including Hi-Viz variants per garment (`hi-viz-t-shirts`, `hi-viz-polos`, etc.) — tradies / Industrial / Construction / Hi-Vis. Corporates has 9 subs for office uniforms (Business Shirts, Polos, Knitwear, Blazers, Vests, Pants, Skirts, Dresses). Healthcare has 10 subs for medical/clinical uniforms (Scrub Tops, Scrub Pants, Tunics, Polos, Cardigans, Lab Coats, Jackets, Vests, Pants, Dresses) — distinct from Workwear because "workwear" in Aussie English implies tradies.

**Multi-audience inference** — products cross-list into ALL matching audiences:
- Hi-Viz Womens Polo from Syzmik → `womens-polos` + `workwear-polos` + `workwear-hi-viz-polos`
- Biz Corporates Mens Business Shirt → `corporates-business-shirts` + `mens-business-shirts`
- Mens Pocket Tee → `mens-t-shirts` + `mens-pocket-tees`

**Audience routing signals** (priority order in `inferAudiences`):
1. **Brand-based**: `WORKWEAR_BRAND_HANDLES` (Syzmik, DNC, JB's Wear, Bisley, Hard Yakka, King Gee, Ritemate), `CORPORATES_BRAND_HANDLES` (Biz Corporates, Gloweave), and `HEALTHCARE_BRAND_HANDLES` (Biz Care) — when adding a new brand, decide which of the three "uniform context" audiences it belongs to and add to the right set in [shop-categories.ts](backend/src/lib/shop-categories.ts).
2. **Tag-based**: `Hi-Vis` / `Industrial` / `Construction` tags → workwear. `Healthcare` / `Pharmacy` / `Dentistry` / `Veterinary` / `Medical` / `Aged Care` tags → healthcare.
3. **Title-based**: "Hi-Vis" / "Workwear" / "Tradie" / "Industrial" / "Safety" / "Drill" keywords → workwear. "Scrub" / "Tunic" / "Lab Coat" / "Medical" / "Clinical" / "Nursing" keywords → healthcare.
4. **Demographic**: title keywords for mens/womens/kids; unisex defaults to BOTH mens + womens.

**Sub-variant inference** — same product can land in multiple subs within an audience:
- `fit=Active` tag OR "Active" in title → `active-tees` / `active-polos` / `active-hoods` etc.
- "Pocket" in title → `pocket-tees`
- "V-Neck" in title → `v-necks`
- "Quarter Zip" / "1/4 Zip" in title → `quarter-zips`
- "Drill" in title → `drill-shirts` (workwear) or `business-shirts` (corporates)
- "Softshell" / "Rain" / "Puffer" / "Insulated" → corresponding jacket/vest sub

## Customer-portal feature stack (Phases 1-4)

These four phases compose into the SC Prints customer portal. Each is independently deployable; they layer in build order.

### 1. Production-stage tracker + emails

Staff updates each order's stage in the admin; the customer sees a Domino's-Pizza-style stepper on `/account/orders/details/<id>` and gets emails on major milestones.

| Component | Path |
| --- | --- |
| Canonical stage list, labels, milestone mapping | [backend/src/lib/production-stage.ts](backend/src/lib/production-stage.ts) |
| Storefront mirror (kept in sync) | [storefront/src/modules/order/lib/production-stage.ts](storefront/src/modules/order/lib/production-stage.ts) |
| Sync check | `scripts/check-production-stage-sync.mjs` (`pnpm check-production-stage-sync` from repo root) |
| Admin route | [backend/src/api/admin/orders/[id]/production-stage/route.ts](backend/src/api/admin/orders/[id]/production-stage/route.ts) |
| Admin widget | [backend/src/admin/widgets/order-production-stage.tsx](backend/src/admin/widgets/order-production-stage.tsx) |
| Email subscriber | [backend/src/subscribers/order-production-stage-changed.ts](backend/src/subscribers/order-production-stage-changed.ts) |
| Email template | [backend/src/modules/email-notifications/templates/order-production-stage.tsx](backend/src/modules/email-notifications/templates/order-production-stage.tsx) |
| Storefront stepper | [storefront/src/modules/order/components/production-stage-tracker/index.tsx](storefront/src/modules/order/components/production-stage-tracker/index.tsx) |

**Stages**: `received` → `art_review` → `awaiting_approval` → `approved` → `blanks_ordered` → `blanks_arrived` → `in_production` → `quality_check` → `shipped` → `delivered`

**Customer milestones** (collapsed for the storefront stepper): `received` → `artwork` → `production` → `shipped` → `delivered`

**Ready-for-production gate** ([production-gate.ts](backend/src/lib/production-gate.ts)): moving the production track from `received` to `in_production`/`quality_check` is refused (409 `production_not_ready`) unless artwork is approved and blanks have arrived (only for orders with decorated lines) and any deposit is paid. The checks use the stages the request moves TO, so staff can approve + start in one save. Staff can start anyway with `override_reason`; the reason lands in the history note and an audit row. The bulk route skips not-ready orders (no override); POS fast-forward and automation rules bypass it.

**Due date counts from proof approval** ([order-artwork-approved-due-date.ts](backend/src/subscribers/order-artwork-approved-due-date.ts) + [production-due-date.ts](backend/src/lib/production-due-date.ts)): when artwork reaches `approved`, `production_due_date` = approval + `PRODUCTION_LEAD_BUSINESS_DAYS` (default 7) business days, stamped `production_due_date_source: "auto"`. Dates staff type in are `"manual"` (older dates with no source count as manual) and are never moved; an audit row flags them when tight. Business days = Mon–Fri in Sydney time, no public holidays ([business-days.ts](backend/src/lib/business-days.ts)).

**Proof reminders** ([send-proof-reminders.ts](backend/src/jobs/send-proof-reminders.ts), gated `PROOF_REMINDERS_ENABLED`): weekday mornings, re-sends the artwork-approval email once per proof round when the customer hasn't answered in `PROOF_REMINDER_BUSINESS_DAYS` (default 2). Stamps `artwork_proof_reminder_sent_at`. The owner alert at 4 business days comes from the stale scan (`awaiting_approval` limit). Email building is shared with the stage subscriber in [proof-email.ts](backend/src/services/artwork-approval/proof-email.ts).

**Stages that email the customer**: `awaiting_approval`, `in_production`. `shipped` is intentionally excluded — the tracking email is delegated to `shipment.created` instead. **Caveat**: nothing created a shipment until the fulfilment bridge landed on 2026-08-03, so that email had never actually fired. It's now reachable but still gated off behind `FULFILLMENT_BRIDGE_NOTIFY` — see "Fulfilment: stock locations, and why the production stage drives it".

### 2. Saved designs ("My Designs")

Customers click "Save to my designs" in the customizer; saved designs appear at `/account/designs` and can be re-edited or sent to cart.

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/designs/](backend/src/modules/designs/) |
| Migration | [backend/src/modules/designs/migrations/Migration20260507000000.ts](backend/src/modules/designs/migrations/Migration20260507000000.ts) |
| Module Link customer↔designs | [backend/src/links/customer-designs.ts](backend/src/links/customer-designs.ts) |
| Module registration | [backend/medusa-config.js](backend/medusa-config.js) |
| Store CRUD routes | [backend/src/api/store/customers/me/designs/route.ts](backend/src/api/store/customers/me/designs/route.ts) + [backend/src/api/store/customers/me/designs/[id]/route.ts](backend/src/api/store/customers/me/designs/[id]/route.ts) |
| Storefront data layer | [storefront/src/lib/data/designs.ts](storefront/src/lib/data/designs.ts) |
| `/account/designs` page | [storefront/src/app/[countryCode]/(main)/account/@dashboard/designs/page.tsx](storefront/src/app/[countryCode]/(main)/account/@dashboard/designs/page.tsx) |
| Grid component | [storefront/src/modules/account/components/designs-grid/index.tsx](storefront/src/modules/account/components/designs-grid/index.tsx) |

The `Design` row carries `customer_id` denormalised on the table for cheap filtering, AND a Module Link for graph queries (`customer.designs`). Pick whichever your call site finds easier.

### 3. Re-order from order history (with rehydration)

A "Re-order" button on each customizer line of `/account/orders/details/<id>` opens the customizer with the original artwork + layout pre-loaded. The customer can tweak quantities/sizes and add to cart through the existing flow.

| Component | Path |
| --- | --- |
| Per-line "Re-order" button | [storefront/src/modules/order/components/reorder-actions/index.tsx](storefront/src/modules/order/components/reorder-actions/index.tsx) |
| Order-line metadata helper | `getOrderLineCustomizerMetadata` in [storefront/src/lib/data/orders.ts](storefront/src/lib/data/orders.ts) |
| Rehydration effect | inside [storefront/src/modules/customizer/templates/index.tsx](storefront/src/modules/customizer/templates/index.tsx) — handles `?design=<id>` (saved-design re-edit) and `?reorder=<order_id>:<line_item_id>` (order re-order) |

Two-stage hydration: stage 1 fetches the metadata, stage 2 replays it onto Fabric once the canvas is ready (`canvasSize.width > 0`).

**Re-order portal (2026-11-19)** — spec + review findings in [Docs/CUSTOMER_PORTAL_REORDER_2026_11.md](Docs/CUSTOMER_PORTAL_REORDER_2026_11.md). The rules that matter:
- **Approved artwork wins.** Staff "Create revised proof" now posts the side's Fabric objects (`design`) with the proof; `mergeApprovedProofs` ([storefront mirror](storefront/src/modules/customizer/lib/approved-proof-design.ts), [backend](backend/src/lib/approved-proof-design.ts)) swaps each proofed side into the line's design, rescaled to its canvas. Every re-order read (`getOrderLineCustomizerMetadata`, order-again, reorder-request) goes through it. Proofs saved before this (or flat image uploads) carry no design and fall back to the customer's original.
- **Designs move between garments.** `?design=`, `?reorder=` and `?carry=1` (Studio "Try this design on another garment", design stashed in sessionStorage `scp:carry-design`) work on ANY `/products/<handle>`; stage 2 detects `productId !== product.id`, drops sides the garment's print profile doesn't allow, keeps sizes it also has, leaves colour to the customer, and shows a notice. Saving a moved or org-shared design creates a NEW design (never overwrites the original).
- **Artwork library.** `customer_artwork` module; the Studio's "Your artwork" tray loads it for signed-in shoppers (`lib_<id>` tray entries) and saves new uploads to it. Tray tiles drag onto the garment (`ARTWORK_DRAG_TYPE`), desktop files drop there too. `?artwork=<id>` places a library logo on load.
- **Order again (one click)**: `POST /store/customers/me/orders/:id/order-again` ([route](backend/src/api/store/customers/me/orders/[id]/order-again/route.ts), logic in [reorder-lines.ts](backend/src/lib/reorder-lines.ts) + [services/reorder/](backend/src/services/reorder/)) copies studio lines into the cart at TODAY's prices (quote-locked prices are NOT kept), new group ids, rebuilt setup-fee lines, `metadata.reorder_of`. On a proofed side the old print file is replaced by the proof's `artwork_url` (or dropped) and the print size is the larger of original/approved. Lines it can't copy come back as `needs_staff` → "Ask us to re-order" (`.../reorder-request`, a `new` quote with `source: "reorder"`, deduped for 24 h).
- **Sharing**: `design.organisation_id` / `customer_artwork.organisation_id`; members see shared rows read-only (`can_edit: false`, `shared_from`); owner/purchaser roles can share. Helpers in [customer-org-sharing.ts](backend/src/lib/customer-org-sharing.ts).
- **PO number**: checkout Review step → `cart.metadata.po_number` (cleaned by [clean-cart-po-number.ts](backend/src/api/middlewares/clean-cart-po-number.ts)) → order metadata; shown on invoice, receipt PDF, order-placed email, job window, customer order pages.
- **"Save to my designs"** shows in the Studio again (it was silently hidden from May 2026 when the Studio went embedded-only). Saved designs host their uploads first, so they hold URLs, not multi-MB data URLs. A saved design's picture is the front mockup (garment with the design, `mockupForSide`), like staff-added range designs; the flat picture on grey is only the fallback.

**Portal extras batches 2-3 (built 21 Nov 2026)** — full table in [Docs/CUSTOMER_PORTAL_EXTRAS_2026_11.md](Docs/CUSTOMER_PORTAL_EXTRAS_2026_11.md). Rules that matter:
- **Only confirmed emails match by email.** New sign-ups carry `metadata.email_verification_required = true` until they follow the signed link ([email-verification.ts](backend/src/lib/email-verification.ts)); accounts without the flag are confirmed. `findCustomerIdByEmail` / `ownsQuote` ignore unconfirmed accounts, so any new "attach by email" path must go through them. `POST /store/customers/me` strips `metadata` ([customer-metadata-guard.ts](backend/src/api/middlewares/customer-metadata-guard.ts)); customer-writable metadata needs its own route.
- **Two-step login is Medusa's core MFA** and needs the Fly secret `AUTH_MFA_ENCRYPTION_KEY`.
- **Customer portal messages are order comments** written as `email:portal:<customer_id>`; what a customer may read is decided only by `visibleMessages` in [job-messages.ts](backend/src/lib/job-messages.ts). Problems / size swaps live on `order.metadata.customer_requests` and never change the order.
- **Rush and split delivery are requests** (`cart.metadata.rush_request`, `split_delivery`): no price is charged; staff confirm.
- **`REORDER_REMINDERS_ENABLED` is ON in production** (checked 21 Nov 2026), so any change to the reminder builder or template changes a live customer email on the next cron run. The smarter reminder (#10) is built but reverted (`da81fc37`) until Sean approves the email.
- **`"use server"` files may only export async functions.** `export const x = (…) => post(…)` passes `tsc` and fails the Vercel build ("export was not found"). Before pushing storefront work, scan changed `"use server"` files for `^export ` lines that are not `export async function` / `export type`.
- **Throwaway-DB tests:** Medusa 2.22's `loadEnv` fills BLANK env vars from `backend/.env`, so blanking keys no longer isolates a run; preload a script that makes `.env` read as empty.

### 4. Live DPI warning + vectorization service

Computes effective DPI = `image source pixels / (rendered canvas px / canvas-px-per-inch)` for every Fabric image; opens a modal if the worst image is below 150 DPI; offers two paths (re-upload or pay for vectorization).

| Component | Path |
| --- | --- |
| Effective-DPI calculator | [storefront/src/modules/customizer/lib/dpi.ts](storefront/src/modules/customizer/lib/dpi.ts) |
| Educational modal | [storefront/src/modules/customizer/components/low-resolution-modal.tsx](storefront/src/modules/customizer/components/low-resolution-modal.tsx) |
| Modal trigger + cart-add | inside [storefront/src/modules/customizer/templates/index.tsx](storefront/src/modules/customizer/templates/index.tsx) |
| Admin widget for the flag | [backend/src/admin/widgets/order-vectorization-flag.tsx](backend/src/admin/widgets/order-vectorization-flag.tsx) |

**DPI bands**: `>= 250 = ok`, `150-249 = warning` (inline amber text), `< 150 = critical` (modal + amber text).

**Vectorization service**: a hidden Medusa product whose variant ID is set in `NEXT_PUBLIC_VECTORIZATION_VARIANT_ID`. When the customer accepts vectorization, the customizer adds that variant to cart with quantity 1 alongside the garment line(s).

## Customer-facing features beyond Phase 1-4

These layer on top of the Phase 1-4 portal. Most have their own module + migration; some are presentation-only and read from existing data.

### Artwork approval (HMAC-signed customer review)
After Phase 1's `awaiting_approval` stage email goes out, the customer follows an HMAC-signed link to `/[countryCode]/artwork-approval/[orderId]` to see mockups and approve or request changes. Approval auto-advances `production_stage`.

| Component | Path |
| --- | --- |
| Sign + verify helper | [backend/src/services/artwork-approval/sign.ts](backend/src/services/artwork-approval/sign.ts) |
| Store route | [backend/src/api/store/artwork-approval/route.ts](backend/src/api/store/artwork-approval/route.ts) |
| Subscriber that emails the link | [backend/src/subscribers/order-artwork-stage-changed.ts](backend/src/subscribers/order-artwork-stage-changed.ts) |
| Email template | [backend/src/modules/email-notifications/templates/artwork-approval.tsx](backend/src/modules/email-notifications/templates/artwork-approval.tsx) |
| Storefront page | [storefront/src/app/[countryCode]/(main)/artwork-approval/[orderId]/page.tsx](storefront/src/app/[countryCode]/(main)/artwork-approval/[orderId]/page.tsx) |
| Storefront components | [storefront/src/modules/artwork-approval/](storefront/src/modules/artwork-approval/) |

**Secret reuse**: links are signed with `NPS_LINK_SECRET` (same env var as NPS — same threat model: short-lived signed URLs). Signature is truncated to 24 hex chars but timing-safe.

### NPS feedback loop (post-delivery)
Email customers a 1-5 rating prompt N days after `delivered`. Score + comment land on `order.metadata.nps_*`; the admin order page surfaces them.

| Component | Path |
| --- | --- |
| Daily job (`0 22 * * *`) | [backend/src/jobs/send-nps-requests.ts](backend/src/jobs/send-nps-requests.ts) |
| Candidate builder + sender + signer | [backend/src/services/nps-requests/](backend/src/services/nps-requests/) |
| Email template | [backend/src/modules/email-notifications/templates/nps-request.tsx](backend/src/modules/email-notifications/templates/nps-request.tsx) |
| Store record route | [backend/src/api/store/nps/route.ts](backend/src/api/store/nps/route.ts) |
| Storefront thanks page | [storefront/src/app/[countryCode]/(main)/nps/page.tsx](storefront/src/app/[countryCode]/(main)/nps/page.tsx) |
| Admin widget | [backend/src/admin/widgets/order-nps.tsx](backend/src/admin/widgets/order-nps.tsx) |

**Env gate**: `NPS_REQUESTS_ENABLED=true`. **Tuning**: `NPS_REQUEST_DAYS_AFTER_DELIVERED` (default 14), `NPS_MIN_GAP_DAYS_PER_CUSTOMER` (default 90), `NPS_MAX_SENDS_PER_RUN` (default 25). **Idempotency**: stamped on `order.metadata.nps_request_sent_at` and `customer.metadata.last_nps_request_sent_at`.

### Passwords (forgot + change) — added 28 Nov 2026
Until 28 Nov 2026 nobody could reset a forgotten password (customers or staff: nothing listened for Medusa's `auth.password_reset` event) and the Profile page's password form was the starter stub.

| Component | Path |
| --- | --- |
| Reset link + email wording (pure, tested) | [backend/src/lib/password-reset.ts](backend/src/lib/password-reset.ts) |
| Sends the link (customers → shop page, staff → `/app/reset-password`) | [backend/src/subscribers/auth-password-reset.ts](backend/src/subscribers/auth-password-reset.ts) |
| Change password while signed in (checks the current one) | [backend/src/api/store/customers/me/password/route.ts](backend/src/api/store/customers/me/password/route.ts) |
| Shop actions `requestPasswordReset` / `resetPassword` / `changePassword` | [storefront/src/lib/data/customer.ts](storefront/src/lib/data/customer.ts) |
| "Forgot your password?" page (ask for a link / choose the new password) | [storefront/src/app/[countryCode]/(main)/reset-password/page.tsx](storefront/src/app/[countryCode]/(main)/reset-password/page.tsx) · [component](storefront/src/modules/account/components/reset-password/index.tsx) |

Medusa's own routes do the work: `POST /auth/customer/emailpass/reset-password` makes a token (one use, 15 minutes, stored server-side) and `POST /auth/customer/emailpass/update` accepts ONLY that token, never a sign-in token. The request route answers 201 whether or not the email has an account. The email reuses the `CUSTOMER_MESSAGE` template, like the confirm-your-email one. New passwords need 8 characters (sign-up itself has no minimum). Changing a password does not sign other devices out.

### Wishlist
Customers bookmark products from PDP and revisit them at `/account/wishlist`. Supports optional variant selection + notes.

**Hidden since 26 Nov 2026:** nothing on the site can add to it. The PDP's `wishlist-button` was deleted as dead code on 7 Jul 2026 (the Studio PDP had stopped using it on 9 Jun), and no item was ever saved. The account menu no longer links the page; the page, routes and `addToWishlist` still exist. Bring back a save button before re-adding the menu link.

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/wishlist/](backend/src/modules/wishlist/) |
| Migration | [backend/src/modules/wishlist/migrations/Migration20260616000000.ts](backend/src/modules/wishlist/migrations/Migration20260616000000.ts) |
| Module Link customer↔wishlist | [backend/src/links/customer-wishlist.ts](backend/src/links/customer-wishlist.ts) |
| Store CRUD routes | [backend/src/api/store/customers/me/wishlist/route.ts](backend/src/api/store/customers/me/wishlist/route.ts) + `[id]/route.ts` |
| Storefront data layer | [storefront/src/lib/data/wishlist.ts](storefront/src/lib/data/wishlist.ts) |
| Account page | [storefront/src/app/[countryCode]/(main)/account/@dashboard/wishlist/page.tsx](storefront/src/app/[countryCode]/(main)/account/@dashboard/wishlist/page.tsx) |
| Grid component | [storefront/src/modules/account/components/wishlist-grid/index.tsx](storefront/src/modules/account/components/wishlist-grid/index.tsx) |

`customer_id` + `product_id` denormalised on the row (indexed for fast list/check), plus a Module Link for admin graph queries. POST returns `duplicate: true` if the item is already wishlisted.

### Bundles (curated multi-product gift sets)
Admin curates bundles (e.g. "Coach Starter Pack"); storefront displays them at `/bundles/[handle]` with a wizard.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/bundles/](backend/src/modules/bundles/) |
| Migration | [backend/src/modules/bundles/migrations/Migration20260515000000.ts](backend/src/modules/bundles/migrations/Migration20260515000000.ts) |
| Admin REST | [backend/src/api/admin/bundles/](backend/src/api/admin/bundles/) |
| Store REST | [backend/src/api/store/bundles/](backend/src/api/store/bundles/) |
| Admin CRUD page | [backend/src/admin/routes/bundles/page.tsx](backend/src/admin/routes/bundles/page.tsx) |
| Storefront UI | [storefront/src/modules/bundles/](storefront/src/modules/bundles/) |
| Storefront page | [storefront/src/app/[countryCode]/(main)/bundles/[handle]/page.tsx](storefront/src/app/[countryCode]/(main)/bundles/[handle]/page.tsx) |

**Key choice**: bundle items reference products by `handle`, not `product_id` — survives re-imports without manual relink. Unique constraint on bundle `handle`.

### Lookbook (social-proof gallery)
Tag-filterable masonry grid of past client jobs at `/lookbook` (plus the prototype WebGL `/lookbook-sphere` + `/lookbook-cube` galleries). Staff curate via admin.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/lookbook/](backend/src/modules/lookbook/) |
| Migration (table) | [backend/src/modules/lookbook/migrations/Migration20260623000000.ts](backend/src/modules/lookbook/migrations/Migration20260623000000.ts) |
| Migration (`product_handles` column) | [backend/src/modules/lookbook/migrations/Migration20270710000000.ts](backend/src/modules/lookbook/migrations/Migration20270710000000.ts) |
| Admin REST | [backend/src/api/admin/lookbook/](backend/src/api/admin/lookbook/) |
| Store REST (resolves linked handles → live PDPs) | [backend/src/api/store/lookbook/route.ts](backend/src/api/store/lookbook/route.ts) |
| Admin CRUD page (create **+ edit**) | [backend/src/admin/routes/studio-and-lookbook/tabs/lookbook.tsx](backend/src/admin/routes/studio-and-lookbook/tabs/lookbook.tsx) (Lookbook tab of `/app/studio-and-lookbook`) |
| Product picker (handle-based, reorderable) | [backend/src/admin/components/lookbook/product-picker.tsx](backend/src/admin/components/lookbook/product-picker.tsx) |
| Combined dashboard (studio + lookbook) | [backend/src/admin/routes/studio-and-lookbook/page.tsx](backend/src/admin/routes/studio-and-lookbook/page.tsx) |
| Storefront page + gallery lightbox | [storefront/src/app/[countryCode]/(main)/lookbook/page.tsx](storefront/src/app/[countryCode]/(main)/lookbook/page.tsx) + [lookbook-gallery.tsx](storefront/src/modules/lookbook/components/lookbook-gallery.tsx) |

Sort by `weight` ascending; `is_published = false` hides from storefront. Each tile can be fully **edited** in admin (details, photo swap, weight) and **linked to the actual garment(s)** it features. Products are referenced **by handle** (`product_handles` jsonb `{ handles: string[] }`, ordered — same convention as bundles + home-sections, survives re-imports). The store route batch-resolves those handles to live published product summaries (`products: [{ handle, title, thumbnail }]`); the storefront "Start a job like this" CTA (gallery lightbox + sphere + cube detail) deep-links to the **first** linked product's PDP (the studio/customizer), falling back to `/contact` when none is linked. Handles that no longer resolve (deleted/draft/un-imported) are silently dropped — never a dead link. The legacy `product_ids` column is deprecated/unused.

### Home page sections (curated product rails)
Staff curate any number of named product rails shown on the storefront home page from `/app/home-sections`. Each section has a title, optional subtitle (rendered as the eyebrow), a hand-picked **ordered** product list, a publish toggle, and a `weight` (lower = higher on the page). The home page renders every published section in weight order; "Popular products" is just section #1, curated by hand. Replaces the old hardcoded "popular hoodies" inference in `getHomeFeaturedRangeProducts` — which is now the **fallback** when no sections are curated (so the page is never empty mid-rollout).

| Component | Path |
| --- | --- |
| Module + model (`product_handles` jsonb, ordered) + migration | [backend/src/modules/home-section/](backend/src/modules/home-section/) |
| Admin REST (list/create + [id] update/delete) | [backend/src/api/admin/home-sections/route.ts](backend/src/api/admin/home-sections/route.ts) + [\[id\]/route.ts](backend/src/api/admin/home-sections/[id]/route.ts) |
| Admin handle-resolution (chips + unresolved flag) | [backend/src/api/admin/home-sections/resolve/route.ts](backend/src/api/admin/home-sections/resolve/route.ts) |
| Store REST (published, weight-ordered) | [backend/src/api/store/home-sections/route.ts](backend/src/api/store/home-sections/route.ts) |
| Admin CRUD page `/app/home-sections` | [backend/src/admin/routes/home-sections/page.tsx](backend/src/admin/routes/home-sections/page.tsx) |
| Product picker (search + reorder + unresolved badge) | [backend/src/admin/components/home-section/product-picker.tsx](backend/src/admin/components/home-section/product-picker.tsx) |
| Storefront data layer | [storefront/src/lib/data/home-sections.ts](storefront/src/lib/data/home-sections.ts) |
| By-handle product hydrator | `getProductsByHandle` in [storefront/src/lib/data/products.ts](storefront/src/lib/data/products.ts) |
| Home page render + fallback | [storefront/src/app/\[countryCode\]/(main)/page.tsx](storefront/src/app/[countryCode]/(main)/page.tsx) |

**Key choice**: products are referenced by **handle**, not id (same as bundles) — curation survives supplier re-imports. Handles that no longer resolve are silently skipped on the storefront and flagged with an **"Unresolved"** badge in the admin picker so staff can fix stale curation. No env gate (additive, fallback-safe); no module link to products (soft handle pointer). `sdk.store.product.list` accepts `handle: string[]`, so one call hydrates every section's products with region pricing.

### Team stores (club / school / company pre-order stores) — built 23 Nov 2026, OFF
A private store link (`/team-store/<handle>`, noindex, optional password) with an organisation's own garments at fixed prices. Each buyer pays for their own order; the store's orders print as one run when it closes. Spec + Sean's eight decisions: `Docs/TEAM_STORES_SPEC.md` (kept untracked: the repo is public). Everything 404s / no-ops / sends nothing until `TEAM_STORES_ENABLED=true` (backend); the admin pages work regardless.

| Component | Path |
| --- | --- |
| Module (`team_store` + `team_store_item`) + migration | [backend/src/modules/team-store/](backend/src/modules/team-store/) |
| Pure rules (cart mix, bulk cart, variants, open/close timing, run summary) + tests | [backend/src/lib/team-store.ts](backend/src/lib/team-store.ts) · [team-store.spec.ts](backend/src/lib/__tests__/team-store.spec.ts) |
| Close / run / housekeeping, emails | [backend/src/services/team-store/run.ts](backend/src/services/team-store/run.ts) |
| Hourly job (opens at `opens_at`, closes at `closes_at`, completes delivered runs) | [backend/src/jobs/close-team-stores.ts](backend/src/jobs/close-team-stores.ts) |
| Admin REST | [backend/src/api/admin/team-stores/](backend/src/api/admin/team-stores/) |
| Cart route (fixed price, `team_store_locked_price`) | [backend/src/api/store/carts/[id]/team-store-items/route.ts](backend/src/api/store/carts/[id]/team-store-items/route.ts) |
| Cart-mix guard + bulk-delivery address | [backend/src/api/middlewares/team-store-cart-guard.ts](backend/src/api/middlewares/team-store-cart-guard.ts) |
| Admin pages `/app/team-stores` (under Customers) | [backend/src/admin/routes/team-stores/](backend/src/admin/routes/team-stores/) |
| Storefront store + approval pages | [storefront/src/app/[countryCode]/(main)/team-store/](storefront/src/app/[countryCode]/(main)/team-store/) · [storefront/src/modules/team-store/](storefront/src/modules/team-store/) · [storefront/src/lib/data/team-stores.ts](storefront/src/lib/data/team-stores.ts) |

Rules that matter:
- **Studio reuse**: an item's "Design in Studio" opens the staff Studio in quote mode with `quote_id=<tsitem_…>` and a `team-store-design:` signature; `/store/quotes/:id/design-items` hands `tsitem_` ids to [design-items.ts](backend/src/services/team-store/design-items.ts). No customiser changes.
- **Price lock**: lines carry `team_store_locked_price: true`, exempt in `isLineEligible` (recompute) and `isExempt` (checkout invariant). `team_store_*` keys are server-trust keys (stripped from core line-item routes).
- **One store per cart**: judged from the lines, not `cart.metadata`. Every add route refuses a team-store cart (middleware + `addScpLinesToCart`); the team-store route refuses a cart with anything else.
- **Bulk delivery**: every line `team_store_delivery: "bulk"` → $0 shipping (scp provider + `cart-shipping-options`), and the shipping address is replaced with the store's `organisation_destination` (buyer's name + phone kept).
- **The run is a job**: at close a quote with `source: "team_store"`, status `accepted`, one line per item × size. It is never converted (guard in `convertQuoteToOrder`, skipped by the accepted-quote sweep); its next action is "Run production on the team store". Buyer orders (`order.metadata.team_store_id`) are hidden from the Jobs list.
- **Production**: "Start the run" stamps artwork `approved` on every order with the organiser's store approval as the override reason (no proof emails; the due-date subscriber fires). Blanks and production then move with the bulk stage route.

### Group orders (team / club bulk buys)
A customer creates a "group order" off a base product + design, shares a public token, and parents/players submit individual sizes. The owner closes the order; the converter builds one cart with line items per participant.

| Component | Path |
| --- | --- |
| Module + models | [backend/src/modules/group-order/](backend/src/modules/group-order/) |
| Migration | [backend/src/modules/group-order/migrations/Migration20260621000000.ts](backend/src/modules/group-order/migrations/Migration20260621000000.ts) |
| Store create + roster + status | [backend/src/api/store/group-orders/](backend/src/api/store/group-orders/) + [me/group-orders/[id]/status/route.ts](backend/src/api/store/customers/me/group-orders/[id]/status/route.ts) |
| Convert-to-cart (idempotent) | [backend/src/api/store/customers/me/group-orders/[id]/convert-to-cart/route.ts](backend/src/api/store/customers/me/group-orders/[id]/convert-to-cart/route.ts) |
| Public join page | [storefront/src/app/[countryCode]/(main)/group-order/[token]/page.tsx](storefront/src/app/[countryCode]/(main)/group-order/[token]/page.tsx) |
| Account list | [storefront/src/app/[countryCode]/(main)/account/@dashboard/group-orders/page.tsx](storefront/src/app/[countryCode]/(main)/account/@dashboard/group-orders/page.tsx) |
| Create-from-design | [storefront/src/app/[countryCode]/(main)/account/@dashboard/designs/[id]/group-order/page.tsx](storefront/src/app/[countryCode]/(main)/account/@dashboard/designs/[id]/group-order/page.tsx) |
| Storefront components | [storefront/src/modules/group-order/](storefront/src/modules/group-order/) |

**Size matching**: participants type free-text size labels (e.g. "Mens Large"); the converter matches case-insensitively against variant titles/options. Mismatches are skipped and reported back to the owner — coaches don't need to know SKUs. **Idempotency**: re-calling convert-to-cart returns the existing cart (`converted_order_ids.cart_id`). The share page offers only the base colour's sizes (`sizesForBaseColour` in [group-order-lines.ts](backend/src/lib/group-order-lines.ts)); the cart is created on the owner's login (`customer_id`, or Medusa files it under a new guest record) and the storefront makes it the active cart. Each cart line's picture is its colour's front photo (`colour_thumbnail`, as on range orders).

**Privacy**: the share page (`GET /store/group-orders/:token`) returns names, sizes and notes only to the signed-in organiser (optional customer auth in middlewares.ts). Everyone else with the link gets `participant_count` and an empty `participants` list.

### Organisations (schools, clubs, businesses)
Top-level grouping of customers. Members have a role (owner / purchaser / viewer). Tax-exempt + default pricing tier are properties of the org.

| Component | Path |
| --- | --- |
| Module + models | [backend/src/modules/organisation/](backend/src/modules/organisation/) |
| Migration | [backend/src/modules/organisation/migrations/Migration20260624000000.ts](backend/src/modules/organisation/migrations/Migration20260624000000.ts) |
| Admin REST | [backend/src/api/admin/organisations/](backend/src/api/admin/organisations/) |
| Admin CRUD page | [backend/src/admin/routes/organisations/page.tsx](backend/src/admin/routes/organisations/page.tsx) |
| Account page | [storefront/src/app/[countryCode]/(main)/account/@dashboard/organisations/page.tsx](storefront/src/app/[countryCode]/(main)/account/@dashboard/organisations/page.tsx) |

**Handle**: auto-slugified (lowercased, non-alphanumeric → dashes, deduped). One customer can belong to multiple orgs.

**Feature freeze (from 28 Nov 2026):** no new portal features until the first organisation's first order has been delivered. Bug fixes only, each with a check (see Tests). "Ready" means `pnpm test:portal` and the portal browser journey pass after the last deploy, not another open-ended review round.

**Prices page hidden (28 Nov 2026):** `/account/prices` (the downloadable price list from the portal extras) is no longer linked from the account menu or the Documents page; for tier customers it repeated one flat price across every quantity column. The page and `/api/account/prices` still exist. Garments show the signed-in customer's own price.

**Prices on the range order form (28 Nov 2026):** each row of Our range shows what one garment costs the signed-in member before any quantity is typed ("$20.43 each · 10+ $19.43 · 50+ $17.93"). `GET …/organisations/:id/range/price-breaks` → `rangeItemPriceBreaks` in [services/org-range/index.ts](backend/src/services/org-range/index.ts) prices one garment (smallest size of the saved colour) alone at 1, 10, 20, 50 and 100 with `priceLinesInCart`, the same code the running price and the cart use, so the two can't disagree (checked in `t2-range.mjs`). Cached 5 minutes per organisation + customer in the backend's memory; designs are priced one at a time because their payloads can be megabytes.

**Optional tabs:** Uniform allowance and Brand kit are hidden on the customer's organisation page until staff switch them on for that organisation (admin → Organisations; stored in `organisation.metadata.portal_extras`). Drafts & approvals stays visible: checkout's "Save as a draft" / "Send for approval" and member spend limits lead to it.

**Order links (built 2 Dec 2026 on the uniform allowance, tab renamed "Order links"):** the organisation pays; each person gets their own no-login link (`/allowance/<token>`), so we know who ordered what, and "Add everything to cart" makes one order on the account. People can be added by email alone (`organisation_roster_member.email`; they type their name on first opening, never overwriting a name the organisation set). The owner pastes addresses (`…/allowances/:aid/people { emails }`), and we email each link and reminders (`…/allowances/:aid/send { kind: "links" | "reminders" }`, wording in [order-link-email.ts](backend/src/lib/order-link-email.ts), one send per 600 ms for Resend's limit, stamps `emailed_at` / `reminded_at`). Items with `ask_name` take a name per garment (`print_name`), which rides on `allowance_people` to the job window. Same-named designs on different colours show as one choice with a colour picker. Checks: `t20-order-links.mjs`. Members paying for their own order is the **team store**, not this.

**Members added before they have a login** are guest records, and sign-up makes a separate account (Medusa never merges). Confirming the email moves the guest record's memberships onto the account (`claimGuestMemberships`, called from `/store/customers/verify-email`), and staff adding a guest record when a confirmed login exists get the login instead (`preferAccountCustomerId`): [organisation-guest-claim.ts](backend/src/services/organisation-guest-claim.ts).

### Quotes (sales pipeline)
Lead capture from BYO + contact form + admin-created leads. Statuses: `new` → `quoted` → `accepted` / `lost` / `expired`. Line items live as JSON until acceptance, then become a real Medusa **order** — accepting IS ordering. The customer's HMAC-signed accept link, staff setting the status to Accepted, and the admin "Convert to order" button all run the same `convertQuoteToOrder` ([services/quote/convert.ts](backend/src/services/quote/convert.ts)): unpaid order at the quoted prices, tax invoice emailed, and (customer path) a Stripe Payment Link for the total so they can pay by card on the spot. Until 2026-10-16 acceptance only built a cart, so an unpaid cart meant the quote never became an order. Staff build a quote's lines two ways: pick **real catalog products** (variant search with live region price) or **design artwork per line in the real Studio** (the storefront customiser opened in a popup — see "Studio quote mode" below). On acceptance each line lands on the order at the **quoted** `unit_price` (negotiation honoured) carrying its `customizerDesign`, so the order line is a full customizer line (mockup PDF / downloads / print-details all work).

| Component | Path |
| --- | --- |
| Module + models (`quote` + `quote-event`) | [backend/src/modules/quote/](backend/src/modules/quote/) |
| Migration | [backend/src/modules/quote/migrations/Migration20260618000000.ts](backend/src/modules/quote/migrations/Migration20260618000000.ts) |
| Admin REST | [backend/src/api/admin/quotes/](backend/src/api/admin/quotes/) |
| Store submission | [backend/src/api/store/quotes/route.ts](backend/src/api/store/quotes/route.ts) |
| Accept-link generator | [backend/src/api/admin/quotes/[id]/accept-link/route.ts](backend/src/api/admin/quotes/[id]/accept-link/route.ts) |
| Accept signing helper | [backend/src/services/quote-accept/sign.ts](backend/src/services/quote-accept/sign.ts) |
| **Studio design-link generator** | [backend/src/api/admin/quotes/[id]/design-link/route.ts](backend/src/api/admin/quotes/[id]/design-link/route.ts) |
| **Studio design relay (store)** | [backend/src/api/store/quotes/[id]/design-items/route.ts](backend/src/api/store/quotes/[id]/design-items/route.ts) |
| **Studio design signing helper** | [backend/src/services/quote-design/sign.ts](backend/src/services/quote-design/sign.ts) |
| **Storefront bridge** | [storefront/src/app/api/quote-bridge/items/route.ts](storefront/src/app/api/quote-bridge/items/route.ts) |
| **Customiser quote-mode branch** | [storefront/src/modules/customizer/templates/index.tsx](storefront/src/modules/customizer/templates/index.tsx) — search `isQuoteMode` |
| **Product+variant picker** | [backend/src/admin/components/quotes/product-line-picker.tsx](backend/src/admin/components/quotes/product-line-picker.tsx) |
| **Poll-merge helper (pure, tested)** | [backend/src/admin/lib/quote-line-merge.ts](backend/src/admin/lib/quote-line-merge.ts) |
| Quotes are listed in Jobs (`/app/jobs`); `/app/quotes` only redirects (`?id=` → the job). New job drawer | [backend/src/admin/components/quote/new-quote-drawer.tsx](backend/src/admin/components/quote/new-quote-drawer.tsx) |
| **Quote tools inside the job window** (email customer, status, assignee, estimate, message, mood board, breakdown, line editor, Studio popup/polling) | [backend/src/admin/components/quote/quote-detail.tsx](backend/src/admin/components/quote/quote-detail.tsx) (`QuoteTools`) |
| Accept → cart (honours quoted price + carries design) | [backend/src/api/store/quotes/[id]/accept/route.ts](backend/src/api/store/quotes/[id]/accept/route.ts) |
| Customer acceptance page | [storefront/src/app/[countryCode]/(main)/quote-accept/[id]/page.tsx](storefront/src/app/[countryCode]/(main)/quote-accept/[id]/page.tsx) |
| Storefront accept form | [storefront/src/modules/quote-accept/](storefront/src/modules/quote-accept/) |

**Studio quote mode** (mirrors POS): admin "Design in Studio" → `design-link` mints a signed `…/customizer?quote_id=&qsig=&group=&handle=` URL → popup → the customiser's `isQuoteMode` add-to-cart branch POSTs one request (a `group_id` + array of per-size lines) to the storefront `quote-bridge`, which forwards to `/store/quotes/:id/design-items`. That route verifies the `qsig`, **replaces every line with the incoming `group_id`** then appends the new set (so re-editing a design cleanly replaces it, never duplicates), and persists to the `quote.line_items` JSON (no migration — the per-line shape just grew: `id, product_id, variant_id, product_handle, thumbnail, customizerDesign, print_size_id, group_id`). The admin page polls every 2s while the popup is open and merges via `mergeServerRows` (server owns design/linkage fields; local owns in-progress qty/price/title/description edits); "Save line items" is disabled while the popup is open to avoid a lost-update race.

**Pricing gotchas**: the customiser's `discountedUnitPriceCents` is **major units (dollars)** despite the suffix — quote mode ×100s it to cents before posting (see comment in the `isQuoteMode` branch). Accept-route lines are stamped `metadata.quote_locked_price = true` so a later cart-wide SCP recompute (triggered when the customer edits their cart) can't re-tier the negotiated price — [recompute-scp-cart-pricing.ts](backend/src/lib/recompute-scp-cart-pricing.ts) `isLineEligible` skips locked lines. A line with a NULL `unit_price` falls back to catalog price on acceptance (not $0).

**Event log**: every status change / assignment / message / design attach lands as a `quote_event` row — append-only audit (design saves reuse `line_items_updated`). **Public ID**: ULID last-10 chars upper-cased for shareable refs. **Mood-board uploads**: base64 in POST, soft-fails if upload fails so the quote still creates. **Emails**: triggers `CONTACT_NOTIFICATION_EMAIL` on submission; `SUPPORT_REPLY_TO_EMAIL` is the reply-to. **Secrets**: signs accept-links AND Studio design-links with `NPS_LINK_SECRET` (distinct message prefixes — `quote:` vs `quote-design:` — so the two tokens aren't interchangeable).

### Open carts (enquiry ↔ cart link, staff cart view)
Medusa's admin has no cart view, so a customer who designs in the Studio and then enquires ("my designs are in the cart") was invisible without a DB query. One read helper, `findOpenCarts(container, { q })` in [backend/src/lib/open-carts.ts](backend/src/lib/open-carts.ts), takes an email, name, `cart_…`, `cali_…` (cart **line** id — customers/AI agents quote these back as "saved design" ids) or `cus_…`, and returns unfinished carts with each line's mockup / print-file / customer-upload URLs (raw SQL pulling only those jsonb fragments, never the multi-MB Fabric payload). It powers: the **contact-form notification** (open carts for the sender's email appended, subject prefixed `[Has cart $X]`), the **`/app/open-carts`** admin page, the **customer-detail widget** ([customer-open-carts.tsx](backend/src/admin/widgets/customer-open-carts.tsx)), and **cmd-K** (ids or emails). `createQuoteFromCart` copies a cart into a `new` quote (`source: "cart"`, designs intact, cart prices) — idempotent via `cart.metadata.requested_quote_id`; used by the admin "Convert to quote" button (`POST /admin/open-carts/:id/quote`) and the storefront cart's **"Email me a proof / quote instead"** button ([request-quote](storefront/src/modules/cart/components/request-quote/index.tsx) → [`POST /store/cart-quote-requests`](backend/src/api/store/cart-quote-requests/route.ts), which emails staff only on first creation).

### Lead-form spam protection (relay-only + honeypot + BotID flag)
The backend lead routes that email staff — `POST /contact`, `POST /store/quotes`, `/store/quotes/poa-request`, `/store/cart-quote-requests` — 403 anything not relayed by the storefront: the Vercel relays send `x-scp-relay: <REVALIDATE_SECRET>` (already shared by both apps; checked by [backend/src/lib/lead-relay.ts](backend/src/lib/lead-relay.ts), open when unset for local dev). The relays ([storefront/src/lib/util/lead-relay.ts](storefront/src/lib/util/lead-relay.ts)) also forward the visitor's real IP / user agent (the backend used to log Vercel's `node` + AWS IP for every submission) and Vercel **BotID**'s verdict as `x-scp-bot: 1`, which **flags** (`[⚠ Possible bot]` subject prefix) rather than blocks — AI shopping agents acting for real customers still reach staff. Contact / BYO / hats forms carry a hidden honeypot ([honeypot-field](storefront/src/modules/common/components/honeypot-field/index.tsx)); filled = relay returns fake success and forwards nothing. **Any new path that calls `leadRelayHeaders()` with the bot check must be listed in [storefront/src/instrumentation-client.ts](storefront/src/instrumentation-client.ts)**, else every visitor reads as a bot. If `REVALIDATE_SECRET` is ever rotated, rotate it on Fly AND Vercel together or every form 403s. Contact-form attachment uploads (`/store/contact/attachments`) are NOT gated (browser posts direct for size; they don't email staff).

### Customer tiers, tax-exempt (B2B pricing & invoicing)
Tier system overrides the quantity-ladder with a flat rate via Medusa price-list rules. Tax-exempt status is snapshotted onto the order at `order.placed` so historical invoices stay correct even if customer state changes later.

| Component | Path |
| --- | --- |
| Tier constants (backend) | [backend/src/lib/customer-tiers.ts](backend/src/lib/customer-tiers.ts) |
| Tier constants (storefront mirror) | [storefront/src/lib/customer-tiers.ts](storefront/src/lib/customer-tiers.ts) |
| Bootstrap script | [backend/src/scripts/seed-customer-tiers.ts](backend/src/scripts/seed-customer-tiers.ts) |
| Tax-exempt snapshot | [backend/src/subscribers/stamp-order-tax-exempt.ts](backend/src/subscribers/stamp-order-tax-exempt.ts) |
| Customer-tier widget | [backend/src/admin/widgets/customer-tier.tsx](backend/src/admin/widgets/customer-tier.tsx) |
| Customer tax-exempt widget | [backend/src/admin/widgets/customer-tax-exempt.tsx](backend/src/admin/widgets/customer-tax-exempt.tsx) |
| Customer tags & notes widget | [backend/src/admin/widgets/customer-tags-notes.tsx](backend/src/admin/widgets/customer-tags-notes.tsx) |
| Tier regen job (`0 6 * * *`) | [backend/src/jobs/regenerate-tier-prices.ts](backend/src/jobs/regenerate-tier-prices.ts) |

**Tier ladder**: 8 ranks from platinum (1.30×) to member (1.65×), applied to ex-GST supplier cost to give a GST-inclusive flat price (rebased 2026-08 from 1.10–1.45 after the inc-GST cutover left Platinum at 0% margin — [customer-tiers.ts](backend/src/lib/customer-tiers.ts) is authoritative). Customers are assigned by adding them to the matching "Tier: X" customer group.

**No free shipping, for anyone**: SC Prints doesn't offer free delivery. The tag-based free-shipping perk (`FREE_SHIPPING_TAGS`, the "Free shipping on this order" checkout banner, `order.metadata.applied_perks`) was removed on 28 Nov 2026. Don't bring it back, and don't offer free delivery in quotes. Older orders may still carry an empty `applied_perks`; nothing reads it.

**Sync risk**: backend and storefront tier constants must agree. Consider a sync-check script following the production-stage pattern.

### Chatbot (pre-sale AI assistant)
Claude Haiku-powered storefront widget answering decoration/pricing questions. Session-persistent via `sessionStorage`.

| Component | Path |
| --- | --- |
| Widget | [storefront/src/modules/chatbot/components/chat-widget.tsx](storefront/src/modules/chatbot/components/chat-widget.tsx) |
| API proxy | [storefront/src/app/api/chat/route.ts](storefront/src/app/api/chat/route.ts) |
| System prompt | [storefront/src/lib/chatbot/system-prompt.ts](storefront/src/lib/chatbot/system-prompt.ts) |

**Env**: `ANTHROPIC_API_KEY` (route returns 503 if unset). **Model**: `claude-haiku-4-5` with prompt caching (`cache_control: ephemeral`); max 600 output tokens.

**Gotcha**: pricing is hard-coded in the system prompt. Whenever the decoration estimators or pricing-panel change, also update the prompt — there is no shared pricing module the prompt reads from.

### Production ETA (live delivery window)
Computes a customer-facing lead-time range (e.g. "4-7 business days") from current queue depth per stage. Surfaces on PDP.

| Component | Path |
| --- | --- |
| Pure ETA math | [backend/src/services/production-eta/compute-eta.ts](backend/src/services/production-eta/compute-eta.ts) |
| Container wrapper | [backend/src/services/production-eta/get-eta.ts](backend/src/services/production-eta/get-eta.ts) |
| Store route | [backend/src/api/store/production-eta/route.ts](backend/src/api/store/production-eta/route.ts) |
| Storefront fetcher | [storefront/src/lib/data/production-eta.ts](storefront/src/lib/data/production-eta.ts) |

**Config**: all hard-coded in `compute-eta.ts` (baseline days per stage, daily throughput, congestion multiplier `1.4`, min range `2` days, min ETA `4` days). No env overrides yet — promote to env before multi-shop deployments.

### Best Sellers (live top-N)
Live top-selling products query for nav + home rails. Computed on each request from non-cancelled order lines in a rolling window (default 30 days).

| Component | Path |
| --- | --- |
| Store route | [backend/src/api/store/products/top-selling/route.ts](backend/src/api/store/products/top-selling/route.ts) |

**Defensive**: returns 204 on any error so the rail doesn't break the page. Capped at 5000 line items per query — promote to a materialised view if volume exceeds that.

### Shop categories + Industries + Services + Brands menus
Hierarchical mega-menu nav: audience × garment-type (Mens / Womens / Kids / Accessories × T-shirts / Hoodies / Polos / ...). Categories are inferred from product metadata during import; staff override via admin. Industries + Services menus are static-data-driven; Brands menu reads from the Brand module.

| Component | Path |
| --- | --- |
| Category tree + inference helpers | [backend/src/lib/shop-categories.ts](backend/src/lib/shop-categories.ts) |
| One-shot bootstrap | [backend/src/scripts/setup-shop-categories.ts](backend/src/scripts/setup-shop-categories.ts) |
| Storefront category module | [storefront/src/modules/categories/](storefront/src/modules/categories/) |
| Category landing | [storefront/src/app/[countryCode]/(main)/categories/[...category]/page.tsx](storefront/src/app/[countryCode]/(main)/categories/[...category]/page.tsx) |
| Industries module + pages | [storefront/src/modules/industries/](storefront/src/modules/industries/) + [pages](storefront/src/app/[countryCode]/(main)/industries/) |
| Services data + pages | [storefront/src/modules/services/](storefront/src/modules/services/) + [pages](storefront/src/app/[countryCode]/(main)/services/) |
| Brand menu cards | [storefront/src/modules/brands/components/](storefront/src/modules/brands/components/) |

**Importer wiring**: `ensureCategoryTree()` + `assignCategoriesToProducts()` are called by the AS Colour, FashionBiz, and AP importers — new product imports land in the right categories automatically.

### Decoration estimators (price + rush)
Per-method (screen / DTF / embroidery / UV-DTF) live price + rush calculators. Used on PDP and in the customizer's pricing panel.

| Component | Path |
| --- | --- |
| Storefront estimators | [storefront/src/modules/decoration/](storefront/src/modules/decoration/) |
| Embroidery canvas + stitch estimator | [storefront/src/modules/embroidery/](storefront/src/modules/embroidery/) |
| Backend embroidery pricing | [backend/src/lib/embroidery-pricing.ts](backend/src/lib/embroidery-pricing.ts) |
| Backend DTF pricing | [backend/src/lib/scp-dtf-print-pricing.ts](backend/src/lib/scp-dtf-print-pricing.ts) |
| Cart-decoration serialiser | [storefront/src/lib/util/cart-decorations.ts](storefront/src/lib/util/cart-decorations.ts) |
| DTF gang-sheet builder | [storefront/src/app/[countryCode]/(main)/dtf-builder/page.tsx](storefront/src/app/[countryCode]/(main)/dtf-builder/page.tsx) |
| BYO (bring-your-own garments) | [storefront/src/app/[countryCode]/(main)/byo/page.tsx](storefront/src/app/[countryCode]/(main)/byo/page.tsx) |

**Sync risk**: pricing constants live in TS files on both sides. If you bump a price band, also update the chatbot system prompt and the customizer pricing-panel — three places, no shared source of truth yet.

### Guides (static content pages)
Reference docs (CMYK ↔ DTF colour chart, etc.) live as TS data + page templates.

| Component | Path |
| --- | --- |
| Guides module | [storefront/src/modules/guides/](storefront/src/modules/guides/) |
| Guide pages | [storefront/src/app/[countryCode]/(main)/guides/](storefront/src/app/[countryCode]/(main)/guides/) |

## Explore — the space-themed catalog map (`/explore`)

A map of the catalog drawn as a solar system in **plain DOM** (no physics, no canvas library): the catalog root is the **sun**, brands are **planets** (logo discs with a teal glow, sized by product count) on the inner orbit, top-level audience categories are **moons** on the next orbit, product types are **beacons**, tags are background **stars** (off by default), and products are **dust** that only appears around the selected planet/moon. Positions are pure maths (`layoutOrbits`: ring radius + evenly spaced angle, satellites on concentric rings around the selected hub), the camera is one CSS transform on the scene, and every change is a CSS transition. The home hero's starfield is painted behind it. Reviewed + rebuilt 2026-10-11 ([Docs/EXPLORE_PAGE_REVIEW_2026_10.md](Docs/EXPLORE_PAGE_REVIEW_2026_10.md)); the react-force-graph version was replaced by the DOM orbit map on 2026-10-13 because the simulation made it feel clunky (drift after every click, 180 KB chunk, blurry canvas logos, pixel hit-testing).

| Component | Path |
| --- | --- |
| Backend route (summary via 4 SQL GROUP BYs + 5-min in-process cache; brand/category/type/tag expansions; no prices) | [backend/src/api/store/graph/route.ts](backend/src/api/store/graph/route.ts) |
| Server fetcher (`"use cache: remote"`, tags `graph`/`products`/`categories`) | [storefront/src/lib/data/graph.ts](storefront/src/lib/data/graph.ts) |
| Page (static — deliberately reads NO `searchParams`) | [storefront/src/app/\[countryCode\]/(main)/explore/page.tsx](storefront/src/app/[countryCode]/(main)/explore/page.tsx) |
| Template (HUD, visibility rules, `?focus=` read client-side) | [storefront/src/modules/graph/templates/explore-template.tsx](storefront/src/modules/graph/templates/explore-template.tsx) |
| Layout maths (pure, unit-tested) | [storefront/src/modules/graph/lib/orbit-layout.ts](storefront/src/modules/graph/lib/orbit-layout.ts) |
| DOM renderer (scene transform camera, drag/wheel/pinch, bodies as buttons/links) | [storefront/src/modules/graph/components/orbit-map.tsx](storefront/src/modules/graph/components/orbit-map.tsx) |
| Starfield backdrop (shared with the home space hero) | [storefront/src/modules/graph/components/starfield-backdrop.tsx](storefront/src/modules/graph/components/starfield-backdrop.tsx) + [storefront/src/modules/home/components/space-hero/starfield.ts](storefront/src/modules/home/components/space-hero/starfield.ts) |
| Palette, ring radii, HUD surface classes | [storefront/src/modules/graph/lib/style.ts](storefront/src/modules/graph/lib/style.ts) |
| Client expansion hook | [storefront/src/modules/graph/hooks/use-graph-expansion.ts](storefront/src/modules/graph/hooks/use-graph-expansion.ts) |

**Rules that keep it fast (don't undo):**
- The page must stay static: no `searchParams`/`cookies` reads in `page.tsx`. One such read turned the whole body into a per-request dynamic hole whose content never reached the CDN document (React #419 on every load, 30 s fallbacks).
- Nothing auto-expands on load. Products are fetched only when a hub is clicked (`expandNode`), and only the selected hub's products are rendered.
- Ring order is **alphabetical**, never by product count: counts change when an expansion merges in, and re-ordering a ring would move every planet under the user (the camera centred on a planet that then slid away). Layout coordinates are rounded to 2 dp so server and client serialise identical inline styles (hydration).
- Brand logos come from the storefront presentation map by brand handle (`getBrandPresentation`), never from the backend.
- No graph library: `react-force-graph-2d`/`d3-force` were removed on 2026-10-13. Don't reintroduce a simulation; if a layout needs changing, change `layoutOrbits`. The repo-root `node_modules/` that used to hold those libs is gone and ignored.
- The route emits no prices (the old min-over-all-price-rows leaked B2B tier prices into the tooltip). Add a `MIN(amount) WHERE price_list_id IS NULL` query if a price is ever wanted.

## Point of sale (POS) — walk-in transactions

Admin page at `/app/pos` for in-store walk-in sales. Three-panel layout: product search left, cart middle, customer + payment right. Cash payments mark the order paid immediately; "Card (QR link)" generates a Stripe Payment Link rendered as a QR code for the customer to scan on their phone (reuses the existing payment-link feature). Customizer integration is a popup — clicking "Add custom design" opens the storefront customizer at `/[country]/customizer?pos_session=<id>`, the customizer's "Add to cart" path detects POS mode and POSTs each rendered line to the storefront's `/api/pos-bridge/items` relay, which forwards to the backend's `/store/pos-sessions/:id/items` route. The POS page polls the session every 2s and surfaces new customizer lines in the cart UI.

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/pos-session/](backend/src/modules/pos-session/) |
| Migration | [backend/src/modules/pos-session/migrations/Migration20270520000000.ts](backend/src/modules/pos-session/migrations/Migration20270520000000.ts) |
| Checkout service (draft → order + payment) | [backend/src/services/pos-checkout/checkout.ts](backend/src/services/pos-checkout/checkout.ts) |
| Admin REST — sessions CRUD | [backend/src/api/admin/pos/sessions/route.ts](backend/src/api/admin/pos/sessions/route.ts) + [\[id\]/route.ts](backend/src/api/admin/pos/sessions/[id]/route.ts) |
| Admin REST — checkout | [backend/src/api/admin/pos/checkout/route.ts](backend/src/api/admin/pos/checkout/route.ts) |
| Admin REST — fast-forward to delivered | [backend/src/api/admin/pos/orders/\[id\]/fast-forward/route.ts](backend/src/api/admin/pos/orders/[id]/fast-forward/route.ts) |
| Admin REST — email receipt | [backend/src/api/admin/pos/orders/\[id\]/email-receipt/route.ts](backend/src/api/admin/pos/orders/[id]/email-receipt/route.ts) |
| Admin REST — last-order lookup | [backend/src/api/admin/pos/customers/\[id\]/last-order/route.ts](backend/src/api/admin/pos/customers/[id]/last-order/route.ts) |
| Store REST — customizer relay target | [backend/src/api/store/pos-sessions/\[id\]/items/route.ts](backend/src/api/store/pos-sessions/[id]/items/route.ts) |
| Hourly cleanup cron | [backend/src/jobs/expire-pos-sessions.ts](backend/src/jobs/expire-pos-sessions.ts) |
| Admin POS page | [backend/src/admin/routes/pos/page.tsx](backend/src/admin/routes/pos/page.tsx) |
| Admin POS components | [backend/src/admin/routes/pos/components/](backend/src/admin/routes/pos/components/) |
| Storefront customizer POS-mode hook | [storefront/src/modules/customizer/templates/index.tsx](storefront/src/modules/customizer/templates/index.tsx) — search `isPOSMode` |
| Storefront bridge route | [storefront/src/app/api/pos-bridge/items/route.ts](storefront/src/app/api/pos-bridge/items/route.ts) |

**Order shape**: a POS sale lands as a real Medusa order with `metadata.pos_session_id`, `metadata.pos_user_id`, `metadata.payment_method`. Each line item carries `metadata.pos_line_kind = "standard" | "customizer" | "discount"`. Customizer lines preserve the full `customizerDesign` (`CustomizerMetadata`) shape so all the existing admin widgets (mockup PDF, customizer downloads, print details) work without a POS-specific branch.

**Payment attribution**: cash payments stamp `payment.metadata.real_gateway = "pos_cash"`; card payments inherit `real_gateway = "stripe_payment_link"` via the existing handle-webhook flow. The payment-mix report buckets revenue accordingly.

**Tax address**: every POS draft order ships with `shipping_address = billing_address` defaulted to the studio's own address (read from the existing `ASCOLOUR_WORKSHOP_*` env vars — same physical SC Prints address used for AS Colour / Aussie Pacific dropships). Without an address Medusa's tax engine silently lands at 0; with the studio address the local GST rules compute correctly for the in-store sale.

**Manual discounts and promo codes**: staff can apply a whole-of-sale manual discount (cents) and/or any number of Medusa promo codes per sale. The manual discount lands as a synthetic `pos_line_kind = "discount"` line with a negative `unit_price`; promo codes flow through `createOrderWorkflow`'s `promo_codes` field so saved promotion rules apply normally. Unit-price overrides per line are also supported — click the price in the cart to edit.

**Walk-in customer (no email)**: the checkout panel has a "+ Walk-in (no email)" toggle that skips customer selection. The backend defaults the order email to `POS_WALKIN_EMAIL` (default `walkin@scprints.com.au`) so Medusa's draft-order validator is satisfied; the standard order-placed email and tax invoice go to that inbox but staff can also send a real receipt to the customer post-sale via the "Email receipt" field in the receipt modal. Every other template to that address is dropped in the Resend provider (`blockedForWalkIn`), and the job window treats the job as having no customer email (log a call or note only).

**Fast-forward to delivered**: receipt modal has a "Customer walked out with goods → mark delivered" button that calls `POST /admin/pos/orders/:id/fast-forward`. Stamps all three production tracks (artwork=approved, blanks=blanks_arrived, production=delivered) and emits the stage-changed events so existing subscribers (emails, automation, audit) fire as if staff had clicked through each stage. Use only for stock-item pickups — custom jobs should still progress organically.

**Repeat last order**: after a customer is selected in checkout, "Repeat last order" pulls the line items from their most recent non-cancelled order (`GET /admin/pos/customers/:id/last-order`) and appends them to the cart. Standard items repeat as-is; customizer items are skipped (they'd need the customizer popup to re-attach Fabric metadata) and the count is reported in the toast.

**Park sale**: multi-customer use is supported via session swapping. Clicking "Park sale" persists the current cart to the session (still `status = "active"`), opens a fresh session, and clears the page state. The previous session shows up in the "Parked (N)" dropdown at the top of the page; resuming swaps the active session and rehydrates its items. Each staff member only sees their own parked sales (`owned_by_me=1` filter).

**Auth on the bridge route**: the storefront `/api/pos-bridge/items` route accepts requests with no auth header — the POS session ID itself is the capability (26-char ULID, 4-hour TTL). Acceptable for an in-store tool: worst case someone guesses a session ID and adds bogus lines, which staff immediately rejects on screen. Promote to a signed bridge-token if POS ever runs on a public guest network.

**Cron**: `expire-pos-sessions` runs hourly at `30 * * * *`. Walks sessions where `status = "active"` and `expires_at` is in the past, flips them to `"expired"`. Pure DB work, no env gate (housekeeping is always-on).

**Config**: `POS_SESSION_TTL_HOURS` (default 4) controls how long an unfinished session stays "active" before it auto-expires. `POS_WALKIN_EMAIL` (default `walkin@scprints.com.au`) is the email stamped on cash sales with no customer. The customizer popup needs `STOREFRONT_URL` and `STOREFRONT_DEFAULT_COUNTRY_CODE` set on the backend (already required by other flows; surfaced through `/admin/scp-config`). The studio tax address reuses the `ASCOLOUR_WORKSHOP_*` env vars.

## Production-floor stack

Operator surfaces beyond the customer-facing production-stage tracker. All live in admin; some surface customer-visible signals via emails or automation rules.

### Print queue (daily job batching)
Groups today's queued orders by decoration method + colour signature to minimise setup changes (screen swaps, thread/ink changes). Operators see the suggested run order on the queue page.

| Component | Path |
| --- | --- |
| Pure batching logic | [backend/src/services/print-queue/build.ts](backend/src/services/print-queue/build.ts) |
| Container wrapper | [backend/src/services/print-queue/get-queue.ts](backend/src/services/print-queue/get-queue.ts) |
| Admin route | [backend/src/api/admin/print-queue/route.ts](backend/src/api/admin/print-queue/route.ts) |
| Admin page | [backend/src/admin/routes/production/tabs/print-queue.tsx](backend/src/admin/routes/production/tabs/print-queue.tsx) (Print queue tab of `/app/production`) |

Stale orders float to top, tiebreak by `created_at`. Colour signature is normalised (lowercased, sorted, deduped) so the same ink mix on different orders clusters together.

### Print recipes (reusable production specs)
Operators capture step-by-step instructions (ink mix, screen settings, placement guides) linked to product / variant / customer. Shows on the order detail for any order containing the linked SKU.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/print-recipe/](backend/src/modules/print-recipe/) |
| Migration | [backend/src/modules/print-recipe/migrations/Migration20260620000000.ts](backend/src/modules/print-recipe/migrations/Migration20260620000000.ts) |
| Admin REST | [backend/src/api/admin/print-recipes/](backend/src/api/admin/print-recipes/) |
| Admin CRUD page | [backend/src/admin/routes/production/tabs/print-recipes.tsx](backend/src/admin/routes/production/tabs/print-recipes.tsx) (Print recipes tab of `/app/production`) |
| Order-detail widget | [backend/src/admin/widgets/order-print-recipes.tsx](backend/src/admin/widgets/order-print-recipes.tsx) |
| Per-line print notes | [backend/src/admin/widgets/order-line-print-notes.tsx](backend/src/admin/widgets/order-line-print-notes.tsx) |

`recipe_json` is unvalidated JSONB — flexible for per-method variation, no enforced contract.

### Production calendar
Week / month view of orders by upcoming stage transitions. Reads stage-change dates from `order.metadata.production_stage_history`.

| Component | Path |
| --- | --- |
| Admin route | [backend/src/api/admin/production-calendar/route.ts](backend/src/api/admin/production-calendar/route.ts) |
| Admin calendar page | [backend/src/admin/routes/production/tabs/production-calendar.tsx](backend/src/admin/routes/production/tabs/production-calendar.tsx) (Calendar tab of `/app/production`) |
| Production dashboard (tabs hub) | [backend/src/admin/routes/production/page.tsx](backend/src/admin/routes/production/page.tsx) |

### Production rejects (QC defect log)
Log misprints / defects per order with reason + cost; aggregates show defect rates per supplier brand for trend analysis.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/production-reject/](backend/src/modules/production-reject/) |
| Migration | [backend/src/modules/production-reject/migrations/Migration20260619000000.ts](backend/src/modules/production-reject/migrations/Migration20260619000000.ts) |
| Admin REST | [backend/src/api/admin/production-rejects/](backend/src/api/admin/production-rejects/) |
| Admin report page | [backend/src/admin/routes/production/tabs/production-rejects.tsx](backend/src/admin/routes/production/tabs/production-rejects.tsx) (Rejects tab of `/app/production`) |
| Order-detail widget | [backend/src/admin/widgets/order-rejects.tsx](backend/src/admin/widgets/order-rejects.tsx) |

### Mockup PDF generator
Customer-facing approval PDF (one page per garment side, sizes table, watermarked mockups, branded header). Built with `pdfkit` + `sharp`; smart background removal.

| Component | Path |
| --- | --- |
| Service | [backend/src/services/mockup-pdf/](backend/src/services/mockup-pdf/) |
| Admin API | [backend/src/api/admin/orders/[id]/mockup-pdf/route.ts](backend/src/api/admin/orders/[id]/mockup-pdf/route.ts) |
| Order-detail download button | [backend/src/admin/widgets/order-customizer-downloads.tsx](backend/src/admin/widgets/order-customizer-downloads.tsx) |
| Brand assets (logo + fonts) | [backend/src/assets/](backend/src/assets/) |

**Background removal**: corner-sampled white detection (threshold ≥220 RGB); edge flood-fill for black. Preserves design black at ≤30 RGB only if background is white. **Image fetch timeout**: 12s per URL; nulls drop silently.

### Order timeline + presence + watchers + stale + photos
Cluster of widgets on the order detail page giving operators a single pane of glass.

| Component | Path |
| --- | --- |
| Timeline aggregator | [backend/src/services/order-timeline/build.ts](backend/src/services/order-timeline/build.ts) |
| Stale-order scanner (`0 8 * * *`) | [backend/src/jobs/scan-stale-orders.ts](backend/src/jobs/scan-stale-orders.ts) |
| Stale scan logic | [backend/src/services/stale-orders/scan.ts](backend/src/services/stale-orders/scan.ts) |
| Timeline widget | [backend/src/admin/widgets/order-timeline.tsx](backend/src/admin/widgets/order-timeline.tsx) |
| Stale badge | [backend/src/admin/widgets/order-stale-badge.tsx](backend/src/admin/widgets/order-stale-badge.tsx) |
| Presence heartbeat (every 20s) | [backend/src/admin/widgets/order-presence-heartbeat.tsx](backend/src/admin/widgets/order-presence-heartbeat.tsx) |
| Watchers (subscribe to changes) | [backend/src/admin/widgets/order-watchers.tsx](backend/src/admin/widgets/order-watchers.tsx) |
| Comments audit | [backend/src/admin/widgets/order-comments-audit.tsx](backend/src/admin/widgets/order-comments-audit.tsx) |
| Arrival watcher (inbound scan) | [backend/src/admin/widgets/order-arrival-watcher.tsx](backend/src/admin/widgets/order-arrival-watcher.tsx) |
| Production photos uploader | [backend/src/admin/widgets/order-production-photos.tsx](backend/src/admin/widgets/order-production-photos.tsx) |
| Customizer downloads (per-line files) | [backend/src/admin/widgets/order-customizer-downloads.tsx](backend/src/admin/widgets/order-customizer-downloads.tsx) |
| Customizer print details (size + position in mm via [print-placement.ts](backend/src/lib/print-placement.ts)) | [backend/src/admin/widgets/order-customizer-print-details.tsx](backend/src/admin/widgets/order-customizer-print-details.tsx) |
| Stage audit subscriber | [backend/src/subscribers/order-stage-audit.ts](backend/src/subscribers/order-stage-audit.ts) |

**Stale ("stuck") flag**: env-gated. `STALE_ORDER_ALERTS_ENABLED=true` enables; optional Slack digest via `SLACK_PRODUCTION_WEBHOOK_URL`. Each track is judged against its own limit in business days (`STUCK_AFTER_BUSINESS_DAYS` in [scan.ts](backend/src/services/stale-orders/scan.ts)): artwork in review 2, awaiting approval 4, blanks ordered 5, in production 3, quality check 2. `received` uses `STALE_ORDER_THRESHOLD_DAYS` (default 3) from the last activity on any track, and only when no other track is at a limited stage. Stamps `is_stale` + `stale_track` / `stale_stage` / `stale_stage_since`; the owner email + task fire once per stuck stay (`stale_notified_key`), so staff clearing the badge doesn't re-trigger them.

**Presence heartbeat**: POSTs to `/admin/admin-workspace/presence` every 20s when tab is visible. Powers "X is viewing this order" avatars across tabs.

**Timeline cap**: comments + rejects queries capped at 500 each — large order histories may truncate.

## Customer lifecycle / CRM

Subscriber-driven and cron-driven nudges to keep customers engaged. **Every send-based cron is gated behind an `*_ENABLED=true` flag** so accidental boots don't spam customers.

### Abandoned cart reminders
Daily cron at `15 23 * * *` UTC scans carts in the 6-72h window and sends a single reminder if consent allows. Marks converted on order placement.

| Component | Path |
| --- | --- |
| Daily job (`15 23 * * *`) | [backend/src/jobs/send-abandoned-cart-reminders.ts](backend/src/jobs/send-abandoned-cart-reminders.ts) |
| Send + idempotency | [backend/src/services/abandoned-cart-reminders/](backend/src/services/abandoned-cart-reminders/) |
| Mark-converted subscriber | [backend/src/subscribers/abandoned-cart-mark-converted.ts](backend/src/subscribers/abandoned-cart-mark-converted.ts) |
| Backend ingest route | [backend/src/api/abandoned-cart/route.ts](backend/src/api/abandoned-cart/route.ts) |
| Email template | [backend/src/modules/email-notifications/templates/cart-reminder.tsx](backend/src/modules/email-notifications/templates/cart-reminder.tsx) |

**Env**: `ABANDONED_CART_REMINDERS_ENABLED=true` required. **Tuning**: `ABANDONED_CART_AGE_MIN_HOURS` (default 6), `ABANDONED_CART_AGE_MAX_HOURS` (default 72), `ABANDONED_CART_MAX_SENDS_PER_RUN` (default 50). **Storage**: `abandoned_cart_followups` table; stamped with `reminder_sent_at` and `converted_at`. **Consent**: skips customers with `marketing_consent_email = false`; guests still messaged.

### Reorder reminders, win-back, monthly digest
Email cadence keeping repeat / dormant customers warm and producing an internal monthly performance report.

| Feature | Job | Schedule | Email template | Env gate |
| --- | --- | --- | --- | --- |
| Reorder reminders | [send-reorder-reminders.ts](backend/src/jobs/send-reorder-reminders.ts) | `30 23 * * *` | [reorder-reminder.tsx](backend/src/modules/email-notifications/templates/reorder-reminder.tsx) | `REORDER_REMINDERS_ENABLED` |
| Win-back | [send-winback-emails.ts](backend/src/jobs/send-winback-emails.ts) | `0 0 * * 1` (weekly Monday) | [winback.tsx](backend/src/modules/email-notifications/templates/winback.tsx) | `WINBACK_EMAILS_ENABLED` |
| Monthly digest (internal) | [send-monthly-digest.ts](backend/src/jobs/send-monthly-digest.ts) | `0 22 * * *` daily, gated to the 2nd in-handler (a monthly `0 22 2 * *` cron overflows Node's setTimeout >24.85 days and loops) | [monthly-digest.tsx](backend/src/modules/email-notifications/templates/monthly-digest.tsx) | `MONTHLY_DIGEST_RECIPIENTS` (comma-separated emails) |

Services: [reorder-reminders/](backend/src/services/reorder-reminders/), [churn-queue/](backend/src/services/churn-queue/) (drives win-back; classifies dormancy as drifting / at_risk / lost based on median order gap), [monthly-digest/](backend/src/services/monthly-digest/).

**Idempotency**: `customer.metadata.last_reorder_reminder_sent_at` (reorder); win-back uses one per customer per 90 days. Monthly digest skips silently if `MONTHLY_DIGEST_RECIPIENTS` is unset.

### Automation rules engine
Fire-on-event rules: conditions on order/stage changes trigger actions (tag customer, post comment, send alert, advance stage).

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/automation-rule/](backend/src/modules/automation-rule/) |
| Migration | [backend/src/modules/automation-rule/migrations/Migration20260516200000.ts](backend/src/modules/automation-rule/migrations/Migration20260516200000.ts) |
| Evaluator + dispatcher | [backend/src/services/automation-rules/evaluate.ts](backend/src/services/automation-rules/evaluate.ts) |
| `order.placed` subscriber | [backend/src/subscribers/automation-on-order-placed.ts](backend/src/subscribers/automation-on-order-placed.ts) |
| `stage_changed` subscriber | [backend/src/subscribers/automation-on-stage-changed.ts](backend/src/subscribers/automation-on-stage-changed.ts) |
| Admin REST | [backend/src/api/admin/admin-workspace/automation-rules/](backend/src/api/admin/admin-workspace/automation-rules/) |
| Admin CRUD page | [backend/src/admin/routes/automation-rules/page.tsx](backend/src/admin/routes/automation-rules/page.tsx) |

**Triggers**: `order.placed`, `order.production_stage_changed`.
**Operators**: `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `contains`, `exists`.
**Fields**: `total`, `currency_code`, `line_count`, `quantity_total`, `lifetime_value`, `order_count`.
**Actions**: `tag_customer`, `post_order_comment`, `send_alert_email`, `set_production_stage`.

**Gotcha**: conditions + action payloads are stored as raw JSONB with loose validation. Action kinds are hard-coded in `evaluate.ts`; extending requires a code change. LTV is hydrated inline by `automation-on-order-placed.ts`.

### Customer analytics widgets (LTV, journey, anonymize)
Per-customer signals surfaced on the admin customer detail page.

| Component | Path |
| --- | --- |
| LTV compute | [backend/src/services/customer-ltv/](backend/src/services/customer-ltv/) |
| LTV widget | [backend/src/admin/widgets/customer-ltv.tsx](backend/src/admin/widgets/customer-ltv.tsx) |
| Journey aggregator | [backend/src/services/customer-journey/](backend/src/services/customer-journey/) |
| Journey widget | [backend/src/admin/widgets/customer-journey.tsx](backend/src/admin/widgets/customer-journey.tsx) |
| Anonymize (GDPR) | [backend/src/services/customer-anonymize/anonymize.ts](backend/src/services/customer-anonymize/anonymize.ts) |
| Recently viewed widget | [backend/src/admin/widgets/recently-viewed.tsx](backend/src/admin/widgets/recently-viewed.tsx) + trackers (`-customer`, `-order`, `-product`) |

**Env**: `LTV_VIP_THRESHOLD_AUD` (default 1500; triggers VIP-tag suggestion). **PostHog integration** (journey): needs `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`, `POSTHOG_HOST`. **Anonymize**: hashes email → `redacted-<sha256>@anon.invalid`, blanks PII, deletes newsletter + abandoned_cart rows. Deterministic so re-requests don't conflict.

### PostHog cohort sync (PostHog → Medusa tags)
Daily sync of PostHog cohort membership into Medusa customer tags so segments can drive automation rules.

| Component | Path |
| --- | --- |
| Daily job (`30 3 * * *`) | [backend/src/jobs/sync-posthog-cohorts.ts](backend/src/jobs/sync-posthog-cohorts.ts) |
| Sync logic | [backend/src/services/posthog-cohort-sync/](backend/src/services/posthog-cohort-sync/) |
| Stats helpers | [backend/src/services/posthog-stats/](backend/src/services/posthog-stats/) |

**Env**: `POSTHOG_COHORT_SYNC_ENABLED=true`, plus the PostHog auth trio. **Config format**: `POSTHOG_COHORT_SYNC_LIST="123:Engaged this week:teal,456:Cart but no checkout:amber"` (`cohort_id:tag_label:color`). **Safety**: hard cap of 5000 members per cohort; only deletes tags whose `created_by = "posthog-cohort-sync"` so admin-created tags are never auto-removed.

### Newsletter + consent
Subscriber syncs newsletter consent backwards when a previously-subscribed email registers as a customer.

| Component | Path |
| --- | --- |
| Subscriber | [backend/src/subscribers/newsletter-sync-on-customer-created.ts](backend/src/subscribers/newsletter-sync-on-customer-created.ts) |
| Signup route | [backend/src/api/newsletter/route.ts](backend/src/api/newsletter/route.ts) |
| Migration script | [backend/src/scripts/migrate-newsletter-to-consent.ts](backend/src/scripts/migrate-newsletter-to-consent.ts) |

**Env**: `NEWSLETTER_NOTIFICATION_EMAIL` (admin alerted on new subscribers). **Idempotency**: only sets `marketing_consent_email` if currently unset — never overwrites explicit `false`.

### AI copy (product description drafts)
Generates 3 draft descriptions for a product based on metadata + optional staff hint. OpenAI or Anthropic, configurable per env.

| Component | Path |
| --- | --- |
| Service | [backend/src/services/ai-copy/](backend/src/services/ai-copy/) |
| Admin route | [backend/src/api/admin/products/[id]/generate-description/route.ts](backend/src/api/admin/products/[id]/generate-description/route.ts) |
| Widget on product detail | [backend/src/admin/widgets/product-ai-description.tsx](backend/src/admin/widgets/product-ai-description.tsx) |

**Env**: `AI_PROVIDER` (`openai` | `anthropic`), `OPENAI_API_KEY` + `OPENAI_MODEL` (default `gpt-4o-mini`), `ANTHROPIC_API_KEY` + `ANTHROPIC_MODEL` (default `claude-haiku-4-5`), `AI_REQUEST_TIMEOUT_MS`. Returns 503 if provider unconfigured, 429 on rate limit.

### Cross-sell recommendations
Nightly job computes top-K co-purchased products per product; stored in product metadata for PDP rendering.

| Component | Path |
| --- | --- |
| Nightly job (`0 2 * * *`) | [backend/src/jobs/refresh-cross-sell-recommendations.ts](backend/src/jobs/refresh-cross-sell-recommendations.ts) |
| Compute + refresh logic | [backend/src/services/cross-sell-recommendations/](backend/src/services/cross-sell-recommendations/) |

**Env gate**: `CROSS_SELL_ENABLED=true` — the job no-ops (logs + returns) without it. **Tuning**: `CROSS_SELL_MAX_PER_PRODUCT`, `CROSS_SELL_MIN_CO_OCCURRENCE`. **Storage**: `product.metadata.cross_sell_product_ids`. **Scale ceiling**: pulls full order history each run — promote to a materialised view past ~10k orders.

### Search event logging
Storefront fire-and-forget POST captures search queries + result counts for trending / zero-result analysis.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/search-log/](backend/src/modules/search-log/) |
| Migration | [backend/src/modules/search-log/migrations/Migration20260509000000.ts](backend/src/modules/search-log/migrations/Migration20260509000000.ts) |
| Store route | [backend/src/api/store/search-events/route.ts](backend/src/api/store/search-events/route.ts) |

Always returns 204 so failures never break UX. Query length validated 1-500 chars; empty queries dropped.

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
| `QUOTE_EXPIRY_CRON_ENABLED` | Daily cron that transitions `status = quoted` quotes whose `expires_at` is past to `status = expired`, appending a `QuoteEvent` + audit row. Off by default so dry-running quote workflows in dev doesn't auto-expire stale test data. See [backend/src/jobs/expire-quotes.ts](backend/src/jobs/expire-quotes.ts). | `false` |
| `EMAIL_SUPPRESSION_TABLE_ENABLED` | Enables the suppression-table check inside `shouldSendMarketingEmail()` ([backend/src/lib/marketing-email.ts](backend/src/lib/marketing-email.ts)). Phase 8 ships the table and flips this to `true`. Until then the helper short-circuits the suppression check and relies only on `customer.metadata.marketing_consent_email`. | `false` |
| `OWNER_AUTOSTAMP_ENABLED` | Auto-assigns ownership on every new order — inheriting the customer's owner first, falling back to `pickNextOwner()` from the rotation table. Off by default so existing orders aren't disrupted before the rotation is populated. See [backend/src/subscribers/order-placed-stamp-owner.ts](backend/src/subscribers/order-placed-stamp-owner.ts). | `false` |
| `TASKS_OVERDUE_CRON_ENABLED` | Daily 09:00 UTC cron that walks active tasks with `due_at` in the past, stamps `last_overdue_notified_at`, writes audit rows on every anchored entity, and emits `task_overdue_notified` PostHog events. Email/Slack delivery is deferred to a follow-up. Off by default so dev/staging doesn't spam during testing. See [backend/src/jobs/notify-overdue-tasks.ts](backend/src/jobs/notify-overdue-tasks.ts). | `false` |
| `UNSUBSCRIBE_LINK_SECRET` | HMAC key used to sign the one-click unsubscribe URL embedded in marketing emails. Same shape as `NPS_LINK_SECRET`: must be set in prod (so links can't be forged), dev placeholder used otherwise so links verify locally. | `unsubscribe-dev-secret-do-not-use-in-prod` |
| `MARKETING_PREFERENCE_CENTER_URL` | Where one-click unsubscribe redirects after writing the suppression row. Storefront page that confirms the action / lets the customer toggle per-stream prefs. Falls back to `/` if unset. | unset (recommend `${STOREFRONT_URL}/email-preferences`) |
| `AUTOMATION_EXPANDED_TRIGGERS_ENABLED` | Gates the Phase 10 trigger expansion (`customer.created`, `order.delivered`) and the new actions (`create_task`, `assign_owner`). Off by default so existing rules using only `order.placed` + `order.production_stage_changed` keep working unchanged until staff opt in. | `false` |
| `IMAGE_AUDIT_ENABLED` | Gates the weekly product-image liveness cron ([backend/src/jobs/audit-product-images.ts](backend/src/jobs/audit-product-images.ts)), which HEAD-checks every thumbnail **and every gallery image** and stamps `metadata.image_audit = { status: "broken", broken_urls, … }` on dead URLs to power the "Broken image" data-quality flag in `/app/product-data`. Off by default because a full sweep hits external supplier CDNs — **ON in production since 2026-06-10**. The on-demand "Scan images" button in the admin works regardless of this gate. | `false` |
| `IMAGE_AUTO_REPAIR_ENABLED` | Gates the weekly supplier-image **self-heal** cron ([backend/src/jobs/repair-supplier-images.ts](backend/src/jobs/repair-supplier-images.ts)) — runs the AS Colour repair + website-scrape scripts and purges the storefront cache, so external CDN rot is fixed without a human in the loop. **ON in production since 2026-06-10.** | `false` |
| `QUOTE_CONVERSION_ENABLED` | Master switch for the quote-on-order-placed / quote-on-order-cancelled subscribers (Phase 11). ON by default — closing the quote loop is the desired behaviour in production. Set to `false` to disable the loop closure without removing the subscribers. | `true` |
| `STALE_ORDER_ESCALATION_DAYS` | How many days an order stays in `metadata.is_stale = true` before the manager-escalation path fires (Phase 11). Distinct from `STALE_ORDER_THRESHOLD_DAYS` (which controls when "stale" is flagged in the first place). | `3` |
| `STALE_ORDER_MANAGER_EMAIL` | Comma-separated inboxes that get the manager escalation when an order has been stale longer than `STALE_ORDER_ESCALATION_DAYS`. Unset = no escalation (the owner task + audit still fire). | unset |
| `PROOF_REMINDERS_ENABLED` | Gates the weekday proof-reminder cron ([send-proof-reminders.ts](backend/src/jobs/send-proof-reminders.ts)). | `false` |
| `PROOF_REMINDER_BUSINESS_DAYS` | Business days a proof waits before the customer gets its one reminder. | `2` |
| `PRODUCTION_LEAD_BUSINESS_DAYS` | Business days from artwork approval to the automatic production due date. | `7` |
| `PRODUCTION_LEAD_BUSINESS_DAYS_PRIORITY` / `_EXPRESS` | Same, for orders whose quote sold a rush tier in the Job pricer (`order.metadata.rush_tier`, stamped at convert with `is_rush`). Defaults follow the storefront's DTF promise. | `3` / `1` |
| `TEAM_STORES_ENABLED` | Team stores on/off. Off: store routes 404, the hourly close job no-ops, and no team-store email is sent. Admin pages work either way. | `false` |
| `PRICING_INVARIANT_MODE` | Checkout pricing invariant ([backend/src/lib/checkout-price-invariant.ts](backend/src/lib/checkout-price-invariant.ts)) — middleware on `POST /store/carts/:id/complete` re-derives every line's expected price via the canonical decoration pricing and flags mismatches, $0-decoration lines, POA embroidery, and below-cost lines. `off` = never runs; `alert` = log + PostHog only (shadow mode); `block` = 409 the checkout on block-severity findings (flip only after a clean shadow run). Exempt: `quote_locked_price`, `decorationDesign`, `metadata.price_override` lines. Fail-open on internal errors. | `alert` |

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
| `ADMIN_PUBLIC_URL` | Public admin URL used in digest emails. | falls back to `BACKEND_URL` |

#### Shipping (weight-based + AusPost + dropship)

| Variable | Purpose | Default |
| --- | --- | --- |
| `SHIPPING_PACKAGING_OVERHEAD_GRAMS` | Added to item weight for accurate rates. | `150` |
| `SHIPPIT_API_KEY` | Optional. Shippit API key (app.shippit.com → Settings → API keys, **Retrieve Quote** permission only, no IP whitelist). When set, "Standard Shipping (AU)" is priced from Shippit's cheapest standard carrier quote for the customer's address (`ceil(AusPost single-parcel price × parcel count)` — the website quotes **AusPost MyPost Business only** (`WEBSITE_COURIER`), Shippit's price is already inc-GST; postage only); unset, or on any failure, the weight ladder prices it. `SHIPPIT_BASE_URL` overrides the host (staging: `https://app.staging.shippit.com/api/3`). See "Customer-facing rate" below + [shippit-quote.ts](backend/src/lib/shippit-quote.ts). | unset — ladder |
| `SHIPPING_DEFAULT_ITEM_WEIGHT_GRAMS` | Per-unit fallback weight for line items with no real weight (no variant/product weight, no `metadata.weight_grams`). Makes the weight-based "Standard Shipping" rate scale with order size before products have weights set. Bump toward 350 for a hoodie-heavy mix. See "Customer-facing rate" above + [shipping-rate.ts](backend/src/lib/shipping-rate.ts). | `300` |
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
| `MEILISEARCH_HOST` | Base URL of the Meilisearch instance. Production: self-hosted on Fly at `https://sc-prints-meili-v157.fly.dev` (v1.57). Staging: `https://sc-prints-search-staging.fly.dev`. | unset — Search Module not registered, search bar broken |
| `MEILISEARCH_ADMIN_KEY` | Master key (or scoped admin key). Required for the Search Module to write the index. | unset |

**How indexing works (since Medusa 2.21.2, 2026-10):** Medusa's **Search Module** owns the index; `@rokmohar/medusa-plugin-meilisearch` 2.4.x is its Meilisearch provider (registered in `modules` in [backend/medusa-config.js](backend/medusa-config.js)). The index is declared in [backend/src/search/products.ts](backend/src/search/products.ts) and the document is built by `toProductSearchDocument` in [backend/src/lib/search-product-document.ts](backend/src/lib/search-product-document.ts) (unit-tested). `db:migrate` creates/migrates the index, boot seeds it when its declaration changed or it's empty, and events keep it fresh — product/variant/category/tag/type events from the plugin, plus price, inventory-item, inventory-level and reservation events routed in `products.ts` so `min_price_aud` and `in_stock` stay current. **No custom freshness job.**

- **Versioned index names.** Each build is a separate Meili index (`products_v1`, `products_v2`, …) and the module swaps the active one in Postgres (`search_index` / `search_index_version`). Anything querying Meili directly must ask which is live: `activeSearchIndexName()` ([search-index.ts](backend/src/lib/search-index.ts)) on the backend, `GET /store/search-index` → `{ products: "products_vN" }` for the storefront (`getProductIndexName()` in [search-client.ts](storefront/src/lib/search-client.ts), falls back to `products`). Never hard-code `products`.
- **Reindex** = `cd /app/.medusa/server && npx medusa exec src/scripts/reindex-meilisearch.js`: builds a fresh version, catches up, then swaps. A failed or interrupted build leaves the live version untouched, which is why the old orphan-sweep guard patch is gone. A changed index declaration rebuilds itself on deploy; code-only changes to the document (e.g. `toProductSearchDocument`) need this script.
- **`in_stock`** mirrors the store API's `inventory_quantity`: stocked minus reserved at the sales channels' stock locations, divided by `required_quantity`. `query.graph` has no `inventory_quantity`, so before 2026-10 every product indexed as in stock.
- **Relevance (2026-10-28):** searchable fields are weighted title → type name → category names → brand → tags → colours (from "Colour / Size" variant titles) → material → description → SKU. Synonyms live in [search-synonyms.ts](backend/src/lib/search-synonyms.ts) (tee/t-shirt/tshirt, hoodie/hood, hi vis/hi viz/hv, …). Ranking rules: `sort` first (an explicit price sort is strict), then words → typo → proximity → attribute → `popularity:desc` → exactness (staples beat literal-title matches, e.g. "hoodie" → Supply Hood). `popularity` = staple boost (`product.metadata.search_boost`: `true` or 1-9, set by staff in the product's metadata) × 100k + units sold in 90 days (`metadata.sales_90d`, written nightly by [refresh-search-popularity.ts](backend/src/jobs/refresh-search-popularity.ts); one-off fill: `npx medusa exec src/scripts/refresh-search-popularity.js`). `/results/[query]` filters, sorts and pages inside Meili (`searchProducts` in [listing-search.ts](storefront/src/lib/data/listing-search.ts)) with every word required first, relaxing only on zero hits; its brand/type dropdowns are Meili facets of the current results.
- **`batch_size: 25`** is deliberate: seeding runs in the web process, and 200-product pages of stock levels blocked the event loop for over a minute (lost the seed lock on staging).
- **Compatibility is exact per Medusa minor:** plugin 2.4.x supports Medusa 2.22.x only (2.3.x was 2.21.x) and needs Meilisearch server ≥ 1.20. Check the plugin's README table before any Medusa bump.

#### Listing via search (Meili as the listing engine)

Category / store / collection / brand product grids can sort + filter + paginate **in Meilisearch**, then hydrate the page's product IDs via Medusa for live region pricing — replacing the in-memory catalog scan in [`getProductsListWithSort`](storefront/src/lib/data/products.ts) that ran for every non-`created_at` sort and every brand/fabric/price/stock filter (the cause of the "sorting looks frozen" rage-click sessions). Gated by `LISTING_VIA_SEARCH` (default off), with graceful fallback to the legacy scan on any Meili miss/error.

**Why one indexed price sorts correctly for everyone:** the catalog is AUD-only and customer tiers are a *uniform* multiplier (platinum 1.30× … member 1.65×, applied identically to every product via `applyTierMultiplier`) — a positive constant preserves ordering, so the guest base `min_price_aud` orders identically for every tier. `min_price_aud` mirrors the tile headline-price rule in [listing-summary.ts](backend/src/lib/listing-summary.ts).

| Component | Path |
| --- | --- |
| Meili document (`min_price_aud`, `category_ids`, `brand_handle`, `type_id`, `tag_ids`, `fabric[]`, `in_stock`, `created_at_ts`) | [backend/src/lib/search-product-document.ts](backend/src/lib/search-product-document.ts) |
| Index declaration (fields, settings, events) | [backend/src/search/products.ts](backend/src/search/products.ts) |
| Server-side Meili listing query + flag | [storefront/src/lib/data/listing-search.ts](storefront/src/lib/data/listing-search.ts) |
| Delegation + ID hydration (order-preserving) | `getListingViaSearch` in [storefront/src/lib/data/products.ts](storefront/src/lib/data/products.ts) |

**Cutover runbook:** (1) deploy backend with the new config; (2) reindex so the new fields + sortable/filterable settings apply (`cd /app/.medusa/server && npx medusa exec src/scripts/reindex-meilisearch.js`); (3) verify in the Meili dashboard that products carry `min_price_aud` / `category_ids` / `in_stock`; (4) set `LISTING_VIA_SEARCH=true` on the storefront. `created_at`/`title` with no filters intentionally stay on the fast Medusa API path (they never scanned) — to fully unify, also route them through `getListingViaSearch`.

#### Redis (event bus + workflow engine + locking)

| Variable | Purpose | Default |
| --- | --- | --- |
| `REDIS_URL` | Redis connection URL. Production: `redis://default:<password>@sc-prints-redis.internal:6379` (self-hosted Redis 7 on Fly, private 6PN). Use `rediss://` only if you swap in a managed provider with TLS. | unset — Medusa falls back to in-process event bus + in-memory workflow engine + in-memory locking (only works on one machine, loses events on restart, prints warning on every boot) |

The system-health check (`/admin/reports/system-health`) auto-detects scheme: `tls.connect()` for `rediss://`, raw `net` TCP for `redis://`. Both branches verify with `AUTH` + `PING`.

**Why self-hosted instead of a managed Redis provider**: Medusa uses Redis as infrastructure (BullMQ queues + workflow engine + locks), not as a cache — even an idle backend burns ~50-100k commands/day on BullMQ worker polling alone. Add the hourly importers + cache-invalidation fan-out and a managed free tier (e.g. Upstash's 500k cmd/day) gets blown in under 24h. Self-hosted on Fly is a flat ~$3/mo with no command quota and sub-ms latency over the private 6PN network. The original Upstash database `super-fawn-131470.upstash.io` was retired on 2026-05-21 after burning its daily quota in the first 18h of production traffic.

**Three Redis-dependent modules in [backend/medusa-config.js](backend/medusa-config.js), all gated behind the same `REDIS_URL ? [...] : []` conditional**: `Modules.EVENT_BUS` → `@medusajs/event-bus-redis` (flat `options.redisUrl`), `Modules.WORKFLOW_ENGINE` → `@medusajs/workflow-engine-redis` (nested `options.redis.redisUrl` — the two packages have inconsistent option shapes, see the comment in the file), and `Modules.LOCKING` → the built-in locking module with `@medusajs/locking-redis` provider (added 2026-05-25; before that locks silently fell back to in-memory). Without all three, multi-machine deployments will see event-loss, workflow drift, and lock-coordination bugs.

**pnpm strict-mode gotcha when adding new Medusa module providers**: provider strings in `medusa-config.js` (e.g. `resolve: '@medusajs/locking-redis'`) are resolved at runtime by Medusa's loader using `require()`. pnpm's default strict mode hides transitive deps from the consumer's `node_modules`, so even if a provider package is present via another route (e.g. as a peer of `@medusajs/locking`), the loader will throw `Cannot find module '@medusajs/X'` at boot. **Always declare provider packages as direct deps in [backend/package.json](backend/package.json)** — `pnpm add @medusajs/<provider>@<version>` — even if `node_modules` already has them. Same trap applies to notification providers, file providers, payment providers, fulfillment providers, and any future module the storefront or admin layer reaches via dynamic resolve.

All other env vars (Medusa core, AS Colour, Stripe, etc.) are documented in [backend/src/lib/constants.ts](backend/src/lib/constants.ts).

### Storefront (`storefront/.env`)

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_MEDUSA_BACKEND_URL` | Required. Public origin of the Medusa backend, e.g. `https://api.scprints.com.au`. Server-side fetchers and client components read this. |
| `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` | Required. Medusa store API publishable key (`pk_…`); scopes responses to the storefront's sales channel. |
| `NEXT_PUBLIC_DEFAULT_REGION` | Optional. Country code (e.g. `au`) used as fallback when the URL has no country prefix and the `x-vercel-ip-country` header is missing. Defaults to `us`. |
| `NEXT_PUBLIC_SEARCH_ENDPOINT` | Required. Origin of the Meilisearch instance. Production: `https://sc-prints-meili-v157.fly.dev` (Meilisearch 1.57 since 2026-11-21; local `.env.production.local` still has the retired `sc-prints-search` host + an old key). A changed value only reaches the site on a new storefront build: an env-only redeploy is skipped by the ignore step. Used by both the server `search()` action and the client search overlay (plain fetch, no search library) — must be the SAME Meili the backend writes to, otherwise the storefront returns IDs that no longer exist in Medusa. |
| `NEXT_PUBLIC_SEARCH_API_KEY` | Required. Meilisearch **search-scoped** API key (the "Default Search API Key" Meili generates — `actions: ["search"]`, all indexes). Safe to expose client-side. Distinct from the admin/master key used by the backend. |
| `REVALIDATE_SECRET` | Required for backend → storefront cache invalidation. Must match `REVALIDATE_SECRET` set on the Medusa backend so signed POSTs to `/api/revalidate-products` are accepted. If empty/missing, the route returns 503 and every backend cache-tag purge silently fails. |
| `NEXT_PUBLIC_VECTORIZATION_VARIANT_ID` | Variant ID of the vectorization service product. Without it, the modal still works but the service line isn't auto-added — your team adds it via Order Edit. |
| `NEXT_PUBLIC_VECTORIZATION_DISPLAY_PRICE` | Optional. Free-form string (e.g. `$15`) shown in the modal CTA copy. |
| `ANTHROPIC_API_KEY` | Required for the storefront chatbot (`/api/chat`). Returns 503 when unset. |
| `LISTING_VIA_SEARCH` | Optional. `true` routes category/store/collection/brand product **listings** (price sort + brand/fabric/price/stock/type/tag filters) through Meilisearch instead of the in-memory catalog scan. Default off. **Only flip to `true` after a reindex** has run against the target Meili (so the `min_price_aud` / `category_ids` / `in_stock` fields + sortable/filterable settings exist) — a premature flip 400s and silently falls back to the legacy scan. `NEXT_PUBLIC_LISTING_VIA_SEARCH` is an accepted alias. See "Listing via search" below. |
| `PRINT_PROFILES_ENABLED` | Optional. `true` makes the customizer read each product's explicit **print profile** (printable areas + techniques + sizes) instead of inferring them from the title/tags. Default off. **Only flip to `true` after** seeding profiles + running `backfill-print-profiles.ts` so every product is assigned — otherwise unassigned products fall back to the legacy heuristics. `NEXT_PUBLIC_PRINT_PROFILES_ENABLED` is an accepted alias. See "Print profiles" above. |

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
10. **Activate the CRM phase env gates** as you're ready (all default OFF except `QUOTE_CONVERSION_ENABLED`): `QUOTE_EXPIRY_CRON_ENABLED`, `EMAIL_SUPPRESSION_TABLE_ENABLED`, `OWNER_AUTOSTAMP_ENABLED`, `TASKS_OVERDUE_CRON_ENABLED`, `AUTOMATION_EXPANDED_TRIGGERS_ENABLED`. Set `UNSUBSCRIBE_LINK_SECRET` in prod before sending any marketing email containing the new footer.
11. Restart both apps.

## Stripe payment links — auto-link to orders

Staff create a Stripe-hosted Payment Link for an order (deposit / balance / full / one-off "manual") from the order-deposit widget. When the customer pays, a dedicated webhook receives `checkout.session.completed`, creates a fresh `payment_collection` against the order, runs `markPaymentCollectionAsPaidWorkflow`, and stamps a summary entry on `order.metadata.stripe_payment_links[]`. No manual reconciliation against the Stripe dashboard.

| Component | Path |
| --- | --- |
| Module + service + migration | [backend/src/modules/stripe-payment-link/](backend/src/modules/stripe-payment-link/) |
| Stripe SDK wrapper + create-link + webhook handler | [backend/src/services/stripe-payment-link/](backend/src/services/stripe-payment-link/) |
| Admin API — create / list links | [backend/src/api/admin/orders/\[id\]/payment-link/route.ts](backend/src/api/admin/orders/[id]/payment-link/route.ts) |
| Admin API — deactivate link | [backend/src/api/admin/orders/\[id\]/payment-link/\[link_id\]/route.ts](backend/src/api/admin/orders/[id]/payment-link/[link_id]/route.ts) |
| Webhook endpoint | [backend/src/api/hooks/stripe-payment-link/route.ts](backend/src/api/hooks/stripe-payment-link/route.ts) |
| Raw-body middleware registration | [backend/src/api/middlewares.ts](backend/src/api/middlewares.ts) |
| Admin widget (extends deposit widget) | [backend/src/admin/widgets/order-deposit.tsx](backend/src/admin/widgets/order-deposit.tsx) |
| Payment-mix report tweak (attribute via metadata.real_gateway) | [backend/src/api/admin/reports/payment-mix/route.ts](backend/src/api/admin/reports/payment-mix/route.ts) |

**Why a second webhook endpoint?** Medusa's built-in Stripe provider owns `/hooks/payment/stripe_stripe` and tries to match every PaymentIntent against an existing cart-checkout payment_session. Payment Links don't have one, so we route them through a separate endpoint with its own signing secret. Configure two Stripe webhook endpoints in the dashboard:
- Existing: `{backend}/hooks/payment/stripe_stripe` (Medusa-owned, cart checkout)
- New: `{backend}/hooks/stripe-payment-link` subscribed to **only** `checkout.session.completed`

**Why a new `payment_collection` per link?** `markPaymentCollectionAsPaidWorkflow` requires `status === "not_paid"`, so we can't append to the cart's existing collection. Each link = one collection = one Payment row.

**Provider attribution caveat**: `markPaymentCollectionAsPaidWorkflow` hard-codes `provider_id = "pp_system_default"`. The handler stamps `payment.metadata.real_gateway = "stripe_payment_link"`; the payment-mix report reads that metadata so revenue is bucketed under Stripe.

**Idempotency**: two layers. (1) `stripe_payment_link_event` table — Stripe event ID as PK; unique-violation on insert returns 200 `{idempotent: true}`. (2) row.status === "paid" short-circuits inside the handler. Belt-and-braces: `restrictions.completed_sessions.limit = 1` on the Stripe Payment Link prevents a single link being paid twice.

**Local dev**: `stripe listen --forward-to localhost:9000/hooks/stripe-payment-link` (Stripe CLI) — the printed `whsec_...` is your `STRIPE_PAYMENT_LINK_WEBHOOK_SECRET`. Note this is a separate secret from `STRIPE_WEBHOOK_SECRET`.

**Quote-anchored links**: the data model + webhook already support `quote_id` (handler looks up `quote.metadata.cart_id → order` if the quote has converted). Admin UI on the quote detail page is deferred to v1.1.

## SEO analytics page (GSC + GA4)

Admin sidebar entry at `/app/seo-analytics` showing 28-day Search Console + GA4 metrics. Service-account auth (read-only). A daily cron pulls metrics into the container cache (48h TTL) so the page loads instantly; a "Refresh now" button re-runs the same workload on demand.

| Component | Path |
| --- | --- |
| Service code (auth, GSC client, GA4 client, summary builder, cache) | [backend/src/services/seo-analytics/](backend/src/services/seo-analytics/) |
| Daily cron (`schedule: "0 5 * * *"`) | [backend/src/jobs/refresh-seo-analytics.ts](backend/src/jobs/refresh-seo-analytics.ts) |
| Admin GET / POST refresh | [backend/src/api/admin/seo-analytics/route.ts](backend/src/api/admin/seo-analytics/route.ts) + [refresh/route.ts](backend/src/api/admin/seo-analytics/refresh/route.ts) |
| Admin page | [backend/src/admin/routes/seo-analytics/page.tsx](backend/src/admin/routes/seo-analytics/page.tsx) |

If `GOOGLE_SERVICE_ACCOUNT_JSON` is unset the cron and routes no-op silently — dev environments without Google credentials still boot.

## Product images — HARD RULES (never wipe images)

Product images are load-bearing customer-facing data. A 2026-06-02 incident wiped/broke images on 9 AS Colour products because a script did a **wholesale replace** of `product.images` with **unvalidated** supplier URLs (the AS Colour API returns image records whose `urlZoom` 404s — its metadata is out of sync with its CDN). These rules exist so it never happens again. **They are mandatory for any code or script that writes `product.images` / `product.thumbnail`.**

0. **ALL image writes MUST go through `writeProductImages()`** in [backend/src/lib/safe-product-images.ts](backend/src/lib/safe-product-images.ts) — the enforced chokepoint. Do NOT call `productModule.updateProducts({ images })` directly. The guard makes the three failure modes structurally impossible: it rejects any addition that isn't HTTP 200, force-keeps any current image that isn't CONFIRMED dead (404/410), and aborts rather than empty a gallery. Even a `writeProductImages(c, id, [oneUrl])` "replace" call cannot wipe — every existing live image is retained. Pure decision logic is `planImageWrite` ([unit tests](backend/src/lib/__tests__/safe-product-images.spec.ts)); `allowRepairRemovals: true` is the ONLY way to drop images and even then only confirmed-dead ones go.
1. **NEVER wholesale-replace a product's images from a supplier API/feed.** Do not write an images array that drops existing working images. The only sanctioned write shapes are **append-only** or **repair-only** (below).
2. **ALWAYS HEAD-validate every URL before writing it.** Reuse `checkImageUrl` from [backend/src/services/image-audit/check.ts](backend/src/services/image-audit/check.ts) (HEAD → ranged-GET fallback; only 404/410 = definitively dead). Never write a URL you haven't confirmed returns 200.
3. **Only remove an image if it is CONFIRMED dead (404/410).** Transient errors (timeout, 5xx, 403, network 0) must NEVER cause removal — keep the image. Removing on uncertainty is how you lose good photos to a blip.
4. **Supplier importers are create-only by design.** They must not refresh/replace images on products that already exist. Do not "fix" this by adding an update-existing image path that overwrites.
5. **Never reduce a product to zero images.** If a repair would empty the gallery, skip the product and log it for manual review.
6. **After any direct image write, purge the storefront cache** — writing via the product module does NOT auto-fire revalidation. `POST {storefront}/api/revalidate-products` with `Authorization: Bearer $REVALIDATE_SECRET`, body `{"tags":["products"]}` (the secret is a Fly backend secret + Vercel env). The PDP fetcher is SWR `revalidate:120` so it will not self-heal usefully fast.

**The two sanctioned image scripts (copy these patterns; do not invent a third shape without these guards):**

| Script | Guarantee |
| --- | --- |
| [backend/src/scripts/repair-ascolour-images.ts](backend/src/scripts/repair-ascolour-images.ts) | Repair-only. Removes ONLY confirmed-dead (404/410) URLs, recovers a live size-variant (`urlZoom→urlStandard→urlThumbnail→urlTiny`) per shot, keeps every non-dead image, repoints thumbnail to a live shot. Idempotent. |
| [backend/src/scripts/scrape-ascolour-website-images.ts](backend/src/scripts/scrape-ascolour-website-images.ts) | Append-only + HEAD-validated. Fills missing per-colour **views** (front `_COLOUR__` + back `_COLOUR_BACK`) by scraping ascolour.com (resolves URL via the sitemap), validating each candidate, and appending only 200s. Physically cannot remove/overwrite. |

**Deleted on purpose — do NOT recreate:** `refresh-ascolour-images.ts` was the wholesale-replace-with-unvalidated-URLs footgun that caused the incident. There is no safe version of "replace all images from the API". If you think you need it, you want `repair` (remove dead) + `scrape` (add missing) instead.

**AS Colour image specifics worth knowing:**
- The storefront maps **colour → photo by the colour token in the filename** (e.g. `5080_HEAVY_TEE_NAVY__…` → the Navy swatch). No colour→image metadata is stored; the filename is the join key. So every colour needs both a `_COLOUR__` (front) and `_COLOUR_BACK` image present, both live.
- The authenticated **API CDN** (`s-lqiq2tqil5`) and the public **website CDN** (`s-hsi95a83fz`) are different BigCommerce stores. When the API 404s a colour, the **website** usually still has it live — that's what `scrape-ascolour-website-images.ts` recovers.
- **Detection/early warning:** the weekly `audit-product-images` cron (gated by `IMAGE_AUDIT_ENABLED`) HEAD-checks every product thumbnail **and gallery image** catalog-wide and flags dead ones (`metadata.image_audit.status = "broken"`, with `broken_urls`), surfaced by the "Broken image" filter in `/app/product-data`. Keep this ON in production so a wiped/dead image is caught automatically, not discovered by a customer. **Self-heal:** the weekly `repair-supplier-images` cron (gated by `IMAGE_AUTO_REPAIR_ENABLED`) then runs the AS Colour repair + scrape + cache purge automatically — detection AND repair are closed-loop as of 2026-06-10.
- **Image array order is NOT a contract.** Selection of which image to display (customizer canvas front/back, gallery hero, cart thumbnails) MUST be token/colour-aware (`pickFrontishGarmentUrl` / `garmentUrlViewRank` in [storefront/src/modules/products/lib/variant-options.ts](storefront/src/modules/products/lib/variant-options.ts)), never "first match in `product.images` order" — repair/scrape scripts and re-imports append and reorder freely. The 2026-06-10 incident: order-dependent front selection silently flipped to BACK photos for every colour the repair touched.

## Catalog importers

### Nightly supplier catalog sync (new styles in, discontinued out) — added 2026-11-19

Until 2026-11-19 nothing added new supplier styles or removed discontinued ones — importers only ran by hand, so AS Colour 4034 (and ~170 other styles) never reached the site. [sync-supplier-catalogs.ts](backend/src/jobs/sync-supplier-catalogs.ts) (`0 7 * * *`) now, for AS Colour, FashionBiz (biz-collection, biz-care, biz-corporates, syzmik), Aussie Pacific and Legend Life (since 2026-11-26; no module — the entry's `service` returns the API token, so it skips itself when `LEGENDLIFE_API_TOKEN` is unset):
- **Adds** every listed, non-discontinued style we don't have (matched on the supplier code in metadata first, then handle — a renamed style is never imported twice; a style we set to draft is never re-added). Uses the same import functions as the admin Import buttons ([services/supplier-catalog-sync/](backend/src/services/supplier-catalog-sync/)`*-import.ts`) but creates them as **drafts** — Sean's rule: nothing new goes live until he reviews the report and publishes it (the admin Import buttons still publish). Capped at `SUPPLIER_CATALOG_SYNC_MAX_ADDS` (default 100) per supplier per night.
- **Hides** (status → draft, never deletes; stamps `metadata.supplier_sync = { hidden_at, reason }`) live products the supplier marks discontinued (AS Colour `S` suffix, FashionBiz `clearance`, AP `run_out`) or no longer lists. **Safety stop**: if more than max(10, 10% of that supplier's live products) are *missing* from the feed, those aren't hidden (bad feed) and are listed as held in the report; explicit discontinued flags are always applied. **FashionBiz is matched on slug alone**: since Nov 2026 its API lists every Biz Care style under `biz-collection` (the `biz-care` list is empty, `original_brand` also says biz-collection), so new Biz Care styles import branded Biz Collection — re-brand them when reviewing the draft. The nightly FashionBiz stock sync is NOT affected (checked 2026-11-19): `/products/biz-care/au/<slug>/<colour>/` still returns stock for all 34 Biz Care styles, including the 26 scrubs missing from every product list, so those scrubs are live supplier stock, not discontinued — the catalog sync holds them, correctly.
- **Emails the report** (added / hidden / waiting / problems, with admin + website links) to `SUPPLIER_CATALOG_SYNC_EMAIL` (falls back to `CONTACT_NOTIFICATION_EMAIL`) so staff review each change.

Pure diff + tests: [plan.ts](backend/src/services/supplier-catalog-sync/plan.ts). **Env** `SUPPLIER_CATALOG_SYNC`: `off` (default) | `report` (email what would change, write nothing) | `apply`. Run by hand: `cd /app/.medusa/server && MODE=report npx medusa exec src/scripts/sync-supplier-catalogs.js` (`ONLY=ascolour` to limit).

### AS Colour API importer + hourly inventory sync

Pulls every AS Colour style + variant from their authenticated catalog API, creates Medusa products with bulk-pricing metadata, links each to the AS Colour `Brand`, and refreshes stock at the "AS Colour Warehouse" stock location daily at 03:00 UTC via a delta query.

| Component | Path |
| --- | --- |
| Module (client + service + types + pricing wrapper) | [backend/src/modules/ascolour/](backend/src/modules/ascolour/) |
| Initial import script | [backend/src/scripts/import-as-colour-from-api.ts](backend/src/scripts/import-as-colour-from-api.ts) |
| Daily stock sync job (`0 3 * * *`) | [backend/src/jobs/sync-ascolour-inventory.ts](backend/src/jobs/sync-ascolour-inventory.ts) |
| Shared price ladder | [backend/src/utils/bulk-price-ladder.ts](backend/src/utils/bulk-price-ladder.ts) |

Run the initial import with `pnpm --filter backend medusa exec import-as-colour-from-api` (env vars: `IMPORT_LIMIT`, `IMPORT_DRY_RUN`, `IMPORT_INCLUDE_DISCONTINUED`).

**Discontinued styles**: AS Colour appends `"S"` to a `styleCode` to mark it as superseded/discontinued (verified empirically — 22% of their catalog ends in `S` and 75 of those have a paired non-S base still in the catalog). The importer **skips** styleCodes ending in `S` by default. Set `IMPORT_INCLUDE_DISCONTINUED=1` to bypass for one-off historical imports. To delete already-imported discontinued products, run [cleanup-ascolour-discontinued.ts](backend/src/scripts/cleanup-ascolour-discontinued.ts) (supports `DRY_RUN=1`).

### FashionBiz API importer + daily inventory sync

Same pattern as AS Colour, for the FashionBiz family (Biz Collection, Biz Care, Biz Corporates, Syzmik — Good-Mates deferred). Hits the public v3 API at `fashionbizapis.com/api/v3/` with `Authorization: Token <FASHIONBIZ_API_TOKEN>`. Products land linked to their respective `Brand` entities (already seeded under the `FashionBiz` parent). Stock refreshes nightly at 04:00 UTC via the "FashionBiz Warehouse" stock location.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/fashionbiz/](backend/src/modules/fashionbiz/) |
| Initial import script | [backend/src/scripts/import-fashionbiz-from-api.ts](backend/src/scripts/import-fashionbiz-from-api.ts) |
| Daily stock sync job (`0 4 * * *`) | [backend/src/jobs/sync-fashionbiz-inventory.ts](backend/src/jobs/sync-fashionbiz-inventory.ts) |
| Pure mapping helpers | [backend/src/modules/fashionbiz/mapping.ts](backend/src/modules/fashionbiz/mapping.ts) |
| Pricing wrapper (delegates to shared ladder) | [backend/src/modules/fashionbiz/pricing.ts](backend/src/modules/fashionbiz/pricing.ts) |

Run the initial import with:

```bash
IMPORT_BRANDS=biz-collection IMPORT_LIMIT=5 \
  pnpm --filter backend medusa exec import-fashionbiz-from-api
```

Env vars: `IMPORT_LIMIT` (per-brand cap), `IMPORT_DRY_RUN=1` (no DB writes), `IMPORT_BRANDS` (comma-separated subset; default is all four).

**Pricing**: the FashionBiz `prices` array carries three wholesale tiers (`1-99`, `100-499`, `500`). The importer treats `prices[0].price` (the 1-99 tier) as the supplier cost, multiplies by `FASHIONBIZ_COST_ADJUSTMENT` (default 1.0, production should be `1.15` — see env var table), then runs the result through the shared `buildPriceLadder()` markup formula. Same ladder shape as AS Colour, so storefront tier-pricing rendering "just works". The raw 3-tier wholesale array and the adjustment factor that was applied are preserved in `variant.metadata.raw_prices` and `variant.metadata.cost_adjustment` for audit.

The adjustment exists because the public-API "1-99" tier is a *published* price; FashionBiz's distributor storefront charges customers ~15% above that for trade pricing. Without the multiplier the storefront retail ladder underprices garments by ~15% relative to actual cost.

**Idempotency**: create-only by default, keyed by handle (`{brand}-{slug}`, e.g. `biz-collection-p400ms`). Set `IMPORT_UPDATE_EXISTING=1` to ALSO diff + apply changes to existing handles — picks up corrected titles, descriptions, new images, new colour variants FashionBiz added since the last run, and price changes. Driven by the shared [supplier-product-sync.ts](backend/src/lib/supplier-product-sync.ts) helper; preserves staff metadata customisations on top-level merge and never deletes variants/images. Tags + categories are NOT re-applied on update (alias-map improvements stay opt-in via `backfill-product-taxonomy.ts`).

**Stock**: lives at a separate `"FashionBiz Warehouse"` stock location, parallel to `"AS Colour Warehouse"`, so per-supplier stock provenance is preserved. The daily job walks every variant whose `metadata.fashionbiz.product_slug` is set, groups by `(brand, slug, colour)`, and calls one `/stock` endpoint per group (FashionBiz has no `updated_at` filter, so a full sweep is required).

### Aussie Pacific API importer + daily inventory sync + dropship send

Same pattern as FashionBiz, for the Aussie Pacific catalog. Hits `https://api.aussiepacific.com.au/api/v1/` with `Authorization: Bearer <AUSSIE_PACIFIC_API_TOKEN>`. Products land linked to the pre-seeded `Aussie Pacific` Brand (`external_code = "AP"`). Stock refreshes daily at 05:00 UTC at the "Aussie Pacific Warehouse" stock location. Admins can forward AP-line orders to AP's dropship endpoint from the order detail page or the "Aussie Pacific Orders" admin dashboard.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/aussiepacific/](backend/src/modules/aussiepacific/) |
| Initial import script | [backend/src/scripts/import-aussie-pacific-from-api.ts](backend/src/scripts/import-aussie-pacific-from-api.ts) |
| Daily stock sync job (`0 5 * * *`) | [backend/src/jobs/sync-aussie-pacific-inventory.ts](backend/src/jobs/sync-aussie-pacific-inventory.ts) |
| Status-mapping lib | [backend/src/lib/aussiepacific-status.ts](backend/src/lib/aussiepacific-status.ts) |
| Send-to-AP admin route | [backend/src/api/admin/orders/\[id\]/send-to-aussie-pacific/route.ts](backend/src/api/admin/orders/[id]/send-to-aussie-pacific/route.ts) |
| Order-detail widget | [backend/src/admin/widgets/order-aussie-pacific-dropship.tsx](backend/src/admin/widgets/order-aussie-pacific-dropship.tsx) |
| Dropship dashboard data | [backend/src/api/admin/dropship/aussie-pacific/route.ts](backend/src/api/admin/dropship/aussie-pacific/route.ts) |
| Dropship dashboard page | [backend/src/admin/routes/dropship/aussie-pacific/page.tsx](backend/src/admin/routes/dropship/aussie-pacific/page.tsx) |

Run the initial import with:

```bash
IMPORT_LIMIT=5 IMPORT_DRY_RUN=1 \
  pnpm --filter backend medusa exec import-aussie-pacific-from-api
```

Env vars: `IMPORT_LIMIT` (cap product count), `IMPORT_DRY_RUN=1` (no DB writes).

**Pricing**: AP returns a single wholesale `price` per variant. The importer treats this as ex-GST cost, multiplies by `AUSSIE_PACIFIC_COST_ADJUSTMENT` (default 1.0), then runs the result through the shared `buildPriceLadder()` markup formula. Per-variant pricing matters here — like AS Colour, the API's per-SKU cost can vary across a style, so each variant gets its own ladder and the cheapest variant's ladder is stored as the product-level `bulk_pricing` metadata. The first 5 styles of each import log a calibration line so the operator can spot-check the ex-GST assumption against AP's invoices before going wide.

**Idempotency**: create-only, keyed by handle (`aussie-pacific-{style_code}`, e.g. `aussie-pacific-1300`). Existing handles are skipped. Re-importing to update is a planned follow-up.

**Run-out items**: products with `run_out === true` are **skipped entirely** at import time (logged once per skipped style). Same policy as FashionBiz's `sales_status === "clearance"`. AS Colour has no documented discontinued field yet — run `probe-ascolour-product-shape.ts` to discover one.

**Tagging**: AP's `style` field carries a range/collection name (Bayview, Botany, …) that's already in the product title, so it's **not** surfaced as a tag. `main_category` is treated as a demographic (Ladies → Women, Mens → Men, Kids → Kids, Unisex → Unisex). `sub_category` is the primary source of the Medusa `product_type` (e.g. "Shirts", "Polos"); strict alias matching is used so unknown values resolve to `null` rather than leaking demographic strings like "Ladies" through as a Type.

**Stock**: lives at a separate `"Aussie Pacific Warehouse"` stock location. AP exposes no `updated_at` filter — the daily job walks every page of `/api/v1/products?include=variants` and rebuilds the full SKU → quantity map. Stock is embedded on variants (single `stock_level` field), so one paginated catalog walk delivers everything.

**Dropship**: AP's API documents `POST /api/v1/order` but exposes **no GET endpoint for order retrieval, no shipment/tracking endpoints, and no webhooks**. The admin widget submits the order and records whatever response AP returns (typically just a reference + "Submitted" status). Operators reconcile shipment progress via AP email confirmations or the distributor portal until AP adds a status endpoint. The status-mapping lib + reserved metadata fields (`aussiepacific_last_synced_at`, `aussiepacific_shipments`) are in place so a polling cron can be added later without touching the create flow.

**Workshop "ship-to" address**: AP dropships reuse the existing `ASCOLOUR_WORKSHOP_*` env vars (same physical SC Prints address). If AP ever needs a different destination, introduce `AUSSIE_PACIFIC_WORKSHOP_*` overrides at that point.

### Gildan Brands Australia (xlsx) importer

Distinct from the API-driven importers — Gildan supplies a single spreadsheet covering all three of their house brands (Gildan, American Apparel, Comfort Colors). Source is the operator-uploaded `.xlsx` file rather than a vendor API. No stock data in the file → variants are configured "always available" (`manage_inventory: false`, `allow_backorder: true`) and there is **no daily stock-sync cron**.

| Component | Path |
| --- | --- |
| Module (service + types + mapping + pricing + image scraper, no API client) | [backend/src/modules/gildan/](backend/src/modules/gildan/) |
| Pure mapping helpers | [backend/src/modules/gildan/mapping.ts](backend/src/modules/gildan/mapping.ts) |
| Pricing wrapper (delegates to shared ladder) | [backend/src/modules/gildan/pricing.ts](backend/src/modules/gildan/pricing.ts) |
| BigCommerce image scraper (cached per-style) | [backend/src/modules/gildan/image-scraper.ts](backend/src/modules/gildan/image-scraper.ts) |
| CLI import script | [backend/src/scripts/import-gildan-from-xlsx.ts](backend/src/scripts/import-gildan-from-xlsx.ts) |
| Classifier | `classifyGildanProduct` in [backend/src/lib/product-taxonomy.ts](backend/src/lib/product-taxonomy.ts) |
| Admin upload page | [backend/src/admin/routes/gildan-import/page.tsx](backend/src/admin/routes/gildan-import/page.tsx) |
| Admin REST endpoint | [backend/src/api/admin/gildan/import/route.ts](backend/src/api/admin/gildan/import/route.ts) |

Run the CLI import with:

```bash
GILDAN_XLSX_PATH=/abs/path/to/file.xlsx IMPORT_LIMIT=5 IMPORT_DRY_RUN=1 \
  pnpm --filter backend medusa exec import-gildan-from-xlsx
```

Or use the admin page at `/app/gildan-import` — upload the .xlsx, tick Dry Run, click Preview, then re-submit without Dry Run.

Env vars (see [backend/src/lib/constants.ts](backend/src/lib/constants.ts) for full descriptions):
- `GILDAN_XLSX_PATH` — default xlsx path for the CLI script; ignored by the admin UI (which uploads per-import).
- `GILDAN_COST_ADJUSTMENT` — multiplier on the Classic-tier cost (default 1.0). Adjust if Gildan's invoice rate differs from the column.
- `GILDAN_IMAGE_SCRAPE_CACHE_DIR` — on-disk cache for the image scraper. Default `/tmp/gildan-image-cache`; point at a persistent volume in production so the cache survives redeploys.

**Pricing**: the xlsx ships THREE cost tiers per row (Heavyweight / Midweight / Classic). Per the operator (2026-05-28), SC Prints is charged at the Classic tier (ex GST), so the importer feeds `Classic × GILDAN_COST_ADJUSTMENT` through the shared `buildPriceLadder()`. Stored on `variant.metadata.cost_price_ex_gst_minor` for the tier-pricing regen job. Same ladder shape as FashionBiz / AS Colour / AP, so the storefront tier-pricing UI just works.

**Image resolution** (the gnarly part): the xlsx ships image FILENAMES only (e.g. `102_Blush_01.jpg`) — no URLs. The real CDN URL on `cdn11.bigcommerce.com/s-zjdadllt1z/.../102_Blush_01__72716.1764901939.jpg` appends a hash + timestamp that's unpredictable. The importer scrapes each style's page on `gildanbrands.com.au` once, parses out the full CDN URLs, and caches the filename→URL map to disk per `(brand, style)`. A full first-run import (~97 styles × 300ms) takes ~30s for image scraping; subsequent imports are sub-second.

**Brand entities**: parent `Gildan Brands Australia` (`handle: gildan-brands-australia`, `external_code: GBA`) auto-created if missing on first import; children `Gildan`, `American Apparel`, `Comfort Colors` are auto-created underneath. Staff can re-parent or adjust external codes in admin afterwards — the importer respects existing brand entities and only fills gaps.

**Idempotency**: same shape as the other importers — create-only by default (existing handles skipped), opt-in `IMPORT_UPDATE_EXISTING=1` (or the admin "Update Existing" checkbox) routes existing handles through the shared `applyProductUpdates` diff path. Picks up corrected titles, image URLs (new ones appended; existing kept), new colour variants Gildan added, and Classic-tier price changes.

**Status filter**: rows with `Status="NEW - INACTIVE"` (~453 rows in the 2026-01 file) are silently dropped before grouping. Active and ACTIVE (casing-inconsistent) both pass.

**Taxonomy quirk**: Gildan uses two structured columns (`Subcategory1` / `Subcategory2`) whose meaning is mutually dependent — e.g. Sub1=`T-Shirt` + Sub2=`Crew Neck` means "T-shirt with a crew collar" (type = T-Shirts), NOT a crewneck sweatshirt. `classifyGildanProduct` uses a 2D Sub1×Sub2 lookup table for this reason rather than feeding Sub2 through `PRODUCT_TYPE_ALIASES` directly (which would mis-classify 3,395 T-shirts). New Sub1/Sub2 pairs surface in the import log and should be added to `GILDAN_SUB1_SUB2_TO_TYPE` rather than papered over with a title fallback.

**No dropship**: Gildan ships pallets to SC Prints' warehouse — not a per-order dropship model. There's no equivalent of the AS Colour / Aussie Pacific dropship widgets.

### JB's Wear (xlsx SKU sheet importer)

JB's sends a per-SKU spreadsheet ("SKU - WEBCC Trade", ~12.7k rows / 515 styles) covering four labels: **JB's Wear** (parent brand, `jbs-wear` → Workwear audience), **Podium**, **Colours of Cotton**, **Johnny Bobbin** (parented under JB's). Same policy as Gildan: no stock data → `manage_inventory: false`, no stock location, no cron. CLI only — on Fly, `fly ssh sftp shell` the xlsx into `/tmp` then `cd /app/.medusa/server && JBS_XLSX_PATH=/tmp/jbs.xlsx npx medusa exec src/scripts/import-jbs-wear-from-xlsx.js` (`IMPORT_DRY_RUN=1`, `IMPORT_LIMIT`, `IMPORT_STYLES=1HT,4P` supported). Create-only, keyed by handle `{brand}-{slug}-{stylecode}`.

| Component | Path |
| --- | --- |
| Pure parsing (grouping, titles, handles, weight) + tests | [backend/src/lib/jbs-wear-catalog.ts](backend/src/lib/jbs-wear-catalog.ts) |
| Classifier | `classifyJbsWearProduct` in [backend/src/lib/product-taxonomy.ts](backend/src/lib/product-taxonomy.ts) |
| Import script | [backend/src/scripts/import-jbs-wear-from-xlsx.ts](backend/src/scripts/import-jbs-wear-from-xlsx.ts) |

- **No discontinued / clearance / sale lines — ever.** The SKU sheet has no status column, so [jbs-wear-exclude.ts](backend/src/scripts/jbs-wear-exclude.ts) is the gate (whole style `4LSW` or colourway `1HT/NX`). Paste JB's clearance/discontinued list into it before each import. Seeded 2026-10-14 with the 6 sheet styles that 404 on jbswear.com.au. (Probing colours against jbswear.com.au is NOT reliable — JB's names colour images two different ways.)
- **Pricing**: `WEBCC Trade` column = SC Prints' trade cost, **ex-GST (confirmed with JB's 2026-10-14 — matches the trade price on jbswear.com.au, e.g. 1BT3 = $8.34)**, per SKU (each variant gets its own ladder). `JBS_COST_ADJUSTMENT` (default 1.0) if the invoice rate differs.
- **Images (front + back for the customizer)**: JB's Hightail pack (flat-lays, 900×1101, `_01` front / alt `_03` back — sheet columns `Hightail Colour Image` / `Hightail Alt Colour Image`) is downloaded locally, then [upload-jbs-wear-images.ts](backend/src/scripts/upload-jbs-wear-images.ts) pushes it to R2 as `jbs-wear/<STYLE>_<COLOUR>_front|back.jpg` (`JBS_XLSX_PATH` + `JBS_IMAGES_DIR`, run locally, idempotent). The re-key matters: the storefront's `garmentUrlViewRank` tells front from back by the words "front"/"back" in the URL, which JB's `_01`/`_03` names lack. **Run the uploader before the importer** — the importer prefers those R2 shots, falls back to the sheet's jbswear.com.au `Colour Image URL` (front only), and HEAD-validates everything. ~96% of colourways have both views; the rest are mostly aprons/PPE/footwear.
- **Weight**: carton gross weight ÷ carton qty → `variant.weight` (real data, beats the 300g shipping default).
- **Taxonomy**: Sub Category drives type (`Hi Vis ` prefix stripped); Category drives audience tags (Hi Vis Tradewear → `Hi-Vis`, Traditional Workwear → `Industrial`, Scrubs → `Healthcare`). A colour name with two colour codes in one style (4P White = WS + WX) becomes `White (WS)` / `White (WX)`.

### Legend Life (REST API importer + daily stock sync) — added 2026-11-26

One API for 15 labels distributed by Legend Life / Epicentre Trading (Stormtech, Legend, Legend Black, Atlantis, Stedman, James Harvest, Harvest & Frost, Printer, Beacon, Next Level, Great Southern, Swissdigital, Tirano, Umbra, Exton): 838 styles / 13,191 SKUs in Nov 2026. `LEGENDLIFE_API_TOKEN` (Bearer, generated in the Legend Life account → API Data Feed; Fly secret + local `backend/.env`). Docs: Swagger at `https://api.legendlife.com.au`. The old SOAP API (`epicentre_order.create`, `epicentre_shipping.getrates`) is deprecated; it is the only one that can place orders, so there is no dropship send yet.

| Component | Path |
| --- | --- |
| Client + pure mapping (stock, cost, weight, handles, gallery) + tests | [backend/src/lib/legendlife-catalog.ts](backend/src/lib/legendlife-catalog.ts) · [spec](backend/src/lib/__tests__/legendlife-catalog.spec.ts) |
| Classifier | `classifyLegendLifeProduct` in [product-taxonomy.ts](backend/src/lib/product-taxonomy.ts) |
| Import (creates DRAFTS; script + shared function) | [backend/src/scripts/import-legendlife.ts](backend/src/scripts/import-legendlife.ts) · [legendlife-import.ts](backend/src/services/supplier-catalog-sync/legendlife-import.ts) |
| Daily stock sync (`30 5 * * *`, no-op without the token) | [backend/src/jobs/sync-legendlife-inventory.ts](backend/src/jobs/sync-legendlife-inventory.ts) |

Run: `cd /app/.medusa/server && npx medusa exec src/scripts/import-legendlife.js` (`IMPORT_DRY_RUN=1`, `IMPORT_LIMIT`, `IMPORT_STYLES=ST2000,JH100`). Create-only, keyed by handle `{brand}-{name}-{style}`; every product lands as a **draft** for staff to review.
- **Price**: `price1` of `/customer/stylePricingAndStock` (the smallest-quantity band) × `LEGENDLIFE_COST_ADJUSTMENT` (default 1) → shared ladder. `qtyN` is the TOP of each band (19 = 1–19). Trade prices are ex-GST (confirmed by Sean 2026-11-26). Orders are placed on the Legend Life website, not by API (only the retiring SOAP API had ordering; the REST API has none) — no dropship integration wanted.
- **Stock**: per-SKU `Total` location (BNE + MEL + brand-direct, excluding On Order) at "Legend Life Warehouse". Levels are strings capped at "500+" / "1000+". No bulk call: the job asks once per imported style, 4 at a time (~2½ min).
- **Images**: one flat FRONT per colour (filenames carry the colour code, not the name), hotlinked from `www.legendlife.com.au`; base/alt images are model shots. **No back photos** → the Studio's generic back drawing (below). Their Cloudflare 403s Python's default user agent; Node fetch / Next are fine.
- **Brands**: one Brand row per label, no parent (Legend Life is the distributor, recorded in brand metadata, like Shaka Wear). No discontinued flag in the API, so the nightly supplier catalogue sync hides a live Legend Life product only when it drops off their list (safety stop applies). The import logic is `importLegendLifeStyles` in [services/supplier-catalog-sync/legendlife-import.ts](backend/src/services/supplier-catalog-sync/legendlife-import.ts), shared by the script and the sync; it skips undecoratable items (`isUnprintable`).

**Generic back photo (all suppliers)**: when a TOP has no back photo for the chosen colour, `getGarmentImageUrlForPrintSide` returns `{backend}/garment-back/{tee|polo|crew|hood|singlet|shirt|jacket}?c=<hex>` (kind from the title, colour from `resolveGarmentSwatchColor`) instead of the front photo or a positional guess. The backend route ([api/garment-back/[kind]](backend/src/api/garment-back/[kind]/route.ts) + [lib/garment-back.ts](backend/src/lib/garment-back.ts)) recolours a white AS Colour back flat-lay, stored as a 4:5 shading map in `backend/src/assets/garment-backs/` (light colours multiply, dark colours add the folds back), and caches for a year. Arrives already coloured, so the canvas doesn't tint it; it's labelled "Generic back preview". Vests / gilets and non-tops (bags, caps, towels) keep their own colour's front. The first attempt (hand-drawn SVG line drawings, 26 Nov) looked unprofessional and was replaced the same day — use real photography for any new generic view.

### Shaka Wear (PDF price list → baked-data seed)

The leanest importer — no API and no CSV. The only source is the AU distributor **Prime Example**'s PDF wholesale price list (`Price_List_PrinterPartner_Jan2026.pdf`) + their 2026 catalogue. The 6 styles SC Prints stocks (sizes, ex-GST costs, AU colour names) are baked into a committed data module; images + marketing copy are hotlinked from the Shaka Wear US site (Shopify CDN), matched to the AU colour names. No stock data → variants are "always available" (`manage_inventory: false`), no stock location, no sync cron — same policy as Gildan.

| Component | Path |
| --- | --- |
| Resolved catalog data (sizes, costs, colour→images, descriptions) | [backend/src/scripts/shaka-wear-catalog.ts](backend/src/scripts/shaka-wear-catalog.ts) |
| Seed importer | [backend/src/scripts/import-shaka-wear.ts](backend/src/scripts/import-shaka-wear.ts) |
| Storefront logo (recoloured grey, matches other tiles) | [storefront/public/images/brands/logos/shaka-wear.png](storefront/public/images/brands/logos/shaka-wear.png) + presentation entry in [storefront/src/modules/brands/data/brands.ts](storefront/src/modules/brands/data/brands.ts) |
| Image-host allowlist (`cdn.shopify.com`) | [storefront/next.config.js](storefront/next.config.js) |

Run with `pnpm --filter backend medusa exec src/scripts/import-shaka-wear.ts` (`IMPORT_DRY_RUN=1` / `IMPORT_LIMIT=N` supported). Idempotent — create-only, keyed by handle; to re-seed, delete the products in admin and re-run.

**Pricing**: the price list states "Price Ex GST", so each size's cost feeds `buildPriceLadder()` directly (cost-adjustment 1.0). Cost is **per-size** — 10M-001's 3XL and 10M-005's 2XL are dearer than their base sizes, so each variant gets its own ladder (the AS Colour within-style cost-variation pattern), not one product-level cost.

**Brand**: standalone `Shaka Wear` brand (`external_code = "SHAKA"`), no parent. The distributor (Prime Example) is recorded in brand + product metadata, NOT as a parent brand — Shaka Wear is the brand identity, Prime Example is just the AU supplier. Brand row `logo_url` is left null on purpose so the storefront falls through to the local presentation logo.

**Colours**: the PDF shows swatches only (no names); names came from the distributor's 2026 catalogue and were matched to the US site's per-colour images (light normalisation, e.g. AU "Denim" → US "Washed Denim", "Off-White" → "Off White"). The US "L/S Standard" style is `10M-104` on the Jan-2026 price list but `10M-105` in the 2025 catalogue — the price list (newer) wins.

**Regenerating**: if the price list or stocked colours change, re-run the generator described in the header of `shaka-wear-catalog.ts` (sizes/costs are hand-edited from the PDF; images re-scraped from the US site's JSON-LD `ProductGroup`).

**Post-deploy**: products auto-index to Meilisearch via the plugin's `product.created` subscriber when the script runs on prod; if search/listings lag, run `reindex-meilisearch.ts`.

## Shipping & dropship

### Customer-facing rate: single weight-based "Standard Shipping" (current model)
The storefront checkout shows **one** shipping option — "Standard Shipping (AU)" — whose price is computed from the cart's **total weight** by an in-house calculated fulfillment provider (`scp_scp`). No flat per-order rate, no external carrier call. This replaced the old hybrid (flat ≤3kg manual `$10/$15` + `Express` + blank-carrier ShipStation/AusPost "live quote" options), which underpriced bulk orders (every cart weighed ~packaging-only because nothing in the catalog has a weight set) and showed a priceless, unselectable Express.

| Component | Path |
| --- | --- |
| Provider (pure weight→price, no external API) | [backend/src/modules/scp-shipping/](backend/src/modules/scp-shipping/) |
| Weight→price ladder (the tunable numbers; the fallback) | [backend/src/lib/shipping-rate.ts](backend/src/lib/shipping-rate.ts) |
| Shippit live quote + ladder fallback (`resolveShippingRate`, the one price source) | [backend/src/lib/shippit-quote.ts](backend/src/lib/shippit-quote.ts) |
| Quote-vs-bands probe (`SHIPPIT_API_KEY=… node --experimental-strip-types …`) | [scripts/shippit-quote-compare.mjs](scripts/shippit-quote-compare.mjs) |
| Cart-weight calc + default-garment-weight fallback | [backend/src/lib/cart-weight.ts](backend/src/lib/cart-weight.ts) |
| Type → grams estimates + `pickGarmentWeightGrams` (unit-tested) | [backend/src/lib/garment-weights.ts](backend/src/lib/garment-weights.ts) |
| Backfill `product.weight` from type (`DRY_RUN=1`) | [backend/src/scripts/backfill-product-weights.ts](backend/src/scripts/backfill-product-weights.ts) |
| Storefront options endpoint (narrows to `scp_*`) | [backend/src/api/store/cart-shipping-options/route.ts](backend/src/api/store/cart-shipping-options/route.ts) |
| Provider registration (`id: "scp"`, unconditional) | [backend/medusa-config.js](backend/medusa-config.js) |
| Prod migration script | [backend/src/scripts/reconfigure-shipping-weight-based.ts](backend/src/scripts/reconfigure-shipping-weight-based.ts) |

**The no-weights conundrum, solved by a default:** `SHIPPING_DEFAULT_ITEM_WEIGHT_GRAMS` (default `300`) is the per-unit fallback applied to any line item with no real weight (no `variant.weight` / `product.weight` / `metadata.weight_grams`). So weight scales with quantity *today* even though ~nothing has a weight set; the moment a real weight is entered it overrides the default automatically. **Since the Shippit cutover the quote is driven by weight alone** (Shippit ignores dimensions/carton count), so the 300 g default over-quotes tees (~200 g) by ~50% on bulk orders and under-quotes hoodies (~550 g) by ~45%. `backfill-product-weights.ts` sets `product.weight` from the estimated type → grams table in [garment-weights.ts](backend/src/lib/garment-weights.ts) for every product with no weight; it never touches a product or variant that already has one (JB's Wear variants carry real carton weights). Run `DRY_RUN=1` first and have Sean confirm the estimates; types missing from the table are counted, not guessed. `calculatePrice` returns **dollars (major units), GST-INCLUSIVE** since the 2026-07 HOLD cutover — the customer pays exactly the band amount; the provider marks the rate tax-inclusive and Medusa extracts the embedded GST (÷11). The ladder lives in code (not env) on purpose: shipping prices are business numbers that belong in code review. Shipping is postage only. The $15 small-order charge (admin time + inbound freight at qty 1-9, amortised above) is DELIBERATE and lives in the garment ladder as `FREIGHT_IN_ALLOWANCE_AUD = 15` ([bulk-price-ladder.ts](backend/src/utils/bulk-price-ladder.ts)); a 2026-10-19 attempt to move it into the shipping bands was reverted the same day and the catalogue was never repriced. Do not move it into shipping or zero it.

**Shippit live quote (2026-10-19):** the same `scp_scp` option is priced by `resolveShippingRate()` in [shippit-quote.ts](backend/src/lib/shippit-quote.ts), called from both the provider's `calculatePrice` and the `cart-shipping-options` route (so the stamped `shipping_decision.amount_aud` is what the customer pays). With `SHIPPIT_API_KEY` set it POSTs `/quotes` (body wrapped in `quote`, standard service, `return_all_quotes: true`, ONE parcel of `total ÷ ceil(total/20 kg)`) for the cart's weight + the customer's postcode/suburb/state, takes **AusPost MyPost Business's** quote only (`WEBSITE_COURIER` — staff still book any carrier by hand in Shippit; web orders avoid Aramex/CouriersPlease after their lost-parcel history) and charges `ceil(price × parcel count)` — AusPost prices per parcel with no consignment discount and errors on qty > 1, so a 10-carton job is 10 × one carton. Postage only; the small-order / inbound-freight charge stays in the garment ladder (commit 5cb0ad42). Falls back to the ladder (and records `fallback_reason`) for no key, non-AU, incomplete address, timeout (5 s), or AusPost not quoting. Shippit quotes are dead-weight only (dimensions and carton count were tested and change nothing); whether carriers bill cubic adjustments later is unverified. **Why**: the probe showed the ladder is a Sydney price charged nationally — Sydney over-recovered up to $37, Dubbo/Darwin (flat $32 TNT) lost ~$21 on a one-garment order. **Gotchas**: Shippit matches `dropoff_suburb` against its gazetteer exactly ("Brisbane" fails every carrier, "Brisbane City" works — `shippitSuburb` aliases the two capitals, anything else that misses falls back); Shippit's `price` is **inc-GST** (its `price_breakdown` carries a `gst` line that sums into the headline — verified 2026-10-19), so `SHIPPIT_QUOTE_GST_MULTIPLIER` is 1; the first hour live ran at 1.1 and overcharged ~10%. In-process 10-min cache per (postcode, suburb, state, parcels).

**Cutover runbook (existing prod DB):** (1) `cd backend && fly deploy` (registers the `scp_scp` provider); (2) `cd /app/.medusa/server && DRY_RUN=1 npx medusa exec src/scripts/reconfigure-shipping-weight-based.js` to preview, then re-run without `DRY_RUN` (creates the one weight-based option, soft-deletes Express + flat + live-quote options); (3) `git push origin master` for the storefront banner/display changes. The custom route filters to `scp_*` with a fallback to the unfiltered list, so checkout never dead-ends if the option isn't created yet. The ShipStation/AusPost providers below stay registered but are **not** surfaced at checkout under this model — they remain the future live-rate upgrade path (flip the route filter + create calculated options) once real weights + AusPost creds land.

### Fulfilment: stock locations, and why the production stage drives it

**Every inventory level lives at a location that cannot ship.** Supplier importers create their own stock location and put all levels there — AS Colour 7,272, FashionBiz 11,008, Aussie Pacific 8,279 (~26.5k). Only `Australian Warehouse` carries a fulfillment set (via [seed.ts](backend/src/scripts/seed.ts) — the `"Australian Warehouse delivery"` set owns the `"Australia"` service zone and therefore `Standard Shipping (AU)`), and it holds **5** levels. No location has both stock and a shipping option, so until 2026-08-03 *no order in the system could be fulfilled* — the admin modal always failed with `Inventory level for item … and location … not found`.

**The fix is `location_id`, passed explicitly.** `createOrderFulfillmentWorkflow` accepts a `location_id` and does **not** require that location to have a shipping option — the location↔shipping-option coupling is a constraint of the admin modal's dropdown, not of the workflow. So fulfilment happens at the supplier warehouse where the stock actually is.

**Two fixes that look right and are not — do not re-propose:**
- *Backfill levels onto Australian Warehouse.* Reservations are created at the supplier location, so fulfilling elsewhere strands them (`reserved_quantity` leaks), and the nightly supplier syncs only maintain the supplier locations, so the copies go stale immediately.
- *Share one fulfillment set across locations.* **Impossible, not merely fragile.** Medusa's link layer rejects it with `Cannot create multiple links between 'stock_location' and 'fulfillment'` — a fulfillment set belongs to exactly one location (`FulfillmentSet.location` is singular; `StockLocation.fulfillment_sets` is a list).

**The bridge**: staff used to maintain the production tracker *and* Medusa's `fulfillment_status` by hand — and since nothing in the codebase ever created a fulfillment, orders sat on "Not fulfilled" forever. [order-stage-sync-fulfillment.ts](backend/src/subscribers/order-stage-sync-fulfillment.ts) now derives fulfilment from the stage: `shipped` creates the fulfillment + shipment, `delivered` also marks it delivered. One dropdown, both systems. It never rethrows — a bridge failure must not break the stage change staff already committed to.

| Component | Path |
| --- | --- |
| Bridge subscriber (`order.production_stage_changed`) | [backend/src/subscribers/order-stage-sync-fulfillment.ts](backend/src/subscribers/order-stage-sync-fulfillment.ts) |
| Read-only diagnostic (levels + sets per location, per-order reservations) | [backend/src/scripts/diagnose-fulfillment-locations.ts](backend/src/scripts/diagnose-fulfillment-locations.ts) |

**Location resolution is 3-tier, and tier 2 is the common path**: reservations → any location holding levels for the order's SKUs → Medusa's default. Tier 2 is not redundant — **a dropshipped order releases its reservations once the supplier ships it** (order #41: stock present at AS Colour Warehouse, `reserved 0`, no reservation rows). Most volume is dropship, so tier 2 carries it; without it those orders fall through to Medusa's default, which is always the shipping option's location — i.e. Australian Warehouse, the one without the stock.

**Env**: `FULFILLMENT_BRIDGE_ENABLED` (default on; `=false` disables). `FULFILLMENT_BRIDGE_NOTIFY` (default **off**) — the ORDER_SHIPPED email is deliberately delegated to `shipment.created` rather than sent by the stage subscriber (see `DOWNSTREAM_STAGES_THAT_EMAIL` in [production-stage.ts](backend/src/lib/production-stage.ts)), so it has **never fired** in production. Turning it on while back-filling old orders would email customers about parcels they received weeks ago.

**Debugging any "can't fulfil" report**: run the diagnostic first — `ORDER_ID=order_… npx medusa exec src/scripts/diagnose-fulfillment-locations.js`. It writes nothing and shows exactly which location has the stock and where the reservations sit.

**Medusa gotchas this cost us:**
- `Order↔Fulfillment` is a **module link**, not an ORM relation. `retrieveOrder(id, { relations: ["fulfillments"] })` throws `Entity 'Order' does not have property 'fulfillments'` — read them via `query.graph`. Graph values arrive **undecorated**, so normalise quantities before use.
- `markOrderFulfillmentAsDeliveredWorkflow` takes **camelCase** `{ orderId, fulfillmentId }`; its sibling fulfilment workflows take snake_case.
- Import core workflows from `@medusajs/medusa/core-flows`, **never** `@medusajs/core-flows` — the latter type-checks in the IDE and throws at runtime, because pnpm strict mode hides transitive deps (same trap as the module-provider note in the Redis section).

### Australia Post direct fulfillment provider
Uses AusPost's classic **Shipping & Tracking API v1** with **HTTP Basic Auth** (`Authorization: Basic base64(api_key:api_password)` + `Account-Number` header — NOT OAuth; AusPost's OAuth flow belongs to its separate newer "Parcel Send"/v2 generation, which MyPost Business accounts don't use) against a MyPost Business account + Credit (Charge) Account. AusPost has no webhook push, so tracking events sync via a 4-hourly poll cron rather than a realtime webhook.

| Component | Path |
| --- | --- |
| Module + service + OAuth client + address mapping | [backend/src/modules/auspost/](backend/src/modules/auspost/) |
| Tracking-poll cron (`0 */4 * * *`) | [backend/src/jobs/sync-auspost-tracking.ts](backend/src/jobs/sync-auspost-tracking.ts) |
| Parcels widget (renders only for auspost_* fulfillments) | [backend/src/admin/widgets/order-auspost-parcels.tsx](backend/src/admin/widgets/order-auspost-parcels.tsx) |
| Provider-switch in cart shipping endpoint | [backend/src/api/store/cart-shipping-options/route.ts](backend/src/api/store/cart-shipping-options/route.ts) |
| Setup checklist + cutover playbook | [Docs/AUSPOST_SETUP.md](Docs/AUSPOST_SETUP.md) |

**Env**: `AUSPOST_API_KEY` + `AUSPOST_API_PASSWORD` + `AUSPOST_ACCOUNT_NUMBER` + `AUSPOST_WAREHOUSE_*` (postcode/city/state/address_1/phone/name). **All three credential vars are required** — partial config silently fails to register the provider at boot. `AUSPOST_TEST_MODE=true` routes through the testbed (`/test/shipping/v1`). **Provider switch**: `LIVE_SHIPPING_PROVIDER` (default `shipstation`) flips the cart-shipping-options filter between the two providers without code changes — both stay registered during transition.

**Service codes** are hardcoded to AusPost defaults (`7E55` Parcel Post, `7E54` Express Post) and can be overridden per-account via `AUSPOST_DEFAULT_SERVICE_PARCEL_PRODUCT_ID` / `_EXPRESS_PRODUCT_ID`. AusPost has no equivalent of ShipStation's "list services" endpoint, so the merchant treats these as opaque per-account strings — sync against the `POST /prices/items` response (`items[].prices[].product_id`) if AusPost issues a different code.

**Pricing**: `calculatePrice` returns DOLLARS (major units), matching the scp provider — Medusa's `calculated_amount` for a shipping option is major units, NOT cents. AusPost `/prices/items` returns ex-GST `calculated_price` + `calculated_gst`; we sum them and mark the option tax-inclusive.

**Cred-shape checkpoint (v1 vs v2)**: this code targets v1 + Basic Auth. When creds arrive, confirm the shape — an **API key (UUID) + password** = v1 (this code works as-is); a **client_id + client_secret** = the v2/OAuth generation, which needs a different client + endpoint shapes. See [Docs/AUSPOST_SETUP.md](Docs/AUSPOST_SETUP.md).

**Gotcha 1 — labels are debited on success**. `POST /labels` triggers AusPost billing immediately. The createFulfillment flow wraps this single call without retry to avoid double-charge. If the call 5xxs partway, the AusPost shipment is created but the label isn't — staff regenerate via the admin order detail page.

**Gotcha 2 — testbed labels are generic**. AusPost's testbed returns a sample PDF regardless of payload. Visual QA must be done against one real production label before cutover.

**Gotcha 3 — no cancel after manifesting**. Once a shipment is lodged (or fed to `POST /orders` for eParcel) the DELETE endpoint 4xxs. The cancelFulfillment logs and swallows so the Medusa cancellation flow doesn't roll back the order — operator refunds via the MyPost Business UI.

### AS Colour dropship status sync
AS Colour has no webhooks — every 15 minutes a job polls non-terminal AS Colour orders and writes status / shipments into order metadata.

| Component | Path |
| --- | --- |
| Status sync job (`*/15 * * * *`) | [backend/src/jobs/sync-ascolour-order-status.ts](backend/src/jobs/sync-ascolour-order-status.ts) |
| Dropship widget | [backend/src/admin/widgets/order-ascolour-dropship.tsx](backend/src/admin/widgets/order-ascolour-dropship.tsx) |
| Status mapping | [backend/src/lib/ascolour-status.ts](backend/src/lib/ascolour-status.ts) |

180-day lookback to skip ancient orders. Terminal-status filter prevents re-polling completed orders. Shipments endpoint may 404 early — logged non-fatal.

### Aussie Pacific dropship dashboard
See "Aussie Pacific API importer" section above. Dropship dashboard at `/app/dropship/aussie-pacific` (route at [backend/src/admin/routes/dropship/aussie-pacific/page.tsx](backend/src/admin/routes/dropship/aussie-pacific/page.tsx); the parent `/app/dropship` lives in [backend/src/admin/routes/dropship/page.tsx](backend/src/admin/routes/dropship/page.tsx)).

## File storage (MinIO module → Cloudflare R2)

Module name is historical — the underlying MinIO SDK speaks S3 so the same code talks to Cloudflare R2 in production. Registered as Medusa's `FileProviderService`; all images and customer-uploaded artwork go through it.

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/minio-file/](backend/src/modules/minio-file/) |

**Env**: `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET` (default `medusa-media`), `MINIO_PUBLIC_URL` (R2's Public Development URL or a CDN domain — used in generated file URLs so files load in the browser).

**Gotcha**: endpoint parsing strips protocol and extracts port; HTTPS implies 443, HTTP implies 80. The service calls `setBucketPolicy` on init — R2 returns "PutBucketPolicy not implemented", caught and logged as a warning, not fatal. Files keyed with ULID + extension; original filename in metadata.

**Retention warning** (re-stated from Operational notes): if R2 lifecycle policies GC `customer_original_files` URLs, re-order will display but add-to-cart will fail to re-render print PNGs. Treat these as indefinite retention.

## Email notifications (Resend)

All transactional + lifecycle emails go through the email-notifications module wrapping Resend.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/email-notifications/](backend/src/modules/email-notifications/) |
| Resend service wrapper | [backend/src/modules/email-notifications/services/resend.ts](backend/src/modules/email-notifications/services/resend.ts) |
| Templates dir | [backend/src/modules/email-notifications/templates/](backend/src/modules/email-notifications/templates/) |

Preview templates locally: `cd backend && pnpm email:dev` (boots [react-email](https://react.email) at `localhost:3002`).

### Templates

| Template | Triggered by | Recipient | Notes |
| --- | --- | --- | --- |
| `order-placed.tsx` | `order.placed` subscriber | Customer + `ORDER_NOTIFICATION_EMAIL` | |
| `order-shipped.tsx` | `order.shipment_created` subscriber | Customer | Tracking parcels from fulfillment metadata or native labels |
| `order-production-stage.tsx` | `production_stage_changed` subscriber (Phase 1) | Customer | Sent only for forward transitions through `awaiting_approval` and `in_production` |
| `artwork-approval.tsx` | `order-artwork-stage-changed` subscriber | Customer | HMAC-signed link to `/artwork-approval/[orderId]` |
| `cart-reminder.tsx` | `send-abandoned-cart-reminders` job | Customer (consent-gated) | One per cart per lifetime |
| `reorder-reminder.tsx` | `send-reorder-reminders` job | Customer | Targets repeat customers near their median order gap |
| `nps-request.tsx` | `send-nps-requests` job | Customer | 1-5 score, HMAC-signed |
| `winback.tsx` | `send-winback-emails` job | Lapsed customer | Three severity tiers (drifting / at_risk / lost) |
| `monthly-digest.tsx` | `send-monthly-digest` job | Internal staff | 2nd of month at 22:00 UTC |
| `threshold-alert.tsx` | `run-report-alerts` job | Staff | Stock / SLA / capacity threshold breach |
| `contact-submission.tsx` | `POST /contact` route | `CONTACT_NOTIFICATION_EMAIL` | Quote submissions also use this path |
| `invite-user.tsx` | `invite.created` / `invite.resent` | Admin invitee | Branded SC Prints copy + token link |
| `base.tsx` | (utility) | — | Layout primitives shared by all templates |
| `index.tsx` | (utility) | — | Template registry / barrel export |

**Idempotency**: Resend's v6 API handles request dedup server-side. Some senders also add `notification.create({ idempotency_key })` belt-and-braces (e.g. artwork-approval flow).

## Background jobs (cron) — at-a-glance

All schedules in UTC. Hours shown also as AEST (+10) since the studio is in NSW.

| Schedule (UTC) | AEST | Job | What it does |
| --- | --- | --- | --- |
| `*/15 * * * *` | every 15 min | [sync-ascolour-order-status.ts](backend/src/jobs/sync-ascolour-order-status.ts) | Poll AP and AS Colour order status |
| `30 * * * *` | hourly :30 | [expire-pos-sessions.ts](backend/src/jobs/expire-pos-sessions.ts) | Auto-expire abandoned POS sessions (always-on housekeeping) |
| `*/10 * * * *` | every 10 min | [drain-pending-stage-events.ts](backend/src/jobs/drain-pending-stage-events.ts) | Re-emit stage events that failed to reach the bus (`metadata.pending_stage_events`, queued by `emitStageEvents` — always-on, no-op when empty) |
| `30 1 * * *` | 11:30 | [refresh-search-popularity.ts](backend/src/jobs/refresh-search-popularity.ts) | Write units sold (90 days) to `metadata.sales_90d` for the search popularity tiebreaker (always on, writes only changed rows) |
| `0 2 * * *` | 12:00 | [refresh-cross-sell-recommendations.ts](backend/src/jobs/refresh-cross-sell-recommendations.ts) | Recompute top-K co-purchased products |
| `0 3 * * *` | 13:00 | [sync-ascolour-inventory.ts](backend/src/jobs/sync-ascolour-inventory.ts) | Delta inventory pull from AS Colour |
| `30 3 * * *` | 13:30 | [sync-posthog-cohorts.ts](backend/src/jobs/sync-posthog-cohorts.ts) | PostHog cohort → customer tag |
| `0 4 * * *` | 14:00 | [sync-fashionbiz-inventory.ts](backend/src/jobs/sync-fashionbiz-inventory.ts) | Full sweep of FashionBiz stock |
| `0 5 * * *` | 15:00 | [sync-aussie-pacific-inventory.ts](backend/src/jobs/sync-aussie-pacific-inventory.ts) | Full sweep of AP stock |
| `0 5 * * *` | 15:00 | [refresh-seo-analytics.ts](backend/src/jobs/refresh-seo-analytics.ts) | Pull 28-day GSC + GA4 metrics into cache |
| `30 5 * * *` | 15:30 | [sync-legendlife-inventory.ts](backend/src/jobs/sync-legendlife-inventory.ts) | Legend Life stock per imported style (no-op without `LEGENDLIFE_API_TOKEN`) |
| `0 6 * * *` | 16:00 | [regenerate-tier-prices.ts](backend/src/jobs/regenerate-tier-prices.ts) | Rebuild B2B tier price-list overrides |
| `30 6 * * *` | 16:30 | [backfill-ascolour-variants.ts](backend/src/jobs/backfill-ascolour-variants.ts) | Reconcile new AS Colour colours/sizes added since last import (no-ops without API token) |
| `0 7 * * *` | 17:00 | [sync-supplier-catalogs.ts](backend/src/jobs/sync-supplier-catalogs.ts) | Add new AS Colour / FashionBiz / AP styles, hide discontinued ones, email the report (gated by `SUPPLIER_CATALOG_SYNC`) |
| `0 8 * * *` | 18:00 | [scan-stale-orders.ts](backend/src/jobs/scan-stale-orders.ts) | Flag orders not progressed in N days |
| `0 9 * * *` | 19:00 | [notify-overdue-tasks.ts](backend/src/jobs/notify-overdue-tasks.ts) | Surface overdue tasks via audit + PostHog (gated by `TASKS_OVERDUE_CRON_ENABLED`) |
| `0 22 * * *` | 08:00 next day | [send-nps-requests.ts](backend/src/jobs/send-nps-requests.ts) | Daily NPS prompt batch |
| `30 22 * * *` | 08:30 next day (weekdays) | [send-proof-reminders.ts](backend/src/jobs/send-proof-reminders.ts) | One reminder per unanswered proof round (gated by `PROOF_REMINDERS_ENABLED`) |
| `0 23 * * *` | 09:00 next day | [expire-quotes.ts](backend/src/jobs/expire-quotes.ts) | Transition `quoted` quotes past their `expires_at` to `expired` (gated by `QUOTE_EXPIRY_CRON_ENABLED`) |
| `15 23 * * *` | 09:15 next day | [send-abandoned-cart-reminders.ts](backend/src/jobs/send-abandoned-cart-reminders.ts) | Cart reminder batch |
| `30 23 * * *` | 09:30 next day | [send-reorder-reminders.ts](backend/src/jobs/send-reorder-reminders.ts) | Repeat-customer nudge |
| `45 23 * * *` | 09:45 next day | [run-report-alerts.ts](backend/src/jobs/run-report-alerts.ts) | Evaluate threshold alerts and email staff |
| `0 0 * * 1` | Mon 10:00 | [send-winback-emails.ts](backend/src/jobs/send-winback-emails.ts) | Weekly dormant-customer email |
| `0 17 * * 0` | Mon 03:00 | [audit-product-images.ts](backend/src/jobs/audit-product-images.ts) | HEAD-check every product thumbnail + gallery image; flag dead URLs as `metadata.image_audit.status = "broken"` (gated by `IMAGE_AUDIT_ENABLED`) |
| `0 19 * * 0` | Mon 05:00 | [repair-supplier-images.ts](backend/src/jobs/repair-supplier-images.ts) | Self-heal supplier CDN rot: AS Colour repair + website scrape + storefront cache purge (gated by `IMAGE_AUTO_REPAIR_ENABLED`) |
| `0 22 * * *` | daily 08:00 (runs on 2nd only) | [send-monthly-digest.ts](backend/src/jobs/send-monthly-digest.ts) | Internal monthly performance digest. Daily cron gated to the 2nd in-handler — a monthly `0 22 2 * *` cron overflows Node's setTimeout (>24.85 days → 1ms → tight loop). |

Cron jobs that depend on optional integrations (AS Colour, FashionBiz, AP, AusPost, PostHog, Google) no-op silently when their token/key env vars are unset.

## Subscribers — at-a-glance

| Subscriber | Event | Purpose |
| --- | --- | --- |
| [order-placed.ts](backend/src/subscribers/order-placed.ts) | `order.placed` | Dispatch ORDER_PLACED email to customer + `ORDER_NOTIFICATION_EMAIL`; PostHog identify |
| [order-placed-stamp-production-stage.ts](backend/src/subscribers/order-placed-stamp-production-stage.ts) | `order.placed` | Stamp initial `production_stage = "received"` so the Phase 1 tracker renders |
| [order-placed-stamp-shipping-decision.ts](backend/src/subscribers/order-placed-stamp-shipping-decision.ts) | `order.placed` | Mirror `cart.metadata.shipping_decision` → `order.metadata` |
| [stamp-order-tax-exempt.ts](backend/src/subscribers/stamp-order-tax-exempt.ts) | `order.placed` | Snapshot customer's tax-exempt state onto the order so invoices stay correct |
| [order-shipment-created.ts](backend/src/subscribers/order-shipment-created.ts) | `order.shipment_created` | Dispatch ORDER_SHIPPED email with tracking parcels |
| [order-production-stage-changed.ts](backend/src/subscribers/order-production-stage-changed.ts) | `production_stage_changed` | Dispatch milestone email (Phase 1) |
| [order-stage-audit.ts](backend/src/subscribers/order-stage-audit.ts) | `production_stage_changed` | Append stage change to audit log + production_stage_history metadata |
| [order-stage-sync-fulfillment.ts](backend/src/subscribers/order-stage-sync-fulfillment.ts) | `production_stage_changed` | Create the Medusa fulfillment + shipment so `fulfillment_status` follows the stage (see "Fulfilment" above) |
| [order-artwork-stage-changed.ts](backend/src/subscribers/order-artwork-stage-changed.ts) | `artwork_stage_changed` | Build mockup PDF + email customer the HMAC-signed approval link |
| [order-artwork-approved-due-date.ts](backend/src/subscribers/order-artwork-approved-due-date.ts) | `artwork_stage_changed` | On `approved`, set the production due date to approval + lead time (manual dates kept) |
| [automation-on-order-placed.ts](backend/src/subscribers/automation-on-order-placed.ts) | `order.placed` | Hydrate LTV + order count, evaluate automation rules |
| [automation-on-stage-changed.ts](backend/src/subscribers/automation-on-stage-changed.ts) | `production_stage_changed` | Evaluate stage-triggered automation rules |
| [abandoned-cart-mark-converted.ts](backend/src/subscribers/abandoned-cart-mark-converted.ts) | `order.placed` | Stamp `converted_at` on matching abandoned_cart_followups |
| [newsletter-sync-on-customer-created.ts](backend/src/subscribers/newsletter-sync-on-customer-created.ts) | `customer.created` | Back-fill `marketing_consent_email` from pre-existing newsletter row |
| [invite-created.ts](backend/src/subscribers/invite-created.ts) | `invite.created` + `invite.resent` | Send SC-Prints-branded admin invite email |

## Reports + alerts + admin workspace

The admin's analytical + ops layer. Hundreds of routes; the cheat sheet below is organised by surface.

### Reports dashboard
Single admin page rendering ~50 charts driven by ~60 backend routes under [backend/src/api/admin/reports/](backend/src/api/admin/reports/). Date-range filter (presets: 7d, 30d, this/last month, last quarter), region-aware currency.

**Order loading** (`fetchOrdersForReports` in [lib/reports/orders.ts](backend/src/lib/reports/orders.ts)):
- Line metadata comes from SQL without the Studio drawings (`customizerDesign.sideLayouts`), which were 46 of 47 MB.
- The charts that load at the same moment share one load for 30 s. Those orders are frozen: a report must never change the orders it gets.
- Pass `pg` (or go through `loadOrdersOr500`), or the slow full load runs.

The storage tile's bucket walk is kept for an hour. Everything else is live.

| Component | Path |
| --- | --- |
| Reports admin page | [backend/src/admin/routes/reports/page.tsx](backend/src/admin/routes/reports/page.tsx) |
| Chart components | [backend/src/admin/components/reports/](backend/src/admin/components/reports/) |
| Shared report utils (palette, date-range, CSV) | [backend/src/admin/lib/reports/](backend/src/admin/lib/reports/) |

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
| Module | [backend/src/modules/report-alert/](backend/src/modules/report-alert/) |
| Evaluator + runner | [backend/src/services/report-alerts/](backend/src/services/report-alerts/) |
| Nightly job (`45 23 * * *`) | [backend/src/jobs/run-report-alerts.ts](backend/src/jobs/run-report-alerts.ts) |
| Admin REST | [backend/src/api/admin/reports/alerts/](backend/src/api/admin/reports/alerts/) |
| Email template | [backend/src/modules/email-notifications/templates/threshold-alert.tsx](backend/src/modules/email-notifications/templates/threshold-alert.tsx) |

Each alert has comparator + threshold + cooldown days. `last_value` is always written; `last_fired_at` only when alert fires (cooldown enforces). UI shows "still breaching" via `last_value`.

### Report annotations
Pin date-stamped notes (label + description + colour) over time-series charts. Apply globally to all charts that opt in.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/report-annotation/](backend/src/modules/report-annotation/) |
| Admin REST | [backend/src/api/admin/reports/annotations/](backend/src/api/admin/reports/annotations/) |

### Jobs workspace — the Jobs list, the Job page, attention (2026-10-21, Jobs list 2026-10-27)
The staff-facing consolidation from [Docs/ADMIN_WORKFLOW_CONSOLIDATION_2026_10.md](Docs/ADMIN_WORKFLOW_CONSOLIDATION_2026_10.md), then [Docs/ADMIN_JOBS_LIST_2026_10.md](Docs/ADMIN_JOBS_LIST_2026_10.md). A **job** is a read model over a quote and/or its order — no table. **Every enquiry is a job from the moment it lands**: the contact form creates a `new` quote (`startJobFromEnquiry`), as BYO / POA / cart quote requests already did. `/app/jobs` is the one list, with folders (New, Quoting, Quote sent, Payment, Artwork, Blanks, Production, Done, Lost; "Needs us" by default). It replaced Today, the Quotes list, Enquiries and Production's stage list; Open carts moved under Customers.

| Component | Path |
| --- | --- |
| Job state: phase steps, waiting-on, the ONE next action (pure, tested, admin-safe) | [backend/src/lib/job-state.ts](backend/src/lib/job-state.ts) |
| Folder rules: `queueFor` (pure, tested; New = a `new` quote nobody has emailed or logged a call on) | [backend/src/lib/job-today.ts](backend/src/lib/job-today.ts) |
| Read-model types served to the admin | [backend/src/lib/job-view.ts](backend/src/lib/job-view.ts) |
| Builder (`getJob`: quote + order + customer + owner + money/links + lines + tasks + unified activity) | [backend/src/services/jobs/build.ts](backend/src/services/jobs/build.ts) |
| List builder (open jobs + Done / Lost from the last 90 days, 60 s in-process cache) | [backend/src/services/jobs/today.ts](backend/src/services/jobs/today.ts) |
| Enquiry → job (contact form, "Start job", backfill script) | [backend/src/services/jobs/start-from-enquiry.ts](backend/src/services/jobs/start-from-enquiry.ts) · [backfill-enquiry-jobs.ts](backend/src/scripts/backfill-enquiry-jobs.ts) |
| `GET /admin/jobs` (the list) · `GET /admin/jobs/:id` · `POST /admin/jobs/:id/reply` | [backend/src/api/admin/jobs/](backend/src/api/admin/jobs/) |
| `raiseAttention` — THE way to flag a job (task for the owner, audit, staff email, PostHog; one open task per job+kind) | [backend/src/services/attention/notify.ts](backend/src/services/attention/notify.ts) |
| Accepted-quote-without-order sweep (inside the daily stale scan, not gated) | [backend/src/services/attention/accepted-quotes.ts](backend/src/services/attention/accepted-quotes.ts) |
| Inbound email → job activity + attention (Resend `email.received` on `/hooks/resend`; generic `/hooks/inbound-email`) | [backend/src/services/inbound-email/record.ts](backend/src/services/inbound-email/record.ts) + [backend/src/lib/order-inbox-alias.ts](backend/src/lib/order-inbox-alias.ts) |
| Inbound attachments → R2, links on the email in the diary (Resend route only; small inline images = signatures, skipped; runnable types and files over 50 MB named as "Not saved") | [backend/src/services/inbound-email/attachments.ts](backend/src/services/inbound-email/attachments.ts) |
| Delivery address on quote → order conversion | [backend/src/lib/delivery-address.ts](backend/src/lib/delivery-address.ts) + `shippingAddress`/`pickup` args of `convertQuoteToOrder` |
| Job window (header, phase strip, action bar, sections Lines / Quote / Artwork / Production / Delivery / Owner & CC, diary column). Opens beside the Jobs list at `/app/jobs?job=<id>` (list hidden below 2xl); `?pricer=1` opens the Job pricer over it in a FocusModal (`QuotePricerPage` with `onDone`). Classic view was removed 2026-10-27 | [backend/src/admin/components/job/job-panel.tsx](backend/src/admin/components/job/job-panel.tsx) · loader [use-job.ts](backend/src/admin/components/job/use-job.ts) · `pricerHref` in [nav.tsx](backend/src/admin/lib/nav.tsx) |
| Line grouping (one row per garment + colour) · folders, late / at-risk against `needed_by` | [backend/src/lib/job-lines.ts](backend/src/lib/job-lines.ts) · [backend/src/lib/job-today.ts](backend/src/lib/job-today.ts) |
| Next-action runner shared by the panel and the Jobs list | [backend/src/admin/components/job/actions.ts](backend/src/admin/components/job/actions.ts) |
| The former order widgets, mounted inside the sections / action-bar drawers (own fetches kept; never add their data to `getJob`, the list calls it per job) | [backend/src/admin/components/job/widgets/](backend/src/admin/components/job/widgets/) |
| One-line "Job #N · phase · next · Open job →" bar on Medusa's order page (`order.details.before`; no redirect — refunds / edits / cancel stay on that page) | [backend/src/admin/widgets/order-job-panel.tsx](backend/src/admin/widgets/order-job-panel.tsx) |
| `/app/jobs` (list, `?folder=` / `?new=1`) · `/app/jobs/:id` · New job drawer | [backend/src/admin/routes/jobs/page.tsx](backend/src/admin/routes/jobs/page.tsx) · [backend/src/admin/routes/jobs/[id]/page.tsx](backend/src/admin/routes/jobs/[id]/page.tsx) · [new-quote-drawer.tsx](backend/src/admin/components/quote/new-quote-drawer.tsx) |

**Rules**: extend the next-action logic in `job-state.ts`, never in the UI. Queues come from `queueFor` in `job-today.ts` (next action / tracks), never from `phase`. Staff links go to `/app/jobs/:id`, never `/app/orders/:id` or `/app/quotes?id=`. `POST /admin/quotes/:id` takes `expected_updated_at` and 409s (`quote_changed`) on a stale save — send it from any new line/metadata editor. Plan + status: [Docs/ADMIN_JOB_WINDOW_2026_10.md](Docs/ADMIN_JOB_WINDOW_2026_10.md). Flag a job with `raiseAttention`, never with ad-hoc `createTasks`. Don't recreate order widgets under `src/admin/widgets/` — they'd double-render. Every customer email about a job sets `replyTo` to `orderInboxAddress(orderId)` / `quoteInboxAddress(quoteId)` (falls back to `SUPPORT_REPLY_TO_EMAIL` while `ORDER_INBOX_DOMAIN` is unset). Inbound email is live (2026-10-26: `ORDER_INBOX_DOMAIN=jobs.scprints.com.au`, Resend receiving domain + webhook). A reply from our own domain (same as `RESEND_FROM_EMAIL`, i.e. staff answering from Gmail via the enquiry email's two-address reply-to) is recorded as our email, not the customer's (`isStaffSender`); a reply matching no job is forwarded to `CONTACT_NOTIFICATION_EMAIL`.

**Sidebar** (Phase 3): `nested: "/orders" | "/products" | "/customers"` on existing pages (Medusa only allows those core parents); custom parents (`routes/storefront/`, `routes/setup/`) nest children by file path; `rank` orders siblings; children of a core-nested page are dropped. **Stock Medusa only shows a group's children while you are inside that group** — which hid 15 pages the day Phase 3 shipped. The dashboard patch ([backend/patches/@medusajs__dashboard@2.23.2.patch](backend/patches/@medusajs__dashboard@2.23.2.patch), `NavItem` in `chunk-LRXBYYRH.mjs`) keeps a group open when it is an extension parent or has extension children (`alwaysOpen`). Carry that hunk forward on every Medusa bump, or every nested page disappears again. Moved pages keep a redirect stub at the old URL ([backend/src/admin/components/redirect-page.tsx](backend/src/admin/components/redirect-page.tsx)) — keep them, emails and cmd-K link there. `/app/today`, `/app/quotes` (`?id=` → the job's Quote section, `?new=1` → New job), `/app/enquiries` and `/app/contact-submissions` redirect into Jobs; Open carts is `/app/open-carts` (Customers); Fulfillment has no sidebar entry (never used) but its page stays; Dropship (`/app/dropship`) = AS Colour / Aussie Pacific / bottle-shop tabs; the Job pricer has no sidebar entry (it opens over the job; `/app/quote-pricer` still works for now). `/app/jobs/:id` forwards to `/app/jobs?job=<id>`. **Sidebar order** is a saved layout-editor default (zone `sidebar`, keys `core:Searchbar` / `core:nav:/jobs` / `core:nav:/pos` with negative `order`; everything else sits at 0 in natural order) — a row in `layout_configuration`, not code. Jobs and POS are top-level routes; a personal layout a user saves overrides it.

### Send to DSP (outsourced screen print / Supacolour → DSP's printIQ)
DSP (our screen-print + Supacolour supplier) runs printIQ, which has no file import for outside customers, so their staff key every job by hand. Order page → Production → **Send to DSP** emails them the job, built entirely from the **order** with nothing for staff to fill in:
- **Attached:** an art-proof PDF stamped onto DSP's own template ([backend/src/assets/dsp/art-proof-template.pdf](backend/src/assets/dsp/art-proof-template.pdf), their `J00000_ARTPROOF`), one page per position.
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
| Pure pack builder + job text (unit-tested) | [backend/src/lib/dsp-job.ts](backend/src/lib/dsp-job.ts) |
| Data gathering from the order | [backend/src/services/dsp-pack/build.ts](backend/src/services/dsp-pack/build.ts) |
| Template stamper (pdf-lib; coordinates measured off the template) | [backend/src/services/dsp-pack/pdf.ts](backend/src/services/dsp-pack/pdf.ts) |
| `GET /admin/jobs/:id/dsp-pack` (`?format=pdf` = proof) · `POST` = send | [backend/src/api/admin/jobs/[id]/dsp-pack/route.ts](backend/src/api/admin/jobs/[id]/dsp-pack/route.ts) |
| Order page panel | [backend/src/admin/components/job/dsp-pack.tsx](backend/src/admin/components/job/dsp-pack.tsx) |

If DSP changes their template, replace the PDF and re-measure the `X()/Y()` pixel coordinates in `pdf.ts`.

### System map
Lazy-loaded Mermaid diagrams of stage flow, staff lanes, data ownership.

| Component | Path |
| --- | --- |
| Admin page | [backend/src/admin/routes/system-map/page.tsx](backend/src/admin/routes/system-map/page.tsx) |
| Chunk-reload safety widget | [backend/src/admin/widgets/chunk-reload-guard.tsx](backend/src/admin/widgets/chunk-reload-guard.tsx) |

The guard listens for 11 chunk-load-error signatures, debounces reloads via `sessionStorage` (key `LAST_RELOAD_KEY`), min 15s between reload attempts.

### Help admin page
Embedded staff guide reference (start-here, widget descriptions, keyboard shortcuts, integration walkthroughs). Source content tracked in `/Docs/STAFF_GUIDE.md`.

| Component | Path |
| --- | --- |
| Admin page | [backend/src/admin/routes/setup/help/page.tsx](backend/src/admin/routes/setup/help/page.tsx) (`/app/setup/help`; `/app/help` redirects) |

### Admin workspace module (cross-cutting admin state)
Centralises persistent admin state: customer tags + notes, order comments, audit log, admin bookmarks, presence, status banner.

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/admin-workspace/](backend/src/modules/admin-workspace/) |
| Migrations (4 over time) | [Migration20260516000000.ts](backend/src/modules/admin-workspace/migrations/Migration20260516000000.ts), [...100000](backend/src/modules/admin-workspace/migrations/Migration20260516100000.ts), [...200000](backend/src/modules/admin-workspace/migrations/Migration20260516200000.ts), [Migration20260622000000.ts](backend/src/modules/admin-workspace/migrations/Migration20260622000000.ts) |
| Bookmarks REST | [backend/src/api/admin/admin-workspace/bookmarks/](backend/src/api/admin/admin-workspace/bookmarks/) |
| Presence REST | [backend/src/api/admin/admin-workspace/presence/](backend/src/api/admin/admin-workspace/presence/) |
| Search REST | [backend/src/api/admin/admin-workspace/search/](backend/src/api/admin/admin-workspace/search/) |
| Status banner REST | [backend/src/api/admin/admin-workspace/status-banner/](backend/src/api/admin/admin-workspace/status-banner/) |
| Automation-rules REST (shared with the rules engine) | [backend/src/api/admin/admin-workspace/automation-rules/](backend/src/api/admin/admin-workspace/automation-rules/) |
| Command palette | [backend/src/admin/widgets/cmd-k-palette.tsx](backend/src/admin/widgets/cmd-k-palette.tsx) |
| Keyboard shortcuts overlay | [backend/src/admin/widgets/keyboard-shortcuts.tsx](backend/src/admin/widgets/keyboard-shortcuts.tsx) |
| Status banner display | [backend/src/admin/widgets/status-banner.tsx](backend/src/admin/widgets/status-banner.tsx) |

**Status banner**: severities `info` / `warning` / `critical`, optional `expires_at`. Dismiss state lives in `localStorage` (`sc:status_banner_dismissed_id`) — one-shot per banner per browser session.

### Config endpoint for cross-domain admin links
| Component | Path |
| --- | --- |
| Read-only `{storefront_url, country_code}` | [backend/src/api/admin/scp-config/route.ts](backend/src/api/admin/scp-config/route.ts) |

### Product data hub
One admin page consolidating five spreadsheet/import workflows into tabs: import-new, update-existing, bulk-delete, types-and-tags, plus per-supplier importer tabs (AS Colour, FashionBiz, AP).

| Component | Path |
| --- | --- |
| Product data hub | [backend/src/admin/routes/product-data/page.tsx](backend/src/admin/routes/product-data/page.tsx) |
| Spreadsheet-sync (import) | [backend/src/admin/routes/product-data/tabs/spreadsheet-sync.tsx](backend/src/admin/routes/product-data/tabs/spreadsheet-sync.tsx) |
| Spreadsheet-sync (update) | [backend/src/admin/routes/product-data/tabs/spreadsheet-sync-update.tsx](backend/src/admin/routes/product-data/tabs/spreadsheet-sync-update.tsx) |
| Bulk-delete | [backend/src/admin/routes/product-bulk-delete/page.tsx](backend/src/admin/routes/product-bulk-delete/page.tsx) |
| Types & tags manager | [backend/src/admin/routes/product-type-tag-manage/page.tsx](backend/src/admin/routes/product-type-tag-manage/page.tsx) |
| Per-supplier importer UIs | [backend/src/admin/routes/ascolour-import/](backend/src/admin/routes/ascolour-import/), [fashionbiz-import/](backend/src/admin/routes/fashionbiz-import/), [aussie-pacific-import/](backend/src/admin/routes/aussie-pacific-import/) |
| Spreadsheet sync libs | [spreadsheet-sync-brands.ts](backend/src/admin/lib/spreadsheet-sync-brands.ts), [-categories.ts](backend/src/admin/lib/spreadsheet-sync-categories.ts), [-import.ts](backend/src/admin/lib/spreadsheet-sync-import.ts), [-preview.ts](backend/src/admin/lib/spreadsheet-sync-preview.ts), [-tags.ts](backend/src/admin/lib/spreadsheet-sync-tags.ts), [-update-import.ts](backend/src/admin/lib/spreadsheet-sync-update-import.ts) |
| CSV import / export helpers | [csv-import.ts](backend/src/admin/lib/csv-import.ts) + [csv-export.ts](backend/src/admin/lib/csv-export.ts) |

**Broken-image audit** (Browse & manage). The "Missing image" data-quality flag only checks `product.thumbnail` is a non-empty *string* — it never loads the URL, so a populated-but-dead thumbnail (supplier CDN rotated the file, a scraped/guessed URL was wrong, hotlinking blocked, R2 object GC'd) renders a broken icon yet reads as "has image". The separate **"Broken image"** flag catches those: a periodic scan HEAD-checks each thumbnail (HEAD, with a ranged-GET fallback for HEAD-hostile hosts) and stamps `metadata.image_audit.status = "broken"`; the filter + an orange "Broken image" badge in the data-quality column read that stamp. The scan only writes products whose broken-ness *changed* (no first-run reindex storm over the healthy catalog). Combine with a Brand filter to sweep one supplier's range. All the data-quality flags run in SQL over every matching product (`missingProductsQuery`); until 27 Nov 2026 they checked only the newest 600.

| Component | Path |
| --- | --- |
| Liveness check + classifiers (unit-tested) | [backend/src/services/image-audit/check.ts](backend/src/services/image-audit/check.ts) |
| Scan runner + in-process state | [backend/src/services/image-audit/run.ts](backend/src/services/image-audit/run.ts) |
| Weekly cron (`0 17 * * 0`, gated by `IMAGE_AUDIT_ENABLED`) | [backend/src/jobs/audit-product-images.ts](backend/src/jobs/audit-product-images.ts) |
| On-demand trigger + status (background fire-and-forget) | [backend/src/api/admin/products-manager/image-audit/route.ts](backend/src/api/admin/products-manager/image-audit/route.ts) |
| Filter + badge wiring | `broken_image` flag in [backend/src/api/admin/products-manager/list/route.ts](backend/src/api/admin/products-manager/list/route.ts) + [products-manager-tab.tsx](backend/src/admin/routes/product-data/components/products-manager-tab.tsx) + ["Scan images" control](backend/src/admin/routes/product-data/components/image-scan-control.tsx) |

**Scope (v2, 2026-06-10)**: checks the thumbnail **and every gallery image** — per-colour CDN rot leaves the thumbnail healthy while that colour's PDP gallery + customizer canvas break, so thumbnail-only auditing misses the failure mode that actually bites. Stamps `broken_count` + `broken_urls` (capped at 20) alongside `status`. Emits a `image_audit_completed` PostHog event per run.

**Self-heal cron** ([backend/src/jobs/repair-supplier-images.ts](backend/src/jobs/repair-supplier-images.ts), `0 19 * * 0`, gated by `IMAGE_AUTO_REPAIR_ENABLED`): runs `repair-ascolour-images` (removes confirmed-dead URLs, recovers live size-variants) + `scrape-ascolour-website-images` (append-only fill from ascolour.com) and purges the storefront product cache — so supplier CDN rot is repaired automatically every week instead of by a human after a customer finds it. Both scripts are idempotent + skip-healthy; all writes go through the `writeProductImages` guard.

### Export widgets (CSV download from list pages)
| Widget | Purpose |
| --- | --- |
| [orders-export-csv.tsx](backend/src/admin/widgets/orders-export-csv.tsx) | Order list snapshot |
| [product-tags-export-csv.tsx](backend/src/admin/widgets/product-tags-export-csv.tsx) | Catalog tags |
| [product-types-export-csv.tsx](backend/src/admin/widgets/product-types-export-csv.tsx) | Catalog types |
| [products-import-template-export.tsx](backend/src/admin/widgets/products-import-template-export.tsx) | Empty product-import CSV template |
| [variant-bulk-pricing.tsx](backend/src/admin/widgets/variant-bulk-pricing.tsx) | Per-variant bulk-pricing ladder editor |
| [variant-bulk-aggregation-flag.tsx](backend/src/admin/widgets/variant-bulk-aggregation-flag.tsx) | Mark a variant as a "bulk aggregator" for ladder display |
| [variant-weights.tsx](backend/src/admin/widgets/variant-weights.tsx) | Per-variant weight (shipping-rate inputs) |

### Misc admin widgets
| Widget | Purpose |
| --- | --- |
| [product-brand.tsx](backend/src/admin/widgets/product-brand.tsx) | Brand picker on product detail (see "Brands" section) |
| [product-ai-description.tsx](backend/src/admin/widgets/product-ai-description.tsx) | AI copy widget on product detail |

## Storefront layout map

### Account dashboard sub-pages
All under [storefront/src/app/[countryCode]/(main)/account/@dashboard/](storefront/src/app/[countryCode]/(main)/account/@dashboard/):

| Page | Source | Status |
| --- | --- | --- |
| `profile/` | Medusa starter | stock |
| `addresses/` | Medusa starter | stock |
| `orders/` | Custom (Medusa starter + tracking + reorder) | custom |
| `designs/` | Phase 2 (saved designs) | custom |
| `wishlist/` | Wishlist module | custom |
| `group-orders/` | Group-order module | custom |
| `organisations/` | Organisation module | custom |

### Standalone routes outside primary nav
These routes exist but aren't linked from the main nav. Some are intentional landing pages, some are animation/3D sandboxes kept on hand for reference. Audit before assuming any of them can be safely deleted — `particle-logo/` in particular is active work.

| Path | Notes |
| --- | --- |
| `[countryCode]/test/animation-widgets/` | Widget animation sandbox |
| `[countryCode]/test/button-animations/` | Button interaction tests |
| `[countryCode]/(main)/particle-logo/`, `particle-threejs/`, `particle-flow/` | Tsparticles + Three.js sandboxes (`particle-logo/` is active work) |
| `[countryCode]/(main)/old-hero/` | Legacy hero — superseded by current home hero |
| `[countryCode]/(main)/jungle-scene/`, `space-hero/` | Animation isolation tests |
| `[countryCode]/(main)/block-hero/`, `city-hero/` | Three.js block/city hero A/B candidates (noindex) |
| `[countryCode]/(main)/sandbox/` | **Animation Lab** — consolidated index of all 14 animation/dev routes grouped into 5 categories (Wordmark animations, Home hero candidates, Scenes & environments, UI labs, Personal). `noindex,nofollow`. Linked from the footer Quick Links as "Sandbox". |

## Tests

- **Backend**: `cd backend && pnpm test` — Jest with `@swc/jest`. Existing tests in `src/services/customizer-render/__tests__/` and `src/lib/__tests__/`.
- **Storefront**: `cd storefront && pnpm test` — Jest with `@swc/jest`. Test files colocated as `*.spec.ts` next to source.
- **Sync checks**: `pnpm check-sync` runs all four — `check-production-stage-sync`, `check-customer-tiers-sync`, `check-dtf-pricing-sync`, `check-embroidery-pricing-sync`. Wire into CI to catch hand-mirror drift.
- **E2E**: `cd storefront && pnpm test-studio` — Playwright journeys in `e2e-studio/` (the Medusa starter suite in `e2e/` was deleted 5 Dec 2026: it could not run).
- **Portal checks**: `pnpm test:portal` (repo root) — 438 API checks of the organisation portal (members, tiers, range, on-account checkout, cost centres, POs, approvals, held stock, allowances, group orders, team stores, passwords) against a throwaway copy: embedded Postgres + a local backend with every live key blanked ([scripts/portal-e2e/](scripts/portal-e2e/), ~8 min, stops if port 9000 is busy). **Run it before every backend deploy that touches portal code, and add a check with every portal bug fix.** When behaviour changes on purpose, change the check in the same commit: four had gone stale within three days.
- **Portal browser journey**: [storefront/e2e-studio/portal.spec.ts](storefront/e2e-studio/portal.spec.ts) runs with the Studio journeys (every deploy + nightly): sign in → organisation → Our range → cart → checkout up to Review. It never places the order. Needs GitHub secrets `PORTAL_TEST_EMAIL` / `PORTAL_TEST_PASSWORD` (skips without them) and the permanent test organisation "SC Prints Portal Test" (on account, one saved address, one range design): never delete it.
- **Portal errors**: the nightly site check ([scripts/site-check/errors.mjs](scripts/site-check/errors.mjs)) fails, and so emails, when PostHog records an error, rage click or stalled page on `/account`, `/checkout` or `/allowance`.

Tests written for the four-phase work:
- [storefront/src/modules/customizer/lib/dpi.spec.ts](storefront/src/modules/customizer/lib/dpi.spec.ts) — DPI math + thresholds
- [storefront/src/modules/customizer/lib/build-metadata.spec.ts](storefront/src/modules/customizer/lib/build-metadata.spec.ts) — `CustomizerMetadata` builder helper
- [backend/src/lib/__tests__/production-stage.spec.ts](backend/src/lib/__tests__/production-stage.spec.ts) — Stage list, milestone mapping, email triggers
- [backend/src/api/admin/orders/[id]/production-stage/__tests__/route.spec.ts](backend/src/api/admin/orders/[id]/production-stage/__tests__/route.spec.ts) — Stage-update route handler (mocked scope)

## Key conventions

### GST: prices are GST-INCLUSIVE (HOLD cutover, 2026-07-31)

**Every retail amount in the system is inc-GST**: variant price rows, tier price lists, `bulk_pricing` metadata, shipping bands, decoration/embroidery rate cards, quote line prices, POS overrides. The AUD price preference is `is_tax_inclusive: true` — Medusa extracts the embedded GST (÷11) for tax lines instead of adding 10% on top. Supplier **costs stay ex-GST** (`cost_price_ex_gst_minor`); the ladder's `cost × 1.10` converts the supplier's ex-GST trade price into the GST-inclusive cash SC Prints pays (their invoice adds GST) before the margin is applied — it is NOT sales GST.

Rules: staff enter **inc-GST** numbers everywhere (admin prices, POS, quotes, spreadsheet price columns). Storefront labels say "inc GST"; totals components show inclusive figures with an informational "Includes GST" row — never add tax on top of a displayed price. Cutover script (idempotent, `ROLLBACK=1` supported): [backend/src/scripts/set-aud-prices-tax-inclusive.ts](backend/src/scripts/set-aud-prices-tax-inclusive.ts). Full scope/rationale: [Docs/GST_INC_PRICING_SCOPE.md](Docs/GST_INC_PRICING_SCOPE.md). (Supplier-importer docs elsewhere in this file that mention ex-GST refer to COSTS — still correct.)

### Production-stage sync (Phase 1)
Backend = canonical. Edit `backend/src/lib/production-stage.ts` first, then mirror to `storefront/src/modules/order/lib/production-stage.ts`. Run `pnpm check-production-stage-sync` to validate. Wire the script into CI to enforce.

### `CustomizerMetadata` is the cart/design payload (Phases 2-4)
Defined in [storefront/src/modules/customizer/lib/types.ts](storefront/src/modules/customizer/lib/types.ts). Carries `version: 2`, `type: "fabric_customizer"`, side layouts, print area, sizes, pricing, artifacts, optional vectorization flag. Built via `buildCustomizerMetadataBase()` in [storefront/src/modules/customizer/lib/build-metadata.ts](storefront/src/modules/customizer/lib/build-metadata.ts) — use this single helper for any new flow that creates this shape; don't inline-build.

### Admin navigation: in-app only (2026-10-27)
Links between our admin pages go through Medusa's router, never a page load: use `AppLink` (drop-in for `<a href>`) and `useGo()` (for `window.location.href = …` jumps) from [backend/src/admin/lib/nav.tsx](backend/src/admin/lib/nav.tsx). Both take the full `/app/…` path and fall back to a normal load for anything else (storefront, files, mailto, `target="_blank"`). A plain `<a href="/app/…">` reloads the ~10 MB admin, which is what made moving between pages feel disjointed. Because pages now stay mounted between hops, read ids from the router (`useParams` / `useSearchParams`), never `window.location` once at mount, and key per-record panels by id (`<JobPanel key={job.id}>`, the pricer by `?quote=`). Rewriting the address bar yourself must pass `window.history.state`, not `null`, or the router loses that entry's back-button state. `react-router-dom` is a direct backend dependency pinned to the dashboard's exact version; a second copy would make every link throw.

### Admin widget injection zones
- `order.details.before`: the **job panel** (`order-job-panel.tsx`) plus the stale badge, presence heartbeat and recently-viewed tracker. Everything else that used to stack in `order.details.after` / `side.after` is a component under `admin/components/job/widgets/` rendered inside the panel's tabs — add new order-page UI there (as a tab section), not as a new zone widget.
- Multiple widgets in the same zone stack vertically.

### Never load the whole catalogue through query.graph in a request
Hydrating thousands of products with relations blocks the Node event loop, and the whole site stops answering: 33 s (shop menu, 25 Nov 2026) and 64 s (Shop categories health, 27 Nov). In a route, count or check in SQL through `PG_CONNECTION` (pattern: [shop-categories/health](backend/src/api/admin/shop-categories/health/route.ts), [taxonomy-audit](backend/src/api/admin/taxonomy-audit/route.ts)); query.graph is fine for one page of products.

### Auth on store routes
Store routes under `/store/customers/me/*` are auto-protected by Medusa's core `authenticate("customer", ["session", "bearer"])` middleware. Inside the route, read the customer ID via `req.auth_context.actor_id`. Treat cross-customer lookups as 404 (not 403) so customer IDs aren't enumerable.

### Server-side rendering for print files
The `customizer-render` service ([backend/src/services/customizer-render/](backend/src/services/customizer-render/)) handles all print/mockup PNG generation via Sharp. Do **not** generate high-res print files in the browser — it crashes mobile Safari and exposes source assets.

### CRM audit log (Phase 5+)
Polymorphic `audit_log` table in [backend/src/modules/admin-workspace/models/audit-log.ts](backend/src/modules/admin-workspace/models/audit-log.ts) is the per-entity activity trail behind the customer-journey widget, the order audit endpoint, and the future organisation activity tab. **Always call** `writeAudit({ container, entity, entity_id, action, actor_id?, actor_email?, details? })` from [backend/src/lib/audit-log.ts](backend/src/lib/audit-log.ts) — it standardises the vocabulary (`AUDIT_ENTITY` / `AUDIT_ACTION` constants in [backend/src/lib/audit-entities.ts](backend/src/lib/audit-entities.ts)), swallows + logs failures so a broken audit row never kills the caller, and mirrors to PostHog as `audit_log_written`. Subscribers that already use it: `order-stage-audit.ts`. Routes that already use it: customer tags/notes CRUD, organisation members add/remove, order watchers, automation rules evaluator.

### CRM marketing-email gate (Phase 5+)
Every marketing-email send path **must** call `shouldSendMarketingEmail({ container, email, customer_id?, template_kind })` from [backend/src/lib/marketing-email.ts](backend/src/lib/marketing-email.ts) before invoking the notification module. Returns `{ ok: false, reason: "consent_false" | "suppressed_global" | "suppressed_stream" | "no_email" }` to block, `{ ok: true }` to proceed. Composes a `customer.metadata.marketing_consent_email` check with the (Phase 8) `email_suppression` table — the suppression check is gated by `EMAIL_SUPPRESSION_TABLE_ENABLED` so this helper is safe to deploy before the table exists. Emits `marketing_email_skipped` PostHog event on block so the dashboard can surface "we skipped N emails today due to X". `template_kind` is one of `cart_reminder | reorder_reminder | winback | monthly_digest | nps_request`.

### Quote expiry cron (Phase 5)
[backend/src/jobs/expire-quotes.ts](backend/src/jobs/expire-quotes.ts) runs daily at 23:00 UTC (`0 23 * * *`). Walks `quote.status = "quoted"` rows whose `expires_at` is past and transitions them to `"expired"`, appending a `QuoteEvent` (`type: status_changed`) and an `audit_log` row. Opt-in via `QUOTE_EXPIRY_CRON_ENABLED=true`. Selection logic lives in [backend/src/services/quote/expire.ts](backend/src/services/quote/expire.ts) as a pure function so it can be unit-tested without the DB.

### Customer & order ownership (Phase 6)
Every customer and every order can have an "owner" (a Medusa admin User). Owner inheritance: when an order is placed, the `order-placed-stamp-owner` subscriber copies the customer's existing owner; if the customer has no owner, it falls back to `pickNextOwner()` (rotation-based) and stamps both the customer and order with the picked user. Gated by `OWNER_AUTOSTAMP_ENABLED=true`.

| Component | Path |
| --- | --- |
| Assignment entity | [backend/src/modules/admin-workspace/models/crm-owner-assignment.ts](backend/src/modules/admin-workspace/models/crm-owner-assignment.ts) |
| Rotation entity | [backend/src/modules/admin-workspace/models/crm-owner-rotation.ts](backend/src/modules/admin-workspace/models/crm-owner-rotation.ts) |
| Migration | [backend/src/modules/admin-workspace/migrations/Migration20270101000000.ts](backend/src/modules/admin-workspace/migrations/Migration20270101000000.ts) |
| Customer↔owner link (isList:false) | [backend/src/links/customer-owner.ts](backend/src/links/customer-owner.ts) |
| Order↔owner link (isList:false) | [backend/src/links/order-owner.ts](backend/src/links/order-owner.ts) |
| Helpers (setOwner / getOwner / clearOwner / pickNextOwner) | [backend/src/lib/crm-owners.ts](backend/src/lib/crm-owners.ts) |
| Admin REST — customer owner | [backend/src/api/admin/customers/[id]/owner/route.ts](backend/src/api/admin/customers/[id]/owner/route.ts) |
| Admin REST — order owner | [backend/src/api/admin/orders/[id]/owner/route.ts](backend/src/api/admin/orders/[id]/owner/route.ts) |
| Admin REST — rotation CRUD | [backend/src/api/admin/rotation/route.ts](backend/src/api/admin/rotation/route.ts) |
| Auto-stamp subscriber | [backend/src/subscribers/order-placed-stamp-owner.ts](backend/src/subscribers/order-placed-stamp-owner.ts) |
| Customer owner widget | [backend/src/admin/widgets/customer-owner.tsx](backend/src/admin/widgets/customer-owner.tsx) |
| Order owner widget | [backend/src/admin/widgets/order-owner.tsx](backend/src/admin/widgets/order-owner.tsx) |
| Owner picker (reusable) | [backend/src/admin/components/owner-picker.tsx](backend/src/admin/components/owner-picker.tsx) |
| Rotation admin page | [backend/src/admin/routes/rotation/page.tsx](backend/src/admin/routes/rotation/page.tsx) |

**Rotation algorithm**: enabled rows are picked in order of oldest `last_picked_at` (or null = never picked) first, with `position` as tiebreaker. The picked row's `last_picked_at` is updated on each pick so subsequent calls rotate fairly. Toggling `enabled=false` pauses a teammate without losing rotation history (re-enabling resumes where they left off).

**Manual assignment always wins over rotation**. Setting an owner via the widgets or REST API never gets overridden by the subscriber — the subscriber only acts when the order has no existing owner.

**Quote `assigned_to`** is a parallel concept (the staff person responding to a quote) — separate from the customer/order owner. Phase 6 doesn't unify them; that's deferred to a follow-up because quote workflows can legitimately have a different person from the long-term account owner.

### Tasks system (Phase 7)
Staff to-do list. Each task has a single assignee, optional anchors (customer / order / quote / organisation), due_at, priority, status. Visible at `/app/tasks` with three buckets — Today / Overdue / All — filtered to the logged-in admin via `req.auth_context.actor_id`. Daily 09:00 UTC cron writes audit + PostHog events for tasks that stay overdue (delivery to email/Slack is deferred to a follow-up).

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/task/](backend/src/modules/task/) |
| Model | [backend/src/modules/task/models/task.ts](backend/src/modules/task/models/task.ts) |
| Migration | [backend/src/modules/task/migrations/Migration20270201000000.ts](backend/src/modules/task/migrations/Migration20270201000000.ts) |
| Module registration | [backend/medusa-config.js](backend/medusa-config.js) (look for `./src/modules/task`) |
| Customer↔tasks link (isList:true) | [backend/src/links/customer-tasks.ts](backend/src/links/customer-tasks.ts) |
| Order↔tasks link (isList:true) | [backend/src/links/order-tasks.ts](backend/src/links/order-tasks.ts) |
| Quote↔tasks link (isList:true) | [backend/src/links/quote-tasks.ts](backend/src/links/quote-tasks.ts) |
| Organisation↔tasks link (isList:true) | [backend/src/links/organisation-tasks.ts](backend/src/links/organisation-tasks.ts) |
| Admin REST — list + create | [backend/src/api/admin/tasks/route.ts](backend/src/api/admin/tasks/route.ts) |
| Admin REST — task detail | [backend/src/api/admin/tasks/[id]/route.ts](backend/src/api/admin/tasks/[id]/route.ts) |
| Admin REST — my queue | [backend/src/api/admin/tasks/mine/route.ts](backend/src/api/admin/tasks/mine/route.ts) |
| Selection logic (pure) | [backend/src/services/tasks/build-candidates.ts](backend/src/services/tasks/build-candidates.ts) |
| Overdue cron | [backend/src/jobs/notify-overdue-tasks.ts](backend/src/jobs/notify-overdue-tasks.ts) |
| Admin page | [backend/src/admin/routes/tasks/page.tsx](backend/src/admin/routes/tasks/page.tsx) |

**Statuses**: `open | in_progress | done | cancelled`. Setting status to `done` or `cancelled` stamps `completed_at` + `completed_by`; flipping back clears them.

**Priorities**: `low | normal | high | urgent` — rendered as coloured badges in the admin page.

**Idempotency for overdue notification**: each task has a `last_overdue_notified_at` column. The cron skips rows that have been notified within the past 23h (one-per-day cadence). Selection logic is a pure function — `selectOverdueForNotification(rows, now)` — tested without the DB.

**Denormalised anchor columns alongside module links** (CLAUDE.md convention): `task.customer_id` / `order_id` / `quote_id` / `organisation_id` are FK strings indexed for the hot-path "my open tasks where customer_id = X" filter. The links layer graph-query traversal (`customer.tasks`) on top for admin widgets.

**Email/Slack delivery + per-context create-task widgets** are deferred to a Phase 7 follow-up. Studio dashboard `tasks_due_today` bucket is also deferred.

### Marketing email compliance (Phase 8)
Centralised opt-out + one-click unsubscribe. Every marketing send path (cart-reminder, reorder-reminder, winback, nps-request) now passes through `shouldSendMarketingEmail()` from [backend/src/lib/marketing-email.ts](backend/src/lib/marketing-email.ts), which composes a `customer.metadata.marketing_consent_email` check with the suppression table.

| Component | Path |
| --- | --- |
| Suppression entity | [backend/src/modules/admin-workspace/models/email-suppression.ts](backend/src/modules/admin-workspace/models/email-suppression.ts) |
| Migration | [backend/src/modules/admin-workspace/migrations/Migration20270301000000.ts](backend/src/modules/admin-workspace/migrations/Migration20270301000000.ts) |
| Signed-token helper | [backend/src/lib/unsubscribe-token.ts](backend/src/lib/unsubscribe-token.ts) |
| Public unsubscribe endpoint | [backend/src/api/email/unsubscribe/route.ts](backend/src/api/email/unsubscribe/route.ts) |
| Admin REST — list / add | [backend/src/api/admin/email-suppressions/route.ts](backend/src/api/admin/email-suppressions/route.ts) |
| Admin REST — remove | [backend/src/api/admin/email-suppressions/[id]/route.ts](backend/src/api/admin/email-suppressions/[id]/route.ts) |
| Reorder-reminder gate (new) | [backend/src/services/reorder-reminders/send-reminders.ts](backend/src/services/reorder-reminders/send-reminders.ts) |
| NPS gate (new) | [backend/src/services/nps-requests/send-requests.ts](backend/src/services/nps-requests/send-requests.ts) |
| Abandoned-cart gate (belt-and-braces) | [backend/src/services/abandoned-cart-reminders/send-reminders.ts](backend/src/services/abandoned-cart-reminders/send-reminders.ts) |
| Winback gate (belt-and-braces) | [backend/src/services/churn-queue/send-winback.ts](backend/src/services/churn-queue/send-winback.ts) |

**Unsubscribe link shape**: `${BACKEND_URL}/email/unsubscribe?email=<lowered>&kind=<template_kind|all>&sig=<hex16>`. The signature is HMAC-SHA256 over `${email}:${kind}` keyed by `UNSUBSCRIBE_LINK_SECRET`, truncated to 16 hex chars. Same pattern as the NPS link signer.

**Suppression scope**:
- `template_kind = null` → global suppression, blocks every marketing template.
- `template_kind = "winback"` (or another stream key) → per-stream opt-out; the customer still receives other streams.

When a global unsubscribe lands, the public route ALSO flips `customer.metadata.marketing_consent_email = false` so the customer-side preference UI stays consistent.

**Activating the suppression check**: ship the migration, then flip `EMAIL_SUPPRESSION_TABLE_ENABLED=true`. With the flag off, the helper falls back to consent-only and the table is just a passive admin record.

**Footer + List-Unsubscribe header** on existing marketing templates is intentionally deferred to a Phase 8 follow-up — closing the consent gaps on NPS / reorder-reminder + the suppression table + admin surface is the load-bearing compliance work. The template footer that surfaces the URL to recipients comes next.

**Storefront preference center page** is also deferred to a follow-up — for v1 the one-click link writes a global suppression and that's enough opt-out cover.

### Activity timeline (Phase 9)
The `customer-journey` widget now also surfaces `audit_log` rows where `entity = "customer"`. The audit source is rendered as a purple "Activity" badge alongside the existing Order / NPS / Tag / Design / Browse sources. Each source is independently capped at 200 events so high-volume signals (Resend opens/clicks, automation fires) can't crowd out the orders and design history staff actually need.

| Component | Path |
| --- | --- |
| Journey builder (extended) | [backend/src/services/customer-journey/build.ts](backend/src/services/customer-journey/build.ts) |
| Journey widget (purple "Activity" badge) | [backend/src/admin/widgets/customer-journey.tsx](backend/src/admin/widgets/customer-journey.tsx) |
| Action-to-label map | `AUDIT_ACTION_LABEL` in [backend/src/services/customer-journey/build.ts](backend/src/services/customer-journey/build.ts) |

**Friendly titles**: each `AUDIT_ACTION` constant from `lib/audit-entities.ts` gets a short human label (e.g. `tag_added` → "Tag added", `email_suppressed` → "Unsubscribed"). Unknown actions fall back to the raw verb with underscores converted to spaces, so adding a new `AUDIT_ACTION` in `lib/audit-entities.ts` immediately surfaces on the timeline without a follow-up commit to `AUDIT_ACTION_LABEL`.

**Resend webhook for email opens/clicks** + **organisation activity tab** are deferred to a Phase 9 follow-up. The customer-side audit feed is the load-bearing improvement; per-org timelines + email-engagement signals are nice-to-have add-ons.

### Automation rules expansion (Phase 10)
The automation-rules framework gets 2 new triggers and 2 new actions, gated by `AUTOMATION_EXPANDED_TRIGGERS_ENABLED=true` so existing rules stay unchanged until staff opt in.

**New triggers**:
- `customer.created` — fires when a new customer is created (signup or admin-created). Conditions: `email`, `has_account`.
- `order.delivered` — fires on `order.production_stage_changed` with `to_stage = "delivered"`. Conditions: `total`, `currency_code`, `from_stage`, `lifetime_value`, `order_count`.

**New actions**:
- `create_task` — creates a Phase 7 task. `assignee_user_id` can be a Medusa user ID or the literal `"owner"` sentinel (resolves to the entity's customer owner → order owner at fire time). Optional `due_offset_days`, `priority`, `body`.
- `assign_owner` — calls Phase 6 `setOwner()`. Targets `entity: customer` or `entity: order`.

| Component | Path |
| --- | --- |
| New triggers (subscribers) | [backend/src/subscribers/automation-on-customer-created.ts](backend/src/subscribers/automation-on-customer-created.ts), [backend/src/subscribers/automation-on-order-delivered.ts](backend/src/subscribers/automation-on-order-delivered.ts) |
| Action `create_task` + `assign_owner` | [backend/src/services/automation-rules/evaluate.ts](backend/src/services/automation-rules/evaluate.ts) |
| Admin UI (new TRIGGER_LABELS / TRIGGER_FIELDS / ACTION_LABELS entries) | [backend/src/admin/routes/automation-rules/page.tsx](backend/src/admin/routes/automation-rules/page.tsx) |

**Useful rule recipes**:
- `customer.created` → `assign_owner` (entity=customer, user_id=…) — manual override of the rotation pick for VIP signups.
- `order.placed` + `lifetime_value gte 5000` → `create_task` (assignee="owner", title="VIP — call to thank", due_offset_days=1) — outbound follow-up on big orders.
- `order.delivered` → `create_task` (assignee="owner", title="Send NPS request", due_offset_days=3) — handle review chase manually rather than via the lifecycle cron.
- `customer.created` → `tag_customer` (label="new_customer", color="teal") — flag new accounts for the segmentation reports.

**Remaining triggers + actions from the original plan** — `quote.created/accepted/lost`, `order.refunded`, `order.shipment_created`, `organisation.member_added` triggers + `send_customer_email` / `add_to_customer_group` / `add_organisation_member` actions — are deferred to a Phase 10 follow-up. The above 2+2 covers the highest-value rule patterns; the rest layer in cleanly once these are battle-tested.

### Quote→Order auto-conversion + Stale-order escalation (Phase 11)
Closes two loops that were previously manual:

**Quote → Order conversion.** When an order lands that originated from an accepted quote (correlated via `cart.metadata.quote_id` ↔ `quote.metadata.cart_id`), the `quote-on-order-placed` subscriber stamps `quote.metadata.order_id`, transitions the quote to `accepted` if it isn't already, appends a `QuoteEvent` (`type: status_changed`), and writes audit rows on both the quote and customer entities. Idempotent — re-firing finds `metadata.order_id` already set and no-ops.

Cancellation handling **never reverts the quote** (per the planning decision). The `quote-on-order-cancelled` subscriber appends a `QuoteEvent` note + writes an audit row; staff must create a new quote if the customer wants to re-order.

**Stale-order escalation.** The existing daily 08:00 UTC `scan-stale-orders` cron now also calls `notifyStaleOrders()`:
1. Look up the order's owner (or the customer's owner as fallback)
2. Create a Phase 7 Task assigned to the owner ("Investigate stale order #N", due in 1 day, priority `high` or `urgent` after 7 days stale)
3. Write audit + emit `stale_order_notified_owner` PostHog event
4. If `days_in_stage ≥ STALE_ORDER_ESCALATION_DAYS` AND `STALE_ORDER_MANAGER_EMAIL` is set, stamp `order.metadata.stale_escalated_at` (once-per-streak), write audit, emit `stale_order_escalated_to_manager`

| Component | Path |
| --- | --- |
| Conversion subscriber | [backend/src/subscribers/quote-on-order-placed.ts](backend/src/subscribers/quote-on-order-placed.ts) |
| Cancellation subscriber | [backend/src/subscribers/quote-on-order-cancelled.ts](backend/src/subscribers/quote-on-order-cancelled.ts) |
| Stale-order notify side-effects | [backend/src/services/stale-orders/notify.ts](backend/src/services/stale-orders/notify.ts) |
| Scan wiring | [backend/src/services/stale-orders/scan.ts](backend/src/services/stale-orders/scan.ts) |
| Cron entrypoint (unchanged schedule) | [backend/src/jobs/scan-stale-orders.ts](backend/src/jobs/scan-stale-orders.ts) |

**Actual email delivery** (to the owner + manager) is intentionally not wired here — the task creation + audit + PostHog signals give staff visible surfacing via `/app/tasks` and the order Activity tab. Proper email templates (`stale-order-owner-alert`, `stale-order-manager-escalation`) ship in a follow-up.

## Known issues (deferred bugs from the Phase 1-4 audit)

All audit items from the original review have been resolved. See "Fixed" below for the history.

### Fixed (kept here for context)
- ✅ **Logged-in customers' orders weren't appearing on `/account/orders`** — the storefront was creating carts without auth headers, so carts (and the orders they became) had `customer_id = null`. Three places now associate the customer:
  1. [`getOrSetCart`](storefront/src/lib/data/cart.ts) creates new carts with auth headers, AND auto-transfers any existing guest cart to the logged-in customer on next access (uses `sdk.store.cart.transferCart`).
  2. [`login`](storefront/src/lib/data/customer.ts) calls `transferGuestCartToCustomer()` immediately after token persistence.
  3. [`signup`](storefront/src/lib/data/customer.ts) does the same after the post-register login.

  **Existing orders placed before this fix are orphaned** — they have email but no `customer_id`, so they remain invisible to `/account/orders`. To recover them, run a one-shot backend script that updates `order.customer_id` based on email match (Medusa data plumbing; not auto-included in this fix).
- ✅ **Vectorization charged twice on double "Add to cart"** — `addCustomizedToCart` now probes the cart for an existing line with `metadata.vectorization_for_order: true` before adding. On cart-fetch failure it defaults to "skip add" so a transient error never causes a double-charge.
- ✅ **Remove button stranded a cart line** — the in-customizer "Remove" on the vectorization banner now calls `handleRemoveVectorization()`, which deletes any matching cart line via `deleteLineItem`. Surfaces an error if the cart-side cleanup fails so the customer can verify before checkout.
- ✅ **Initial orders showed no tracker** — new subscriber [order-placed-stamp-production-stage.ts](backend/src/subscribers/order-placed-stamp-production-stage.ts) auto-stamps `production_stage = "received"` on every new order. Idempotent (skips if a stage is already set).
- ✅ **Stage rollback re-emailed the customer** — extracted `shouldEmailForStageTransition(from, to)` in [production-stage.ts](backend/src/lib/production-stage.ts) and call it from the subscriber. Suppresses the email when the new stage is at or earlier than the previous in the canonical ordering. Forward re-entry after a rollback (e.g. awaiting_approval → in_production for a second time) still emails since each forward step is a real progression.
- ✅ **Hydration lost the original active side** — `activeSide` is now persisted in [`CustomizerMetadata`](storefront/src/modules/customizer/lib/types.ts) by `buildCustomizerMetadataBase()` (both save-design and cart-add paths). The rehydration effect in the customizer template restores it before calling `loadSide()`, so reopening a back-of-hoodie design lands the user on the back, not the front.

## Operational notes

- **MinIO retention is load-bearing for re-order.** If lifecycle policies GC `customer_original_files` URLs, re-order will display fine but **add-to-cart will fail to re-render print PNGs**. Set retention to indefinite for these objects, or move them to a permanent bucket on order placement.
- **Customizer template size** ([storefront/src/modules/customizer/templates/index.tsx](storefront/src/modules/customizer/templates/index.tsx)) is ~5500 lines. New canvas-related work should consider whether it can live in a separate component before adding to this file. Pure utilities (fabric helpers, file readers, variant resolvers) already live under `lib/` — keep that pattern.
- **Hand-written migration**: the Phase 2 migration ([Migration20260507000000.ts](backend/src/modules/designs/migrations/Migration20260507000000.ts)) was hand-written to match what `npx medusa db:generate designs` produces. If you'd rather have the auto-generated one, delete it and run the generator before `db:migrate`.
- **Migrations run as a Fly release command, not on boot.** [backend/fly.toml](backend/fly.toml) `[deploy] release_command` runs `cd .medusa/server && npx medusa db:migrate --execute-safe-links --execute-safe-search` once per deploy (it also syncs module links and search indexes; the safe flags stop it prompting, see the upgrade runbook) on a 4 GB release machine with a 15m timeout (the 256 MB default OOMs) — out of the hot path of the booting machines. The container's `start` script ([backend/package.json](backend/package.json)) is just `cd .medusa/server && npx medusa start --verbose`. Mikro-ORM holds an advisory lock during migrate, so the release command is safe to re-run. **Do not move migrations back into the per-machine start script** — that's a 2-4 min penalty on every machine boot (including Fly suspend/resume), and pre-migration code can race against post-migration schema while replicas restart.

## Upgrading Medusa — runbook

The `medusajs-launch-utils` Railway helpers (`init-backend`, `await-backend`, `launch-storefront`) were removed during the Fly migration. Backend migrations now run via `fly.toml`'s `[deploy] release_command`; storefront builds run `next build` directly on Vercel. If you change the boot sequence, preserve that — moving `db:migrate` into the per-machine start script re-introduces the 2-4 min boot penalty.

**Before bumping Medusa:**

1. **Read the release notes** for every minor between current and target. Look for "breaking changes", new entities/columns, and `migrations/Migration*.ts` additions in the medusajs/medusa repo (`git log --oneline <current-tag>..<target-tag> -- '**/migrations/Migration*.ts'`). 18+ migrations shipped between 2.12.1 and 2.14.2 — that's normal for a two-minor jump.
2. **Check the Medusa peer-deps** for the new version against your installed `@medusajs/ui`, `@medusajs/admin-sdk`, `@medusajs/icons`, etc. Bump them in lockstep.
3. **Inspect `pnpm.patchedDependencies` in [backend/package.json](backend/package.json).** Any patch is pinned to a specific version (`@medusajs/dashboard@2.12.1` style). The bump invalidates it — you must either confirm the fixes are upstream or regenerate the patch via `pnpm patch @medusajs/dashboard@<new-version>`. If you skip this step, `pnpm install` fails with `ERR_PNPM_PATCH_NOT_APPLIED`. The dashboard patch currently carries (a) the earlier chunk fixes and (b) the **sidebar `alwaysOpen` hunk** in `NavItem` that keeps extension groups and core sections with extension children expanded (see "Jobs workspace"); without (b) every nested admin page is hidden until you are inside its group. Since 2.16 the login page has three post-login `navigate(from)` calls (plain + two MFA paths); the hard-navigation fix covers all three. Also bump `react-router-dom` in [backend/package.json](backend/package.json) to the version the new `@medusajs/dashboard` depends on (`node -p "require('@medusajs/dashboard/package.json').dependencies['react-router-dom']"` from the dashboard's folder), so admin links share the dashboard's router.
4. **Lessons from the 2.16 → 2.21.2 upgrade (2026-10), for the next one:**
   - **2.17** moved product options to store-level options. `updateProductOptionsWorkflow` no longer links new values to a product; use `setProductProductOptionsWorkflow({ product_id, update: [{ product_option_id, add: [{ value }] }] })`.
   - **2.17.2** layout composer: `.before`/`.after` widget zones no longer order widgets. Widgets carry an `id` and are placed in the admin layout editor (stored in the DB).
   - **2.19** needs Vite 7 + React Router 7, and removed the old search service (see "Search (Meilisearch)").
   - **2.21** silently strips Store API fields not on a route's `allowed` list. Run the storefront's `fields` strings through Medusa's `AllowedFieldFilter` and re-allow with `allowFields(...)` in [middlewares.ts](backend/src/api/middlewares.ts) (currently `brand` and `variants.metadata` on products; fulfilment fields on orders).
   - **Since 2.21, `db:migrate` prompts when a link table changes.** On a release machine that prompt hangs until the timeout. The release command therefore runs `--execute-safe-links --execute-safe-search`, and link changes are applied by hand: print the plan, check it, then `npx medusa db:sync-links --execute-all` on a one-off machine. The 2.21 change was `product_variant_inventory_item.required_quantity` int → numeric.
   - **2.22** needs Node ≥ 22.22, and a Meilisearch plugin release that supports it. The backend image runs Node 24 LTS since 2026-11-21 (`backend/Dockerfile`, `backend/.nvmrc`).
5. **Lessons from the 2.21.2 → 2.22.7 upgrade (2026-11):**
   - **Never land on 2.22.5** (withdrawn, packages missing files). 2.22.5/6 tighten dotted `fields` / filter / `order` query parameters; every `fields` string the storefront sends still returned 200 with the same keys, and the store route allowlists are byte-identical to 2.21.2.
   - **`@medusajs/cloud` is a default plugin since 2.22.7** (in-admin Medusa Cloud announcements + a `cloud_announcement_preference` table). It is switched off in [backend/medusa-config.js](backend/medusa-config.js) with `options: { disabled: true }` — the only way to stop it loading.
   - **Never register Medusa's new Audit Module as-is.** It creates a table called `audit_log` with `create table if not exists`, which is the name of OUR admin-workspace audit table; its follow-up `CREATE INDEX … ("started_at")` would then fail. It is opt-in (not in the default module list), so it does nothing unless added to `modules`.
   - **The Translation Module is on by default since 2.22.7** — the first `db:migrate` creates `locale`, `translation`, `translation_settings`. The other schema changes are `refund.status` + `refund.idempotency_key` and `promotion_application_method.target_selection_strategy`; the `backfill-refund-status` migration script marks every existing refund `succeeded`. No link-table changes, so no manual `db:sync-links` step this time.
   - **Regenerating the dashboard patch:** the chunk file names change every release. `pnpm patch @medusajs/dashboard@<v> --edit-dir <dir>`, re-apply the seven fixes (sidebar `alwaysOpen`, product-table `safeJsonParse`, `ProductCell` / `CollectionCell` guards, three login hard-navigations, media section collapse + category guard, sales-channel guard), `node --check` each file, `pnpm patch-commit <dir>`. 2.22's product media section gained `canUpdate` guards, so the old hunks do not apply verbatim.
   - **Use pnpm 10.34.9 for both lockfiles** (pinned by `packageManager` in each app and the backend Dockerfile since 2026-11-22; keep all three in step). pnpm 9 and 10 hash patches differently, so a lockfile written by the other major fails `postBuild.js`'s `pnpm i --frozen-lockfile` with `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH`. pnpm 10 skips dependency install scripts unless the package is in `pnpm.onlyBuiltDependencies`: add any new native dependency there.
   - **Cheap rehearsal before staging:** `embedded-postgres` (Postgres 16) in a scratch folder, `db:migrate` from a clean 2.21.x checkout, then `db:migrate` from the upgrade branch, diff `information_schema.columns`, boot `.medusa/server` and probe. A production build only sets its session cookie behind something that sends `x-forwarded-proto: https` (a 15-line node proxy does it); `NODE_ENV=development` serves a Vite dev admin WITHOUT our extension pages, which looks like a broken sidebar and is not.
   - Rehearse on a fresh fork of the prod DB with the staging stack (`fly.staging.toml`, `redis/fly.staging.toml`, `meilisearch/fly.staging.toml`).
6. **Lessons from the 2.22.7 → 2.23.2 upgrade (rehearsed 5 Dec 2026):**
   - **No schema change.** `db:migrate` from 2.23.2 over a 2.22.7 database left columns, indexes and migration tables identical; no link changes, no prompt. The two RBAC migration scripts are listed on every run and do nothing.
   - **One install for everything:** all `@medusajs/*` → 2.23.2, `@medusajs/ui` 4.3.2, Meilisearch plugin 2.5.0 (provider code unchanged from 2.4.0, no reindex), React 19, Vite 8, `react-router-dom` to the dashboard's exact version.
   - **Express 5:** our only wildcard matchers (`/store/products*`, `/store/orders*`) still work, because Medusa rewrites a bare `*` to `{*splat0}`. A new matcher with `:param*`, `(.*)` or `?` needs the path-to-regexp 8 form. `req.query` stays writable (Medusa redefines it), so `smart-variant-search` is fine.
   - **Admin is Tailwind 4 now.** Class renames in `src/admin` (`rounded`→`rounded-sm`, `rounded-sm`→`rounded-xs`, `shadow-sm`→`shadow-xs`, `outline-none`→`outline-hidden`, `flex-shrink-0`→`shrink-0`, `backdrop-blur-sm`→`backdrop-blur-xs`). React 19 types have no global `JSX`: use `ReactElement`.
   - **The 2.23.1 "shipping required" note is about orders, not carts.** Cart checkout is unchanged. Lines made by `createOrderWorkflow` or an order edit (POS, quote → order, held stock, Enter sizes) now get `requires_shipping: true` whenever the product has a shipping profile, even with `manage_inventory: false`. Medusa refuses one fulfilment that mixes shipped and unshipped lines, so the stage → fulfilment bridge makes one fulfilment per kind (`splitByShipping`). Check: `scripts/medusa-upgrade/pos-fulfilment-check.mjs`.
   - **BullMQ 6 / ioredis 6 cannot be rolled back against the same Redis** (scheduled jobs move to Job Schedulers), and old and new machines must not share it. `strategy = 'bluegreen'` overlaps them, so deploy this one with `--strategy immediate` at a quiet time. None of the Redis paths run on the Mac: staging is the only rehearsal for them.
   - **Live since 5 Dec 2026 (Fly v557; v556 is the last 2.22.7).** `fly deploy --strategy immediate` returns before the machine is swapped: poll `fly status` until the new version shows `started`, then check `/health` (about 35 s of 503s). Rolling back to v556 needs the Redis job data cleared first.
   - **The Fly staging apps were destroyed after this upgrade** (5 Dec 2026). For the next one, recreate them from `backend/fly.staging.toml`, `redis/fly.staging.toml` and `meilisearch/fly.staging.toml`, on a fresh DigitalOcean fork of the live database. The staging backend needs only `DATABASE_URL`, `REDIS_URL` (staging Redis), `MEILISEARCH_HOST` + `MEILISEARCH_ADMIN_KEY` (staging search), `JWT_SECRET`, `COOKIE_SECRET`, `NPS_LINK_SECRET`, CORS and `NODE_TLS_REJECT_UNAUTHORIZED=0`: no Stripe, Resend, R2, supplier or storefront keys.
   - **Rehearsal tools:** [scripts/medusa-upgrade/](scripts/medusa-upgrade/) — `proxy.cjs` (adds `x-forwarded-proto: https` so the built admin keeps its session), `admin-smoke.cjs` (headless Playwright: logs in, opens every sidebar page, reports page errors and 5xx). A fresh worktree has no `backend/.env`, so builds, Jest and `medusa` commands need placeholder `DATABASE_URL` / `JWT_SECRET` / `COOKIE_SECRET`.

**Verifying the bump locally (preflight):**

1. `cd backend && pnpm install` — must complete without `ERR_PNPM_PATCH_NOT_APPLIED`.
2. `cd backend && pnpm run build` — runs `npx medusa build && node src/scripts/postBuild.js`. **This is the production build path; do not substitute `pnpm exec medusa build` alone — that skips `postBuild.js` and won't catch all class-of-error.** Needs `DATABASE_URL` set (a placeholder works, no real DB connection happens during build).
3. `cd backend && pnpm test` — known-failing tests are documented above; new failures = regressions.
3b. `cd backend && npx tsc -p tsconfig.admin.json` — **the main tsconfig excludes `src/admin`**, so step 2/3 never type-check admin pages, widgets or components, and `medusa build` only bundles. Run this before any admin change ships; it carries ~40 pre-existing errors in untouched files (csv-export, import pages, `@medusajs/ui` prop typings), so filter to the files you changed and look for TS2304/TS2552 (name not found). Added 2026-10-21 after a leftover `setEvents` blanked `/app/quotes` in production.
4. `cd storefront && pnpm install && pnpm run build` — catches Next.js / React server-only-import errors that `tsc --noEmit` cannot. The storefront's `next.config.js` has `typescript.ignoreBuildErrors: false` (since the Next 16 upgrade), so **type errors FAIL the Vercel deploy** — Jest (`@swc/jest`) does not type-check, so green tests are not enough. Run `cd storefront && npx tsc --noEmit` before pushing storefront changes (2026-06-11: an iterator spread `[...map.values()]` passed all 265 tests locally then broke two production deploys).
5. **Sanity-check migrations against your prod schema** — if you have a staging environment, deploy there first and watch logs for `running migration <name>` lines.

**During / after deploy:**

- The backend boot will run pending migrations automatically (per the `start` script). Watch Fly logs (`fly logs --app sc-prints-backend`) for `Performing migration` lines.
- If a migration fails, the boot fails and Fly will retry. Decide quickly whether to roll back the deploy or fix forward — every retry holds the migration lock briefly and blocks workers.
- Smoke-test the admin (products list, product detail, "edit sales channels" modal) and a sample PDP on the storefront before declaring the deploy healthy.

## Server / client component pattern (App Router)

When a PDP variant or other view is a client component (`"use client"`) but needs server-fetched data, **render the server piece in the parent and pass it as a slot prop** — never `import` server-only modules into the client component. Reference implementation: [storefront/src/modules/customizer/components/embedded-product-customizer.tsx](storefront/src/modules/customizer/components/embedded-product-customizer.tsx) accepts an optional `integratedPdpSlots: { gallery: ReactNode; variantPickers: ReactNode }` prop; the parent server component composes those nodes from server-side data and hands them in. This avoids the "you're importing a Server Component into a Client Component" build failure that bites at deploy time, not in dev. New PDP templates (e.g. embroidery-only, sticker-only) should follow the same pattern.

## Fonts — self-hosted only (never `next/font/google`)

`next/font/google` downloads every font from Google **during each Vercel build**; when Google hiccups the build fails with `next/font/google queries have exactly one entry` / `Can't resolve '@vercel/turbopack-next/internal/font/google/font'` even though no code changed. All fonts are committed as Latin `.woff2` files in [storefront/src/fonts/](storefront/src/fonts/) and loaded with `next/font/local`. To add a font: download the Latin woff2 from `fonts.googleapis.com/css2?family=…` (Chrome user agent) into `src/fonts/`, then `localFont({ src: [{ path: "<relative>/fonts/x.woff2", weight: "400 700", style: "normal" }], display: "swap" })` **in the page that uses it** — not a shared fonts module, or every route preloads every font.

## Tailwind CSS 4 (since 2026-11-21)

The storefront runs Tailwind 4 but keeps the v3 setup: [tailwind.config.js](storefront/tailwind.config.js) is loaded with `@config` from [globals.css](storefront/src/styles/globals.css) (Medusa ui-preset, the inverted breakpoint names, tailwindcss-radix), PostCSS is `@tailwindcss/postcss`. The upgrade was tuned until 11 pages rendered pixel-identical to the v3 site, so a visual change after an edit is real, not "Tailwind drift". Things that behave differently from v3 and bit us:
- **Opacity on CSS-variable and Medusa UI colours now works.** `text-(--brand-primary)/80`, `bg-ui-bg-subtle/50` did nothing in v3; in v4 they fade. 305 dead uses were removed at the upgrade. Writing one now changes the look.
- **`@apply` only sees Tailwind utilities**, not our plain-CSS overrides of Medusa classes (`.text-ui-fg-base` → navy etc. in globals.css). Use the explicit colour (`text-(--brand-primary)`) inside `@utility` blocks.
- **`leading-*` wins over a breakpoint text size.** v3's `leading-tight small:text-4xl` took 4xl's own line height at `small`; v4 keeps `leading-tight`. Add `small:leading-…` when you want the size's line height.
- **`space-y-*` puts the gap on `margin-bottom` of every child but the last** (v3: `margin-top` of every child but the first). Matters when the first child is absolutely positioned (the honeypot: forms set the first field's top margin explicitly) or is a fieldset `<legend>` (legend `mb-0`, next element `mt-N`).
- **Palette pinned to Tailwind 3.4** ([tailwind-v3-colors.js](storefront/tailwind-v3-colors.js)); v4's OKLCH palette is not used. Base layer restores v3 form-field background, placeholder colour and button pointer cursor.
- Class renames from the upgrade tool: `shadow-sm`→`shadow-xs`, `shadow`→`shadow-sm`, `rounded`→`rounded-sm`, `outline-none`→`outline-hidden`, `!foo`→`foo!`, `bg-[var(--x)]`→`bg-(--x)`.
- **Checking a styling change against live**: screenshot both with Playwright and diff the pixels, and compare computed styles element by element (colours normalised through a canvas). Data that moves (product order, rotating lookbook photos) shows as differences; ignore those.

## Mobile / responsive conventions

The storefront's Tailwind breakpoint names are **inverted from Tailwind defaults** — `small: 1024px` is iPad-landscape / small-desktop, NOT phone. Reading "small" and assuming "phone" silently ships a desktop layout to every device below 1024px. Before adding responsive classes, check [storefront/tailwind.config.js](storefront/tailwind.config.js) `screens` to confirm what you actually mean.

### Breakpoint cheat sheet

| Key | px | What it covers | Tailwind default equivalent |
| --- | --- | --- | --- |
| `2xsmall` | 320 | Galaxy Fold, iPhone SE 1st gen | — |
| `phone` | 480 | Phone landscape / large phone portrait | — |
| `xsmall` | 512 | (legacy) | — |
| `tablet` | 768 | iPad portrait, foldables opened | Tailwind `md:` |
| `small` | 1024 | iPad landscape, small desktop | Tailwind `lg:` |
| `medium` | 1280 | Desktop | Tailwind `xl:` |
| `large` | 1440 | Large desktop | — |
| `xlarge` / `2xlarge` | 1680 / 1920 | Very large screens | Tailwind `2xl:` |

**Practical rule**: the phone vs. tablet boundary is `tablet:` (768px). The tablet vs. desktop boundary is `small:` (1024px). Most mobile-cleanup work lives between those two.

### Picking the right tool

- **Visual-only branches** (different padding, columns, font sizes for phone vs. desktop): write Tailwind classes directly, e.g. `grid-cols-1 phone:grid-cols-2 tablet:grid-cols-3 small:grid-cols-4`. SSR-safe, zero JS.
- **Conditional rendering of the same content**: use `<MobileOnly>` / `<DesktopOnly>` from [storefront/src/modules/layout/components/responsive/](storefront/src/modules/layout/components/responsive/index.tsx). Renders both branches in the DOM and hides one via CSS — no hydration flash.
- **Different component trees per breakpoint** (e.g. `<Drawer>` on phone vs. `<Popover>` on desktop): use `useIsPhone()` / `useIsTablet()` / `useIsDesktop()` from [storefront/src/lib/hooks/use-breakpoint.tsx](storefront/src/lib/hooks/use-breakpoint.tsx). Accept the first-render flash (hook returns `false` on SSR) by defaulting to the desktop branch — phone users get a brief desktop render that flips to the mobile component on hydration.
- **Custom media query**: `useMediaQuery("(prefers-reduced-motion: reduce)")` from [storefront/src/lib/hooks/use-media-query.tsx](storefront/src/lib/hooks/use-media-query.tsx). Same SSR-safety tradeoff.

### Touch-target rule

All interactive elements (buttons, links, icon buttons, accordion triggers) need a minimum `44 × 44` px hit area on phone — iOS guideline, also the de-facto Android standard. Apply via `min-h-11 min-w-11` (or `min-h-12 min-w-12` if there's room). Don't rely on padding alone — `cursor-pointer` on a `<div>` is almost always a bug; use `<button>` or `<a>` with explicit min size.

### Safe-area-inset

Sticky bottom bars (cart CTA, customizer toolbar, mobile nav) must respect the iOS home-indicator using `padding-bottom: calc(<base> + env(safe-area-inset-bottom))`. Reference: [storefront/src/modules/products/components/mobile-customize-cta.tsx](storefront/src/modules/products/components/mobile-customize-cta.tsx) — the inline style on the wrapper is the canonical pattern.

### Don't reach for these

- `useEffect` + `window.innerWidth` polling — `useMediaQuery` handles this correctly.
- Server-side device detection (UA sniffing) — modern responsive CSS handles every device we care about.
- Separate `/m/` mobile routes — would fragment SEO and double the maintenance surface.

## Print profiles (printable areas + techniques + sizes per garment)

The single source of truth for **what can be printed where, with which technique (Print/DTF vs Embroidery), at what size** for a garment. Replaces the invisible title/tag regex inference that used to live only in the storefront customizer (the `is*GarmentProduct` helpers + the `allowedPrintSides` memo). Staff assign every product an explicit, editable profile in admin; the customizer reads the resolved profile instead of guessing.

**Data model**: a product references a profile **by handle** on `metadata.print_profile` (so editing a profile propagates to every product on it). A full-custom product instead carries an inline `metadata.print_config` (a `PrintProfileArea[]`) which **wins** over the handle reference. Each area is `{ key, label, methods[], sizes[], max_prints? }` where `key` is a `GarmentSide` (`front`/`back`/`left_sleeve`/`right_sleeve`/`printed_tag`) and `sizes` are `ScpPrintSizeId`s (`up_to_a6`…`oversize`).

**Per-product technique restriction** (`metadata.print_methods`): a lightweight override layered on top of the assigned profile — `["print"]` = print-only garment, `["embroidery"]` = embroidery-only, absent/both = defer to the profile. At resolve time each area's `methods` is intersected with it and emptied areas drop (e.g. a print-only neck tag disappears on an embroidery-only garment). Set via the **Techniques** tickboxes on the product-detail widget (profile mode); `applyMethodFilter` / `sanitizeMethodFilter` apply it in both the backend resolved-preview ([print-profile route](backend/src/api/admin/products/[id]/print-profile/route.ts)) and the storefront resolver. This is the "this garment is embroidery-only" control — distinct from editing a shared profile (which changes every product on it) or going full-custom (which re-defines locations).

**Vocabulary is mirrored** backend ([backend/src/lib/print-profile.ts](backend/src/lib/print-profile.ts)) ↔ storefront ([storefront/src/modules/customizer/lib/print-profile.ts](storefront/src/modules/customizer/lib/print-profile.ts)). The 4 sizes / 2 methods / 5 sides are small + stable; a sync-check script (production-stage pattern) is a clean follow-up if they ever drift.

| Component | Path |
| --- | --- |
| Module + model (`areas` jsonb) + migration | [backend/src/modules/print-profile/](backend/src/modules/print-profile/) |
| Vocabulary, `SYSTEM_PROFILES`, backfill classifier | [backend/src/lib/print-profile.ts](backend/src/lib/print-profile.ts) |
| Admin REST (CRUD) | [backend/src/api/admin/print-profiles/route.ts](backend/src/api/admin/print-profiles/route.ts) + [\[id\]/route.ts](backend/src/api/admin/print-profiles/[id]/route.ts) |
| Store REST (cached catalog) | [backend/src/api/store/print-profiles/route.ts](backend/src/api/store/print-profiles/route.ts) |
| Per-product assign (GET resolved + POST handle/custom) | [backend/src/api/admin/products/\[id\]/print-profile/route.ts](backend/src/api/admin/products/[id]/print-profile/route.ts) |
| Bulk "Set print profile" action | `set_print_profile` in [backend/src/api/admin/products-manager/bulk/route.ts](backend/src/api/admin/products-manager/bulk/route.ts) |
| Admin CRUD page `/app/print-profiles` | [backend/src/admin/routes/print-profiles/page.tsx](backend/src/admin/routes/print-profiles/page.tsx) |
| Shared area editor (page + widget) | [backend/src/admin/components/print-profile/area-editor.tsx](backend/src/admin/components/print-profile/area-editor.tsx) |
| Product-detail widget | [backend/src/admin/widgets/product-print-profile.tsx](backend/src/admin/widgets/product-print-profile.tsx) |
| Product data column + bulk control | [products-manager-tab.tsx](backend/src/admin/routes/product-data/components/products-manager-tab.tsx) + [list route](backend/src/api/admin/products-manager/list/route.ts) (`print_profile` field) |
| Seed system profiles | [backend/src/scripts/seed-print-profiles.ts](backend/src/scripts/seed-print-profiles.ts) |
| Backfill every product | [backend/src/scripts/backfill-print-profiles.ts](backend/src/scripts/backfill-print-profiles.ts) |
| Storefront data layer + resolver + flag | [storefront/src/lib/data/print-profiles.ts](storefront/src/lib/data/print-profiles.ts) |
| Customizer read (`allowedPrintSides` / methods / sizes memos) | [storefront/src/modules/customizer/templates/index.tsx](storefront/src/modules/customizer/templates/index.tsx) |

**Seeded system profiles** (`is_system: true` — editable but not deletable): `short-sleeve-garment`, `long-sleeve-garment`, `sleeveless`, `cap-headwear`, `beanie`, `bag-tote`, `puffer-jacket`, `socks` (print-only, front+back, A6). These reproduce the previous hard-coded heuristics as explicit data (e.g. puffer = embroidery-only, beanie = embroidery-only front, sleeves A6 on short-sleeve / A3 on long-sleeve). **Per-area `methods[]`** is how print-vs-embroidery is controlled — set each area's Techniques (Print (DTF) / Embroidery / both) in the profile editor; the customizer's method picker reads `profileMethodsForSide` and enforces it (embroidery-only areas lock the side to embroidery).

**Storefront read is server-side prop-threading** (no client fetch, no flash): the PDP template + standalone `/customizer` page call `getPrintProfileForProduct(product)`, which resolves `metadata.print_profile`/`print_config` against the cached catalog, and pass `printProfile` → `EmbeddedProductCustomizer` → `CustomizerTemplate`. The customizer's `allowedPrintSides` / `availableMethodsForCurrentSide` / `allowedSizesBySide` memos read it, falling back to the legacy `is*GarmentProduct` heuristics when it's null. This works because the in-customizer "Change product" picker **navigates** (server round-trip), so a swapped product always re-resolves server-side.

**Feature flag** `PRINT_PROFILES_ENABLED` (default OFF; `NEXT_PUBLIC_PRINT_PROFILES_ENABLED` alias accepted). When off, `getPrintProfileForProduct` returns null and the customizer stays on the legacy heuristics — so the module + admin can ship before cutover. **Cutover runbook**: (1) `fly deploy` (migration runs via release_command); (2) `medusa exec src/scripts/seed-print-profiles.ts`; (3) `DRY_RUN=1` then real `backfill-print-profiles.ts` (assigns every published product a profile via the same precedence the storefront used to infer — beanie → cap → puffer → sleeveless → bag/front+back → long-sleeve → short-sleeve); (4) verify in admin; (5) set `PRINT_PROFILES_ENABLED=true` on the storefront + redeploy.

**Backfill classifier fixes the `shorts?` bug**: the front+back detection uses `shorts?(?!\s*sleeve)` so the canonical "Short Sleeve" tag is no longer mistaken for the garment "shorts" (the original symptom — short-sleeve tees capped at front+back). The same fix was also applied to the legacy fallback regex in the customizer for the pre-cutover window.

**Phase 2 (deferred)**: custom-named print areas beyond the fixed `GarmentSide` set — needs canvas geometry / placeholder work in the ~5500-line customizer template. Today "full custom" reuses the known side keys.

## Customizer wizard architecture

The customizer lives in one large file: [storefront/src/modules/customizer/templates/index.tsx](storefront/src/modules/customizer/templates/index.tsx) (~5500 lines). Understanding the two rendering modes and the wizard state machine is essential before editing it.

### Two rendering modes

| Mode | Trigger | Layout |
|------|---------|--------|
| **Standalone** | `/customizer?product=<handle>` | Canvas left (flex-1), wizard sidebar right (`minmax(300px,420px)`) |
| **Embedded PDP** | `embedded={true}` prop from `EmbeddedProductCustomizer` | Canvas + editor column on left (`lg:col-span-6`), wizard steps column on right (`lg:col-span-3`) within the PDP grid |

The `embedded` prop and `integratedPdpSlots` distinguish the two modes throughout the render. Most canvas logic is shared; only the outer layout grid and step-header rendering differ.

### Wizard step state machine

Four steps controlled by `pdpStep: 1 | 2 | 3 | 4` and per-step done flags:

```
pdpStep  done flag       Step
  1      pdpStep1Done    PRODUCT OPTIONS (colour/variant)
  2      pdpStep2Done    ADD / CHANGE PRINT POSITIONS (side tabs)
  3      pdpStep3Done    PRINT SIZE (A6 / A4 / A3 / Oversize)
  4      —               QUANTITY & CHECKOUT
```

- `pdpStep` = the currently active (expanded) step.
- A step shows its full UI when `pdpStep === stepNumber`.
- When `pdpStep > stepNumber && stepNDone === true`, the step collapses to a summary header with a "Change" link (`onClick={() => setPdpStep(N)}`).
- When `pdpStep < stepNumber`, the step renders as a dimmed `StepPreview` card.

**Critical**: `pdpStep3Done` is a single boolean shared across all print locations. Once any location gets a size, Step 3 is considered done for every subsequent location. If you need per-location size tracking, this is the flag to replace with a `Record<GarmentSide, PrintSize | null>` map.

### Multi-side (print location) flow

- `currentSide: GarmentSide` — whichever side the canvas is currently showing.
- `sideLayoutsRef` — a `useRef` map of `GarmentSide → Fabric.js JSON`. Saving/loading a side serialises/deserialises the canvas into this ref without a re-render.
- `switchSide(side)` — saves the current canvas to `sideLayoutsRef`, then loads the target side's JSON.
- `allowedPrintSides` — derived from `product.metadata.print_sides`; controls which tabs appear in `SideSelector`.
- `decoratedSides` — sides that have at least one Fabric object. Used to show ✓ on tabs and to build `CustomizerMetadata` at cart-add time.

### Key sub-components

| Component | File | Purpose |
|-----------|------|---------|
| `SideSelector` | `components/side-selector.tsx` | Tab row (Front / Back / Left Sleeve…); calls `onSelectSide` on click |
| `DesignPreviewPopover` | `components/design-preview-popover.tsx` | Pink "Preview design N" pill; shows per-side mockup thumbnails |
| `InputPanel` | `components/input-panel.tsx` | Left-side "Add to design" panel — file upload, text, "My uploads" |
| `PricingPanel` | `components/pricing-panel.tsx` | Bulk discount table + unit price calculation |
| `EmbeddedProductCustomizer` | `components/embedded-product-customizer.tsx` | Server→client bridge for the PDP; passes `integratedPdpSlots` in |
| `CustomizerGuide` | `components/customizer-guide.tsx` | 4-step coach-mark tour with spotlight overlay; emits `guide_started` / `guide_step_advanced` / `guide_completed` to PostHog |
| `CanvasStage` | `components/canvas-stage.tsx` | Fabric.js canvas wrapper with drag/drop, paste, file upload |
| `CustomizerProductPicker` | `components/customizer-product-picker.tsx` | Step 1 product picker (variant + options); portal-rendered to escape transform containing block |
| `DecorationMethodPicker` | `components/decoration-method-picker.tsx` | Method (print / embroidery / sticker) selector for multi-decoration flows |
| `EmbroiderySideConfig` | `components/embroidery-side-config.tsx` | Embroidery-specific layout config (different area model from print) |
| `ManagementPanel` | `components/management-panel.tsx` | "Manage artwork" panel — duplicate / delete sides |
| `LineItemDesignPreview` | `components/line-item-design-preview.tsx` | Order-history line-item design render |
| `LineItemMockupPreview` | `components/line-item-mockup-preview.tsx` | Order-history mockup render |
| `MassApplyDialog` | `components/mass-apply-dialog/` | Bulk apply artwork / size across multiple lines (centred overlay dialog) |
| `LowResolutionModal` | `components/low-resolution-modal.tsx` | Phase 4 DPI warning + vectorization upsell modal |

**Coach-mark gotcha**: `CustomizerGuide` uses `useLayoutEffect` + scheduled `getBoundingClientRect()` calls (0 / 150 / 350 / 550 ms) to track spotlight position during layout shifts. Portal-renders the spotlight + tooltip to avoid z-index issues, and the picker modal portals to body for the same reason.

### Canvas ↔ wizard data flow

1. Customer places artwork → Fabric.js fires `object:added/modified` → `onCanvasModified` updates `sideLayoutsRef` and recalculates `decoratedSides`.
2. Customer picks a print size in Step 3 → `setSelectedPrintArea(area)` + `setPdpStep3Done(true)`.
3. "Add to cart" → `buildCustomizerMetadataBase()` serialises all sides from `sideLayoutsRef` + `selectedPrintArea` + `activeSide` into a `CustomizerMetadata` v2 object, which is stored on the cart line's `metadata`.
