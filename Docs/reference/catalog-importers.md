# Supplier catalogue importers and the nightly catalogue sync

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## Catalog importers

### Nightly supplier catalog sync (new styles in, discontinued out) — added 2026-11-19

Until 2026-11-19 nothing added new supplier styles or removed discontinued ones — importers only ran by hand, so AS Colour 4034 (and ~170 other styles) never reached the site. [sync-supplier-catalogs.ts](../../backend/src/jobs/sync-supplier-catalogs.ts) (`0 7 * * *`) now, for AS Colour, FashionBiz (biz-collection, biz-care, biz-corporates, syzmik), Aussie Pacific and Legend Life (since 2026-11-26; no module — the entry's `service` returns the API token, so it skips itself when `LEGENDLIFE_API_TOKEN` is unset):
- **Adds** every listed, non-discontinued style we don't have (matched on the supplier code in metadata first, then handle — a renamed style is never imported twice; a style we set to draft is never re-added). Uses the same import functions as the admin Import buttons ([services/supplier-catalog-sync/](../../backend/src/services/supplier-catalog-sync/)`*-import.ts`) but creates them as **drafts** — Sean's rule: nothing new goes live until he reviews the report and publishes it (the admin Import buttons still publish). Capped at `SUPPLIER_CATALOG_SYNC_MAX_ADDS` (default 100) per supplier per night.
- **Hides** (status → draft, never deletes; stamps `metadata.supplier_sync = { hidden_at, reason }`) live products the supplier marks discontinued (AS Colour `S` suffix, FashionBiz `clearance`, AP `run_out`) or no longer lists. **Safety stop**: if more than max(10, 10% of that supplier's live products) are *missing* from the feed, those aren't hidden (bad feed) and are listed as held in the report; explicit discontinued flags are always applied. **FashionBiz is matched on slug alone**: since Nov 2026 its API lists every Biz Care style under `biz-collection` (the `biz-care` list is empty, `original_brand` also says biz-collection), so new Biz Care styles import branded Biz Collection — re-brand them when reviewing the draft. The nightly FashionBiz stock sync is NOT affected (checked 2026-11-19): `/products/biz-care/au/<slug>/<colour>/` still returns stock for all 34 Biz Care styles, including the 26 scrubs missing from every product list, so those scrubs are live supplier stock, not discontinued — the catalog sync holds them, correctly.
- **Flags AS Colour clearance** (19 Dec 2026): AS Colour outlet styles whose code has no `S` look current in the trade API. The sync reads the Outlet list from the public product search ascolour.com.au uses (Searchspring site `z52tpr`, `bgfilter.categories_hierarchy=Outlet`) and lists any of our published AS Colour products on it under "On AS Colour's clearance list but live here (not changed)". Flag only: it never hides. An unreadable or empty list goes under Problems, never reads as "nothing on clearance". [ascolour-outlet.ts](../../backend/src/services/supplier-catalog-sync/ascolour-outlet.ts) (`clearanceCodes` on the supplier entry). Legend Life has no clearance flag and blocks reads, so it still needs a hand check.
- **Lists supplier price rises** (28 Dec 2026), Mondays only: the importers only create, so a product keeps the cost it was imported at. [price-rises.ts](../../backend/src/services/supplier-catalog-sync/price-rises.ts) compares each published variant's `cost_price_ex_gst_minor` with today's price (each supplier's `costs`) and lists rises in the report email. Nothing is repriced. `PRICES=1` on the script checks any day. Suppliers with no nightly feed (Gildan, JB's Wear, Shaka Wear, DNC, Ramo) are not checked.
- **Emails the report** (added / hidden / waiting / problems, with admin + website links) to `SUPPLIER_CATALOG_SYNC_EMAIL` (falls back to `CONTACT_NOTIFICATION_EMAIL`) so staff review each change.

Pure diff + tests: [plan.ts](../../backend/src/services/supplier-catalog-sync/plan.ts). **Env** `SUPPLIER_CATALOG_SYNC`: `off` (default) | `report` (email what would change, write nothing) | `apply`. Run by hand: `cd /app/.medusa/server && MODE=report npx medusa exec src/scripts/sync-supplier-catalogs.js` (`ONLY=ascolour` to limit).

### AS Colour API importer + hourly inventory sync

Pulls every AS Colour style + variant from their authenticated catalog API, creates Medusa products with bulk-pricing metadata, links each to the AS Colour `Brand`, and refreshes stock at the "AS Colour Warehouse" stock location daily at 03:00 UTC via a delta query. The delta never reports a size AS Colour drops, nor a new size until its stock changes, so the nightly sizes job (`backfill-ascolour-variants`, 06:30 UTC) settles both: it fills new sizes from the full stock feed and sets to 0 sizes missing from both the variant list and the feed (missing from the list only = selling through, keeps its stock). It also skips a size whose SKU or barcode another record already holds, instead of failing the whole product every night.

| Component | Path |
| --- | --- |
| Module (client + service + types + pricing wrapper) | [backend/src/modules/ascolour/](../../backend/src/modules/ascolour/) |
| Initial import script | [backend/src/scripts/import-as-colour-from-api.ts](../../backend/src/scripts/import-as-colour-from-api.ts) |
| Daily stock sync job (`0 3 * * *`) | [backend/src/jobs/sync-ascolour-inventory.ts](../../backend/src/jobs/sync-ascolour-inventory.ts) |
| Shared price ladder | [backend/src/utils/bulk-price-ladder.ts](../../backend/src/utils/bulk-price-ladder.ts) |

Run the initial import with `pnpm --filter backend medusa exec import-as-colour-from-api` (env vars: `IMPORT_LIMIT`, `IMPORT_DRY_RUN`, `IMPORT_INCLUDE_DISCONTINUED`).

**Discontinued styles**: AS Colour appends `"S"` to a `styleCode` to mark it as superseded/discontinued (verified empirically — 22% of their catalog ends in `S` and 75 of those have a paired non-S base still in the catalog). The importer **skips** styleCodes ending in `S` by default. Set `IMPORT_INCLUDE_DISCONTINUED=1` to bypass for one-off historical imports. To delete already-imported discontinued products, run [cleanup-ascolour-discontinued.ts](../../backend/src/scripts/cleanup-ascolour-discontinued.ts) (supports `DRY_RUN=1`).

### FashionBiz API importer + daily inventory sync

Same pattern as AS Colour, for the FashionBiz family (Biz Collection, Biz Care, Biz Corporates, Syzmik — Good-Mates deferred). Hits the public v3 API at `fashionbizapis.com/api/v3/` with `Authorization: Token <FASHIONBIZ_API_TOKEN>`. Products land linked to their respective `Brand` entities (already seeded under the `FashionBiz` parent). Stock refreshes nightly at 04:00 UTC via the "FashionBiz Warehouse" stock location.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/fashionbiz/](../../backend/src/modules/fashionbiz/) |
| Initial import script | [backend/src/scripts/import-fashionbiz-from-api.ts](../../backend/src/scripts/import-fashionbiz-from-api.ts) |
| Daily stock sync job (`0 4 * * *`) | [backend/src/jobs/sync-fashionbiz-inventory.ts](../../backend/src/jobs/sync-fashionbiz-inventory.ts) |
| Pure mapping helpers | [backend/src/modules/fashionbiz/mapping.ts](../../backend/src/modules/fashionbiz/mapping.ts) |
| Pricing wrapper (delegates to shared ladder) | [backend/src/modules/fashionbiz/pricing.ts](../../backend/src/modules/fashionbiz/pricing.ts) |

Run the initial import with:

```bash
IMPORT_BRANDS=biz-collection IMPORT_LIMIT=5 \
  pnpm --filter backend medusa exec import-fashionbiz-from-api
```

Env vars: `IMPORT_LIMIT` (per-brand cap), `IMPORT_DRY_RUN=1` (no DB writes), `IMPORT_BRANDS` (comma-separated subset; default is all four).

**Pricing**: the FashionBiz `prices` array carries three wholesale tiers (`1-99`, `100-499`, `500`). The importer treats `prices[0].price` (the 1-99 tier) as the supplier cost, multiplies by `FASHIONBIZ_COST_ADJUSTMENT` (default 1.0, production should be `1.15` — see env var table), then runs the result through the shared `buildPriceLadder()` markup formula. Same ladder shape as AS Colour, so storefront tier-pricing rendering "just works". The raw 3-tier wholesale array and the adjustment factor that was applied are preserved in `variant.metadata.raw_prices` and `variant.metadata.cost_adjustment` for audit.

The adjustment exists because the public-API "1-99" tier is a *published* price; FashionBiz's distributor storefront charges customers ~15% above that for trade pricing. Without the multiplier the storefront retail ladder underprices garments by ~15% relative to actual cost.

**Idempotency**: create-only by default, keyed by handle (`{brand}-{slug}`, e.g. `biz-collection-p400ms`). Set `IMPORT_UPDATE_EXISTING=1` to ALSO diff + apply changes to existing handles — picks up corrected titles, descriptions, new images, new colour variants FashionBiz added since the last run, and price changes. Driven by the shared [supplier-product-sync.ts](../../backend/src/lib/supplier-product-sync.ts) helper; preserves staff metadata customisations on top-level merge and never deletes variants/images. Tags + categories are NOT re-applied on update (alias-map improvements stay opt-in via `backfill-product-taxonomy.ts`).

**Stock**: lives at a separate `"FashionBiz Warehouse"` stock location, parallel to `"AS Colour Warehouse"`, so per-supplier stock provenance is preserved. The daily job walks every variant whose `metadata.fashionbiz.product_slug` is set, groups by `(brand, slug, colour)`, and calls one `/stock` endpoint per group (FashionBiz has no `updated_at` filter, so a full sweep is required). A colour or product FashionBiz has dropped answers 200 with no items and "Color/Product is not available."; `skusGoneFrom` sets those sizes (and any size missing from a normal answer) to 0, so they stop selling. Before 13 Dec 2026 they kept their last figure: 863 sizes, 136,535 units. A failed call throws and zeroes nothing.

### Aussie Pacific API importer + daily inventory sync + dropship send

Same pattern as FashionBiz, for the Aussie Pacific catalog. Hits `https://api.aussiepacific.com.au/api/v1/` with `Authorization: Bearer <AUSSIE_PACIFIC_API_TOKEN>`. Products land linked to the pre-seeded `Aussie Pacific` Brand (`external_code = "AP"`). Stock refreshes daily at 05:00 UTC at the "Aussie Pacific Warehouse" stock location. Admins can forward AP-line orders to AP's dropship endpoint from the order detail page or the "Aussie Pacific Orders" admin dashboard.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/aussiepacific/](../../backend/src/modules/aussiepacific/) |
| Initial import script | [backend/src/scripts/import-aussie-pacific-from-api.ts](../../backend/src/scripts/import-aussie-pacific-from-api.ts) |
| Daily stock sync job (`0 5 * * *`) | [backend/src/jobs/sync-aussie-pacific-inventory.ts](../../backend/src/jobs/sync-aussie-pacific-inventory.ts) |
| Status-mapping lib | [backend/src/lib/aussiepacific-status.ts](../../backend/src/lib/aussiepacific-status.ts) |
| Send-to-AP admin route | [backend/src/api/admin/orders/\[id\]/send-to-aussie-pacific/route.ts](../../backend/src/api/admin/orders/[id]/send-to-aussie-pacific/route.ts) |
| Order-detail widget | [backend/src/admin/components/job/widgets/order-aussie-pacific-dropship.tsx](../../backend/src/admin/components/job/widgets/order-aussie-pacific-dropship.tsx) |
| Dropship dashboard data | [backend/src/api/admin/dropship/aussie-pacific/route.ts](../../backend/src/api/admin/dropship/aussie-pacific/route.ts) |
| Dropship dashboard page | [backend/src/admin/routes/dropship/aussie-pacific/page.tsx](../../backend/src/admin/routes/dropship/aussie-pacific/page.tsx) |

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
| Module (service + types + mapping + pricing + image scraper, no API client) | [backend/src/modules/gildan/](../../backend/src/modules/gildan/) |
| Pure mapping helpers | [backend/src/modules/gildan/mapping.ts](../../backend/src/modules/gildan/mapping.ts) |
| Pricing wrapper (delegates to shared ladder) | [backend/src/modules/gildan/pricing.ts](../../backend/src/modules/gildan/pricing.ts) |
| BigCommerce image scraper (cached per-style) | [backend/src/modules/gildan/image-scraper.ts](../../backend/src/modules/gildan/image-scraper.ts) |
| CLI import script | [backend/src/scripts/import-gildan-from-xlsx.ts](../../backend/src/scripts/import-gildan-from-xlsx.ts) |
| Classifier | `classifyGildanProduct` in [backend/src/lib/product-taxonomy.ts](../../backend/src/lib/product-taxonomy.ts) |
| Admin upload page | [backend/src/admin/routes/gildan-import/page.tsx](../../backend/src/admin/routes/gildan-import/page.tsx) |
| Admin REST endpoint | [backend/src/api/admin/gildan/import/route.ts](../../backend/src/api/admin/gildan/import/route.ts) |

Run the CLI import with:

```bash
GILDAN_XLSX_PATH=/abs/path/to/file.xlsx IMPORT_LIMIT=5 IMPORT_DRY_RUN=1 \
  pnpm --filter backend medusa exec import-gildan-from-xlsx
```

Or use the admin page at `/app/gildan-import` — upload the .xlsx, tick Dry Run, click Preview, then re-submit without Dry Run.

Env vars (see [backend/src/lib/constants.ts](../../backend/src/lib/constants.ts) for full descriptions):
- `GILDAN_XLSX_PATH` — default xlsx path for the CLI script; ignored by the admin UI (which uploads per-import).
- `GILDAN_COST_ADJUSTMENT` — multiplier on the Classic-tier cost (default 1.0). Adjust if Gildan's invoice rate differs from the column.
- `GILDAN_IMAGE_SCRAPE_CACHE_DIR` — on-disk cache for the image scraper. Default `/tmp/gildan-image-cache`; point at a persistent volume in production so the cache survives redeploys.

**Pricing**: the xlsx ships THREE cost tiers per row (Heavyweight / Midweight / Classic). Per the operator (2026-05-28), SC Prints is charged at the Classic tier (ex GST), so the importer feeds `Classic × GILDAN_COST_ADJUSTMENT` through the shared `buildPriceLadder()`. Stored on `variant.metadata.cost_price_ex_gst_minor` for the tier-pricing regen job. Same ladder shape as FashionBiz / AS Colour / AP, so the storefront tier-pricing UI just works.

**Image resolution** (the gnarly part): the xlsx ships image FILENAMES only (e.g. `102_Blush_01.jpg`) — no URLs. The real CDN URL on `cdn11.bigcommerce.com/s-zjdadllt1z/.../102_Blush_01__72716.1764901939.jpg` appends a hash + timestamp that's unpredictable. The importer scrapes each style's page on `gildanbrands.com.au` once, parses out the full CDN URLs, and caches the filename→URL map to disk per `(brand, style)`. A full first-run import (~97 styles × 300ms) takes ~30s for image scraping; subsequent imports are sub-second.

**Sizes**: options and variant titles use Gildan's size code (S, 2XL), except toddler styles, which Gildan codes S–2XL but labels 2T–6T: `gildanSizeName` in mapping.ts uses the label there. Until 13 Dec 2026 the 5100P toddler tee showed S–2XL; it was renamed in place with [relabel-option-values.ts](../../backend/src/scripts/relabel-option-values.ts) (SKUs, prices and orders untouched; sizes are not in the search index, so only the storefront cache is purged).

**Brand entities**: parent `Gildan Brands Australia` (`handle: gildan-brands-australia`, `external_code: GBA`) auto-created if missing on first import; children `Gildan`, `American Apparel`, `Comfort Colors` are auto-created underneath. Staff can re-parent or adjust external codes in admin afterwards — the importer respects existing brand entities and only fills gaps.

**Idempotency**: same shape as the other importers — create-only by default (existing handles skipped), opt-in `IMPORT_UPDATE_EXISTING=1` (or the admin "Update Existing" checkbox) routes existing handles through the shared `applyProductUpdates` diff path. Picks up corrected titles, image URLs (new ones appended; existing kept), new colour variants Gildan added, and Classic-tier price changes.

**Status filter**: rows with `Status="NEW - INACTIVE"` (~453 rows in the 2026-01 file) are silently dropped before grouping. Active and ACTIVE (casing-inconsistent) both pass.

**Taxonomy quirk**: Gildan uses two structured columns (`Subcategory1` / `Subcategory2`) whose meaning is mutually dependent — e.g. Sub1=`T-Shirt` + Sub2=`Crew Neck` means "T-shirt with a crew collar" (type = T-Shirts), NOT a crewneck sweatshirt. `classifyGildanProduct` uses a 2D Sub1×Sub2 lookup table for this reason rather than feeding Sub2 through `PRODUCT_TYPE_ALIASES` directly (which would mis-classify 3,395 T-shirts). New Sub1/Sub2 pairs surface in the import log and should be added to `GILDAN_SUB1_SUB2_TO_TYPE` rather than papered over with a title fallback.

**No dropship**: Gildan ships pallets to SC Prints' warehouse — not a per-order dropship model. There's no equivalent of the AS Colour / Aussie Pacific dropship widgets.

### JB's Wear (xlsx SKU sheet importer)

JB's sends a per-SKU spreadsheet ("SKU - WEBCC Trade", ~12.7k rows / 515 styles) covering four labels: **JB's Wear** (parent brand, `jbs-wear` → Workwear audience), **Podium**, **Colours of Cotton**, **Johnny Bobbin** (parented under JB's). Same policy as Gildan: no stock data → `manage_inventory: false`, no stock location, no cron. CLI only — on Fly, `fly ssh sftp shell` the xlsx into `/tmp` then `cd /app/.medusa/server && JBS_XLSX_PATH=/tmp/jbs.xlsx npx medusa exec src/scripts/import-jbs-wear-from-xlsx.js` (`IMPORT_DRY_RUN=1`, `IMPORT_LIMIT`, `IMPORT_STYLES=1HT,4P` supported). Create-only, keyed by handle `{brand}-{slug}-{stylecode}`.

| Component | Path |
| --- | --- |
| Pure parsing (grouping, titles, handles, weight) + tests | [backend/src/lib/jbs-wear-catalog.ts](../../backend/src/lib/jbs-wear-catalog.ts) |
| Classifier | `classifyJbsWearProduct` in [backend/src/lib/product-taxonomy.ts](../../backend/src/lib/product-taxonomy.ts) |
| Import script | [backend/src/scripts/import-jbs-wear-from-xlsx.ts](../../backend/src/scripts/import-jbs-wear-from-xlsx.ts) |

- **No discontinued / clearance / sale lines — ever.** The SKU sheet has no status column, so [jbs-wear-exclude.ts](../../backend/src/scripts/jbs-wear-exclude.ts) is the gate (whole style `4LSW` or colourway `1HT/NX`). Paste JB's clearance/discontinued list into it before each import. Seeded 2026-10-14 with the 6 sheet styles that 404 on jbswear.com.au. (Probing colours against jbswear.com.au is NOT reliable — JB's names colour images two different ways.)
- **Pricing**: `WEBCC Trade` column = SC Prints' trade cost, **ex-GST (confirmed with JB's 2026-10-14 — matches the trade price on jbswear.com.au, e.g. 1BT3 = $8.34)**, per SKU (each variant gets its own ladder). `JBS_COST_ADJUSTMENT` (default 1.0) if the invoice rate differs.
- **Images (front + back for the customizer)**: JB's Hightail pack (flat-lays, 900×1101, `_01` front / alt `_03` back — sheet columns `Hightail Colour Image` / `Hightail Alt Colour Image`) is downloaded locally, then [upload-jbs-wear-images.ts](../../backend/src/scripts/upload-jbs-wear-images.ts) pushes it to R2 as `jbs-wear/<STYLE>_<COLOUR>_front|back.jpg` (`JBS_XLSX_PATH` + `JBS_IMAGES_DIR`, run locally, idempotent). The re-key matters: the storefront's `garmentUrlViewRank` tells front from back by the words "front"/"back" in the URL, which JB's `_01`/`_03` names lack. **Run the uploader before the importer** — the importer prefers those R2 shots, falls back to the sheet's jbswear.com.au `Colour Image URL` (front only), and HEAD-validates everything. ~96% of colourways have both views; the rest are mostly aprons/PPE/footwear.
- **Weight**: carton gross weight ÷ carton qty → `variant.weight` (real data, beats the 300g shipping default).
- **Taxonomy**: Sub Category drives type (`Hi Vis ` prefix stripped); Category drives audience tags (Hi Vis Tradewear → `Hi-Vis`, Traditional Workwear → `Industrial`, Scrubs → `Healthcare`). A colour name with two colour codes in one style (4P White = WS + WX) becomes `White (WS)` / `White (WX)`.

