# Storefront map, Explore page, print profiles, Studio (customizer) wizard

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## Storefront layout map

### Account dashboard sub-pages
All under [storefront/src/app/[countryCode]/(main)/account/@dashboard/](../../storefront/src/app/[countryCode]/(main)/account/@dashboard/):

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
| `[countryCode]/(main)/sandbox/` | **Animation Lab** — consolidated index of all 14 animation/dev routes grouped into 5 categories (Wordmark animations, Home hero candidates, Scenes & environments, UI labs, Personal). `noindex,nofollow`. Not linked from the site (footer link removed 5 Dec 2026); open it by URL. |

## Explore — the space-themed catalog map (`/explore`)

A map of the catalog drawn as a solar system in **plain DOM** (no physics, no canvas library): the catalog root is the **sun**, brands are **planets** (logo discs with a teal glow, sized by product count) on the inner orbit, top-level audience categories are **moons** on the next orbit, product types are **beacons**, tags are background **stars** (off by default), and products are **dust** that only appears around the selected planet/moon. Positions are pure maths (`layoutOrbits`: ring radius + evenly spaced angle, satellites on concentric rings around the selected hub), the camera is one CSS transform on the scene, and every change is a CSS transition. The home hero's starfield is painted behind it. Reviewed + rebuilt 2026-10-11 ([Docs/EXPLORE_PAGE_REVIEW_2026_10.md](../EXPLORE_PAGE_REVIEW_2026_10.md)); the react-force-graph version was replaced by the DOM orbit map on 2026-10-13 because the simulation made it feel clunky (drift after every click, 180 KB chunk, blurry canvas logos, pixel hit-testing).

| Component | Path |
| --- | --- |
| Backend route (summary via 4 SQL GROUP BYs + 5-min in-process cache; brand/category/type/tag expansions; no prices) | [backend/src/api/store/graph/route.ts](../../backend/src/api/store/graph/route.ts) |
| Server fetcher (`"use cache: remote"`, tags `graph`/`products`/`categories`) | [storefront/src/lib/data/graph.ts](../../storefront/src/lib/data/graph.ts) |
| Page (static — deliberately reads NO `searchParams`) | [storefront/src/app/\[countryCode\]/(main)/explore/page.tsx](../../storefront/src/app/[countryCode]/(main)/explore/page.tsx) |
| Template (HUD, visibility rules, `?focus=` read client-side) | [storefront/src/modules/graph/templates/explore-template.tsx](../../storefront/src/modules/graph/templates/explore-template.tsx) |
| Layout maths (pure, unit-tested) | [storefront/src/modules/graph/lib/orbit-layout.ts](../../storefront/src/modules/graph/lib/orbit-layout.ts) |
| DOM renderer (scene transform camera, drag/wheel/pinch, bodies as buttons/links) | [storefront/src/modules/graph/components/orbit-map.tsx](../../storefront/src/modules/graph/components/orbit-map.tsx) |
| Starfield backdrop (shared with the home space hero) | [storefront/src/modules/graph/components/starfield-backdrop.tsx](../../storefront/src/modules/graph/components/starfield-backdrop.tsx) + [storefront/src/modules/home/components/space-hero/starfield.ts](../../storefront/src/modules/home/components/space-hero/starfield.ts) |
| Palette, ring radii, HUD surface classes | [storefront/src/modules/graph/lib/style.ts](../../storefront/src/modules/graph/lib/style.ts) |
| Client expansion hook | [storefront/src/modules/graph/hooks/use-graph-expansion.ts](../../storefront/src/modules/graph/hooks/use-graph-expansion.ts) |

