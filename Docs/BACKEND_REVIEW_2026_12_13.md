# Backend review, 13 Dec 2026 (risky parts)

Four reviewers read about 40,000 lines of server code nobody had reviewed:
- the shop and portal routes
- the Stripe webhooks
- the order event handlers, timed jobs and customer emails
- the code that sets prices and takes payment

The admin was reviewed earlier the same day (see ADMIN_REVIEW_2026_12_13.md). I checked every finding marked medium or higher against the code myself.

The rest of the backend (supplier sync, reports, PDFs, email templates, shared helpers, one-off scripts) is in Part 2 at the end.

## Fixed, 13 Dec 2026 (live since release v612)

All 15 numbered findings below are fixed, each with a test. The Low list is not.

1. POS total: read from the order summary (`posOrderTotal`), so the payment link and the cash figure match the order.
2. A new cart (`POST /store/carts`) now has its line details checked like any other add.
3. The old embroidery add route is deleted; nothing in the shop called it.
4. `/email/unsubscribe` answers Gmail's one-click POST, and a global unsubscribe reaches every customer record with that email.
5. The suppression list is always checked; the `EMAIL_SUPPRESSION_TABLE_ENABLED` setting is gone.
6. The digitising-fee waiver is checked on every shared add (`addScpLinesToCart`) unless a caller turns it off.
7. A Studio design change is refused on a line whose price is fixed (quote, team store, staff price).
8. Pack-discount ids are server-only: the shop can't send them; the pack and order-again routes set them.
9. Paying for an accepted quote asks only for what is still owed.
10. The AS Colour status sync writes only its own keys, merged in the database.
11. The first invoice of a tax-exempt customer shows no GST, even before the order's stamp lands.
12. POS Studio lines are priced together at checkout, at the sale's total quantity.
13. `POST /store/pos-sessions/:id/items` takes designs up to 8 MB.
14. A group-order convert that fails puts the group order back to open or closed (portal check t10).
15. Uploading a roster again keeps the people still on it, so their allowance links and picks keep working (portal check t17).

## Fix soon

1. **POS sales are charged from a total Medusa doesn't fill in.** `services/pos-checkout/checkout.ts:237`
   - **What happens:** after the sale becomes an order, the POS reads `order.total` straight from the order lookup. Without the line quantities in the same lookup, that total is shipping only, which is $0 at the counter. When it is filled in, it adds 10% GST on top of prices that already include GST.
   - **The numbers:** a $100 cash sale records a $0 payment. A $100 card sale cannot make its payment link (the minimum is 50c), or it asks for $110.
   - **Fix:** read `summary.current_order_total`, the same total the quote accept route and the reports already use.
   - **Checked:** this matches what was found on the live site on 3 Sep 2026. I could not look at past POS sales in the live database (that needs your OK).
2. **A new cart keeps the server-only line details a customer sends.** `api/middlewares.ts:70`
   - **What happens:** Medusa's create-cart takes line metadata, and only the add-line and update-line routes strip the server-only keys.
   - **Example:** a crafted request can create a cart whose lines carry `team_store_delivery: "bulk"` (shipping becomes $0), a made-up `pricing.server` block, or `price_override`. The checkout price check agrees with all of these.
   - **Fix:** strip `items[].metadata` on `POST /store/carts`.
3. **The embroidery add route is live, but no screen uses it.** `api/store/carts/[id]/embroidery-line-items/route.ts`
   - **What happens:** the only screen with the embroidery panel shows it without a garment, so it never adds anything. The route still answers, and it believes the stitch count, the "no digitising" flag and the line metadata it is sent. Its lines are skipped by the re-pricing and by the checkout price check.
   - **Fix:** switch the route off.
4. **Gmail's one-click unsubscribe does nothing.** `api/email/unsubscribe/route.ts`
   - **What happens:** reorder reminders (live), NPS, win-back and cart reminders all tell Gmail and Yahoo to POST to the unsubscribe link. The route only answers GET, so the POST gets a 404 and nothing is saved. The customer is shown as unsubscribed and keeps getting the emails.
   - **Fix:** add a POST that saves the same unsubscribe.