### Legend Life (REST API importer + daily stock sync) — added 2026-11-26

One API for 15 labels distributed by Legend Life / Epicentre Trading (Stormtech, Legend, Legend Black, Atlantis, Stedman, James Harvest, Harvest & Frost, Printer, Beacon, Next Level, Great Southern, Swissdigital, Tirano, Umbra, Exton): 838 styles / 13,191 SKUs in Nov 2026. `LEGENDLIFE_API_TOKEN` (Bearer, generated in the Legend Life account → API Data Feed; Fly secret + local `backend/.env`). Docs: Swagger at `https://api.legendlife.com.au`. The old SOAP API (`epicentre_order.create`, `epicentre_shipping.getrates`) is deprecated; it is the only one that can place orders, so there is no dropship send yet.

| Component | Path |
| --- | --- |
| Client + pure mapping (stock, cost, weight, handles, gallery) + tests | [backend/src/lib/legendlife-catalog.ts](../../backend/src/lib/legendlife-catalog.ts) · [spec](../../backend/src/lib/__tests__/legendlife-catalog.spec.ts) |
| Classifier | `classifyLegendLifeProduct` in [product-taxonomy.ts](../../backend/src/lib/product-taxonomy.ts) |
| Import (creates DRAFTS; script + shared function) | [backend/src/scripts/import-legendlife.ts](../../backend/src/scripts/import-legendlife.ts) · [legendlife-import.ts](../../backend/src/services/supplier-catalog-sync/legendlife-import.ts) |
| Daily stock sync (`30 5 * * *`, no-op without the token) | [backend/src/jobs/sync-legendlife-inventory.ts](../../backend/src/jobs/sync-legendlife-inventory.ts) |

