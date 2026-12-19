# Admin panel review, 13 Dec 2026

Whole admin read: `backend/src/admin` (pages, widgets, helpers) and `backend/src/api/admin` (routes), about 93,000 lines, by eight read-only reviewers. Nothing was changed. Type-checks are clean and all 2,054 backend tests pass.

"Checked" = I opened the code and confirmed it myself. "Reported" = a reviewer read both sides, but I have not re-opened it.

## Fixed, 13 Dec 2026 (not committed or deployed)

All 21 checked bugs below are fixed in the working tree. Type-checks clean, all backend tests pass, new tests added where the change has logic.

- 3: the Update existing tab no longer has gallery, thumbnail, Tag 1 or Sales channel 1 columns. Use Browse & manage (add / remove) for tags and channels.
- 4: export writes dollars and fills the image columns.
- 5: AS Colour Import leaves out variants that aren't on the price list. Two manual scripts (`import-as-colour-from-api.ts`, `backfill-ascolour-variants.ts`) still write $0 the same way; not changed.
- 10: one shared check (`isAussiePacificLine`), which also reads the line's product handle. Pending lists only jobs whose blanks are still "not started": the queue was always empty before, so staff ordered every AP garment another way, and those jobs mustn't show as unsent.
- 14: fixed in the shared loader, so payment mix and the geo map get the right total too.
- 18: send proof, start production and mark shipped ask "Yes, email customer", same as the board. Send payment link only copies a link, so it stays one click.
- 19: all moved to Sydney days except the orders CSV: it exports the exact timestamp with its time zone, which is right as it is.
- 20: the tab follows the address on Production, Product data and Dropship.
- Portal checks added: a partial team-store edit keeps its settings (t21), and a PO dated a day lasts to 23:59 Sydney (t3).

## Fixed, 19 Dec 2026 (from "Reported, not re-checked"; each checked against the code first)

All six batches below are live: commit `ddb70cdd`, backend release v622 and the storefront, 19 Dec 2026.

- POS: the discount box no longer carries over to the next sale (the checkout panel is rebuilt per sale).
- POS: resuming a parked sale brings its customer back.
- AS Colour queue and send: a line counts as AS Colour by its product address. 135 Legend Life hats share the SKU shape (`7000-BL`) and would have been listed and sent to AS Colour. No live order was affected (checked, 90 days). The Aussie Pacific overlap the review named doesn't exist; it was Legend Life.
- Aussie Pacific tab: order links open the job (they went to Page not found).
- Quotes: the status picker no longer offers "Converting".
- New vs returning chart: the New bar's tooltip says New.
- Admin search: `_` and `%` are matched as typed, so `cart_` / `cus_` ids and `john_smith@` find their record.
- Bundles: a new bundle's handle follows the whole title, not its first letter.
- Home sections and lookbook: a subtitle, description, attribution or order id emptied on an edit is cleared.
- Variant weights: "-300" or "300g" is refused with a message instead of wiping the weight.
- Bookmarks: only the owner can delete one.

Second batch, 19 Dec:
- Production calendar: shipped and fully refunded jobs leave it, and each job shows its real total (it showed postage only).
- Win-back queue: the list reloads after "Send batch", so the customers just emailed drop off.
- Sales overview: the daily line stops on the last day asked for (it ran one day on, at $0).
- RFM: "Can't lose them" fills. The Loyal rule sat ahead of it and caught every one.
- Bundles and home sections: a save clears the shop's cached copy straight away (it took up to 5 minutes).
- Cron list: "next run" is right for schedules like every 15 minutes, every 4 hours and weekdays-only.
- A quote's "View order" opens the job page; customer-journey links no longer reload the whole admin.

Third batch, 19 Dec:
- Send to AS Colour / Aussie Pacific: one send at a time per order. Two clicks, or two staff, could each pass the "already sent" check and place two real supplier orders. The send also writes only its own details now, so a change made to the order while the supplier answers is kept.
- New quote: a second click on "Create" or "Design in Studio" before the first finished made a second quote.
- Report alerts page: the saved alerts still list when today's figures can't be worked out (the page came up empty and staff made them again).
- SEO page: a refresh where Google answered nothing no longer replaces the last good report for the day. The page shows the failed refresh until it is reloaded.