5. **Unsubscribes and bounces are only checked when `EMAIL_SUPPRESSION_TABLE_ENABLED` is on.** `lib/marketing-email.ts:64`
   - **What happens:** that setting exists on the live backend, but I couldn't read its value. If it's off, every unsubscribe and bounce is ignored.
   - **Fix:** the table it waited for now exists, so always check it.

## Worth fixing

6. **The batch and bundle adds believe the "we've embroidered this before" tick box.** `api/store/carts/[id]/scp-line-items-batch/route.ts:109`, `bundle-items/route.ts:71`
   - **What happens:** the single-line add checks the customer's past orders before waiving the $60 digitising fee. These two adds don't. A Studio order across several sizes uses the batch add, so a first-time customer who ticks the box skips the fee.
   - **Fix:** turn the same check on for both (one flag each).
7. **"Edit design" can re-price a team-store line or another fixed-price line.** `api/store/carts/[id]/scp-update-design/route.ts:496`
   - **What happens:** the cart screen hides the button on team-store lines, but the route doesn't check. It keeps the lock on the line while changing its price, so the checkout price check skips the line.
   - **Fix:** refuse lines that carry a fixed price.
8. **The pack discount believes the bundle IDs on a line.** `lib/client-line-metadata.ts:71`, `lib/bundle-lines.ts:229`
   - **What happens:** a crafted request can tag any garment with a discounted bundle's public IDs and get up to 30% off. This only matters while a discounted bundle is live.
   - **Fix:** make the bundle keys server-only, set by the bundle route.
9. **Accepting a quote from an old tab after paying opens a second full payment.** `api/store/quotes/[id]/accept/route.ts:49`
   - **What happens:** once the first link is paid there is no open link, so a repeat accept makes a new link for the whole order. A deposit-paid order also gets a full-amount link.
   - **Fix:** only make a link for what is still owed.
10. **The AS Colour status sync can undo a proof approval or stage change.** `jobs/sync-ascolour-order-status.ts:85`
    - **What happens:** it reads each order's details, waits on two AS Colour calls, then writes every key back with the values it read before. Anything changed in between is lost, including the proof stage and the stage history.
    - **Fix:** write only its own `ascolour_*` keys.
11. **A tax-exempt customer's invoice can show GST.** `subscribers/order-placed.ts:257`
    - **What happens:** the invoice is built while a separate handler is still stamping `tax_exempt` onto the order. Whichever finishes first decides what the invoice shows.
    - **Fix:** when the order has no stamp yet, read the customer's flag while building that first invoice.
12. **POS Studio lines are priced one size at a time.** `api/store/pos-sessions/[id]/items/route.ts:86`
    - **What happens:** 20 tees as 5 sizes of 4 each are priced at the 1-9 rate, small-order charge included. The online cart prices the whole design together. That's about $340 too much on a typical garment.
    - **Fix:** re-price each design group at checkout. This is more work than the others.
13. **Big POS Studio designs are refused.** `api/middlewares.ts`
    - **What happens:** `/store/pos-sessions/:id/items` has no size limit of its own, so a design over about 100 KB is answered "413, too large".
    - **Fix:** add the size limit the other design routes have.
14. **A group order gets stuck in "converting".** `api/store/customers/me/organisations/../group-orders/[id]/convert-to-cart/route.ts:106`
    - **What happens:** four failure paths leave the status at "converting":
      - no participants
      - the product is gone
      - the cart error
      - the bundle add throws
    - **Result:** people can't join any more, and the organiser has no buttons left.
    - **Fix:** put the status back to "closed" on any failure.
15. **"Replace our whole list" breaks every order link already sent.** `api/store/customers/me/organisations/[id]/roster/route.ts:89`
    - **What happens:** it deletes every person and adds them again with new IDs, and each link looks its person up by the old ID.
    - **Fix:** keep the people who are still on the list (matched by email or name) and only add or remove the difference.

## Low