Run: `cd /app/.medusa/server && npx medusa exec src/scripts/import-legendlife.js` (`IMPORT_DRY_RUN=1`, `IMPORT_LIMIT`, `IMPORT_STYLES=ST2000,JH100`). Create-only, keyed by handle `{brand}-{name}-{style}`; every product lands as a **draft** for staff to review.
- **Price**: `price1` of `/customer/stylePricingAndStock` (the smallest-quantity band) × `LEGENDLIFE_COST_ADJUSTMENT` (default 1) → shared ladder. `qtyN` is the TOP of each band (19 = 1–19). Trade prices are ex-GST (confirmed by Sean 2026-11-26). Orders are placed on the Legend Life website, not by API (only the retiring SOAP API had ordering; the REST API has none) — no dropship integration wanted.
- **Stock**: per-SKU `Total` location (BNE + MEL + brand-direct, excluding On Order) at "Legend Life Warehouse". Levels are strings capped at "500+" / "1000+". No bulk call: the job asks once per imported style, 4 at a time (~2½ min).
- **Images**: one flat FRONT per colour (filenames carry the colour code, not the name), hotlinked from `www.legendlife.com.au`; base/alt images are model shots. **No back photos** → the Studio's generic back drawing (below). Their Cloudflare 403s Python's default user agent; Node fetch / Next are fine.
- **Brands**: one Brand row per label, no parent (Legend Life is the distributor, recorded in brand metadata, like Shaka Wear). No discontinued flag in the API, so the nightly supplier catalogue sync hides a live Legend Life product only when it drops off their list (safety stop applies). The import logic is `importLegendLifeStyles` in [services/supplier-catalog-sync/legendlife-import.ts](../../backend/src/services/supplier-catalog-sync/legendlife-import.ts), shared by the script and the sync; it skips undecoratable items (`isUnprintable`).