Fourth batch, 19 Dec:
- AS Colour and Aussie Pacific queues: "Pending" lists only jobs that still need blanks ordered. A job whose blanks were ordered by hand, or that had gone on to print or ship, stayed in the AS Colour queue, where Select all → Send would order it again.
- Quote → order: one conversion per quote at a time. Staff "Convert", staff "Accepted" and the customer's Accept all run the same step; two at the same moment each made an order. The second now waits and is handed the first one's order.
- Quote page: "Save line items" keeps the colour on an Any-size line.
- POS search shows published products only (a draft could be added, then failed at checkout).
- Sales overview: the Distinct customers tile shows its change against the period before.
- Supplier lead-time chart: the labels match their buckets (7-8 days showed as "7d", 21+ days as "15-21d").
- Weekly charts (sales, refunds, on-time, new vs returning, approval time, stage time) cut their weeks at Monday midnight in Sydney. They used UTC, so a Monday-morning order landed in the week before.
- Report date ranges are bounded (2020 to two days ahead). A typed-in year 1900 or 9999 built a bucket for every day or week across the span and held the server up.
- The red "new order" dot on the browser tab clears when you come back to the tab.
- Garment measurements: a typo like "56cm" shows an error. It used to clear the saved value.

Fifth batch, 19 Dec:
- Seven sales reports (sales overview, top customers, RFM, cohorts, cohort value, new vs returning, reorder rate) leave out fully refunded orders. They only left out cancelled ones, so refunded money still counted as sales.
- Refund-rate report: "Recent refunds" lists the newest 50. It listed the first 50 it came across, which were the oldest.
- Print queue: a fully refunded job no longer sits in the queue (the refund shows only in the order summary, which the queue did not load).
- "Online orders" in the weekly email, and the three Studio reports (funnel, adoption, product-page conversion), leave out counter sales rung up at the POS.
- Weekly image check: it saves only its own result on each product. It used to send back every product detail it had read at the start of the scan, which undid any change made to the product while the scan ran.
- Weekly Gildan photo repair: a photo link the safe writer refused (not live) is no longer saved as a colour's front, back or model photo. It also saves only the photo set and its own date stamp.
- Website cart turned into a quote: the cart is stamped with the quote in one database step. It wrote back the cart details read earlier, which could drop a change the shopper made in between.

Sixth batch, 19 Dec:
- Cart conversion report: it was wrong on the live site. It loaded 5,000 carts in no order with no date filter, and the shop had 6,746 (5,023 made in the last 30 days, nearly all empty). It now reads the chosen dates in SQL, carts with something in them only. Checked on the live database, read only: 203 carts with items in the last 30 days, 40 became orders, 160 abandoned, 3 still active; the query took 50 ms.
- Quote page "Design" button: it saves every line before opening the Studio, and now makes the same check as "Save line items". From a stale page it used to overwrite a colleague's save without a word.
- Quote save: a design copied from another line falls back to the line's own saved design when the line it was copied from is gone. The save also answers with its new time stamp, so a second "Design" click isn't read as someone else's change.
- AS Colour throughput report: the failure rate counts sends that failed and have not gone through since. A failed send never got an order id, so the rate was always 0.
- Saved-design conversion and designs utilisation reports use the shared order load (without the Studio drawings). They each ran their own full load.
- Nightly catalogue sync: hiding a dropped product saves only its own stamp. It wrote back every detail read at the start of the run.

Already fixed before 19 Dec, found while checking: payment mix, geo heatmap and the churn queue read the real order total (the shared report loader swaps it in).

Also already fixed before 19 Dec: the AS Colour queue's "ordered by hand" bucket exists (`ascolour_in_house_at`).

Still open from that section: POS session expiry, failed-checkout retry and "Repeat last order"; team-store edits after approval; the print queue listing jobs still waiting on approval or blanks; the "usually quiet day" badge; site search reading up to 50,000 rows with no date filter (608 rows today); Cmd+K only on the Orders list; importers writing unchecked photo links onto new drafts; bottle-shop dropship reading one page.

## Fix first: money, lost data, customers (all checked)

