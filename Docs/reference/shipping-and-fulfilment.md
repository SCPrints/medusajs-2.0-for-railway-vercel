# Shipping rates, Shippit, fulfilment locations, AusPost, dropship

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## Shipping & dropship

### Customer-facing rate: single weight-based "Standard Shipping" (current model)
The storefront checkout shows **one** shipping option — "Standard Shipping (AU)" — whose price is computed from the cart's **total weight** by an in-house calculated fulfillment provider (`scp_scp`). No flat per-order rate, no external carrier call. This replaced the old hybrid (flat ≤3kg manual `$10/$15` + `Express` + blank-carrier ShipStation/AusPost "live quote" options), which underpriced bulk orders (every cart weighed ~packaging-only because nothing in the catalog has a weight set) and showed a priceless, unselectable Express.

| Component | Path |
| --- | --- |
| Provider (pure weight→price, no external API) | [backend/src/modules/scp-shipping/](../../backend/src/modules/scp-shipping/) |
| Weight→price ladder (the tunable numbers; the fallback) | [backend/src/lib/shipping-rate.ts](../../backend/src/lib/shipping-rate.ts) |
| Shippit live quote + ladder fallback (`resolveShippingRate`, the one price source) | [backend/src/lib/shippit-quote.ts](../../backend/src/lib/shippit-quote.ts) |
| Quote-vs-bands probe (`SHIPPIT_API_KEY=… node --experimental-strip-types …`) | [scripts/shippit-quote-compare.mjs](../../scripts/shippit-quote-compare.mjs) |
| Cart-weight calc + default-garment-weight fallback | [backend/src/lib/cart-weight.ts](../../backend/src/lib/cart-weight.ts) |
| Type → grams estimates + `pickGarmentWeightGrams` (unit-tested) | [backend/src/lib/garment-weights.ts](../../backend/src/lib/garment-weights.ts) |
| Backfill `product.weight` from type (`DRY_RUN=1`) | [backend/src/scripts/backfill-product-weights.ts](../../backend/src/scripts/backfill-product-weights.ts) |
| Storefront options endpoint (narrows to `scp_*`) | [backend/src/api/store/cart-shipping-options/route.ts](../../backend/src/api/store/cart-shipping-options/route.ts) |
| Provider registration (`id: "scp"`, unconditional) | [backend/medusa-config.js](../../backend/medusa-config.js) |
| Prod migration script | [backend/src/scripts/reconfigure-shipping-weight-based.ts](../../backend/src/scripts/reconfigure-shipping-weight-based.ts) |

