# Customer portal: stage tracker, saved designs, re-order, DPI

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## Customer-portal feature stack (Phases 1-4)

These four phases compose into the SC Prints customer portal. Each is independently deployable; they layer in build order.

### 1. Production-stage tracker + emails

Staff updates each order's stage in the admin; the customer sees a Domino's-Pizza-style stepper on `/account/orders/details/<id>` and gets emails on major milestones.

| Component | Path |
| --- | --- |
| Canonical stage list, labels, milestone mapping | [backend/src/lib/production-stage.ts](../../backend/src/lib/production-stage.ts) |
| Storefront mirror (kept in sync) | [storefront/src/modules/order/lib/production-stage.ts](../../storefront/src/modules/order/lib/production-stage.ts) |
| Sync check | `scripts/check-production-stage-sync.mjs` (`pnpm check-production-stage-sync` from repo root) |
| Admin route | [backend/src/api/admin/orders/[id]/production-stage/route.ts](../../backend/src/api/admin/orders/[id]/production-stage/route.ts) |
| Admin widget | [backend/src/admin/components/job/widgets/order-production-stage.tsx](../../backend/src/admin/components/job/widgets/order-production-stage.tsx) |
| Email subscriber | [backend/src/subscribers/order-production-stage-changed.ts](../../backend/src/subscribers/order-production-stage-changed.ts) |
| Email template | [backend/src/modules/email-notifications/templates/order-production-stage.tsx](../../backend/src/modules/email-notifications/templates/order-production-stage.tsx) |
| Storefront stepper | [storefront/src/modules/order/components/production-stage-tracker/index.tsx](../../storefront/src/modules/order/components/production-stage-tracker/index.tsx) |

**Stages**: `received` → `art_review` → `awaiting_approval` → `approved` → `blanks_ordered` → `blanks_arrived` → `in_production` → `quality_check` → `shipped` → `delivered`

**Customer milestones** (collapsed for the storefront stepper): `received` → `artwork` → `production` → `shipped` → `delivered`

**Ready-for-production gate** ([production-gate.ts](../../backend/src/lib/production-gate.ts)): moving the production track from `received` to `in_production`/`quality_check` is refused (409 `production_not_ready`) unless artwork is approved and blanks have arrived (only for orders with decorated lines) and any deposit is paid. The checks use the stages the request moves TO, so staff can approve + start in one save. Staff can start anyway with `override_reason`; the reason lands in the history note and an audit row. The bulk route skips not-ready orders (no override); POS fast-forward and automation rules bypass it.

**Due date counts from proof approval** ([order-artwork-approved-due-date.ts](../../backend/src/subscribers/order-artwork-approved-due-date.ts) + [production-due-date.ts](../../backend/src/lib/production-due-date.ts)): when artwork reaches `approved`, `production_due_date` = approval + `PRODUCTION_LEAD_BUSINESS_DAYS` (default 7) business days, stamped `production_due_date_source: "auto"`. Dates staff type in are `"manual"` (older dates with no source count as manual) and are never moved; an audit row flags them when tight. Business days = Mon–Fri in Sydney time, no public holidays ([business-days.ts](../../backend/src/lib/business-days.ts)).

**Proof reminders** ([send-proof-reminders.ts](../../backend/src/jobs/send-proof-reminders.ts), gated `PROOF_REMINDERS_ENABLED`, **on in production since 12 Dec 2026**: the October workflow plan approved it but the flag was never set, so no reminder had ever gone out; on the day it went on, no order was due one): weekday mornings, re-sends the artwork-approval email once per proof round when the customer hasn't answered in `PROOF_REMINDER_BUSINESS_DAYS` (default 2). Stamps `artwork_proof_reminder_sent_at`. The owner alert at 4 business days comes from the stale scan (`awaiting_approval` limit). Email building is shared with the stage subscriber in [proof-email.ts](../../backend/src/services/artwork-approval/proof-email.ts).

**Stages that email the customer**: `awaiting_approval`, `in_production`. `shipped` is intentionally excluded — the tracking email is delegated to `shipment.created` instead. **Caveat**: nothing created a shipment until the fulfilment bridge landed on 2026-08-03, so that email had never actually fired. It's now reachable but still gated off behind `FULFILLMENT_BRIDGE_NOTIFY` — see "Fulfilment: stock locations, and why the production stage drives it".

### 2. Saved designs ("My Designs")