1. **Team store edits reset delivery to bulk.** `api/admin/team-stores/[id]/route.ts:10` uses `storeBodySchema.partial()`; zod 4 still fills defaults inside `.partial()` (ran it: `{password:""}` → `delivery_mode:"bulk", expected_quantity:0`). "Remove password", "Back to draft", "Mark completed" and "Cancel store" all send partial bodies. A ship-to-each-buyer store flips to bulk: buyers pay no shipping and get the club's address. Expected units become 0, so "Suggest a price" prices for 1 unit. No other `.partial()` schema in the backend has defaults.
2. **POS manual discount takes 10% more than typed.** `services/pos-checkout/checkout.ts:180-190`: the "Walk-in discount" line has no variant and no `is_tax_inclusive: true`, so Medusa adds GST on top (checked in core-flows `create-order.js:27`). $10 off a $100 sale gives an $89 order while the panel shows $90. Quote lines already set the flag (`quote/convert.ts:72`).
3. **"Update existing" CSV tab cuts galleries to two images, and tags and sales channels to one.** `admin/lib/spreadsheet-sync-update-import.ts:390-397` sets `images = [Image 1, Image 2]` (whole-gallery replace, skips `writeProductImages` and the URL check, against the image hard rules); `:441-453` set `tags` and `sales_channels` to the first one only. Every column is ticked by default when a file loads (`spreadsheet-sync-update.tsx:84`).
4. **Product export divides prices by 100.** `admin/lib/product-import-template-csv.ts:177-194` assumes Medusa stores cents; it stores dollars. A $25 tee exports as 0.25, and bulk-pricing tiers too. Re-importing a row through Import new makes a 25c product. The test passes only because its fixtures use cents. The export also never loads product metadata, so the Image Standard/Front/Back/Side columns are always blank.
5. **AS Colour Import button can publish $0 garments.** `services/supplier-catalog-sync/ascolour-import.ts:233` gives a variant missing from AS Colour's price list one price row of $0; the admin button publishes; `lib/scp-resolve-garment-unit-price.ts:149` accepts 0, so the garment sells free once nightly stock lands.
6. **Organisation page writes one organisation's details onto another.** `admin/routes/organisations/page.tsx:306-405`: Name, Contact email, ABN and Notes are uncontrolled inputs not keyed by organisation, and save on blur. Type in A's email, pick B, click in and out of B's email: B gets A's address (and B's team-store approval and closing emails go there). The Designs, Destinations and Inventory tabs aren't keyed either.
7. **Customer tax-exempt and payment-terms widgets undo each other.** `admin/widgets/customer-tax-exempt.tsx` and `customer-payment-terms.tsx` both send `{...meta, key}` from the customer as it was at page load, and save on every blur. Set terms to 30, then click through the ABN box: terms go back to 14. Turn tax-exempt on, then touch terms: tax-exempt goes off and the next invoice has GST. Medusa merges metadata, so sending only the changed key fixes it.
8. **Revised proof saves can double up or fail silently.** "Revise the proof" opens both the Artwork section and the proof drawer (`components/job/actions.ts:135` + `job-panel.tsx:189-192`), so two copies of the proof editor listen and one save POSTs twice. A failed save closes the editor as if it worked (`order-customizer-downloads.tsx:1150-1156`), so staff can send the customer the old mockup. The listener never checks `event.origin`.
9. **Automation rules: editing a trigger keeps the old one.** `api/admin/admin-workspace/automation-rules/[id]/route.ts` PATCH ignores `trigger_event` but saves the cleared conditions: "order.placed, LTV ≥ 1500 → alert" edited to another trigger becomes "every order.placed → alert". The UI's `to_stage` / `changed_by` conditions aren't in `VALID_FIELDS`, so stage rules can't be saved (400).

## Broken features (checked)

10. **Aussie Pacific dropship never finds Aussie Pacific lines.** `api/admin/dropship/aussie-pacific/route.ts:8-11` and `orders/[id]/send-to-aussie-pacific/route.ts:252-255` look for `metadata.aussiepacific` on the order line; only the importers write it, on the product and variant. Pending is always empty and Send always says "No Aussie Pacific line items".
11. **Production calendar and print queue read a deadline nothing writes.** They read `metadata.deadline_at`; the real one is `metadata.production_due_date`. Every job shows "No deadline".
12. **Rejects tab hides the newest rejects.** `production-rejects.tsx:48` defaults the end date to the UTC date and `api/admin/production-rejects/route.ts:25` treats it as UTC midnight (11am Sydney).
13. **"Print sizes & type" shows Studio prices 100 times too small.** `order-customizer-print-details.tsx:119` divides by 100; `baseUnitPriceCents` and friends hold dollars for Studio lines (bottle lines hold real cents).
14. **Refund rate report's revenue is postage only.** `api/admin/reports/refund-rate/route.ts:32-46` reads `total` with `items.id` loaded, the combination the repo's own probe found returns shipping only (`lib/reports/orders.ts:630-635`). Refund rate ($) reads many times too high.
15. **"Select all matching" quietly stops at 1,000.** `api/admin/products-manager/list/route.ts:510-516` always returns `truncated: false`, so staff see "Selected 1000 matching" with no warning.
16. **Bulk Set brand / type / collection defaults to "— Clear —".** `products-manager-tab.tsx:1914`: Apply before picking wipes the brand link on every selected product.
17. **Taxonomy backfill skips drafts.** `api/admin/taxonomy-audit/backfill/route.ts:87` only fills published products, but imports create drafts, so they never get their type and gender tags. It also silently stops at 500 products.
18. **Jobs list sends emails in one click.** `routes/jobs/page.tsx:153-160`: send proof, mark shipped and send payment link run straight away from the list; the board asks for a second click first.
19. **"Today" taken as the UTC date (a day behind before 10-11am):** Jobs board "Due soon" (`jobs/page.tsx:213`), job risk flags (`lib/job-today.ts:152`), the tasks "Today" bucket (`services/tasks/build-candidates.ts:43-46`), report note default date, GA4 Traffic ranges (one extra day: `services/seo-analytics/ga4-*.ts`), organisation PO expiry (stops at 11am on its last day: `org-account/schemas.ts:37`), cohort months, orders CSV dates.
20. **Product data in-tab links don't switch tabs** (`spreadsheet-sync.tsx:708`, `spreadsheet-sync-update.tsx:500`; `lib/hub-tab.ts` reads `?tab=` only on first load).
21. **Actions that report success without checking:** organisation design / destination Deactivate, POS discard parked sale, image scan start, lookbook Hide/Publish/Delete, organisation member Remove.

## Reported, not re-checked by me

**POS:** the discount box carries over to the next sale (`CheckoutPanel` not keyed by session); sessions expire 4 hours after opening even mid-use, and a cart parked on an expired session is lost; a failed checkout leaves an unpaid order and a retry makes a second one (with a second confirmation email); "Repeat last order" turns online Studio lines into blank garments; product search shows drafts that then fail at checkout; resuming a parked sale drops its customer.

**Team stores:** edits after the organiser approves don't need a new approval, so "Open store" can publish prices they never saw.

**Quotes and orders:** "Design" on a quote line saves the whole draft without the conflict check, so it can overwrite a colleague's pricer save (`quote-detail.tsx:1309`); copied designs can be lost on a later save (`design_from`); "Save line items" drops `colour` on Any-size lines; the status picker offers "Converting", which the route rejects; "Design in Studio" in New quote isn't guarded against double clicks; staff Convert / Accepted skip the customer Accept's lock (two orders only if both happen at once); many order routes write back the whole metadata they read, which can undo a change made meanwhile (drive-folder upload is the slowest).

**Supplier orders:** the AS Colour Pending queue ignores "blanks ordered by hand" and shipped jobs, so Select all → Send can place a duplicate real order; the send isn't locked or atomic; SKUs like `1300-BLK-S` (Aussie Pacific) match the AS Colour pattern; importers write image URLs without the 200 check (AS Colour `urlZoom`, Aussie Pacific, Gildan); the print queue never batches (it reads print fields Studio doesn't write) and lists jobs still awaiting approval or blanks; the production calendar keeps shipped and refunded orders; bottle-shop dropship reads one page only; Aussie Pacific tab order links go to `/orders/…` (404).

