# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# SC Prints — Medusa.js + Next.js storefront

Custom-print e-commerce platform built on Medusa v2 (`backend/`) and Next.js 16 (`storefront/`). Customers design garments in a Fabric.js canvas, save them to a personal "My Designs" library, re-order from past orders, and see live production status as their job moves through the shop.

**This file holds the rules. The detail lives in `Docs/reference/`** (split out 5 Dec 2026: this file had grown to 285 KB, loaded by every session). Before changing code in an area, read that area's reference file from the index below: it has the file paths, the reasons and the gotchas. Add new feature notes to the matching reference file; add a line here only when it is a rule every session must know.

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
| File storage (S3-compatible) | Cloudflare R2 | Oceania | bucket `sc-prints-media`, public dev URL `https://pub-4b98c1b8d55d4d9597ff5cfac6aa611a.r2.dev` | free to 10 GB of storage; 10.4 GB on 13 Dec 2026, so a few cents a month |
| Search index | self-hosted Meilisearch v1.60.2 | Fly.io Sydney | `sc-prints-meili-v160.fly.dev` (Fly app `sc-prints-meili-v160`, see [meilisearch/fly.toml](meilisearch/fly.toml); replaced `sc-prints-meili-v157` on 2026-12-18) | shared-cpu-1x 512MB + 3GB volume · ~$3/mo |
| Event bus + workflow engine + locking | self-hosted Redis 7.4.12 on Fly.io (image tag pinned; bump it in `redis/fly.toml` for security releases, a floating tag never updated itself) | Sydney (`syd`) | `sc-prints-redis.internal:6379` (private 6PN, no public exposure, see [redis/fly.toml](redis/fly.toml)) | shared-cpu-1x 512MB + 1GB volume · ~$3/mo |
| Transactional email | Resend | — | sender domain `scprints.com.au` (verified), default From `orders@scprints.com.au` | free tier |
| Payments | Stripe (**live mode** + Payment Links; no test backend, and Vercel previews have no Stripe key, so checkout tests are real payments) | — | two webhook endpoints: `/hooks/payment/stripe_stripe` and `/hooks/stripe-payment-link` | per-transaction |
| Analytics | PostHog Cloud US, GA4, Google Search Console | — | reads via service account (DWD impersonates `info@scprints.com.au`) | free / per-event |

**Deploy pipeline:**
- **Backend**: `cd backend && fly deploy --app sc-prints-backend` from a clean working tree. The Dockerfile bakes `BACKEND_PUBLIC_URL=https://api.scprints.com.au` into the admin SPA at build time so the SPA hits the right backend from the browser. fly.toml's `release_command` runs `db:migrate` once per deploy (not on every boot) — it syncs module links too, so no separate `db:sync-links`. `min_machines_running = 1` keeps it warm. `strategy = 'bluegreen'` (5 Dec 2026) starts the new machine and waits for `/health` before stopping the old one; with one machine the default stopped it first and gave shoppers ~1 min of 503s per deploy. The image is built in stages (6 Dec 2026): the running image holds only `.medusa/server`, its production packages as their own cached layer, `certs/` and fonts; no compilers or dev packages (~330 MB packed, was ~870 MB). A code-only deploy pushes just the ~11 MB app layer. Its last build step smoke-tests the image (native libraries, sharp, the medusa launcher), so a broken image fails the build, not the deploy. Don't switch on `medusa build --bundle` without a bigger builder: it froze Fly's 8 GB builder. (medusa-upgrade)
- **Storefront**: `git push origin master` — Vercel auto-deploys.
- **Meilisearch**: `cd meilisearch && fly deploy --app sc-prints-meili-v160`. Image-only deploy (no Dockerfile), pulls `getmeili/meilisearch:v1.60.2`. Upgrading the server: build a new app beside the old one, fill it with Meili's own `POST /export` from the old server (copies documents and settings, ~1 s), switch the backend secrets and the Vercel `NEXT_PUBLIC_SEARCH_*` vars, push a storefront change, and only once that build is live reindex to catch up (the reindex renames the active index, which the old server lacks); never migrate Meili's files in place. Fly's CLI no longer offers `syd` for a new volume: create it through the machines API (see the comment in fly.toml).

**Secrets:** stored as Fly secrets on each app. Never committed. See [Docs/HOSTING.md](Docs/HOSTING.md) for the full list + how to rotate. Rotate by `fly secrets set --app <app> KEY=value` — secret change auto-triggers a rolling redeploy.