**Generic back photo (all suppliers)**: when a TOP has no back photo for the chosen colour, `getGarmentImageUrlForPrintSide` returns `{backend}/garment-back/{tee|polo|crew|hood|singlet|shirt|jacket}?c=<hex>` (kind from the title, colour from `resolveGarmentSwatchColor`) instead of the front photo or a positional guess. The backend route ([api/garment-back/[kind]](../../backend/src/api/garment-back/[kind]/route.ts) + [lib/garment-back.ts](../../backend/src/lib/garment-back.ts)) recolours a white AS Colour back flat-lay, stored as a 4:5 shading map in `backend/src/assets/garment-backs/` (light colours multiply, dark colours add the folds back), and caches for a year. Arrives already coloured, so the canvas doesn't tint it; it's labelled "Generic back preview". Vests / gilets and non-tops (bags, caps, towels) keep their own colour's front. The first attempt (hand-drawn SVG line drawings, 26 Nov) looked unprofessional and was replaced the same day — use real photography for any new generic view.

### Shaka Wear (PDF price list → baked-data seed)

The leanest importer — no API and no CSV. The only source is the AU distributor **Prime Example**'s PDF wholesale price list (`Price_List_PrinterPartner_Jan2026.pdf`) + their 2026 catalogue. The 6 styles SC Prints stocks (sizes, ex-GST costs, AU colour names) are baked into a committed data module; images + marketing copy are hotlinked from the Shaka Wear US site (Shopify CDN), matched to the AU colour names. No stock data → variants are "always available" (`manage_inventory: false`), no stock location, no sync cron — same policy as Gildan.