**Rules that keep it fast (don't undo):**
- The page must stay static: no `searchParams`/`cookies` reads in `page.tsx`. One such read turned the whole body into a per-request dynamic hole whose content never reached the CDN document (React #419 on every load, 30 s fallbacks).
- Nothing auto-expands on load. Products are fetched only when a hub is clicked (`expandNode`), and only the selected hub's products are rendered.
- Ring order is **alphabetical**, never by product count: counts change when an expansion merges in, and re-ordering a ring would move every planet under the user (the camera centred on a planet that then slid away). Layout coordinates are rounded to 2 dp so server and client serialise identical inline styles (hydration).
- Brand logos come from the storefront presentation map by brand handle (`getBrandPresentation`), never from the backend.
- No graph library: `react-force-graph-2d`/`d3-force` were removed on 2026-10-13. Don't reintroduce a simulation; if a layout needs changing, change `layoutOrbits`. The repo-root `node_modules/` that used to hold those libs is gone and ignored.
- The route emits no prices (the old min-over-all-price-rows leaked B2B tier prices into the tooltip). Add a `MIN(amount) WHERE price_list_id IS NULL` query if a price is ever wanted.

## Print profiles (printable areas + techniques + sizes per garment)

The single source of truth for **what can be printed where, with which technique (Print/DTF vs Embroidery), at what size** for a garment. Replaces the invisible title/tag regex inference that used to live only in the storefront customizer (the `is*GarmentProduct` helpers + the `allowedPrintSides` memo). Staff assign every product an explicit, editable profile in admin; the customizer reads the resolved profile instead of guessing.

**Data model**: a product references a profile **by handle** on `metadata.print_profile` (so editing a profile propagates to every product on it). A full-custom product instead carries an inline `metadata.print_config` (a `PrintProfileArea[]`) which **wins** over the handle reference. Each area is `{ key, label, methods[], sizes[], max_prints? }` where `key` is a `GarmentSide` (`front`/`back`/`left_sleeve`/`right_sleeve`/`printed_tag`) and `sizes` are `ScpPrintSizeId`s (`up_to_a6`…`oversize`).

**Per-product technique restriction** (`metadata.print_methods`): a lightweight override layered on top of the assigned profile — `["print"]` = print-only garment, `["embroidery"]` = embroidery-only, absent/both = defer to the profile. At resolve time each area's `methods` is intersected with it and emptied areas drop (e.g. a print-only neck tag disappears on an embroidery-only garment). Set via the **Techniques** tickboxes on the product-detail widget (profile mode); `applyMethodFilter` / `sanitizeMethodFilter` apply it in both the backend resolved-preview ([print-profile route](../../backend/src/api/admin/products/[id]/print-profile/route.ts)) and the storefront resolver. This is the "this garment is embroidery-only" control — distinct from editing a shared profile (which changes every product on it) or going full-custom (which re-defines locations).

**Vocabulary is mirrored** backend ([backend/src/lib/print-profile.ts](../../backend/src/lib/print-profile.ts)) ↔ storefront ([storefront/src/modules/customizer/lib/print-profile.ts](../../storefront/src/modules/customizer/lib/print-profile.ts)). The 4 sizes / 2 methods / 5 sides are small + stable; a sync-check script (production-stage pattern) is a clean follow-up if they ever drift.

| Component | Path |
| --- | --- |
| Module + model (`areas` jsonb) + migration | [backend/src/modules/print-profile/](../../backend/src/modules/print-profile/) |
| Vocabulary, `SYSTEM_PROFILES`, backfill classifier | [backend/src/lib/print-profile.ts](../../backend/src/lib/print-profile.ts) |
| Admin REST (CRUD) | [backend/src/api/admin/print-profiles/route.ts](../../backend/src/api/admin/print-profiles/route.ts) + [\[id\]/route.ts](../../backend/src/api/admin/print-profiles/[id]/route.ts) |
| Store REST (cached catalog) | [backend/src/api/store/print-profiles/route.ts](../../backend/src/api/store/print-profiles/route.ts) |
| Per-product assign (GET resolved + POST handle/custom) | [backend/src/api/admin/products/\[id\]/print-profile/route.ts](../../backend/src/api/admin/products/[id]/print-profile/route.ts) |
| Bulk "Set print profile" action | `set_print_profile` in [backend/src/api/admin/products-manager/bulk/route.ts](../../backend/src/api/admin/products-manager/bulk/route.ts) |
| Admin CRUD page `/app/print-profiles` | [backend/src/admin/routes/print-profiles/page.tsx](../../backend/src/admin/routes/print-profiles/page.tsx) |
| Shared area editor (page + widget) | [backend/src/admin/components/print-profile/area-editor.tsx](../../backend/src/admin/components/print-profile/area-editor.tsx) |
| Product-detail widget | [backend/src/admin/widgets/product-print-profile.tsx](../../backend/src/admin/widgets/product-print-profile.tsx) |
| Product data column + bulk control | [products-manager-tab.tsx](../../backend/src/admin/routes/product-data/components/products-manager-tab.tsx) + [list route](../../backend/src/api/admin/products-manager/list/route.ts) (`print_profile` field) |
| Seed system profiles | [backend/src/scripts/seed-print-profiles.ts](../../backend/src/scripts/seed-print-profiles.ts) |
| Backfill every product | [backend/src/scripts/backfill-print-profiles.ts](../../backend/src/scripts/backfill-print-profiles.ts) |
| Storefront data layer + resolver + flag | [storefront/src/lib/data/print-profiles.ts](../../storefront/src/lib/data/print-profiles.ts) |
| Customizer read (`allowedPrintSides` / methods / sizes memos) | [storefront/src/modules/customizer/templates/index.tsx](../../storefront/src/modules/customizer/templates/index.tsx) |

**Seeded system profiles** (`is_system: true` — editable but not deletable): `short-sleeve-garment`, `long-sleeve-garment`, `sleeveless`, `cap-headwear`, `beanie`, `bag-tote`, `puffer-jacket`, `socks` (print-only, front+back, A6). These reproduce the previous hard-coded heuristics as explicit data (e.g. puffer = embroidery-only, beanie = embroidery-only front, sleeves A6 on short-sleeve / A3 on long-sleeve). **Per-area `methods[]`** is how print-vs-embroidery is controlled — set each area's Techniques (Print (DTF) / Embroidery / both) in the profile editor; the customizer's method picker reads `profileMethodsForSide` and enforces it (embroidery-only areas lock the side to embroidery).

**Storefront read is server-side prop-threading** (no client fetch, no flash): the PDP template + standalone `/customizer` page call `getPrintProfileForProduct(product)`, which resolves `metadata.print_profile`/`print_config` against the cached catalog, and pass `printProfile` → `EmbeddedProductCustomizer` → `CustomizerTemplate`. The customizer's `allowedPrintSides` / `availableMethodsForCurrentSide` / `allowedSizesBySide` memos read it, falling back to the legacy `is*GarmentProduct` heuristics when it's null. This works because the in-customizer "Change product" picker **navigates** (server round-trip), so a swapped product always re-resolves server-side.

**Feature flag** `PRINT_PROFILES_ENABLED` (default OFF; `NEXT_PUBLIC_PRINT_PROFILES_ENABLED` alias accepted). When off, `getPrintProfileForProduct` returns null and the customizer stays on the legacy heuristics — so the module + admin can ship before cutover. **Cutover runbook**: (1) `fly deploy` (migration runs via release_command); (2) `medusa exec src/scripts/seed-print-profiles.ts`; (3) `DRY_RUN=1` then real `backfill-print-profiles.ts` (assigns every published product a profile via the same precedence the storefront used to infer — beanie → cap → puffer → sleeveless → bag/front+back → long-sleeve → short-sleeve); (4) verify in admin; (5) set `PRINT_PROFILES_ENABLED=true` on the storefront + redeploy.

**Backfill classifier fixes the `shorts?` bug**: the front+back detection uses `shorts?(?!\s*sleeve)` so the canonical "Short Sleeve" tag is no longer mistaken for the garment "shorts" (the original symptom — short-sleeve tees capped at front+back). The same fix was also applied to the legacy fallback regex in the customizer for the pre-cutover window.

**Phase 2 (deferred)**: custom-named print areas beyond the fixed `GarmentSide` set — needs canvas geometry / placeholder work in the ~8400-line customizer template. Today "full custom" reuses the known side keys.

## Customizer wizard architecture

The customizer lives in one large file: [storefront/src/modules/customizer/templates/index.tsx](../../storefront/src/modules/customizer/templates/index.tsx) (~8400 lines). Understanding the two rendering modes and the wizard state machine is essential before editing it.

### Two rendering modes

**`/customizer` is staff-only since 5 Dec 2026.** It renders the chromeless staff editor for the admin "Create revised proof", a quote's "Design in Studio", the POS till and team-store design links (`adminProof`, `quote_id`+`qsig`, `pos_session`). Any other visit (old bookmarks, the `?reorder=` / `?design=` fallbacks when a line has no handle) is redirected to `/products/<handle>` with the same params, where the Studio auto-opens. The old customer split-tabs layout (`PdpSplitTabs`) is deleted. Don't link customers to `/customizer`; link to a product or `/store`.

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
| `LineItemDesignPreview` | `components/line-item-design-preview.tsx` | Order-history line-item design render |
| `LineItemMockupPreview` | `components/line-item-mockup-preview.tsx` | Order-history mockup render |
| `MassApplyDialog` | `components/mass-apply-dialog/` | Bulk apply artwork / size across multiple lines (centred overlay dialog) |
| `LowResolutionModal` | `components/low-resolution-modal.tsx` | Phase 4 DPI warning + vectorization upsell modal |

**Coach-mark gotcha**: `CustomizerGuide` uses `useLayoutEffect` + scheduled `getBoundingClientRect()` calls (0 / 150 / 350 / 550 ms) to track spotlight position during layout shifts. Portal-renders the spotlight + tooltip to avoid z-index issues, and the picker modal portals to body for the same reason.

### Canvas ↔ wizard data flow

1. Customer places artwork → Fabric.js fires `object:added/modified` → `syncHandlers` (in the template) refreshes the layers and the DPI warning and calls `saveCurrentSide()`, which updates `sideLayoutsRef`; `decoratedSides` is recalculated from it.
2. Customer picks a print size → `setScpPrintSizeBySide` records it for the current side and `setScpPrintSizeChosen(true)` marks the choice as made.
3. "Add to cart" → `buildCustomizerMetadataBase()` serialises all sides from `sideLayoutsRef` + the per-side print size + `activeSide` into a `CustomizerMetadata` v2 object, which is stored on the cart line's `metadata`.

### Screen print in the Studio: counting and totals (30 Dec 2026)

A phone customer was refused Add to cart four times, then saw $1,078 become $1,672 in the cart.

- **Ink count** is taken from a fixed 600 px export with smoothing off (`canvasPngForColourCount`), never the on-screen canvas: a shrunken phone canvas read a 3-colour logo as 4–6.
- **Black on a black garment is not an ink** (`inksForGarment`, plain "Black"/"Jet Black" only; all-black art keeps its one). Marles and near-blacks still count it.
- **The white base follows the shirt colour** (`followGarmentDarkness`; the customer's own tick lasts until the colour goes light↔dark). On a colour dark **by name** the box is locked on, because the server charges the base on those whatever it says; unticking showed $997.75 for a $1,051.50 cart. A black-on-black design that needs no base is adjusted by hand. In a mixed order, setup counts every screen any colour needs and each cart line carries its own colour's settings (`screenConfigsForColours`), so black ink left out on a black design is counted again when white shirts join it. The server still adds the base to dark lines by colour name, whatever the box says. Not covered: a staff quote sends one design for all colours.
- **Every design total includes setup** (`checkoutTotalCents`: $99 a screen, Supacolour $69 a print). `totalPriceCents` is still the garment lines only.
- A colour-count block opens the Screen Print settings and scrolls to them (`showScreenColourSettings`).
- Phone canvas warnings are a few words; the full sentence shows from `small` up.

### Big designs: layouts kept in R2 (Dec 2026)

Vector designs carry big `sideLayouts` (real cart lines reach 3.9 MB, order lines 5.6 MB). Any over 256 KB go to R2 (`backend/src/lib/side-layouts-archive.ts`). The cart line keeps a **light copy** (every object with its box, `src` and `text`, no vector paths), flagged `sideLayouts_light: true` with `sideLayouts_archived_url`. It prices exactly the same, because cart lines are re-priced on every change.
- **Writing:** every cart write route archives after pricing: `scp-line-items`, batch, `scp-update-design`. The multi-size batch sends the layouts once (`shared_side_layouts`).
- **Restoring:** `restoreSideLayouts` fetches only our own bucket (https, `*.r2.dev` or the `MINIO_PUBLIC_URL` host), since shoppers write line metadata.
- **Over Vercel's 4.5 MB limit:** the Studio posts layouts over 1 MB straight from the browser to `POST /store/carts/:id/design-layouts` and sends only the light copy through Vercel (`offloadBigLayouts` in `modules/customizer/lib/destinations/cart.ts`, on add and on Save changes). Edit-from-cart loads the full design back from `GET …/design-layouts?line_id=`. R2 sends no CORS headers, so the browser can't read the archive itself.
- **Body limits:** `scp-update-design` needs its own limit in `middlewares.ts`. Without it, Medusa's 100 KB default refused every Save changes over ~100 KB with a 413 (fixed 11 Dec 2026).
- **Same bug, four more routes (fixed 12 Dec 2026):** Save to My designs and updating one (`/store/customers/me/designs`, `/:id`), a group order made from a design (`/store/group-orders`) and the BYO enquiry with photos (`/store/quotes`) all kept the 100 KB default. Only 4 designs had ever been saved, all under 5 KB. The BYO form now shrinks photos over 500 KB to 1600 px JPEG in the browser (`modules/home/lib/photo-for-upload.ts`) and keeps all of them under ~3.8 MB, because Vercel refuses a request over 4.5 MB; it used to promise 20 MB. Checks: t23 (portal) and `e2e-studio/byo-photo.spec.ts` (runs the helper in Chromium, no site needed). Two staff routes too: replacing a lookbook tile's photo (`/admin/lookbook/:id`) and adding or editing an organisation range design with an uploaded picture or print file (`/admin/organisations/:id/designs`, `/:design_id`); check t24. Not fixed: the bottle label designer sends uploads as raw data URLs through Medusa's own `/store/carts/:id/line-items` (100 KB); no bottle products exist yet, so fix that before publishing one.

Portal check: `scripts/portal-e2e/t23-studio-big-designs.mjs`.

### Typing straight onto the garment (fixed 12 Dec 2026)

Double-clicking text and typing on the canvas grows it, but the print size and price read `sideLayoutsRef`, which only `saveCurrentSide()` updates. Fabric fires `text:changed` while typing, and the Edit text box kept the old words, so the next keystroke there put them back. A customer saw $24.25 in the Studio and $33.75 in the cart (28 Nov 2026). The `text:changed` handler now refreshes the size handles and the Edit text snapshot, and `input-panel.tsx` follows the selected text's words. Journey: "the print size and price follow text typed straight onto the garment" in `e2e-studio/artwork-checks.spec.ts` (runs on deploy; it failed on the old live site exactly as the customer saw).

### Big uploads and the renderer's SVG limit (fixed 14 Dec 2026)

Every render (mockup, print file, Save Proof) draws an SVG in which the backend has inlined each uploaded picture as base64 (`inlineRemoteSvgImages` in `backend/src/services/customizer-render/service.ts`). librsvg refuses any SVG attribute over 10 MB ("Buffer size limit exceeded, try XML_PARSE_HUGE"), so any picture over ~7.5 MB after shrinking failed: phone photos on 5 Nov (fixed only for photos, by saving them as JPEG), then a 17 MB transparent PNG broke every Save Proof on 14 Dec. The limit itself is now lifted with sharp's `unlimited: true` on every sharp call that reads an SVG holding uploaded files: the three in the render service, the DSP pack (`dsp-pack/pdf.ts`), the mockup PDF artwork and the admin hover thumbnails. Inlined pictures are still capped at 3000 px, so memory stays bounded.
- **Check:** `backend/src/services/customizer-render/__tests__/hard-files.spec.ts` runs ten real files through fetch → shrink → mockup → print file: a 17 MB transparent PNG, a 4000 px transparent PNG, a 600 dpi A3, a large photo JPEG, CMYK, 16-bit, greyscale, palette, a plain SVG and an SVG with a big picture inside, plus the DSP pack on that SVG. Each case checks its file really is that type and size (the first draft's "17 MB" PNG compressed to 2.5 MB and tested nothing). Against the old code, four fail with the production error. **Add a case here for every new kind of file that breaks a render**, rather than a one-off test.
- **Not covered by it:** the browser half (Fabric loading the file, trimming, the upload itself), the R2 render-copy step (no storage in tests), and vector SVGs over 4.5 MB, which go through Vercel's relay as paths and would get a 413 there.

## Customer files through our own domain (`/files`, 12 Dec 2026)

Some networks (Defence) block the bucket's shared `r2.dev` host. Pictures go through `ownDomainImageUrl` (the image service); everything it can't take (SVG, PDF, full-size links, documents) goes through `ownDomainFileUrl`, which maps the bucket address to `/files/…`. `next.config.js` rewrites `/files/:path*` to the bucket (the address is in `src/lib/data/storage-host.json`, shared by both), caches it a day on Vercel's CDN (upload keys are unique), sends `nosniff` and `noindex`, and gives SVGs a sandbox CSP so a customer's SVG can't run script on our domain. The middleware skips `files/`. Used on proofs, quote pages, group orders, allowances, the team-store size guide, order-line original files, PO documents and account documents. If the bucket's public address changes, change `storage-host.json` (and `MINIO_PUBLIC_URL` on Fly).

## Checkout: coming back from Zip, Klarna and other redirect payments (12 Dec 2026)

Zip and Klarna send the shopper to their own site and back to `/checkout?payment_intent=…&redirect_status=succeeded`. The cart and sign-in cookies (`_medusa_cart_id`, `_medusa_jwt` in `storefront/src/lib/data/cookies.ts`) were `SameSite=Strict`, which a browser does not send when the visitor arrives from another site. So the checkout page found no cart and showed **Page not found**, after the money had been taken. That happened to the only Zip order so far (#157, 6 Dec 2026): Stripe's webhook placed the order, but the shopper saw an error and a full cart.
- **Both cookies are `Lax` now.** Don't set them back to Strict: Lax is still not sent on another site's POSTs, and server actions check the request's origin.
- **No cart on the way back** (an old Strict cookie, or another device): `checkout/page.tsx` shows `StripeReturnWithoutCart` (`modules/checkout/components/stripe-return/`) instead of a 404. It reloads once from our own site (`_back=1`), which brings the old Strict cookie, then says "your payment went through, your confirmation email is coming" or, if the payment failed, "nothing was charged". It records `stripe_return_without_cart` in PostHog.
- **Webhook race:** the Stripe webhook completes the cart at the same moment as the page. The page's attempt can get "Cart is already being completed by another request". `placeOrderAfterRedirect` (`modules/checkout/lib/`) tries 4 times, 2.5 s apart. If it still fails, the page shows the same "your payment went through" message instead of nothing, and records `payment_error` with gateway `stripe_redirect_return`.
- Checks: `place-order-after-redirect.spec.ts` (Jest) and `e2e-studio/stripe-return-cookie.spec.ts`. The second runs two local sites in the browser, with no shop and no payment, and shows the Strict cookie missing and the Lax one arriving. WebKit is skipped until it is installed.

## Particle logo hero (`/contact`, `old-hero`, particle-flow)

`modules/home/components/home-particle-logo-hero/` draws up to 55,000 dots on a canvas. The loop stops in four cases: it is off screen, the page is still loading, a text field has focus, or **the picture has stopped changing** (`rafRestingRef`, 12 Dec 2026). That last case covers dots at rest, the entrance finished, tilt and parallax settled, and no pointer movement for 3.5 s. A pointer move, touch, window focus, resize, rebuild or tuning change wakes it.
- **Why:** it redrew the same frame ~20 times a second. On desktop the contact page answered clicks in 248 ms at p75 (PostHog, the worst page on the site). In a test with the mouse parked, the main thread went from 100% busy to 0%. A click went from ~35 ms to under a frame. The picture is identical.
- The logo's `<img>` is also in the server HTML now (`fetchPriority="high"`), so the page's main picture no longer waits for the component's JavaScript (desktop LCP p75 was 3.2 s).
- Measure it: `node storefront/e2e-studio/tools/particle-hero-bench.mjs [git-ref]`. It bundles the component with the backend's esbuild, server-renders and hydrates it in Chromium with the live CSS, and reports main-thread load at rest and while the mouse moves. No dev server is needed. Pass `HEAD` to compare against the last commit.

## Seasonal themes (Halloween, Christmas)

Date-driven site looks with a "<Theme> look" switch in the footer. One theme runs at a time, picked before first paint by an inline head script: `?theme=<name>` > the visitor's saved choice for this season > the Sydney-time date window > classic. Products, Studio and checkout stay classic (`.theme-neutral`), so garment colours never shift.

| What | Where |
| --- | --- |
| Schedule, labels, "order by" cut-offs | [storefront/src/lib/themes/config.ts](../../storefront/src/lib/themes/config.ts): Halloween 1 Oct – 1 Nov (order by 24 Oct), Christmas 1–26 Dec (order by 11 Dec). Cut-offs can be overridden with `HALLOWEEN_ORDER_CUTOFF` / `CHRISTMAS_ORDER_CUTOFF` ("MM-DD") on Vercel. |
| Colours, logo swap/hat, section mark, promo-line switches | [storefront/src/styles/themes.css](../../storefront/src/styles/themes.css) |
| Drawing styles | Halloween: the ink + cel-paint kit in [storefront/src/modules/themes/ink.tsx](../../storefront/src/modules/themes/ink.tsx). Christmas: an Aussie summer set of 12 icons in `christmas/icons.tsx` (Santa-hat sun, barrel wave, Norfolk pines, hibiscus, parcel with a gum bough, starburst, bauble, embroidered patch, tide with a Santa hat, gum nuts, Southern Cross wax seal, Christmas star over the outback), drawn with gradients, bevels and highlights on a 120-unit viewBox. Their animations are Sean's `scp-anim-*` CSS (second version, 7 Dec 2026) in `christmas.module.css`: motion opt-in under `prefers-reduced-motion: no-preference`, translates doubled for the 120-unit viewBox. They pivot on each element's own box, so an animated element never carries a transform attribute. The hero CTA is the bauble; 404 = outback star, guides = patch, screen printing = seal, empty cart = tide, mens/hoodies = pines. `christmas/art.tsx` keeps only the header lights and snowflakes. Rejected before it: an ink-style cast (amateur) and flat icons (too basic); the winter set is in git at 2b0715ea. |
| Each theme's art, hero overlay, header decor, CTA mascot, mascot registry | `storefront/src/modules/themes/<theme>/` |
| Theme-gated placements (lazy, nothing downloads for classic) | [seasonal-decorations.tsx](../../storefront/src/modules/themes/components/seasonal-decorations.tsx): `<SeasonalMascot halloween="…" christmas="…" />` names a mascot per theme |
| Review pages (noindex) | `/au/sandbox/halloween`, `/au/sandbox/christmas` |

Adding a theme: a `[data-theme="x"]` block in themes.css, an entry in `SEASONAL_THEMES`, a `modules/themes/x/` folder, and a branch in each `Seasonal*` component. Check the art without the dev server: `CHRISTMAS_PREVIEW_OUT=/tmp/x.html npx jest themes/christmas/art` writes a page with every mascot plus a header + hero mock.

**What the Studio journeys cost on Vercel (12 Dec 2026):** the request spikes on the bill (170-420k a day against 30-60k) were our own journeys. They run on GitHub's US servers after every deploy and nightly, and each one fetched 12,000-20,000 requests, because every test opens a fresh browser that downloads the site's code and pictures again and loads every menu link ahead. Before 20 Nov the runs failed in 20 s and fetched almost nothing, which is why the spikes started then. `prepareContext` in [helpers.ts](../../storefront/e2e-studio/helpers.ts) now keeps one copy per run of `/_next/static`, `/_next/image` and brand logos, and drops link prefetches (9 journeys: 1,420 → 337 requests; the first full run after the change, 12 Dec, made about 1,630 requests in all). A download still running when a test ends is swallowed, or it fails the test with "Response has been disposed". To see who is hitting the site, `vercel logs requests --since 24h --json` gives each request's user agent, country and edge region for the last day without Observability Plus; older days need it.

Readability on the seasonal header (12 Dec 2026): the header's menu, search and category controls are `text-brand`, which is fine on the classic ink bar but measured 1.86:1 (Christmas red on pine) and 2.64:1 (pumpkin on purple). themes.css gives them the season's `--seasonal-glow` inside `[data-theme-region="header"]` (7.07 and 7.84); buttons and the cart badge keep the brand colour. The footer's last row has `tablet:pb-24` so the fixed "Chat with us" button no longer covers the theme switch. [e2e-studio/seasonal-theme.spec.ts](../../storefront/e2e-studio/seasonal-theme.spec.ts) checks both (contrast of every visible header control at 4.5:1 or better on desktop and phone, and the switch is clickable at the page bottom).
