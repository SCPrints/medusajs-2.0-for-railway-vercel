# Brands and product taxonomy

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## Brands (single source of truth)

One `Brand` entity owns every product's brand identity. Storefront filtering, brand landing pages (`/brands/[handle]`), and reporting all read from it.

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/brand/](../../backend/src/modules/brand/) |
| Model | [backend/src/modules/brand/models/brand.ts](../../backend/src/modules/brand/models/brand.ts) |
| Migration | [backend/src/modules/brand/migrations/Migration20260511000000.ts](../../backend/src/modules/brand/migrations/Migration20260511000000.ts) |
| Product↔Brand link | [backend/src/links/product-brand.ts](../../backend/src/links/product-brand.ts) |
| Admin REST | [backend/src/api/admin/brands/route.ts](../../backend/src/api/admin/brands/route.ts) + [\[id\]/route.ts](../../backend/src/api/admin/brands/[id]/route.ts) |
| Store REST | [backend/src/api/store/brands/route.ts](../../backend/src/api/store/brands/route.ts) + [\[handle\]/route.ts](../../backend/src/api/store/brands/[handle]/route.ts) |
| Per-product assignment | [backend/src/api/admin/products/\[id\]/brand/route.ts](../../backend/src/api/admin/products/[id]/brand/route.ts) |
| Admin CRUD page | [backend/src/admin/routes/brands/page.tsx](../../backend/src/admin/routes/brands/page.tsx) |
| Admin product widget | [backend/src/admin/widgets/product-brand.tsx](../../backend/src/admin/widgets/product-brand.tsx) |
| Brand picker (reusable) | [backend/src/admin/components/brands/brand-picker.tsx](../../backend/src/admin/components/brands/brand-picker.tsx) |
| Spreadsheet importer resolver | [backend/src/admin/lib/spreadsheet-sync-brands.ts](../../backend/src/admin/lib/spreadsheet-sync-brands.ts) |
| Storefront data layer | [storefront/src/lib/data/brands.ts](../../storefront/src/lib/data/brands.ts) |
| Storefront presentation (logo/colour by handle) | [storefront/src/modules/brands/data/brands.ts](../../storefront/src/modules/brands/data/brands.ts) |
| `/brands/[handle]` landing | [storefront/src/app/\[countryCode\]/(main)/brands/\[handle\]/page.tsx](../../storefront/src/app/[countryCode]/(main)/brands/[handle]/page.tsx) |
| One-shot migration script | [backend/src/scripts/migrate-products-to-brand-entity.ts](../../backend/src/scripts/migrate-products-to-brand-entity.ts) |

**Hierarchy**: brands optionally have a `parent_id` (one level). FashionBiz is the parent of Biz Care, Biz Collection, Syzmik, and Biz Corporates — enables supplier-mix reporting at multiple grain levels.

**Importer**: the spreadsheet sync uses a single "Product Brand" column (back-compat reads "Product Supplier" too). Values are resolved by name or `external_code` (case-insensitive) and missing brands are auto-created. New brands default to `parent_id = null` — staff re-parent in admin.

**Preview UI**: both spreadsheet-sync flows (the "Import new products" and "Update existing" tabs of `/app/product-data`) show a per-product checklist before submitting the batch. Products with validation warnings start unchecked. Unchecking skips the product entirely (no metadata writes, no link).

**Read-path single source of truth**: every brand read goes through the Product↔Brand Module Link. Legacy `metadata.brand` / `metadata.supplier` / `metadata.manufacturer` / `metadata.label` fallbacks were removed from the catalog graph route + `/store/brands/[handle]/products` route on 2026-05-23 after `verify-brand-links` confirmed zero orphans. Drift is now surfaced explicitly by `verify-brand-links` and repaired by `relink-supplier-brands` — never silently masked at read time. Old metadata values may still sit on product rows; they're harmless dead weight.

## Types & tags convention (mandatory for every supplier importer)

Brands aren't enough — the storefront also groups products by **product_type** (Polos, T-Shirts, Bags, …) and by **demographic tag** (Men / Women / Kids / Unisex). Without those two signals a product is invisible to the mega-menu drill-down, the chatbot's recommendations, and most reports. With ~20 suppliers in the pipeline, getting this consistent is mission-critical.

**The contract for every supplier importer:**

