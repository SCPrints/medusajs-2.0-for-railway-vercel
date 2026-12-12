# Backend review, 13 Dec 2026 (risky parts)

Four reviewers read about 40,000 lines of server code nobody had reviewed:
- the shop and portal routes
- the Stripe webhooks
- the order event handlers, timed jobs and customer emails
- the code that sets prices and takes payment

The admin was reviewed earlier the same day (see ADMIN_REVIEW_2026_12_13.md). I checked every finding marked medium or higher against the code myself.

Not reviewed yet: supplier sync, reports, PDFs, the shared helpers outside pricing, the email templates and the one-off scripts.

## Fixed, 13 Dec 2026 (not yet deployed)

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