**Constants resolution** ([backend/src/lib/constants.ts](backend/src/lib/constants.ts)):
- `BACKEND_URL`: `process.env.BACKEND_PUBLIC_URL` → `https://${FLY_APP_NAME}.fly.dev` (auto-detected on Fly) → `http://localhost:9000`.
- **Certificate checking is ON (since 4 Dec 2026).** DigitalOcean Postgres signs with its own project CA, committed at [backend/certs/do-postgres-ca.crt](backend/certs/do-postgres-ca.crt) and trusted via `NODE_EXTRA_CA_CERTS` in [backend/fly.toml](backend/fly.toml). `DATABASE_URL` uses `sslmode=verify-full`, and `databaseDriverOptions` in [medusa-config.js](backend/medusa-config.js) sets `rejectUnauthorized: true`, because Medusa's modules ignore the URL's sslmode. Never bring back `NODE_TLS_REJECT_UNAUTHORIZED=0`: it switched off certificate checking for every outside call (Stripe, Resend, suppliers), not just the database. If the database is replaced and connections fail with `SELF_SIGNED_CERT_IN_CHAIN`, download the new CA from DigitalOcean and replace the file.

## Repo layout

- `backend/` — Medusa v2.23.2 server. Custom modules in `src/modules/`. Custom routes in `src/api/`. Admin widgets in `src/admin/widgets/`. Email templates (Resend) in `src/modules/email-notifications/templates/`.
- `storefront/` — Next.js 16 App Router. Country-code prefixed routes (`[countryCode]`). Customer account dashboard at `account/@dashboard/`. Fabric.js customizer at `/customizer`.
- `scripts/` — Repo-level utilities (CSV transforms + the production-stage sync check).

The two apps are sibling packages, **not** a workspace — separate `node_modules`, separate `tsconfig.json`. Code that needs to live in both must be hand-mirrored (see "Production-stage sync" below).

## Where the full notes are

Read the file before working in its area. Each one is the full text that used to sit in this file.