**The no-weights conundrum, solved by a default:** `SHIPPING_DEFAULT_ITEM_WEIGHT_GRAMS` (default `300`) is the per-unit fallback applied to any line item with no real weight (no `variant.weight` / `product.weight` / `metadata.weight_grams`). So weight scales with quantity *today* even though ~nothing has a weight set; the moment a real weight is entered it overrides the default automatically. **Since the Shippit cutover the quote is driven by weight alone** (Shippit ignores dimensions/carton count), so the 300 g default over-quotes tees (~200 g) by ~50% on bulk orders and under-quotes hoodies (~550 g) by ~45%. `backfill-product-weights.ts` sets `product.weight` from the estimated type → grams table in [garment-weights.ts](../../backend/src/lib/garment-weights.ts) for every product with no weight; it never touches a product or variant that already has one (JB's Wear variants carry real carton weights). Run `DRY_RUN=1` first and have Sean confirm the estimates; types missing from the table are counted, not guessed. `calculatePrice` returns **dollars (major units), GST-INCLUSIVE** since the 2026-07 HOLD cutover — the customer pays exactly the band amount; the provider marks the rate tax-inclusive and Medusa extracts the embedded GST (÷11). The ladder lives in code (not env) on purpose: shipping prices are business numbers that belong in code review. Shipping is postage only. The $15 small-order charge (admin time + inbound freight at qty 1-9, amortised above) is DELIBERATE and lives in the garment ladder as `FREIGHT_IN_ALLOWANCE_AUD = 15` ([bulk-price-ladder.ts](../../backend/src/utils/bulk-price-ladder.ts)); a 2026-10-19 attempt to move it into the shipping bands was reverted the same day and the catalogue was never repriced. Do not move it into shipping or zero it.

**Shippit live quote (2026-10-19):** the same `scp_scp` option is priced by `resolveShippingRate()` in [shippit-quote.ts](../../backend/src/lib/shippit-quote.ts), called from both the provider's `calculatePrice` and the `cart-shipping-options` route (so the stamped `shipping_decision.amount_aud` is what the customer pays). With `SHIPPIT_API_KEY` set it POSTs `/quotes` (body wrapped in `quote`, standard service, `return_all_quotes: true`, ONE parcel of `total ÷ ceil(total/20 kg)`) for the cart's weight + the customer's postcode/suburb/state, takes **AusPost MyPost Business's** quote only (`WEBSITE_COURIER` — staff still book any carrier by hand in Shippit; web orders avoid Aramex/CouriersPlease after their lost-parcel history) and charges `ceil(price × parcel count)` — AusPost prices per parcel with no consignment discount and errors on qty > 1, so a 10-carton job is 10 × one carton. Postage only; the small-order / inbound-freight charge stays in the garment ladder (commit 5cb0ad42). Falls back to the ladder (and records `fallback_reason`) for no key, non-AU, incomplete address, timeout (5 s), or AusPost not quoting. Shippit quotes are dead-weight only (dimensions and carton count were tested and change nothing); whether carriers bill cubic adjustments later is unverified. **Why**: the probe showed the ladder is a Sydney price charged nationally — Sydney over-recovered up to $37, Dubbo/Darwin (flat $32 TNT) lost ~$21 on a one-garment order. **Gotchas**: Shippit matches `dropoff_suburb` against its gazetteer exactly ("Brisbane" fails every carrier, "Brisbane City" works — `shippitSuburb` aliases the two capitals, anything else that misses falls back); Shippit's `price` is **inc-GST** (its `price_breakdown` carries a `gst` line that sums into the headline — verified 2026-10-19), so `SHIPPIT_QUOTE_GST_MULTIPLIER` is 1; the first hour live ran at 1.1 and overcharged ~10%. In-process 10-min cache per (postcode, suburb, state, parcels).

**Cutover runbook (existing prod DB):** (1) `cd backend && fly deploy` (registers the `scp_scp` provider); (2) `cd /app/.medusa/server && DRY_RUN=1 npx medusa exec src/scripts/reconfigure-shipping-weight-based.js` to preview, then re-run without `DRY_RUN` (creates the one weight-based option, soft-deletes Express + flat + live-quote options); (3) `git push origin master` for the storefront banner/display changes. The custom route filters to `scp_*` with a fallback to the unfiltered list, so checkout never dead-ends if the option isn't created yet. The ShipStation/AusPost providers below stay registered but are **not** surfaced at checkout under this model — they remain the future live-rate upgrade path (flip the route filter + create calculated options) once real weights + AusPost creds land.

### Fulfilment: stock locations, and why the production stage drives it

**Every inventory level lives at a location that cannot ship.** Supplier importers create their own stock location and put all levels there — AS Colour 7,272, FashionBiz 11,008, Aussie Pacific 8,279 (~26.5k). Only `Australian Warehouse` carries a fulfillment set (via [seed.ts](../../backend/src/scripts/seed.ts) — the `"Australian Warehouse delivery"` set owns the `"Australia"` service zone and therefore `Standard Shipping (AU)`), and it holds **5** levels. No location has both stock and a shipping option, so until 2026-08-03 *no order in the system could be fulfilled* — the admin modal always failed with `Inventory level for item … and location … not found`.

**The fix is `location_id`, passed explicitly.** `createOrderFulfillmentWorkflow` accepts a `location_id` and does **not** require that location to have a shipping option — the location↔shipping-option coupling is a constraint of the admin modal's dropdown, not of the workflow. So fulfilment happens at the supplier warehouse where the stock actually is.

**Two fixes that look right and are not — do not re-propose:**
- *Backfill levels onto Australian Warehouse.* Reservations are created at the supplier location, so fulfilling elsewhere strands them (`reserved_quantity` leaks), and the nightly supplier syncs only maintain the supplier locations, so the copies go stale immediately.
- *Share one fulfillment set across locations.* **Impossible, not merely fragile.** Medusa's link layer rejects it with `Cannot create multiple links between 'stock_location' and 'fulfillment'` — a fulfillment set belongs to exactly one location (`FulfillmentSet.location` is singular; `StockLocation.fulfillment_sets` is a list).

**The bridge**: staff used to maintain the production tracker *and* Medusa's `fulfillment_status` by hand — and since nothing in the codebase ever created a fulfillment, orders sat on "Not fulfilled" forever. [order-stage-sync-fulfillment.ts](../../backend/src/subscribers/order-stage-sync-fulfillment.ts) now derives fulfilment from the stage: `shipped` creates the fulfillment + shipment, `delivered` also marks it delivered. One dropdown, both systems. It never rethrows — a bridge failure must not break the stage change staff already committed to.

| Component | Path |
| --- | --- |
| Bridge subscriber (`order.production_stage_changed`) | [backend/src/subscribers/order-stage-sync-fulfillment.ts](../../backend/src/subscribers/order-stage-sync-fulfillment.ts) |
| Read-only diagnostic (levels + sets per location, per-order reservations) | [backend/src/scripts/diagnose-fulfillment-locations.ts](../../backend/src/scripts/diagnose-fulfillment-locations.ts) |

**Location resolution is 3-tier, and tier 2 is the common path**: reservations → any location holding levels for the order's SKUs → Medusa's default. Tier 2 is not redundant — **a dropshipped order releases its reservations once the supplier ships it** (order #41: stock present at AS Colour Warehouse, `reserved 0`, no reservation rows). Most volume is dropship, so tier 2 carries it; without it those orders fall through to Medusa's default, which is always the shipping option's location — i.e. Australian Warehouse, the one without the stock.

**Env**: `FULFILLMENT_BRIDGE_ENABLED` (default on; `=false` disables). `FULFILLMENT_BRIDGE_NOTIFY` (default **off**) — the ORDER_SHIPPED email is deliberately delegated to `shipment.created` rather than sent by the stage subscriber (see `DOWNSTREAM_STAGES_THAT_EMAIL` in [production-stage.ts](../../backend/src/lib/production-stage.ts)), so it has **never fired** in production. Turning it on while back-filling old orders would email customers about parcels they received weeks ago.

**Debugging any "can't fulfil" report**: run the diagnostic first — `ORDER_ID=order_… npx medusa exec src/scripts/diagnose-fulfillment-locations.js`. It writes nothing and shows exactly which location has the stock and where the reservations sit.

**Medusa gotchas this cost us:**
- `Order↔Fulfillment` is a **module link**, not an ORM relation. `retrieveOrder(id, { relations: ["fulfillments"] })` throws `Entity 'Order' does not have property 'fulfillments'` — read them via `query.graph`. Graph values arrive **undecorated**, so normalise quantities before use.
- `markOrderFulfillmentAsDeliveredWorkflow` takes **camelCase** `{ orderId, fulfillmentId }`; its sibling fulfilment workflows take snake_case.
- Import core workflows from `@medusajs/medusa/core-flows`, **never** `@medusajs/core-flows` — the latter type-checks in the IDE and throws at runtime, because pnpm strict mode hides transitive deps (same trap as the module-provider note in the Redis section).

### Australia Post direct fulfillment provider
Uses AusPost's classic **Shipping & Tracking API v1** with **HTTP Basic Auth** (`Authorization: Basic base64(api_key:api_password)` + `Account-Number` header — NOT OAuth; AusPost's OAuth flow belongs to its separate newer "Parcel Send"/v2 generation, which MyPost Business accounts don't use) against a MyPost Business account + Credit (Charge) Account. AusPost has no webhook push, so tracking events sync via a 4-hourly poll cron rather than a realtime webhook.

| Component | Path |
| --- | --- |
| Module + service + OAuth client + address mapping | [backend/src/modules/auspost/](../../backend/src/modules/auspost/) |
| Tracking-poll cron (`0 */4 * * *`) | [backend/src/jobs/sync-auspost-tracking.ts](../../backend/src/jobs/sync-auspost-tracking.ts) |
| Parcels widget (renders only for auspost_* fulfillments) | [backend/src/admin/components/job/widgets/order-auspost-parcels.tsx](../../backend/src/admin/components/job/widgets/order-auspost-parcels.tsx) |
| Provider-switch in cart shipping endpoint | [backend/src/api/store/cart-shipping-options/route.ts](../../backend/src/api/store/cart-shipping-options/route.ts) |
| Setup checklist + cutover playbook | [Docs/AUSPOST_SETUP.md](../AUSPOST_SETUP.md) |

**Env**: `AUSPOST_API_KEY` + `AUSPOST_API_PASSWORD` + `AUSPOST_ACCOUNT_NUMBER` + `AUSPOST_WAREHOUSE_*` (postcode/city/state/address_1/phone/name). **All three credential vars are required** — partial config silently fails to register the provider at boot. `AUSPOST_TEST_MODE=true` routes through the testbed (`/test/shipping/v1`). **Provider switch**: `LIVE_SHIPPING_PROVIDER` (default `shipstation`) flips the cart-shipping-options filter between the two providers without code changes — both stay registered during transition.

**Service codes** are hardcoded to AusPost defaults (`7E55` Parcel Post, `7E54` Express Post) and can be overridden per-account via `AUSPOST_DEFAULT_SERVICE_PARCEL_PRODUCT_ID` / `_EXPRESS_PRODUCT_ID`. AusPost has no equivalent of ShipStation's "list services" endpoint, so the merchant treats these as opaque per-account strings — sync against the `POST /prices/items` response (`items[].prices[].product_id`) if AusPost issues a different code.

**Pricing**: `calculatePrice` returns DOLLARS (major units), matching the scp provider — Medusa's `calculated_amount` for a shipping option is major units, NOT cents. AusPost `/prices/items` returns ex-GST `calculated_price` + `calculated_gst`; we sum them and mark the option tax-inclusive.

**Cred-shape checkpoint (v1 vs v2)**: this code targets v1 + Basic Auth. When creds arrive, confirm the shape — an **API key (UUID) + password** = v1 (this code works as-is); a **client_id + client_secret** = the v2/OAuth generation, which needs a different client + endpoint shapes. See [Docs/AUSPOST_SETUP.md](../AUSPOST_SETUP.md).

**Gotcha 1 — labels are debited on success**. `POST /labels` triggers AusPost billing immediately. The createFulfillment flow wraps this single call without retry to avoid double-charge. If the call 5xxs partway, the AusPost shipment is created but the label isn't — staff regenerate via the admin order detail page.

**Gotcha 2 — testbed labels are generic**. AusPost's testbed returns a sample PDF regardless of payload. Visual QA must be done against one real production label before cutover.

**Gotcha 3 — no cancel after manifesting**. Once a shipment is lodged (or fed to `POST /orders` for eParcel) the DELETE endpoint 4xxs. The cancelFulfillment logs and swallows so the Medusa cancellation flow doesn't roll back the order — operator refunds via the MyPost Business UI.

### AS Colour dropship status sync
AS Colour has no webhooks — every 15 minutes a job polls non-terminal AS Colour orders and writes status / shipments into order metadata.

| Component | Path |
| --- | --- |
| Status sync job (`*/15 * * * *`) | [backend/src/jobs/sync-ascolour-order-status.ts](../../backend/src/jobs/sync-ascolour-order-status.ts) |
| Dropship widget | [backend/src/admin/components/job/widgets/order-ascolour-dropship.tsx](../../backend/src/admin/components/job/widgets/order-ascolour-dropship.tsx) |
| Status mapping | [backend/src/lib/ascolour-status.ts](../../backend/src/lib/ascolour-status.ts) |

180-day lookback to skip ancient orders. Terminal-status filter prevents re-polling completed orders. Shipments endpoint may 404 early — logged non-fatal.

### Aussie Pacific dropship dashboard
See "Aussie Pacific API importer" section above. Dropship dashboard at `/app/dropship/aussie-pacific` (route at [backend/src/admin/routes/dropship/aussie-pacific/page.tsx](../../backend/src/admin/routes/dropship/aussie-pacific/page.tsx); the parent `/app/dropship` lives in [backend/src/admin/routes/dropship/page.tsx](../../backend/src/admin/routes/dropship/page.tsx)).