Customers click "Save to my designs" in the customizer; saved designs appear at `/account/designs` and can be re-edited or sent to cart.

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/designs/](../../backend/src/modules/designs/) |
| Migration | [backend/src/modules/designs/migrations/Migration20260507000000.ts](../../backend/src/modules/designs/migrations/Migration20260507000000.ts) |
| Module Link customer↔designs | [backend/src/links/customer-designs.ts](../../backend/src/links/customer-designs.ts) |
| Module registration | [backend/medusa-config.js](../../backend/medusa-config.js) |
| Store CRUD routes | [backend/src/api/store/customers/me/designs/route.ts](../../backend/src/api/store/customers/me/designs/route.ts) + [backend/src/api/store/customers/me/designs/[id]/route.ts](../../backend/src/api/store/customers/me/designs/[id]/route.ts) |
| Storefront data layer | [storefront/src/lib/data/designs.ts](../../storefront/src/lib/data/designs.ts) |
| `/account/designs` page | [storefront/src/app/[countryCode]/(main)/account/@dashboard/designs/page.tsx](../../storefront/src/app/[countryCode]/(main)/account/@dashboard/designs/page.tsx) |
| Grid component | [storefront/src/modules/account/components/designs-grid/index.tsx](../../storefront/src/modules/account/components/designs-grid/index.tsx) |

The `Design` row carries `customer_id` denormalised on the table for cheap filtering, AND a Module Link for graph queries (`customer.designs`). Pick whichever your call site finds easier.