| Component | Path |
| --- | --- |
| Resolved catalog data (sizes, costs, colour→images, descriptions) | [backend/src/scripts/shaka-wear-catalog.ts](../../backend/src/scripts/shaka-wear-catalog.ts) |
| Seed importer | [backend/src/scripts/import-shaka-wear.ts](../../backend/src/scripts/import-shaka-wear.ts) |
| Storefront logo (recoloured grey, matches other tiles) | [storefront/public/images/brands/logos/shaka-wear.png](../../storefront/public/images/brands/logos/shaka-wear.png) + presentation entry in [storefront/src/modules/brands/data/brands.ts](../../storefront/src/modules/brands/data/brands.ts) |
| Image-host allowlist (`cdn.shopify.com`) | [storefront/next.config.js](../../storefront/next.config.js) |

Run with `pnpm --filter backend medusa exec src/scripts/import-shaka-wear.ts` (`IMPORT_DRY_RUN=1` / `IMPORT_LIMIT=N` supported). Idempotent — create-only, keyed by handle; to re-seed, delete the products in admin and re-run.

**Pricing**: the price list states "Price Ex GST", so each size's cost feeds `buildPriceLadder()` directly (cost-adjustment 1.0). Cost is **per-size** — 10M-001's 3XL and 10M-005's 2XL are dearer than their base sizes, so each variant gets its own ladder (the AS Colour within-style cost-variation pattern), not one product-level cost.

**Brand**: standalone `Shaka Wear` brand (`external_code = "SHAKA"`), no parent. The distributor (Prime Example) is recorded in brand + product metadata, NOT as a parent brand — Shaka Wear is the brand identity, Prime Example is just the AU supplier. Brand row `logo_url` is left null on purpose so the storefront falls through to the local presentation logo.

**Colours**: the PDF shows swatches only (no names); names came from the distributor's 2026 catalogue and were matched to the US site's per-colour images (light normalisation, e.g. AU "Denim" → US "Washed Denim", "Off-White" → "Off White"). The US "L/S Standard" style is `10M-104` on the Jan-2026 price list but `10M-105` in the 2025 catalogue — the price list (newer) wins.

**Regenerating**: if the price list or stocked colours change, re-run the generator described in the header of `shaka-wear-catalog.ts` (sizes/costs are hand-edited from the PDF; images re-scraped from the US site's JSON-LD `ProductGroup`).

**Post-deploy**: products auto-index to Meilisearch via the plugin's `product.created` subscriber when the script runs on prod; if search/listings lag, run `reindex-meilisearch.ts`.