**Reports:** payment mix, geo heatmap and churn queue read `order.total` directly (up to ~10% high on GST-inclusive orders); RFM "Can't lose them" is always empty (the Loyal rule catches them first); churn queue doesn't reload after "Send batch", so just-emailed customers can be sent again; supplier lead-time labels are shifted from 7 days; SLA-breach alert counts refunded orders (and one order up to three times); "usually quiet day" badge fires on weekdays; New vs returning tooltips both say Returning; Sales overview's daily line always ends on tomorrow at $0; Distinct customers tile never shows its change; two Customers-tab reports load every order without `pg`; site search and cart conversion read capped rows with no date filter; SEO "Refresh now" caches an empty report if Google fails.

**Admin search and widgets:** search strips `_` from queries, so pasted `cart_`/`cus_` ids and emails like `john_smith@` never match; Cmd+K, the `?` overlay, Recently viewed, new-order toasts and the outage banner only mount on the Orders list, which staff rarely see; a new bundle's handle sticks on the first letter of its title; home-section subtitle and lookbook description/attribution can't be cleared (`|| undefined`); bundle and home-section saves don't clear the shop's cache; the favicon "new order" dot never clears; customer-journey links reload the whole admin; a mistyped variant weight (e.g. "-300") clears it; a garment measurement typo ("56cm") deletes the saved value; any admin can delete another user's bookmark.

## One decision for Sean

The four admin Import buttons (AS Colour, FashionBiz, Aussie Pacific, Gildan) publish new products; `Docs/reference/catalog-importers.md:10` says that's deliberate. CLAUDE.md's rule says new supplier products land as drafts (that's the nightly sync). Which should the buttons do?