**Signed out: "Email me this design" (built 12 Dec 2026, behind `GUEST_DESIGN_EMAILS_ENABLED`; Sean approved the email wording 12 Dec 2026, so it goes on with the deploy that ships it).** Before this, a signed-out shopper who clicked Save was told to sign in, and almost none did (4 of the 24 who left the quantity step in Nov-Dec hit it; 1 signed up). Now, when the switch is on, Save asks for an email address only and sends a link back to the design.
- The Studio asks `GET /store/designs/guest` whether the switch is on before it shows the email box; switched off, the old "Sign in to save" message stays. The check happens before the mockup render, so a shopper isn't kept waiting 10-20 s first.
- Browser → `POST /api/designs/guest` (storefront relay, bot-checked: listed in `instrumentation-client.ts`) → backend `POST /store/designs/guest` ([route](../../backend/src/api/store/designs/guest/route.ts)). It keeps a `guest_design` row (designs module, id `gdes_…`) and emails the [guest-design template](../../backend/src/modules/email-notifications/templates/guest-design.tsx). The row stores a SHA-256 of the link's key, never the key.
- Abuse caps in [guest-designs.ts](../../backend/src/lib/guest-designs.ts): 5 a day to one address, 10 an hour from one IP; flagged bots are told it worked and nothing is sent. The email says we didn't add them to a mailing list, and it isn't marketing, so no `shouldSendMarketingEmail`.
- The link is the garment page with `?design=gdes_…&key=…`; the Studio loads it through `GET /store/designs/guest/:id?key=` as a read-only design (like someone else's design: Save makes their own copy). Links keep opening with the switch off.
- When a **confirmed** account with the same email opens My designs, `claimGuestDesigns` copies its waiting designs in (once each, `claimed_design_id`). Unconfirmed accounts collect nothing, so nobody can register someone else's address to read their designs.
- Check: `pnpm test:portal t25-guest-designs.mjs` (save, email, link, wrong key, caps, bot, claim, unconfirmed).
- Live check (12 Dec 2026): a headless browser is always flagged by the bot check, so on the live site it gets "Sent" and nothing is saved or emailed. `e2e-studio/guest-save.spec.ts` therefore stops the request in the browser and checks what the Studio sends (runs every deploy). To test the real email and link, save that body with `GUEST_SAVE_BODY_OUT` and send it from the backend machine with [scripts/guest-save/post-on-server.cjs](../../scripts/guest-save/post-on-server.cjs) (steps in the file). First run: email in 1 s, link opened the design, a wrong key opened a blank garment.

### 3. Re-order from order history (with rehydration)

A "Re-order" button on each customizer line of `/account/orders/details/<id>` opens the customizer with the original artwork + layout pre-loaded. The customer can tweak quantities/sizes and add to cart through the existing flow.

| Component | Path |
| --- | --- |
| Per-line "Re-order" button | [storefront/src/modules/order/components/reorder-actions/index.tsx](../../storefront/src/modules/order/components/reorder-actions/index.tsx) |
| Order-line metadata helper | `getOrderLineCustomizerMetadata` in [storefront/src/lib/data/orders.ts](../../storefront/src/lib/data/orders.ts) |
| Rehydration effect | inside [storefront/src/modules/customizer/templates/index.tsx](../../storefront/src/modules/customizer/templates/index.tsx) — handles `?design=<id>` (saved-design re-edit) and `?reorder=<order_id>:<line_item_id>` (order re-order) |

Two-stage hydration: stage 1 fetches the metadata, stage 2 replays it onto Fabric once the canvas is ready (`canvasSize.width > 0`).

**Re-order portal (2026-11-19)** — spec + review findings in [Docs/CUSTOMER_PORTAL_REORDER_2026_11.md](../CUSTOMER_PORTAL_REORDER_2026_11.md). The rules that matter:
- **Approved artwork wins.** Staff "Create revised proof" now posts the side's Fabric objects (`design`) with the proof; `mergeApprovedProofs` ([storefront mirror](../../storefront/src/modules/customizer/lib/approved-proof-design.ts), [backend](../../backend/src/lib/approved-proof-design.ts)) swaps each proofed side into the line's design, rescaled to its canvas. Every re-order read (`getOrderLineCustomizerMetadata`, order-again, reorder-request) goes through it. Proofs saved before this (or flat image uploads) carry no design and fall back to the customer's original. **Except when that proof changed the artwork** (newest proof for a side has an `artwork_url` but no `design`/`design_url`: Studio proofs before 3 Dec 2026, 13 live orders on 12 Dec): `proofSidesWithoutLayout` ([reorder-lines.ts](../../backend/src/lib/reorder-lines.ts); storefront `proofArtworkWithoutLayout` in design-groups.ts, same rule) sends the line to staff (`needs_staff`), the reorder-request quote message tells staff to print from the approved artwork, and the order page hides "Put on another garment" / "Change & re-order" for that design. Re-saving the proof from the admin proof studio stores the layout and lifts it. Checked in `pnpm test:portal` (t2).
- **Designs move between garments.** `?design=`, `?reorder=` and `?carry=1` (Studio "Try this design on another garment", design stashed in sessionStorage `scp:carry-design`) work on ANY `/products/<handle>`; stage 2 detects `productId !== product.id`, drops sides the garment's print profile doesn't allow, keeps sizes it also has, leaves colour to the customer, and shows a notice. Saving a moved or org-shared design creates a NEW design (never overwrites the original).
- **Artwork library.** `customer_artwork` module; the Studio's "Your artwork" tray loads it for signed-in shoppers (`lib_<id>` tray entries) and saves new uploads to it. Tray tiles drag onto the garment (`ARTWORK_DRAG_TYPE`), desktop files drop there too. `?artwork=<id>` places a library logo on load.
- **Order again (one click)**: `POST /store/customers/me/orders/:id/order-again` ([route](../../backend/src/api/store/customers/me/orders/[id]/order-again/route.ts), logic in [reorder-lines.ts](../../backend/src/lib/reorder-lines.ts) + [services/reorder/](../../backend/src/services/reorder/)) copies studio lines into the cart at TODAY's prices (quote-locked prices are NOT kept), new group ids, rebuilt setup-fee lines, `metadata.reorder_of`. On a proofed side the old print file is replaced by the proof's `artwork_url` (or dropped) and the print size is the larger of original/approved. Lines it can't copy come back as `needs_staff` → "Ask us to re-order" (`.../reorder-request`, a `new` quote with `source: "reorder"`, deduped for 24 h).
- **Sharing**: `design.organisation_id` / `customer_artwork.organisation_id`; members see shared rows read-only (`can_edit: false`, `shared_from`); owner/purchaser roles can share. Helpers in [customer-org-sharing.ts](../../backend/src/lib/customer-org-sharing.ts).
- **PO number**: checkout Review step → `cart.metadata.po_number` (cleaned by [clean-cart-po-number.ts](../../backend/src/api/middlewares/clean-cart-po-number.ts)) → order metadata; shown on invoice, receipt PDF, order-placed email, job window, customer order pages.
- **"Save to my designs"** shows in the Studio again (it was silently hidden from May 2026 when the Studio went embedded-only). Saved designs host their uploads first, so they hold URLs, not multi-MB data URLs. A saved design's picture is the front mockup (garment with the design, `mockupForSide`), like staff-added range designs; the flat picture on grey is only the fallback.

**Portal extras batches 2-3 (built 21 Nov 2026)** — full table in [Docs/CUSTOMER_PORTAL_EXTRAS_2026_11.md](../CUSTOMER_PORTAL_EXTRAS_2026_11.md). Rules that matter:
- **Bounced emails (12 Dec 2026).** Resend's `email.bounced` webhook already writes a global `email_suppression` row (reason `bounce`). `lastBounces` / `bouncedSince` (`backend/src/lib/email-bounces.ts`) read it: `GET /store/customers/me/verify-email` returns `bounced` for an unconfirmed account whose address bounced after it was made, and the account banner then says the link can't arrive (fix a typo by making a new account; customers can't change their email on the site). An organisation's pending invites carry `bounced` (only a bounce after the invite was sent), shown under the invite in the Members tab. Check: portal t28.
- **Only confirmed emails match by email.** New sign-ups carry `metadata.email_verification_required = true` until they follow the signed link ([email-verification.ts](../../backend/src/lib/email-verification.ts)); accounts without the flag are confirmed. `findCustomerIdByEmail` / `ownsQuote` ignore unconfirmed accounts, so any new "attach by email" path must go through them. `POST /store/customers/me` strips `metadata` ([customer-metadata-guard.ts](../../backend/src/api/middlewares/customer-metadata-guard.ts)); customer-writable metadata needs its own route.
- **Two-step login is Medusa's core MFA** and needs the Fly secret `AUTH_MFA_ENCRYPTION_KEY`.
- **Customer portal messages are order comments** written as `email:portal:<customer_id>`; what a customer may read is decided only by `visibleMessages` in [job-messages.ts](../../backend/src/lib/job-messages.ts). Problems / size swaps live on `order.metadata.customer_requests` and never change the order.
- **Rush and split delivery are requests** (`cart.metadata.rush_request`, `split_delivery`): no price is charged; staff confirm.
- **`REORDER_REMINDERS_ENABLED` is ON in production** (checked 21 Nov 2026), so any change to the reminder builder or template changes a live customer email on the next cron run. The smarter reminder (#10) is built but reverted (`da81fc37`) until Sean approves the email.
- **`"use server"` files may only export async functions.** `export const x = (…) => post(…)` passes `tsc` and fails the Vercel build ("export was not found"). Before pushing storefront work, scan changed `"use server"` files for `^export ` lines that are not `export async function` / `export type`.
- **Throwaway-DB tests:** Medusa 2.22's `loadEnv` fills BLANK env vars from `backend/.env`, so blanking keys no longer isolates a run; preload a script that makes `.env` read as empty.

### 4. Live DPI warning + vectorization service

Computes effective DPI = `image source pixels / (rendered canvas px / canvas-px-per-inch)` for every Fabric image; opens a modal if the worst image is below 150 DPI; offers two paths (re-upload or pay for vectorization).

| Component | Path |
| --- | --- |
| Effective-DPI calculator | [storefront/src/modules/customizer/lib/dpi.ts](../../storefront/src/modules/customizer/lib/dpi.ts) |
| Educational modal | [storefront/src/modules/customizer/components/low-resolution-modal.tsx](../../storefront/src/modules/customizer/components/low-resolution-modal.tsx) |
| Modal trigger + cart-add | inside [storefront/src/modules/customizer/templates/index.tsx](../../storefront/src/modules/customizer/templates/index.tsx) |
| Admin widget for the flag | [backend/src/admin/components/job/widgets/order-vectorization-flag.tsx](../../backend/src/admin/components/job/widgets/order-vectorization-flag.tsx) |

**DPI bands**: `>= 250 = ok`, `150-249 = warning` (inline amber text), `< 150 = critical` (modal + amber text).

**Vectorization service**: a hidden Medusa product whose variant ID is set in `NEXT_PUBLIC_VECTORIZATION_VARIANT_ID`. When the customer accepts vectorization, the customizer adds that variant to cart with quantity 1 alongside the garment line(s).

**That product was never created (checked 9 Dec 2026):** neither `NEXT_PUBLIC_VECTORIZATION_VARIANT_ID` nor `NEXT_PUBLIC_VECTORIZATION_DISPLAY_PRICE` is set on Vercel, so checkout has never charged the fee (orders #2-5, #8, #42, #80, #122, #171 asked for it and paid nothing for it). The customer only sees the modal's line "quick fixes from $30, a full redraw $80, custom work $100/hr". Staff add the fee after the order with the widget's **Add Quick fix $30 / Add Full redraw $80 / Other $** buttons: `POST /admin/orders/:id/vectorization-fee` runs one order edit that adds a GST-inclusive line marked `vectorization_for_order: true` (one per order, sends no email), then the payment link in Invoice & payment collects the balance. The widget's badge turns from "Action needed" to "Fee added" once that line is there.

**Typed text and its font**: the "Print sizes & type" summary on the job lists every text layer the customer typed (side, the words drawn in the real font, font name, weight, colour by its Studio swatch name and hex, letter spacing, curved, and a Google Fonts link), so the text can be re-set in the font instead of traced from the mockup. Ink black (light garments) and white (dark garments) are where the text tool starts, so the job notes they may not be a choice. Reader: [backend/src/lib/design-text-layers.ts](../../backend/src/lib/design-text-layers.ts).

**Studio fonts on the server (9 Dec 2026):** the Studio sends text to the render service as live SVG text naming its font, so the server must have the font file. Until 9 Dec it had none of the Studio's Google fonts and drew them all in DejaVu Sans: #171's Pacifico "Titch" came out as plain sans on the print file and proof, and #113 / #122 (Inter) were drawn in DejaVu too. The files now live in [backend/fonts/studio/](../../backend/fonts/studio/), the Dockerfile installs them, the image build fails if sharp draws any of them as the fallback, and `pnpm check-sync` fails if the Studio's font picker has a font without its file there. The words and capitals are always exactly what the customer typed (`text` on the layer): Fabric never changes case, only the typeface was wrong. Orders rendered before the fix keep their old images until staff use "Create revised proof", or until [scripts/rerender-text-proof.cjs](../../scripts/rerender-text-proof.cjs) re-makes a text-only side over the backend (MODE=check proves the rebuilt SVG matches the Studio's pixel for pixel, MODE=save adds the revised proof with a large artwork file; #171's front done 9 Dec 2026).

## Known issues (deferred bugs from the Phase 1-4 audit)

All audit items from the original review have been resolved. See "Fixed" below for the history.

### Fixed (kept here for context)
- ✅ **Logged-in customers' orders weren't appearing on `/account/orders`** — the storefront was creating carts without auth headers, so carts (and the orders they became) had `customer_id = null`. Three places now associate the customer:
  1. [`getOrSetCart`](../../storefront/src/lib/data/cart.ts) creates new carts with auth headers, AND auto-transfers any existing guest cart to the logged-in customer on next access (uses `sdk.store.cart.transferCart`).
  2. [`login`](../../storefront/src/lib/data/customer.ts) calls `transferGuestCartToCustomer()` immediately after token persistence.
  3. [`signup`](../../storefront/src/lib/data/customer.ts) does the same after the post-register login.

  **Shared computer (12 Dec 2026):** signing in must never claim a cart that belongs to another account. `POST /store/carts/:id/customer` answers 403 `cart_taken` when the cart's customer has an account and is someone else (`backend/src/api/middlewares/cart-transfer-guard.ts`, rule in `lib/cart-transfer-guard.ts`); a guest cart is still claimed. On that 403 the storefront drops the cart cookie and starts a fresh cart. `signout` also drops the cart cookie, so signing back in on the same browser starts an empty cart (as in Medusa's starter). Checks: `cart-transfer-guard.spec.ts`, `cart-transfer.spec.ts`, portal t27.

  **Existing orders placed before this fix are orphaned** — they have email but no `customer_id`, so they remain invisible to `/account/orders`. To recover them, run a one-shot backend script that updates `order.customer_id` based on email match (Medusa data plumbing; not auto-included in this fix).
- ✅ **Vectorization charged twice on double "Add to cart"** — `addCustomizedToCart` now probes the cart for an existing line with `metadata.vectorization_for_order: true` before adding. On cart-fetch failure it defaults to "skip add" so a transient error never causes a double-charge.
- ✅ **Remove button stranded a cart line** — the in-customizer "Remove" on the vectorization banner now calls `handleRemoveVectorization()`, which deletes any matching cart line via `deleteLineItem`. Surfaces an error if the cart-side cleanup fails so the customer can verify before checkout.
- ✅ **Initial orders showed no tracker** — new subscriber [order-placed-stamp-production-stage.ts](../../backend/src/subscribers/order-placed-stamp-production-stage.ts) auto-stamps `production_stage = "received"` on every new order. Idempotent (skips if a stage is already set).
- ✅ **Stage rollback re-emailed the customer** — extracted `shouldEmailForStageTransition(from, to)` in [production-stage.ts](../../backend/src/lib/production-stage.ts) and call it from the subscriber. Suppresses the email when the new stage is at or earlier than the previous in the canonical ordering. Forward re-entry after a rollback (e.g. awaiting_approval → in_production for a second time) still emails since each forward step is a real progression.
- ✅ **Hydration lost the original active side** — `activeSide` is now persisted in [`CustomizerMetadata`](../../storefront/src/modules/customizer/lib/types.ts) by `buildCustomizerMetadataBase()` (both save-design and cart-add paths). The rehydration effect in the customizer template restores it before calling `loadSide()`, so reopening a back-of-hoodie design lands the user on the back, not the front.