**Fixed 19 Dec 2026 from the two Low lists (each checked against the code first). Live since release v622 (commit `ddb70cdd`), 19 Dec 2026:**
- A shopper can no longer send their own line weight (`weight_grams` is now a server-only key; it set the shipping price).
- The safe-download check refuses `[::ffff:7f00:1]` (how Node rewrites `[::ffff:127.0.0.1]`), 198.18/15 and 224.0.0.0 upward.
- Order email "Placed" date, the dropship order email date and "Valid until" on the design approval email are Sydney dates.
- The POS "email receipt" reply-to is the job's inbox.
- The guest "email me my design" email has a reply-to (the staffed inbox).
- Proof reminders and the stale-job scan skip fully refunded orders. They only skipped cancelled ones: the refund shows in the order summary, which neither loaded.
- The SLA breach alert skips fully refunded orders, as the SLA report already did.
- The automation rules' alert email carries the rule's own subject (it arrived as "You have a new notification").
- Checked and left: the contact-attachment route can't take the relay check as it is, because the browser uploads straight to the backend (through the shop, Vercel's 4.5 MB cap would cut artwork files). `isOwnArchiveUrl` left: tightening it needs the live storage address confirmed first. The order email's "Shipping to" block on pickup and POS orders is a wording change, so it waits for Sean.
- Third batch: the order confirmation and restock confirmation emails carry a key, so an event delivered twice sends one email (the artwork and stage emails already did). Stage emails to watchers each have their own try, so one bad address no longer stops the people after it. The proof PDF's order date is the Sydney date (an 8 am order read as the day before). The nightly AS Colour sync passes the same brand hint as the hand-run importer, so a new style with no gender in its data is tagged Unisex.
- Left for a portal round (the freeze wants a portal check with each): the team-store "closed" email to the organiser replies to the general inbox, not the run's job inbox.
- Fourth batch: the three cleanup scripts (AS Colour discontinued, Aussie Pacific run-out, FashionBiz clearance) only preview unless run with `APPLY=1`; they used to delete unless `DRY_RUN=1` was set. The nightly Aussie Pacific import leaves out a size with a blank colour or size instead of losing the whole style. The AS Colour and Aussie Pacific page readers stop at 500 pages. The AS Colour stock sync logs an error and holds its place when rows come back with no `sku` (it used to say "no changes"). The breach alert counts each late order once, not once per track.
- Fifth batch: the monthly digest counts Sydney months (the server clock is UTC, which put the first 10 or 11 hours of each Sydney month into the month before) and leaves out fully refunded orders. The NPS email's reply-to is the job's inbox (NPS is still off). Sales reports, the print queue and the refund list: see the admin review's fifth batch.
- Checked and left in the fifth batch: the print-run tasks made when an order is placed are real to-do items, not job flags, so they stay as direct tasks. The capacity alert with nothing shipped in 30 days has no clear right rule. Leftover draft orders stay in the sales reports, because stock pulls, organisation orders, quote converts and POS sales all start as drafts.
- Sixth batch: NPS (still off) asks once per email address, about the latest delivery, only within 30 days of its ask day, and never about a cancelled or fully refunded order. It reads the delivered date from the stage history, because a later artwork or blanks move also moved the date it used. Switched on as it was, it would have emailed all 34 delivered orders, several to the same customer. The newsletter sign-up route accepts only the shop's own relay (the storefront relay now sends the proof; deploy the storefront first). `_backfill-ramo-cdn-images.ts` writes through `writeProductImages` and clears the shop cache.
- Checked and left in the sixth batch: the morning email's job links (`/app/jobs?folder=mine&job=`) work, the jobs page opens that job beside the list. The two direct task makers (failed proof email, stale order) are left: `raiseAttention` also emails staff and makes a different task, which is a change in behaviour. An inbound email with a faked `@scprints.com.au` sender needs the mail checks (SPF/DKIM) from Resend's webhook, which I have not seen. A product staff put back on sale is still hidden again by the catalogue sync: the rule for that is your call. The shared walk-in customer and other POS items wait, since the POS has not completed a sale.
- Past POS sales (tracker 15-5): there are none. 299 POS sessions were opened since May and none was completed, so no sale recorded a wrong payment.

**Portal**
- A batch order link's cart stays claimed if that cart is abandoned.
- Stock pulls count against the primary contact's monthly limit, not the person who pulled. One line: use `placed_by_customer_id`, as the order list already does.
- Order-link sends to more than 300 people miss some, and a repeat send emails everyone again.
- A removed member can still edit designs they shared.
- Email lookups miss accounts signed up with capital letters (possible).
- A re-order request for a colleague's organisation order loses the organisation.