1. **Classifier per supplier** — `classify<Supplier>Product(product, unknownLog)` in [backend/src/lib/product-taxonomy.ts](../../backend/src/lib/product-taxonomy.ts). Reads supplier-specific API fields (gender, fit, category, tags…) and produces canonical type + tags via `normalizeProductType` + `normalizeTags`. Existing classifiers: `classifyAsColourProduct`, `classifyFashionBizProduct`, `classifyAussiePacificProduct`.
2. **Title fallback after the classifier** — every importer **MUST** wrap the classifier result in `applyTitleFallbacks(result, productTitle, unknownLog)` ([product-taxonomy.ts](../../backend/src/lib/product-taxonomy.ts)). This fills missing type by right-to-left scanning the title against `PRODUCT_TYPE_ALIASES` and adds a demographic tag if the title contains a "Mens"/"Womens"/"Kids" cue. Defends against APIs that return null/empty source fields (common for accessories on AS Colour, large stretches of FashionBiz's catalog).
3. **Shop categories** — call `ensureCategoryTree(container)` + `assignCategoriesToProducts(container, byHandle, { productIds })` from [shop-categories.ts](../../backend/src/lib/shop-categories.ts). Idempotent; reads `product.type.value` + title-based audience inference to assign `<audience>-<sub>` category handles (e.g. `mens-polos`).
4. **No silent failures** — if a product exits the importer with no type, the audit panel at `/app/product-data` → "Taxonomy audit" will surface it. Run after every supplier import.

**Bulk-fix script**: [backend/src/scripts/backfill-product-taxonomy.ts](../../backend/src/scripts/backfill-product-taxonomy.ts) re-runs `applyTitleFallbacks` on every existing product, then re-assigns Shop categories. Run after expanding alias maps or fixing the title-inference algorithm. `DRY_RUN=1` previews.

**Alias maps live in one place**: `PRODUCT_TYPE_ALIASES` and `TAG_ALIASES` in `product-taxonomy.ts`. Extending these is the right way to handle a supplier that uses unfamiliar vocabulary — never branch in the classifier. Unknown values flow into `unknownLog` (visible in import logs) so the alias map can be grown over time.

**Shop category TREE** in [shop-categories.ts](../../backend/src/lib/shop-categories.ts): 8 top-level audiences — **Mens, Womens, Kids, Workwear, Corporates, Healthcare, Accessories, Spirits**. Mens/Womens share a 28-sub APPAREL_SUBS list (T-Shirts, Pocket Tees, V-Necks, Active Tees, Polos, Active Polos, Business Shirts, Drill Shirts, Hoodies, Quarter Zips, Active Hoods, Softshell/Rain/Puffer/Active Jackets, Puffer/Softshell Vests, Active Shorts, Casual Shorts, Track Pants, Casual Pants, Tanks, Singlets, Active Singlets, Long Sleeves, Casual Shirts, Crewneck Sweatshirts, Zip Up Hoodies). Workwear has 32 subs including Hi-Viz variants per garment (`hi-viz-t-shirts`, `hi-viz-polos`, etc.) — tradies / Industrial / Construction / Hi-Vis. Corporates has 9 subs for office uniforms (Business Shirts, Polos, Knitwear, Blazers, Vests, Pants, Skirts, Dresses). Healthcare has 10 subs for medical/clinical uniforms (Scrub Tops, Scrub Pants, Tunics, Polos, Cardigans, Lab Coats, Jackets, Vests, Pants, Dresses) — distinct from Workwear because "workwear" in Aussie English implies tradies.

**Multi-audience inference** — products cross-list into ALL matching audiences:
- Hi-Viz Womens Polo from Syzmik → `womens-polos` + `workwear-polos` + `workwear-hi-viz-polos`
- Biz Corporates Mens Business Shirt → `corporates-business-shirts` + `mens-business-shirts`
- Mens Pocket Tee → `mens-t-shirts` + `mens-pocket-tees`

**Audience routing signals** (priority order in `inferAudiences`):
1. **Brand-based**: `WORKWEAR_BRAND_HANDLES` (Syzmik, DNC, JB's Wear, Bisley, Hard Yakka, King Gee, Ritemate), `CORPORATES_BRAND_HANDLES` (Biz Corporates, Gloweave), and `HEALTHCARE_BRAND_HANDLES` (Biz Care) — when adding a new brand, decide which of the three "uniform context" audiences it belongs to and add to the right set in [shop-categories.ts](../../backend/src/lib/shop-categories.ts).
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