| Working on | Read |
| --- | --- |
| Brands, product types, tags, shop categories, any supplier importer's taxonomy | [Docs/reference/brands-and-taxonomy.md](Docs/reference/brands-and-taxonomy.md) |
| Supplier importers (AS Colour, FashionBiz, Aussie Pacific, Gildan, JB's Wear, Legend Life, Shaka Wear), nightly catalogue sync, generic back photo | [Docs/reference/catalog-importers.md](Docs/reference/catalog-importers.md) |
| Production-stage tracker and its emails, saved designs, re-order / order again, artwork library, DPI warning, vectorization | [Docs/reference/customer-portal.md](Docs/reference/customer-portal.md) |
| Artwork approval, NPS, passwords, wishlist, bundles, lookbook, home sections, team stores, group orders, organisations and order links, quotes and Studio quote mode, open carts, lead-form spam protection, customer tiers, chatbot, production ETA, best sellers, menus, decoration estimators, guides | [Docs/reference/customer-features.md](Docs/reference/customer-features.md) |
| Studio (customizer) wizard, print profiles, Explore page, account pages, sandbox routes | [Docs/reference/storefront-and-studio.md](Docs/reference/storefront-and-studio.md) |
| Point of sale | [Docs/reference/pos.md](Docs/reference/pos.md) |
| Print queue, print recipes, production calendar, rejects, mockup PDF, order timeline / stale flag / presence | [Docs/reference/production-floor.md](Docs/reference/production-floor.md) |
| Reminder and win-back emails, automation rules, customer analytics, PostHog cohorts, newsletter, AI copy, cross-sell, search logging, owners, tasks, unsubscribe, activity timeline, quote → order loop | [Docs/reference/crm.md](Docs/reference/crm.md) |
| Reports, report alerts, the Jobs list and job window, attention flags, inbound email, sidebar, Send to DSP, admin workspace, product data hub, broken-image audit, SEO page | [Docs/reference/admin-and-reports.md](Docs/reference/admin-and-reports.md) |
| Shipping price (weight ladder, Shippit quote), fulfilment and stock locations, AusPost, AS Colour / Aussie Pacific dropship | [Docs/reference/shipping-and-fulfilment.md](Docs/reference/shipping-and-fulfilment.md) |
| Stripe payment links and their webhook | [Docs/reference/payment-links.md](Docs/reference/payment-links.md) |
| Any environment variable, Meilisearch indexing and listing-via-search, Redis modules, first-time setup | [Docs/reference/environment.md](Docs/reference/environment.md) |
| File storage (R2), email templates, the table of scheduled jobs, the table of subscribers | [Docs/reference/backend-services.md](Docs/reference/backend-services.md) |
| Bumping Medusa (runbook, dashboard patch, lessons from each upgrade, rehearsal tools) | [Docs/reference/medusa-upgrade.md](Docs/reference/medusa-upgrade.md) |

Other docs: [Docs/HOSTING.md](Docs/HOSTING.md) (hosting playbook, secrets), [Docs/STAFF_GUIDE.md](Docs/STAFF_GUIDE.md), [Docs/GST_INC_PRICING_SCOPE.md](Docs/GST_INC_PRICING_SCOPE.md).

## Rules that hold everywhere

Short form. The reason and the file paths for each are in the reference file named in brackets.

**Money**
- Payments are Stripe **live mode**. There is no test backend, so any checkout test is a real payment.
- **No free shipping, for anyone.** Don't bring the perk back and don't offer free delivery in quotes. (customer-features)
- The **$15 small-order charge** (qty 1-9) is deliberate and lives in the garment ladder (`FREIGHT_IN_ALLOWANCE_AUD` in `backend/src/utils/bulk-price-ladder.ts`). Shipping is postage only. Don't move the charge into shipping or zero it. (shipping-and-fulfilment)
- Pricing constants are hand-mirrored backend ↔ storefront; `pnpm check-sync` catches drift. The chatbot system prompt (`storefront/src/lib/chatbot/system-prompt.ts`) has prices hard-coded and nothing checks it: update it whenever decoration pricing changes. (customer-features)
- Lines stamped `quote_locked_price` or `team_store_locked_price` are never re-priced. The customiser's `discountedUnitPriceCents` is **dollars** despite the name. (customer-features)
- A line with a design is only ever added through `scp-line-items` (or another server-priced path). The payment step refuses a designed line with no server price, or a price lower than the line is worth (`paymentSessionPriceGuard`); Medusa's own add and quantity addresses don't reprice. (customer-features)

**Catalogue**
- Brand reads go through the Product↔Brand module link only: no `metadata.brand` fallbacks. (brands-and-taxonomy)
- Every supplier importer must run: its classifier → `applyTitleFallbacks` → `ensureCategoryTree` + `assignCategoriesToProducts`. Unfamiliar supplier vocabulary goes in the alias maps in `product-taxonomy.ts`, never a branch in the classifier. (brands-and-taxonomy)
- Importers are create-only. New supplier products land as **drafts**; Sean reviews the report and publishes. (catalog-importers)
- Search: never hard-code the `products` index name. Ask `activeSearchIndexName()` (backend) or `GET /store/search-index` (storefront). The Meilisearch plugin version is tied to the exact Medusa minor. (environment)
- A generic garment view (like the generic back photo) is made from real photography, never a drawing. (catalog-importers)

**Jobs, orders, production**
- Flag a job with `raiseAttention`, never ad-hoc `createTasks`. Next-action logic lives in `backend/src/lib/job-state.ts`, folders in `queueFor` (`job-today.ts`), never in the UI. Staff links go to `/app/jobs/:id`. (admin-and-reports)
- Every customer email about a job sets `replyTo` to that job's inbox alias (`orderInboxAddress` / `quoteInboxAddress`). (admin-and-reports)
- Only `awaiting_approval` and `in_production` email the customer. `shipped` is left to `shipment.created`, which is gated off by `FULFILLMENT_BRIDGE_NOTIFY`. (customer-portal)
- Fulfilment: pass `location_id` explicitly, because the stock sits at supplier locations that have no shipping option. Do not propose copying stock levels onto Australian Warehouse or sharing one fulfillment set across locations: both were tried on paper and fail. Import core workflows from `@medusajs/medusa/core-flows`, never `@medusajs/core-flows`. (shipping-and-fulfilment)
- Accepting a quote IS ordering: all three paths run `convertQuoteToOrder`. (customer-features)

**Customers, email, the portal**
- **Portal feature freeze (from 28 Nov 2026):** no new portal features until the first organisation's first order has been delivered. Bug fixes only, each with a check in `pnpm test:portal`. (customer-features)
- Every send cron is gated by an `*_ENABLED` flag. `REORDER_REMINDERS_ENABLED` is **ON** in production, so a change to the reminder builder or template changes a live customer email on the next run. `PROOF_REMINDERS_ENABLED` is **ON** too (since 12 Dec 2026): a change to the artwork-approval email changes the reminder. (customer-portal, crm)
- Every marketing send calls `shouldSendMarketingEmail` first. Audit rows go through `writeAudit`. (crm)
- Attaching anything to a customer by email goes through `findCustomerIdByEmail` / `ownsQuote` (confirmed emails only). `POST /store/customers/me` strips `metadata`; customer-writable metadata needs its own route. (customer-portal)
- Backend lead routes accept only the storefront relay. A new path that calls `leadRelayHeaders()` with the bot check must be listed in `storefront/src/instrumentation-client.ts`, or every visitor reads as a bot. Rotate `REVALIDATE_SECRET` on Fly and Vercel together. (customer-features)

**Storefront code**
- `"use server"` files may only export async functions. `export const x = (…) => …` passes `tsc` and fails the Vercel build. Scan changed `"use server"` files before pushing.
- Type errors fail the Vercel deploy and Jest does not type-check: run `cd storefront && npx tsc --noEmit` before pushing storefront changes (the Checks workflow runs it too, but only after the push).
- `/explore` must stay static: no `searchParams` / `cookies` in its `page.tsx`, and no graph library. (storefront-and-studio)
- The cart and sign-in cookies are `SameSite=Lax`, never Strict: Strict lost the cart when shoppers came back from Zip or Klarna, and they saw Page not found after paying. (storefront-and-studio)

**Backend code**
- The main tsconfig excludes `src/admin`: run `cd backend && npx tsc -p tsconfig.admin.json` before any admin change ships. It is clean as of 5 Dec 2026, so any error is new.
- Backend server code imports with relative paths, never the tsconfig `src` alias (`from 'lib/…'`, `'utils/…'`). The running image has no ts-node or tsconfig-paths: the alias only worked while the old image still carried its dev packages, and it broke the first slim-image release on 6 Dec 2026. The image's smoke test fails the build on one.
- Medusa module providers named in `medusa-config.js` must be direct dependencies in `backend/package.json` (pnpm strict mode hides transitive ones and boot fails). (environment)
- Never schedule a monthly cron (`0 22 2 * *` overflows Node's timer and loops). Use a daily cron gated in the handler. `src/lib/__tests__/backend-traps.spec.ts` fails the build on one, on a send-* job with no on/off flag, and on two modules shipping a migration of the same name (the second is silently skipped). (backend-services)
- A route that takes a design, a picture or a file in its JSON body needs its own `bodyParser: { sizeLimit }` in `backend/src/api/middlewares.ts`. Medusa's default is ~100 KB and answers 413; ten routes shipped without one. `backend/src/api/__tests__/body-limits.spec.ts` fails the build when a route reads a design or base64 field without one; a new big field name goes in its `BIG` list. A body through the storefront also has Vercel's 4.5 MB cap. (storefront-and-studio)
- Reports load orders through `fetchOrdersForReports` with `pg`, and must never change the orders they get back. (admin-and-reports)
- Our own modules' generated update takes one argument: `updateBrands({ id, ...fields })`, never `updateBrands(id, fields)` (that throws `with id "" not found`). Medusa's own modules (products, orders, customers) do take `(id, data)`, which is why the wrong form looks right. Twelve calls had it wrong until 13 Dec 2026; `src/lib/__tests__/module-update-calls.spec.ts` now fails the build on one.
- New order-page UI goes in `backend/src/admin/components/job/widgets/`, not a new zone widget. (admin-and-reports)
- Before any Medusa bump, read the upgrade runbook. The dashboard patch carries the sidebar `alwaysOpen` hunk; without it every nested admin page disappears. (medusa-upgrade)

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

## Tests

- **On every push** ([.github/workflows/checks.yml](.github/workflows/checks.yml), since 6 Dec 2026): backend type-check (server + admin) and Jest, storefront type-check, lint and Jest. A red run means master has a real error: fix it before deploying. The backend tests need `DATABASE_URL`, `JWT_SECRET` and `COOKIE_SECRET` set (CI uses placeholders; locally `backend/.env` has them).
- **Backend**: `cd backend && pnpm test` — Jest with `@swc/jest`. Existing tests in `src/services/customizer-render/__tests__/` and `src/lib/__tests__/`.
- **Storefront**: `cd storefront && pnpm test` — Jest with `@swc/jest`. Test files colocated as `*.spec.ts` next to source.
- **Sync checks**: `pnpm check-sync` runs all eight (production stage, customer tiers, DTF / embroidery / screen / Supacolour pricing, print geometry, Studio fonts present in `backend/fonts/studio`). CI runs all eight on every push (`.github/workflows/sync-checks.yml`; until 6 Dec 2026 it ran only three, none of the pricing ones).
- **E2E**: `cd storefront && pnpm test-studio` — Playwright journeys in `e2e-studio/` (the Medusa starter suite in `e2e/` was deleted 5 Dec 2026: it could not run).
- **Portal checks**: `pnpm test:portal` (repo root) — 557 API checks of the organisation portal (members, tiers, range, on-account checkout, cost centres, POs, approvals, held stock, allowances, group orders, team stores, passwords) against a throwaway copy: embedded Postgres + a local backend with every live key blanked ([scripts/portal-e2e/](scripts/portal-e2e/), ~8 min, stops if port 9000 is busy). **Run it before every backend deploy that touches portal code, and add a check with every portal bug fix.** When behaviour changes on purpose, change the check in the same commit: four had gone stale within three days.
- **Portal browser journey**: [storefront/e2e-studio/portal.spec.ts](storefront/e2e-studio/portal.spec.ts) runs with the Studio journeys (every deploy + nightly): sign in → organisation → Our range → cart → checkout up to Review. It never places the order. Needs GitHub secrets `PORTAL_TEST_EMAIL` / `PORTAL_TEST_PASSWORD` (skips without them) and the permanent test organisation "SC Prints Portal Test" (on account, one saved address, one range design): never delete it.
- **Portal errors**: the nightly site check ([scripts/site-check/errors.mjs](scripts/site-check/errors.mjs)) fails, and so emails, when PostHog records an error, rage click or stalled page on `/account`, `/checkout` or `/allowance`.

Tests written for the four-phase work:
- [storefront/src/modules/customizer/lib/dpi.spec.ts](storefront/src/modules/customizer/lib/dpi.spec.ts) — DPI math + thresholds
- [storefront/src/modules/customizer/lib/build-metadata.spec.ts](storefront/src/modules/customizer/lib/build-metadata.spec.ts) — `CustomizerMetadata` builder helper
- [backend/src/lib/__tests__/production-stage.spec.ts](backend/src/lib/__tests__/production-stage.spec.ts) — Stage list, milestone mapping, email triggers
- [backend/src/api/admin/orders/[id]/production-stage/__tests__/route.spec.ts](backend/src/api/admin/orders/[id]/production-stage/__tests__/route.spec.ts) — Stage-update route handler (mocked scope)

## Operational notes

- **MinIO retention is load-bearing for re-order.** If lifecycle policies GC `customer_original_files` URLs, re-order will display fine but **add-to-cart will fail to re-render print PNGs**. Set retention to indefinite for these objects, or move them to a permanent bucket on order placement.
- **Customizer template size** ([storefront/src/modules/customizer/templates/index.tsx](storefront/src/modules/customizer/templates/index.tsx)) is ~8400 lines. New canvas-related work should consider whether it can live in a separate component before adding to this file. Pure utilities (fabric helpers, file readers, variant resolvers) already live under `lib/` — keep that pattern.
- **Hand-written migration**: the Phase 2 migration ([Migration20260507000000.ts](backend/src/modules/designs/migrations/Migration20260507000000.ts)) was hand-written to match what `npx medusa db:generate designs` produces. If you'd rather have the auto-generated one, delete it and run the generator before `db:migrate`.
- **Migrations run as a Fly release command, not on boot.** [backend/fly.toml](backend/fly.toml) `[deploy] release_command` runs `cd .medusa/server && npx medusa db:migrate --execute-safe-links --execute-safe-search` once per deploy (it also syncs module links and search indexes; the safe flags stop it prompting, see the upgrade runbook) on a 4 GB release machine with a 15m timeout (the 256 MB default OOMs) — out of the hot path of the booting machines. The container's start command ([backend/Dockerfile](backend/Dockerfile) `CMD`) is just `cd .medusa/server && exec node_modules/.bin/medusa start` (one node process; no pnpm or npx wrapper). Mikro-ORM holds an advisory lock during migrate, so the release command is safe to re-run. **Do not move migrations back into the per-machine start script** — that's a 2-4 min penalty on every machine boot (including Fly suspend/resume), and pre-migration code can race against post-migration schema while replicas restart.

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