**Shop**
- Customers can set their own line weight for shipping (crafted request).
- The names/numbers line quantity can be edited (crafted request).
- A Studio quote request stores the browser's price (staff re-price quotes anyway).
- A failure after the quote's order is created can make a duplicate order on retry.
- The contact-attachment and newsletter routes don't check the storefront relay. Attachments are public files with any content type.

**Receipts and totals**
- Receipt GST is understated on orders that mix inc-GST and ex-GST lines.
- Portal order history shows the same unreliable total as finding 1.

**Emails and jobs**
- NPS would send one email per delivered order, and for very old orders, once switched on (it's off).
- The order-placed emails have no idempotency key.
- Proof reminders and the stale scan ignore refunds.
- Typing an email onto the shared walk-in customer copies it onto every anonymous POS sale.
- The monthly digest uses UTC months.
- Two places create tasks directly instead of through `raiseAttention`.
- The NPS reply-to isn't the job inbox.

Not checked: whether `query.graph` leaves `items.quantity` empty in the best-seller ranking job and the team-store close summary. The notes say it does; a code comment says it doesn't.

# Part 2: the rest of the backend

Reviewed 13 Dec 2026 in the afternoon. Four reviewers read the supplier sync and importers, the reports, the PDFs and email templates, and the shared helpers and one-off scripts. I checked every finding marked medium or higher against the code myself. The numbers carry on from Part 1, so each number means one finding only.

**A correction to the admin review (ADMIN_REVIEW item 5):** `scripts/backfill-ascolour-variants.ts` is not a manual script. `jobs/backfill-ascolour-variants.ts` runs it every day at 16:30 Sydney time. See 16.

## Fixed, 13 Dec 2026 (not yet deployed)

All 16 numbered findings below (16-31) are fixed, each with a test. The Low list is not.

16. AS Colour: a new size goes on sale only once it is on the price list (`newSizesToAdd`), and a cost of $0 or less is refused in all three AS Colour paths.
17. The stage-email retry reads the queue before it empties it. The SQL was also run against a real Postgres (`scripts/portal-e2e/check-stage-drain-sql.mjs`).
18. When an update changes a size's prices, its `bulk_pricing`, cost and raw prices are replaced too.
19. POS sales carry the studio's address for tax but never your name, company or phone; the customer's own name goes on when there is one. The order email says "Hi there" when there is no name.
20. A paid deposit link marks the deposit paid on the order.
21. A failed table check is tried again on the next call, and the private database pools handle a dropped connection. The newsletter and abandoned-cart routes had the same problem and are fixed the same way.
22. Dropped AS Colour sizes are set to 0 even when 20 or more drop at once; a refusal is logged.
23. Aussie Pacific and Legend Life set sizes they stop listing to 0 (only for styles they answered for).
24. AS Colour stock: the changed sizes are totalled across every warehouse from the full feed.
25. The nightly AS Colour sizes job reads products 50 at a time.
26. The invoice (PDF and the customer's HTML copy) shows a Discount row.
27. Win-back, reorder reminders, the monthly digest and report alerts send only on a POST; a GET link answers 405 (portal check t29).
28. Lifetime value reads the order summary's total and skips fully refunded orders.
29. The proof PDF keeps garments still waiting on sizes.
30. The RAMO image script keeps every image we have, writes through `writeProductImages`, checks each colour photo, writes only its own metadata keys, and clears the shop cache.
31. Shipped counts as finished for the SLA report, the breach alert and the monthly digest.

## Fix soon

16. **The nightly AS Colour sizes job still adds sizes at $0.** `scripts/backfill-ascolour-variants.ts:350`
    - **What happens:** when AS Colour adds a size or colour to a style we already sell, the job adds it the next day. If that size is not on AS Colour's price list yet, it gets one $0 price row and no `bulk_pricing`. The same run then fills its stock from AS Colour's feed, so it can be bought. The admin import was fixed for this on 13 Dec (`ascolour-import.ts:189`), but this path was not.
    - **Also:** all three AS Colour paths accept a $0 cost from the price list (`Number.isFinite(0)` passes). A $0 row prices the garment at $15 for 1-9 and $0.15 for 100+.
    - **Fix:** leave out sizes that are not on the price list, and refuse a cost of 0 or less in all three AS Colour paths.
17. **The job that re-sends failed stage emails deletes them instead.** `lib/stage-events.ts:76`
    - **What happens:** when a stage email (for example the proof email) fails to send because of a Redis blip, it is queued on the order. The retry job empties the queue and reads it back in the same statement. Postgres gives back the value after the update, which is the empty list, so nothing is sent. The log says "0 emitted", which looks normal.
    - **Result:** the customer never gets the proof email, and the audit row and supplier order it triggers never happen. Staff see that the proof was sent.
    - **Fix:** read the old list in the same statement (`returning old.metadata…`, which Postgres 18 supports) or lock the rows, read them, then clear them. Add a test.
18. **"Update existing" on the Gildan import changes the shown price but not the price customers pay.** `lib/supplier-product-sync.ts:239`
    - **What happens:** the update path writes new price rows but keeps the old `bulk_pricing`, `cost_price_ex_gst_minor` and `raw_prices` on each size. Studio and all Studio lines price from `bulk_pricing`. "Update existing" is ticked by default on the admin Gildan import page. The FashionBiz command-line import has the same path (`IMPORT_UPDATE_EXISTING=1`).
    - **Example:** Gildan raises a tee's cost from $8 to $10. After the import the product page price rows show the new ladder, but Studio still charges the old one, which can be below the new cost.
    - **Fix:** when the prices change, overwrite those keys too.
19. **POS sales name you as the customer.** `services/pos-checkout/checkout.ts:262`
    - **What happens:** a POS sale uses the studio address (your name, SC Prints, your phone) as both the delivery and the billing address, so tax is worked out. Every document then reads the name from that address.
    - **Result:** a walk-in sale with the customer's email sends an order email that opens "Hi Sean Mudie". The tax invoice says "Bill to: Sean Mudie, SC Prints". Proof and stage emails greet "Sean". The quote convert had the same problem and was fixed by keeping only the address part of the studio address (`services/quote/convert.ts:263`).
    - **Fix:** do the same at the POS: keep the studio's address for tax, and put the customer's own name on it (or none).
20. **A paid deposit is not recorded when the customer pays through a payment link.** `lib/production-gate.ts:54`, `lib/job-state.ts:192`
    - **What happens:** "deposit paid" is only set when staff tick it on the order. The payment-link webhook takes the payment but never sets it.
    - **Example:** a $1,000 order with a $200 deposit. The customer pays the deposit link. The job's next step becomes "Send payment link", and that button makes a second $200 deposit link. Starting production is also blocked with "Deposit hasn't been paid" until someone ticks the box.
    - **Fix:** count the deposit as paid when the amount paid reaches it (in `services/jobs/build.ts` and the production gate), or set the flag in the webhook when a deposit link is paid.
21. **One database error can break the contact form until the server restarts.** `lib/contact-submissions.ts:54`
    - **What happens:** the "make sure the table exists" step keeps its result even when it fails. After one timeout, every contact form send answers 500 and the admin Enquiries list fails, until the next restart. Leads are lost.
    - **Also:** the file opens its own database pool with no error handler. If the database drops an idle connection (maintenance), the error is unhandled and can crash the backend. The newsletter, abandoned-cart and newsletter-sync code have the same kind of pool.
    - **Fix:** forget a failed check so the next call tries again, and add an error handler (or use the shared connection).

## Worth fixing

22. **Sizes AS Colour drops are not set to 0 when 20 or more drop at once.** `scripts/backfill-ascolour-variants.ts:514`
    - **What happens:** the stock write has a guard that refuses a write that zeroes most rows (it protects against a broken feed). Setting 20 or more dropped sizes to 0 trips it. The job ignores the refusal, and its log has already said "→ 0 stock".
    - **Example:** AS Colour drops 3 colours × 9 sizes of a tee that still show stock. Nothing is written and they stay buyable.
    - **Fix:** let a deliberate zeroing pass the guard, and log a refusal.
23. **Aussie Pacific and Legend Life never zero sizes they stop listing.** `jobs/sync-aussie-pacific-inventory.ts:70`, `jobs/sync-legendlife-inventory.ts:54`
    - **What happens:** only sizes in the supplier's answer are written. Ours that are missing keep their last stock figure for ever. FashionBiz and AS Colour were fixed for this on 13 Dec.
    - **Fix:** for each style fetched without error, set our sizes of that style that are missing from the answer to 0.
24. **AS Colour's daily stock sync may write one warehouse's figure as the whole stock.** `jobs/sync-ascolour-inventory.ts:63`
    - **What happens:** AS Colour sends one row per size per warehouse. The sync asks only for rows changed since the last run and adds those up. If a size sits in two warehouses and only one changed, the other's stock is left out.
    - **Example:** 100 in one warehouse and 50 in another. The second drops to 0, only its row comes back, and we write 0, so the size shows sold out.
    - **Not sure:** this depends on what AS Colour's feed actually sends. One look at the live feed would settle it.
    - **Fix:** for each changed size, read all its warehouse rows, then add them up.
25. **The nightly AS Colour sizes job loads every AS Colour product with all its sizes in one go.** `scripts/backfill-ascolour-variants.ts:102`
    - **What happens:** one query with no paging, inside the shop's own server process, at 16:30 every day. This is the same pattern that froze the site for 33 s and 64 s in November.
    - **Not sure:** likely, not measured. The backend logs around 16:30 would show it.
    - **Fix:** read 50 products at a time, or read the SKUs with SQL.
26. **The tax invoice leaves out promo-code discounts, so its lines don't add up.** `services/order-receipt-pdf/service.ts:126`
    - **What happens:** the invoice lists each line at its full price and never reads the discount. The total is right, but there is no discount row.
    - **Example:** $200 of items, $15 shipping and a $35 promo. The invoice shows Subtotal $200, Shipping $15, Total $180, and $35 is missing. The customer's HTML invoice uses the same code. The cart quote PDF already prints a discount row.
    - **Fix:** print the difference as a "Discount" row, as the cart quote does.
27. **Opening a link can send customer emails.** `api/admin/reports/churn-queue/route.ts:18`, `reorder-reminders/route.ts:22`, `monthly-digest/route.ts:21`
    - **What happens:** these report pages send emails when opened with `?send=1`. The admin sign-in cookie goes with a link opened from another site. So a link sent to a signed-in staff member can send win-back emails to up to 25 customers, or reorder reminders, which ignores the reminders on/off setting.
    - **Fix:** make the sends a POST.
28. **Customer lifetime value reads about 10% high.** `services/customer-ltv/get-ltv.ts:20`
    - **What happens:** it reads the order `total` that adds GST on top of GST-inclusive prices (the same problem fixed in the reports on 13 Dec). It also counts refunded orders. It feeds the VIP suggestion and the automation rules that check lifetime value.
    - **Example:** $1,400 of real orders reads as about $1,540 and passes a $1,500 rule.
    - **Fix:** read `summary.current_order_total` and skip refunded and cancelled orders.
29. **The proof PDF leaves out garments still waiting on sizes.** `services/mockup-pdf/service.ts:569`
    - **What happens:** it drops every line marked as a quote's custom line, to skip fee lines. A garment converted with "sizes to come" carries the same mark, so it has no page. Its "Sizes TBC" label is never shown.
    - **Example:** a quote for 10 black tees, sizes to come, plus a screen setup fee. The proof PDF has no page for the tees, or is empty if that was the only garment.
    - **Fix:** keep lines that are waiting on sizes.
30. **The RAMO image script breaks the product image rules.** `scripts/backfill-ramo-images-from-api.ts:312`
    - **What happens:** it writes the whole gallery straight to the product, from RAMO links it never checks, and puts RAMO's links first. A working image with the same file name (for example our R2 copy) is dropped for an unchecked RAMO link. It also sets the thumbnail and each colour's main photo from the same unchecked links. It only writes with `--apply`, but `lib/ramo-product-api.ts` names it as the tool to use.
    - **Fix:** write through `writeProductImages`, check each colour photo, and clear the shop cache after.
31. **"Currently breaching" counts every shipped job for ever.** `api/admin/reports/sla-breach/route.ts:114`, `services/report-alerts/evaluate.ts:99`
    - **What happens:** only "delivered" stops the count, and "shipped" has a 7-day limit. Nothing marks a job delivered on its own, and the job screen treats shipped as finished, so staff are never asked to.
    - **Result:** a job shipped on 1 Nov shows as 35 days over on 13 Dec, and the breach alert fires again after every cooldown.
    - **Not sure:** likely; it depends on whether staff mark jobs Delivered.
    - **Fix:** treat shipped as finished for the production track.

## Low

**Supplier sync**
- Nightly supplier drafts get photo links that were never checked (`ascolour-import.ts:216`, FashionBiz, Aussie Pacific). You review drafts, and the weekly image check catches dead links later.
- `writeProductImages` trusts a caller's list of current photos, so a wrong list could drop photos. No caller passes a wrong list today.
- The image check writes back each product's details as they were before the check, so a change made during a "Scan images" run can be undone. The catalogue sync and the Gildan photo repair have the same pattern.
- Nightly AS Colour drafts with no gender don't get the Unisex tag (the command-line import does).
- One Aussie Pacific size with a blank colour or size makes Medusa refuse that whole style every night.
- If AS Colour renames a field in its stock reply, the sync reads "no changes" and AS Colour stock silently stops updating.
- The AS Colour and Aussie Pacific page readers have no page limit (FashionBiz has 500).
- A product staff put back on sale after the catalogue sync hid it is hidden again every night while it is still flagged.

**Reports**
- Fully refunded orders and leftover draft orders still count in Sales overview, Top customers, RFM and Cohorts. The invoice code notes that a fully refunded order's total drops to $0, so the money may already be right. The order count and average order value are not.
- Weekly figures use UTC weeks, so Monday morning orders land in the week before.
- "Online orders" in the weekly email includes POS sales and stock pulls.
- The "capacity red" alert can't fire when nothing has shipped for 30 days.
- "Print tomorrow" is always empty (no screen links to it).
- A crafted far-back date range can freeze the server for a while.
- If the figures fail to load, the alerts page shows no saved alerts, so they can be made twice.
- The cron list shows the wrong next run for jobs like "every 15 minutes".
- The AS Colour throughput failure rate is always 0. The refund list's "recent" is not the newest 50. The POS walk-in discount shows as a product with negative sales. All walk-in sales count as one customer in Top customers, RFM and the churn list.

**Emails and PDFs**
- The POS "email receipt" reply-to is the general inbox, not the job inbox.
- Customer-facing dates are in UTC: the order email, "Valid until" on the design approval email, and the proof PDF date. An 8 am Sydney order reads as the day before.
- The order email shows the studio address under "Shipping to" on POS and pickup orders.
- The guest "email me my design" email says "reply to this email" but has no reply-to.
- The team-store organiser's email about a closed store's run uses the general inbox, not the run quote's inbox.
- The automation rules' "send alert email" arrives with the subject "You have a new notification".
- The morning email links to `/app/jobs?…&job=` instead of `/app/jobs/:id`.
- Watcher stage emails go out one after another, so one failure probably stops the rest.

**Helpers and scripts**
- The weekly Gildan photo repair writes each colour's main photo without checking it, including links the safe writer refused.
- The safe-download check lets `[::ffff:7f00:1]` (localhost) and a few reserved ranges through. It only fetches https.
- The three cleanup scripts (`cleanup-ascolour-discontinued.ts` and the Aussie Pacific and FashionBiz ones) delete products unless dry run is switched on.
- `_backfill-ramo-cdn-images.ts` only adds checked images, but it skips `writeProductImages` and the shop cache clear.
- `archive-proof-designs.ts` (one-off) and `lib/open-carts.ts:346` write back a whole list or metadata after slow uploads, so a change made meanwhile is lost.
- `isOwnArchiveUrl` accepts any `*.r2.dev` host, not only our bucket (possible).
- A move on the artwork or blanks track also updates the production stage date, which NPS reads as the delivered date.
- An inbound email that fakes a `@scprints.com.au` sender is shown to the customer as a staff message (possible).

**Not read in depth:** the Gildan image scraper and mapping, some command-line importers, about 60 of the 115 scripts (seeds and CSV makers), a few report routes (GA4, site search, PostHog, supplier lead time), and the staff-only email templates. Nothing was run; every finding comes from reading the code.
