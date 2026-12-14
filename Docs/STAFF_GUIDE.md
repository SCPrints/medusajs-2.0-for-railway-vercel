# SC Prints staff guide

Where things are in the admin and what to press. Written for new starters, and for anyone picking up a part of the admin they don't use every day.

The admin is at `https://api.scprints.com.au/app`. Its **Help & guide** page (Setup → Help & guide) is the short version of this guide; this one goes into more detail. Last brought up to date on 6 Dec 2026.

Engineering detail (file paths, settings, the reasons behind things) is in [`Docs/reference/`](./reference/), and how data moves through the system is in [`BACKEND_FLOW.md`](./BACKEND_FLOW.md).

---

## Contents

1. [Start here: Jobs](#start-here-jobs)
2. [Finding your way: the sidebar](#finding-your-way-the-sidebar)
3. [The job window](#the-job-window)
4. [Moving an order through the stages](#moving-an-order-through-the-stages)
5. [Quotes and the Job pricer](#quotes-and-the-job-pricer)
6. [The customer page](#the-customer-page)
7. [Account and order ownership](#account-and-order-ownership)
8. [Pricing tiers](#pricing-tiers)
9. [My tasks](#my-tasks)
10. [Point of sale](#point-of-sale-walk-in-sales)
11. [Production tools](#production-tools)
12. [Products and the catalogue](#products-and-the-catalogue)
13. [Suppliers and dropship](#suppliers-and-dropship)
14. [Storefront: lookbook and home page](#storefront-lookbook-and-home-page)
15. [Organisations](#organisations-schools-clubs-businesses)
16. [Held stock and fulfilment orders](#held-stock-and-fulfilment-orders)
17. [Team stores](#team-stores)
18. [Group orders](#group-orders-customer-driven)
19. [Automation rules](#automation-rules)
20. [Marketing email opt-outs and suppressions](#marketing-email-opt-outs-and-suppressions)
21. [Reports](#reports)
22. [Setup and handy tools](#setup-and-handy-tools)
23. [What runs automatically](#what-runs-automatically)
24. [Common tasks: where to go](#common-tasks-where-to-go)
25. [When something looks wrong](#when-something-looks-wrong)
26. [Glossary](#glossary)

---

## Start here: Jobs

Path: `/app/jobs`. The admin opens here when you log in.

A **job** is an enquiry, a quote and/or the order it became, worked from one screen. Every enquiry is a job from the moment it lands. Jobs replaced the old Today, Quotes and Enquiries pages; their old links still land here.

The line under the heading shows what's owed, and how many jobs are late or at risk against the customer's **needed by** date.

### The board (the default view)

- **Your day**: the strip at the top says how many of your jobs are waiting on you, with a button that opens the first one. A red line under it lists customer emails nobody has answered yet.
- **Columns**: New, Quote, Payment, Artwork, Blanks, Production, and Sent · awaiting payment (shipped but still owing). Every open job is one card.
- **The dot** on a card says whose move it is: red is us, blue is the customer, orange is a supplier. The day count turns orange, then red, the longer the job waits. A small blue dot by the name means the customer has written since you last opened the job.
- **The card's button** is the next step. One-click steps run straight from the card; the ones that email the customer ask once first.
- **Chase** drafts a reminder to a customer who hasn't answered. You see it before it sends.
- **Take it** makes an unowned job yours. Click the owner's avatar to hand the job to someone else.
- **Filters**: Everyone or Mine + unowned, Our move, Due this week, and one chip per decoration method. Done and Lost (the last 90 days) sit at the right-hand end.

### The list view

**List view** (top right) shows folders instead of columns, longest wait first, with the next step on each row.

| Folder | What's in it |
| --- | --- |
| **Mine** | Your open jobs |
| **Needs us** | Every open job whose next move is ours |
| **New** | Enquiries nobody has emailed or logged a call on yet |
| **Quoting** | Being priced or designed |
| **Quote sent** | Waiting for the customer to accept |
| **Payment** | Deposit, invoice or balance owed |
| **Artwork** / **Blanks** / **Production** | Where the order is in the shop |
| **Done** / **Lost** | Delivered and paid, or lost, expired or cancelled, in the last 90 days |

### New work coming in

- Website enquiries arrive in **New** on their own: the contact form, the BYO form, a Studio price request, and "email me a quote" from the cart.
- An enquiry that looks like a bot has a **Spam** button that moves it to Lost.
- **+ New job** is for a phone call or a walk-in. It opens the create form and lands you on the new job.
- The search box looks through every folder.
- The staff email for a new contact-form enquiry has an **Open the job** button. Replying to that email from Gmail sends your answer to the customer and records it on the job.

### Working down the list

Click a job and it opens **beside the board or list**, so you can work through a column or folder without losing your place. On a narrower screen the list steps aside; **← Board** or **← Jobs** brings it back.

**Price it** opens the Job pricer over the job; saving closes it back to the job.

Each weekday morning, everyone who owns open jobs gets a **"Your jobs today"** email listing them.

---

## Finding your way: the sidebar

Jobs and POS sit at the top. Click a group to see what's inside.

| Sidebar entry | What's in it |
| --- | --- |
| **Jobs** | Your daily home (above) |
| **POS** | Walk-in sales |
| **Orders** | Production (print queue, recipes, calendar, rejects), My tasks, and Medusa's Draft orders. Medusa's own order list is where refunds, order edits and cancelling live |
| **Products** | Product data, Brands, Shop categories, Print profiles, 3D measurements, Bundles, Bottle shops, plus Medusa's Collections, Categories and Options |
| **Inventory** | Medusa's stock pages |
| **Customers** | Organisations, Owner rotation, Email suppressions, Open carts, Team stores, plus Medusa's Customer groups |
| **Promotions**, **Price lists** | Medusa standard |
| **Reports** | Sales, traffic and SEO, production, customers, catalogue |
| **Storefront** | Links to Lookbook and Home sections |
| **Dropship** | AS Colour, Aussie Pacific and Bottle shop tabs |
| **Setup** | Links to Automation rules, Help & guide and Supplier documents |
| **New order** | A held-stock order for an organisation, taken by phone or email (see [Held stock](#held-stock-and-fulfilment-orders)) |
| **Settings** (at the bottom) | Medusa's regions, shipping, users and store details |

**Pages with no sidebar entry**: the Job pricer (it opens over a job), the fulfilment order list (`/app/fulfillment`), and the System map (a tab on the Help & guide page).

Old links still work: pages that moved redirect to their new home, so links in old emails are fine.

Press **Cmd-K** (Ctrl-K on Windows) to jump to any order, quote, customer, cart or product, and **?** to see every keyboard shortcut.

---

## The job window

### Opening a job

- From the board or the list.
- From **Open job** in the bar at the top of Medusa's order page.
- From **Open order** on a POS receipt.
- At `/app/jobs/<order id, quote id, Q-number or order number>`. Use this form when you paste a link to a job.

The whole job is on one screen: header, phase strip and action bar across the top, sections down the left, the diary on the right.

### Header

The customer (click their name for their customer page), email and phone, the owner (**Take it** if there isn't one), who else has the job open right now, the Q-number and order number, PO number and PO document, a rush request, the on-account due date, the cost centre, and the customer's **needed by** date (click it to set or change it). On the right: the quoted amount, or the total and what's still owing.

### Phase strip

Enquiry → Quoted → Accepted → Paid → Artwork → Blanks → Production → Shipped → Delivered, with the date each was reached.

### Action bar

Left to right: who the job is waiting on and for how many business days, the one button to press next, then only the tools that apply to this job.

- **On an order**: **Proof**, **Invoice & pay** (invoice, deposit, payment links, record a payment), **Blanks** (send the order to AS Colour or Aussie Pacific) and **Change stage**.
- **On a quote**: **Edit quote** or **Edit in pricer**.
- **More**: Send to DSP, Drive folder, the Medusa order page (refund, edit, cancel), Add a task, Copy job link and **Close: handled on another job** for a customer who enquired twice.
- **Close job** (next to Change stage): for an order the customer has collected (a gang sheet handed over at the counter) or one with nothing to print, buy or post (an artwork fix, a setup charge). One click and OK ticks off Artwork through Delivered in one go, with no email to the customer. Money still owing keeps the job on Chase balance.

Each tool opens over the job, the Job pricer included.

**Not ready**: Start production asks for a reason if approved artwork, arrived blanks or a paid deposit is missing. The line under the bar says what's missing.

### The sections

Click a heading to open it. Each is one line until you do.

| Section | What's in it |
| --- | --- |
| **Lines** | One row per garment and colour with the sizes, the margin when the Job pricer priced it, then total / paid / owing, the deposit and any open pay link. A line quoted without sizes shows **Sizes to confirm** and, once it's an order, an **Enter sizes** form. Always open |
| **Artwork** | What the customer marked on the proof when they asked for changes (numbered pins) and who signed it off, the organisation's brand kit, print files and mockups, revised proofs, print sizes and positions in mm, the DTF gang sheet, the screen colour check, and DPI and vectorising flags |
| **Quote** | On jobs that started as a quote: Email customer…, status, assignee, the lines, the Studio popup and the mood board. Once it's an order, change it here: see [Changing a job after it's an order](#changing-a-job-after-its-an-order). The **Lines** table at the top always shows the order |
| **Production** | Stage tracks (artwork / blanks / production), print recipes, production photos, rejects, the packing check, and the customer's problem reports and size-swap requests from their account |
| **Delivery** | Delivery address (or pick-up), team order details (packing, roster, names and numbers), split deliveries, the shipping decision, where the blanks come from, AS Colour / Aussie Pacific / bottle-shop dropship, AusPost parcels, the Drive folder |
| **Owner & CC** | The order's owner, watchers (up to 5 extra emails CC'd on stage emails), the NPS score |
| **Organisation range** | Under the sections, on jobs with Studio designs: put the designs into the customer's organisation range so their colleagues can re-order them, and file the order under that organisation |

Deciding a problem report or size swap in the Production section does **not** email the customer. Tell them with Reply.

### The diary (right-hand column)

Every email in and out (with their attachments), call, note, stage change and task, newest first, with the reply box on top.

- Customer emails nobody has answered are highlighted.
- Runs of routine updates fold into "N updates".
- Open tasks are pinned above the list with a **Done** button.

### Emails, calls and follow-ups

- **Send email** goes from `orders@scprints.com.au`.
- **Every email the system sends about a job** (quote, invoice, proof, stage updates) carries a reply-to address that belongs to that job. When the customer replies, the email lands in the job's diary, the job jumps to "waiting on us", the owner gets a task, and the owner and the shared inbox get an email. A reply that matches no job is forwarded to the shared inbox.
- **Log call / note** records anything that happened off-system (a phone call, a chat at the counter). It counts as answering the customer.
- **Follow up on <date>** parks a job that's waiting on the customer until that day. Then it comes back as "Follow up".

### Stale badge

A red **Stale** badge shows at the very top when a stage has sat past its limit. Each track has its own limit in business days: artwork in review 2, awaiting approval 4, blanks ordered 5, in production 3, quality check 2. The daily scan sets it, and it clears when the stage moves.

When a job goes stale its owner gets a task in My tasks (high priority, urgent after 7 days). If it's still stuck a few days later, the manager gets one email about it. If a Slack production channel is connected, new stale jobs are posted there too.

### Medusa's own order page

`/app/orders/<id>` keeps the things only Medusa can do: refunds, order edits, returns, cancelling, capturing a payment, and changing the address or email. A one-line bar at the top shows the job number, stage and next step, with **Open job**. Everything else is in the job window.

### Changing a job after it's an order

Always change it through the job's **Quote** section, not Medusa's own order edit: the quote is what the orange bar compares the order with, so an edit made only on the order shows up there as a difference and **Update order** would put the quote's version back.

1. Open the job, then the **Quote** section. Change the lines and click **Save line items**. This changes the quote only.
2. An **orange bar** appears under the lines: "Not on order #… yet: …" and/or "Different on order #…: …". Read it: it lists exactly what will change. Click **Update order** (or **Add to order**).
3. The **Lines** table, the total and the amount owing now show the new figures. Any open card pay link is switched to the new amount by itself.
4. To send the customer the new invoice, use **Email invoice** under Invoice & payment. Its "Pay by card" button asks for the new amount.

No orange bar after you saved? Then the order already matches the quote. If the Lines table still looks wrong, that's a bug: tell Sean, with the job number.

| You want to | Do this in the Quote section | What the orange bar says |
| --- | --- | --- |
| Change a price or quantity | Change it, save | "Tee 4 × $44.99 → 4 × $45.00" |
| Take a line off | Delete it (or set its quantity to 0), save | "Extra fee comes off (deleted from the quote)" |
| Add a fee, garment or postage | **Add custom line** / **Add product**, save | "Not on order #… yet: …" |
| Change a line's title or description | Change it, save | "Tee: renamed …, description …" (no money moves) |
| Customer picks up instead of delivery | **Delivery** section → pick up. Postage comes off | "Postage comes off (customer picks up)" |
| Customer now wants it delivered | **Delivery** section → enter the address | "Not on order #… yet: Postage …" |
| Change a postage price | Delete the postage line, add a new "Postage" line at the new price, save | Both: old one comes off, new one added |
| Change a garment's size or colour | Delete the line, **Add product** with the right size/colour, save. (Sizes still to come? Use **Enter sizes** on the line instead) | Old line comes off, new one added |
| Change the artwork | Not through the quote: the Studio is locked once accepted. Upload under Artwork → Customizer print & preview, or **Create revised proof** | — |

Quoted postage is only charged for delivery: a customer who ticks "I'll pick it up" on the accept page isn't charged it.

Every row above is checked automatically on a throwaway copy of the backend (`pnpm test:portal`, the quote → order checks in `scripts/portal-e2e/t22-quote-order-sync.mjs`) before backend changes go live.

---

## Moving an order through the stages

An order moves along three tracks at once:

| Track | Stages |
| --- | --- |
| **Artwork** | Not started → In review → Awaiting approval → Approved |
| **Blanks** | Not ordered → Ordered → Received |
| **Production** | Received → In production → Quality check → Shipped → Delivered |

- A new order starts at Received, with artwork and blanks not started.
- The job's next-step button moves the common steps for you. **Change stage** in the action bar moves any track by hand.
- **Two stage moves email the customer**: Awaiting approval (the proof) and In production. The others don't.
- **Production photos**: the latest photo you upload appears in the customer's next stage email.
- **AusPost**: tracking is checked every 4 hours, and the parcel's first scan marks the order shipped.
- **NPS**: 14 days after delivery the customer is asked for a 1–5 score (when NPS emails are switched on). It shows under Owner & CC.

### Artwork approval

When artwork moves to **Awaiting approval**, the customer gets an email with a link to the proof. They either approve it or ask for changes, marking the spots on the proof with numbered pins.

- **Approved**: the artwork track moves to Approved by itself and production can start. Who signed it off shows in the Artwork section.
- **Changes asked for**: the owner gets a task, and the pins show in the Artwork section. Make a revised proof and send it again.

---

## Quotes and the Job pricer

Every enquiry is a job from the moment it lands, and it sits in **Jobs → New** until someone answers it.

A quote moves through: **new → quoted → accepted → order** (unpaid, with the invoice and card link emailed). **Lost** and **expired** close the loop.

### Building a quote

Open the job's **Quote** section.

- **Lines**: pick catalogue products (they use the live prices) or design them in the **Studio popup**.
- **Status** and **assignee**: the assignee is whoever is answering this quote. That can differ from the job's owner.
- **Mood board**: up to 5 reference images the customer attached to the BYO form, shown as thumbnails.

### The Job pricer

The quoting calculator for bigger jobs: garment groups with a colour × size grid, decoration positions and setups, recalculated as you type, with cost and margin.

- **Price it** (on the Jobs list) or **Edit in pricer** (on the job) opens it over the job.
- Saving puts its lines on the quote and leaves lines you made by hand alone.

### Sending it

**Email customer…** in the Quote section is the one way to send a quote.

- If every line has a price, it sends the quote with the **accept-and-pay** link.
- If not, it sends the **design-approval** link: the customer approves the mockup or asks for changes, then you price it and send again.
- **Copy link** gives you the same link the email would carry, for pasting into an Outlook reply.

### Accepting is ordering

On the accept page the customer gives a delivery address (or picks pick-up). The order is created at the quoted prices, the tax invoice is emailed, and a card payment link is offered. A customer who picks pick-up isn't charged the quote's postage line.

- **Accepted but no order?** The job is flagged within a business day and the owner gets a task. Convert it by hand from the job: **Convert to order** asks for the delivery address.
- **Cancelled orders don't un-accept the quote.** The quote stays accepted with a note; the customer needs a fresh quote to re-order.
- **Quote expiry**: when it's switched on, quotes still at "quoted" past their expiry date flip to expired overnight.

### Open carts

Studio carts the customer built and never checked out are under Customers → **Open carts** (`/app/open-carts`), and on that customer's page. Search by email, name, `cart_…` or `cali_…`. **Convert to quote** turns one into a job with the designs intact.

---

## The customer page

Medusa's customer page, with these panels added:

| Panel | What it does |
| --- | --- |
| **Lifetime value** (top) | LTV, orders, average order and last-order tiles. "Suggest VIP tag" appears once the customer crosses the VIP threshold |
| **Account owner** | The staff member responsible for this customer. New orders take the same owner (see [ownership](#account-and-order-ownership)) |
| **Tags + notes** | Coloured labels (VIP, Wholesale, Tricky and so on) and internal notes. Pin a note to keep it on top. Every change is written to the Customer journey |
| **Tax status** | Mark a customer tax-exempt (a council, a not-for-profit, a school) so their invoices show no GST. It's copied onto each order when it's placed, so changing it later doesn't change old invoices |
| **Payment terms** | Days until payment is due, or prepaid. A quote converted to an order prints "Due by …" on the tax invoice |
| **Customer pricing tier** | Put a known or repeat customer on a tier (see [Pricing tiers](#pricing-tiers)) |
| **Tasks** | Open tasks tied to this customer, with a quick-add form |
| **Open carts** | Anything they built in the Studio and never checked out, with their designs |
| **Customer journey** | One timeline of site visits, orders, NPS, saved designs, tag changes and every audit row (the purple "Activity" badge: owner changes, notes, organisation joins, unsubscribes, automation rules). Read it before a sales call |
| **Orders** | Medusa standard |

**Need to call a customer back on a set day?** Add a task in the customer's **Tasks** panel with that due date. It shows in My tasks on the day.

---

## Account and order ownership

Every customer and every order can have an **owner**: the staff member responsible for them. Stale jobs, customer replies, quote follow-ups and re-order chases land with a known person instead of falling through the cracks.

### How it works

- **Picking an owner by hand always wins.** Set it in the Account owner panel on the customer page, under Owner & CC on the job, with **Take it**, or from the avatar on a board card.
- **An order takes the customer's owner.** Someone else handling one job? Change it on that job only.
- **The rotation fills the gaps.** When a customer with no owner places an order, the next teammate in the rotation (the one longest since their last pick) is put on both the customer and the order. This runs while `OWNER_AUTOSTAMP_ENABLED` is on.

### Setting up the rotation

Customers → **Owner rotation** (`/app/rotation`).

- Switch who's in the rotation.
- **On leave?** Switch their *Enabled* off. They stay in the history but are skipped. Switch it back on when they return.
- **Position** only breaks ties. Most setups leave it at 100.

### What owners are used for

- **Job flags**: customer replies, accepted quotes with no order, proof change requests and stuck stages each make a task for the owner.
- **Automation rules**: the *Create task* action can assign to "owner", meaning whoever owns that customer or order when the rule runs.
- **The board**: the Mine + unowned filter, and each card's avatar.

---

## Pricing tiers

A tier gives a known customer one flat price per garment, below retail, without showing that rate on the public site.

There are nine tiers. From the thinnest margin to the entry tier: **Wholesale** (resellers only), **Platinum** (top retail accounts), **Gold Plus**, **Gold**, **Silver Plus**, **Silver**, **Bronze Plus**, **Bronze**, **Member** (the entry tier). The Help & guide page in the admin shows how each tier is worked out.

### Who sees what

- **Visitors, and signed-in customers with no tier**: the public quantity ladder.
- **Signed-in customers with a tier**: one flat price on the product page, in the Studio, cart and checkout, with a "Your <Tier> pricing" tag. The ladder is hidden so they don't see retail rates they aren't paying.

### Assigning a tier

- Customer page → **Customer pricing tier** → pick the tier → *Save*. It applies on their next page load; an open cart may need a refresh. "No tier" puts them back on the public ladder.
- An organisation's **Default pricing tier** puts its members on that tier when they join, and when the default is set.
- If a customer ever ends up in two tiers, the panel warns you and offers "Clear all tier memberships". Until you fix it, the tier with the higher price wins.

Tier prices follow supplier cost: they're rebuilt every night, so a supplier price rise reaches tier customers within about a day.

---

## My tasks

Orders → **My tasks** (`/app/tasks`): your own to-do queue.

| Tab | What's in it |
| --- | --- |
| **Today** | Due today |
| **Overdue** | Past due, still open |
| **All active** | Everything open that's yours |
| **Everyone** | Every open task, whoever has it |

### Where tasks come from

- **You**: the quick-add form on My tasks, the Tasks panel on a customer page, or More → Add a task on a job. Pick the assignee, title, due date, priority and notes.
- **Job flags**: a customer reply, an accepted quote with no order, a proof change request, a problem report or size swap from the customer's account, a names-and-numbers request, or a team store under its minimum. Each makes one task for the job's owner; a second signal of the same kind doesn't make another.
- **Stuck stages**: the daily stale scan makes a task for the order's owner.
- **Automation rules** with the Create task action.

### Each row

- **Anchor pill**: the customer, order, quote or organisation it's tied to. Click to jump there.
- **Priority colour**: grey (low), blue (normal), orange (high), red (urgent). The due date turns red when it's past.
- **Start** marks it in progress; **Done** closes it. Tasks on a job are also pinned at the top of its diary with the same Done button.

---

## Point of sale: walk-in sales

Path: `/app/pos`

The till, for a customer who walks into the studio and wants to buy on the spot: stock products, a custom print designed there and then, or a mix. Anyone signed in to the admin can use it.

Three panels side by side:

- **Left: products.** Search by name, SKU or handle. Single-variant products add straight away; multi-variant products expand so you can pick size and colour. **+ Add custom design** is above the list.
- **Middle: cart.** Every line, with + / − for quantity and the bin to remove. The total at the bottom shows the subtotal, any promo codes or discount, and the final total.
- **Right: checkout.** The customer, promo codes, discount and the two pay buttons.

### Adding items

- **Standard products**: the same variant added twice merges into one line.
- **Custom designs**: **+ Add custom design** opens the Studio in a popup tied to this sale. Design it as normal, click **Add to cart**, and within about 2 seconds the line appears in the till tagged **Custom**. Custom lines always stay separate. If the popup is blocked, allow popups for the admin and try again.
- **Override a price**: click the price on any cart line, for a price agreed at the counter.

### Discounts and promo codes

- **Promo codes**: type any saved Medusa promotion code and click Add. Codes can stack.
- **Manual discount**: a dollar amount off the whole sale, shown as a "Walk-in discount" line so the books stay clean.

### The customer

- **With a customer**: search by email or name, or **+ New customer**. Once you pick an existing customer, **Repeat last order** copies their last order into the cart. Custom designs are skipped (they need the Studio to rebuild them), and the message says how many.
- **+ Walk-in (no email)**: a true scan-and-go sale. The order goes against the walk-in inbox (`walkin@scprints.com.au`); you can still email a receipt afterwards.

### Payment

- **Pay cash**: creates the order and marks it paid. Take the cash; the receipt shows the order number.
- **Card (QR link)**: creates the order and a Stripe payment link shown as a QR code. The customer scans it and pays on their phone (card, Apple Pay, Google Pay). The receipt flips to "Payment received" when Stripe confirms. **Copy link** if a QR code is awkward, and text it to them.

### After payment

- **Email receipt**: type an address and click Send. Handy when they wanted an emailed copy after all, or the address was mistyped.
- **Customer walked out with goods → mark delivered**: moves the order through every stage in one click. Only for stock pickups where there's nothing to make. Custom jobs should go through the stages so the customer gets the proof email.
- **Open order**: opens the job in a new tab.
- **New transaction**: clears the till for the next customer.

### Parking a sale

**Park sale** saves the cart and opens a fresh one, for when a customer wants to think about it or another walk-in needs serving. **Parked (N)** at the top lists your parked sales; click one to resume it. You only see your own, so two people on two tills don't see each other's carts.

### Good to know

- A till session lasts 4 hours, on the same browser tab. Unfinished ones are tidied every hour.
- POS orders are real orders: they show in Jobs and Orders, count towards the customer's LTV, and move through the stages like any other.
- Cash sales are reported as "Cash" in the payment-mix report.
- The studio's address is put on every POS order so GST works out correctly. The customer never sees it.

---

## Production tools

Shop-floor tools are tabs on Orders → **Production** (`/app/production`). Per-order tools (stages, recipes, photos, rejects, packing) are in the job's Production section. Which jobs are at which stage is the Artwork, Blanks and Production columns of the Jobs board.

### Print queue

Path: `/app/production?tab=print-queue`

Groups every **in-production** order by decoration method and ink colours, so the press is set up once per group instead of once per order. Open it when planning the morning's run.

- **Buckets**: orders with the same method and colours go together. For example `screen_print · black,white` is one bucket and `screen_print · black,red` another.
- **Bucket order**: buckets with stale orders first, then the most units, then alphabetical.
- **Within a bucket**: stale first, then earliest deadline, then oldest. Click a row to open the job.
- **Mixed orders**: an order that's printed and embroidered shows in both buckets. That's deliberate.
- **Unknown bucket**: orders without Studio decoration details. Check those before running.

It's a suggestion, not a lock: work from what the press is already set up for. It's worked out live, so refresh to pick up new orders.

### Print recipes

Path: `/app/production?tab=print-recipes`

A library of settings that worked: mesh count, flash temperature, ink, the embroidery file's location. Search by name or filter by decoration method. Link a recipe to an order (in the job's Production section) so the operator has the right setup without asking.

### Production calendar

Path: `/app/production?tab=calendar`

Every order in progress against its deadline, coloured by stage. Red means stale. Click a bar to open the job. Use it to check capacity before promising a date, to spot deadlines coming up, and to plan the week.

### Rejects

Path: `/app/production?tab=rejects`

Every reject logged on a job (Production section → Rejects), added up over any date range.

- **By reason**: a misprint points at the setup or operator; a supplier defect at a bad batch; an artwork error at the file.
- **By supplier brand**: the value of the waste per supplier. Use it as evidence when chasing supplier credits.

### Send to DSP

For a screen-print or Supacolour job made by DSP: job → **More → Send to DSP**. It emails DSP the job worded the way their system needs it, with their art-proof PDF (one page per position) and links to the print files, all built from the order. Nothing to fill in. Their reply lands in the job's diary. It only appears on orders with screen-printed or Supacolour positions.

---

## Products and the catalogue

### The pages under Products

- **Product data** (`/app/product-data`), with tabs:
  - **Browse & manage**: search, filters, bulk actions, and data-quality flags such as Missing image and Broken image. **Scan images** checks every product photo now instead of waiting for the weekly check.
  - **Import new products** and **Update existing**: spreadsheets in, previewed before anything is written.
  - **Types & tags**.
  - **Taxonomy audit**: products missing a type, an audience tag or a shop category, which keeps them out of the shop menu or filters.
  - **AS Colour Import**, **FashionBiz Import**, **Aussie Pacific Import** and **Gildan Import**.
- **Brands** (`/app/brands`): every supplier brand, with one level of parent → child (FashionBiz → Biz Collection). The site's /brands pages read this list. Don't change a brand's handle after launch: it's in the page address.
- **Shop categories** (`/app/shop-categories`): the shop menu's audience × garment tree, with a product count per category so empty menu links stand out. Click a row to rename it, hide it from the menu, remove a misfiled product or pin one.
- **Print profiles** (`/app/print-profiles`): what can be printed where on a garment, with which technique, at what size. Assign one on the product page or in bulk; the Studio enforces it.
- **3D measurements** (`/app/garment-measurements`): per-size garment measurements for the 3D views. Internal only.
- **Bundles** (`/app/bundles`): ready-made uniform packs on the site's /bundles page. Each item has its decoration positions, and decoration is priced at checkout from the same rate card as the Studio. A bundle can carry an optional pack discount.
- **Bottle shops** (`/app/bottle-shops`): partners who supply branded spirit bottles. A shop needs an email address for the job's "Send to bottle shop" button to work.
- Medusa's **Collections**, **Categories** and **Options**.

### On a product page

- **Right column**: Brand, Print profile (or full-custom print locations for this product), Compliance, 3D measurements and AI description.
- **Main column**: Variant weights (these feed the shipping price) and Bottle setup (marks a product as a bottle and picks its bottle shop).
- **On a variant**: Bulk pricing (its quantity ladder) and Cross-cart bulk aggregation.

### AI product descriptions

Product page → **AI description** → *Generate drafts*. You get 3 drafts (short, standard, detailed) in the SC Prints voice. Pick one, edit it if needed, and click *Apply* to write it onto the product. Apply replaces the current description.

- **Optional hint**: "lean into the heavyweight cotton" or "team kit" steers the drafts.
- **What it sees**: title, brand, type, weight, tags, sizes and colours, and safe product details. Never SKUs, cost, stock or supplier codes.
- **Not set up?** The panel says so instead of failing quietly; engineering sets it up.

### New styles and product photos

- **New supplier styles arrive as drafts.** Nothing new goes on the site until someone reviews it and publishes it (see [Suppliers](#suppliers-and-dropship)).
- **Product photos are never replaced wholesale.** A weekly check flags dead photos (the **Broken image** filter in Browse & manage), and a repair job then fixes AS Colour ones on its own. If another brand shows as broken, tell engineering.

---

## Suppliers and dropship

Seven suppliers feed the catalogue. Every one records the cost on each variant, which drives the public price ladder and the tier prices.

| Supplier | New styles | Stock levels | Dropship |
| --- | --- | --- | --- |
| **AS Colour** | Nightly sync | Daily; new colours and sizes picked up each morning | Yes. Order status is checked every 15 minutes |
| **FashionBiz** (Biz Collection, Biz Care, Biz Corporates, Syzmik) | Nightly sync | Daily | No: order on their portal |
| **Aussie Pacific** | Nightly sync | Daily | Yes |
| **Legend Life** (Stormtech, Legend, Stedman and 12 more) | Nightly sync | Daily | No |
| **Gildan** (Gildan, American Apparel, Comfort Colors) | Spreadsheet: Product data → Gildan Import | None: always available | No |
| **JB's Wear** (JB's, Podium, Colours of Cotton, Johnny Bobbin) | Spreadsheet, run by engineering | None: always available | No |
| **Shaka Wear** (through Prime Example) | A fixed list of 6 styles | None: always available | No |

### The nightly catalogue sync

- Each night it adds new AS Colour, FashionBiz, Aussie Pacific and Legend Life styles as **drafts**, and hides (never deletes) styles the supplier has discontinued.
- It emails a report of what was added, hidden and held back, and anything that went wrong. **Read that report, then publish** the drafts you want in Product data. If the sync seems to add nothing, read the report first.
- If a supplier's feed suddenly drops lots of styles, the sync holds them back instead of hiding them, and lists them in the report.
- Imported products missing from the shop menu or filters? **Product data → Taxonomy audit** shows what each one is missing.

### Dropship

- **From a job**: **Blanks** in the action bar (or the Delivery section) sends the order to AS Colour or Aussie Pacific and marks the blanks as ordered.
- **Ordering from anyone else?** Log the supplier and their order reference in the diary, then set Blanks to Ordered with Change stage.
- **The queues**: **Dropship** (`/app/dropship`) has a tab each for AS Colour, Aussie Pacific and bottle shops. Jobs still waiting on sizes stay in view so they aren't forgotten.
- **Bottle shops**: the job's "Send to bottle shop" emails the shop the lines and the ship-to address.

---

## Storefront: lookbook and home page

The **Storefront** sidebar entry links both pages.

- **Lookbook** (`/app/storefront/lookbook`): photos of real jobs, shown at /lookbook on the site.
  - Tag tiles by theme (sports, corporate, school, embroidery) for the filter chips.
  - Link a tile to its garments so "Start a job like this" goes to the right product.
  - Photos with the same job make one page at /lookbook/<job> and also show on those garments' product pages.
  - Switch *Published* off to hide a tile without deleting it. A lower weight shows earlier.
- **Home sections** (`/app/storefront/home-sections`): the product rows on the home page, top to bottom by weight. Each has a title, an optional subtitle and a hand-picked list of products and bundles. A product marked "Unresolved" no longer exists: remove or replace it.

---

## Organisations (schools, clubs, businesses)

Customers → **Organisations** (`/app/organisations`): schools, clubs and businesses as accounts. Customers join as members with a role, and members use the organisation's page in their account on the site (the "portal").

### The tabs

- **Overview**: name, contact, **Default pricing tier** (members go on that tier), **Tax-exempt** (copied onto every member's order), notes, the **primary contact**, and switches for the optional portal tabs (*Order links* and *Brand kit*).
- **Members**: each member has a role.
  - **owner**: full control. Invite and remove members, change roles, place and cancel orders.
  - **purchaser**: can place orders and cancel them within 24 hours; can't manage members.
  - **viewer**: read-only.

  Owners can also manage members themselves on the site.
- **Account**: buying on account. *Can pay on account* (no card at checkout), payment terms, credit limit, the accounts-payable email (it gets every tax invoice), blanket purchase orders and cost centres. Amounts are inc GST.
- **Brand kit**: read-only here; the organisation's owner edits it on the site. The job window links to it.
- **Designs**, **Destinations**, **Inventory**: held stock and restocks (see [Held stock](#held-stock-and-fulfilment-orders)).

### What members see on the site

- **Our range**: the organisation's own designs, each with its price per garment, to order again without the Studio. Add a job's designs from the job's *Organisation range* panel.
- **Orders**, **Invoices**, **Destinations**, **People** and **Members** (owners only).
- **Drafts & approvals**: carts saved as drafts or sent for approval. A member over their spend limit lands here.
- **Order links** (when switched on): the organisation pays, and each person gets their own no-login link to pick their garments. "Add everything to cart" makes one order on the account.
- **Approved artwork** and **Inventory** only show when the organisation has some.

### Good to know

- Members added before they have a login are guest records. When they sign up and confirm their email, their memberships move onto the new account.
- Members paying for their own garments is a [team store](#team-stores), not an order link.

---

## Held stock and fulfilment orders

For organisations that restock the same printed garments again and again (Lifegrain was the first). Members see live stock on the site and order without the Studio, at fixed prices. A one-off custom job is a normal order instead.

### The three building blocks

Set up on the organisation's tabs:

1. **Designs**: a thumbnail (customers see it) and a print file (staff only, never sent to the site). The design is attached to every fulfilment order line, so production gets the right file without a new proof.
2. **Destinations**: the ship-to addresses, one per shop or site, with contact details and delivery notes (gate codes, receiving hours). Customers see them read-only and email us to change them.
3. **Inventory**: one row per design × garment variant, with unit price and cost, fulfilment mode, on hand, reserved, reorder point and lead time.

### Fulfilment modes

| Mode | Means | When ordered | When shipped |
| --- | --- | --- | --- |
| **Held stock** | Printed garments on our racks. The customer sees the live count | Reserved | Taken off on hand and reserved |
| **Print on demand** | We print only when ordered. No stock held | A print task is created (unassigned) | No stock change |

**Ordering more than we hold** is allowed. The site warns the customer it adds lead time, the full amount is reserved, and a high-priority print task is made for the shortfall.

### Taking an order by phone or email

**New order** in the sidebar (`/app/fulfillment/new`): pick the design, then the sizes, then the destination. The list of fulfilment orders is at `/app/fulfillment` (no sidebar entry). It won't submit until the organisation has a primary contact.

### What happens on its own

- **Order placed**: held-stock lines are reserved; print-on-demand lines and any shortfall become print tasks. The customer gets a "Restock confirmed" email and production gets an internal alert.
- **Order shipped**: held-stock lines come off both on hand and reserved.
- **Order cancelled**: reservations are released; on hand is untouched.

### Cancelling

Owners and purchasers can cancel on the site within 24 hours of ordering; after that the button disappears and they email us. Cancelling releases held stock. Print-on-demand tasks aren't cancelled for you: close them in My tasks.

### Common jobs

- **Onboarding a new organisation**: create it → set the primary contact → add designs → add destinations → add inventory rows, picking the mode for each.
- **Customer says the stock count is wrong**: Inventory → the row → **Adjust**, and set on hand to the stocktake count. The change is logged.
- **A print run is finished**: Inventory → the row → **Receive**, and enter the run's quantity.
- **New garment mid-relationship**: Inventory → add a row.

Changes you make here show on the customer's pages at their next page load. Restocks are kept out of the primary contact's own order history; they show under the organisation instead.

---

## Team stores

Customers → **Team stores** (`/app/team-stores`): a private pre-order store for a club, school or company at `/team-store/<handle>` (optionally with a password), with the organisation's own garments at fixed prices. Each buyer pays for their own order; when the store closes, all its orders print as one run.

- **Set it up**: details and dates, then **Add an item** (one garment in one colour). Design it in the Studio and set the price inc GST (and a cost estimate if you like). Items with the same name show as one card where the buyer picks the colour.
- **Approval**: send the organiser the approval link (or copy it). Once approved, the store opens on its own at the opening date and closes on its own at the closing date. **Back to draft** reopens it for changes.
- **The run**: at close the store becomes one job on the Jobs board ("Run production on the team store"). **Run job →** opens it. The buyers' own orders are kept off the board. **Move all orders** moves every order in the run to a stage together; **Mark completed** when it's done.
- **Under the minimum?** The owner gets a task to print anyway or refund.
- Everything ships together to the organisation's destination, so buyers don't pick a shipping option.

---

## Group orders (customer-driven)

A customer can turn any saved design into a group order without contacting us. There's no admin page for them.

1. On the site: Account → Designs → **Use for a group order**.
2. Give it a title and a deadline, then share the link.
3. Teammates add their name and pick a size from the garment's real sizes.
4. The organiser closes it, converts it to one cart and checks out as normal.

- **Sizes** are matched to the real garment sizes; any that don't match are listed as *skipped* for the organiser to fix. Converting twice gives the same cart.
- **Privacy**: only the signed-in organiser sees names and sizes; anyone else with the link sees a count.

Nothing changes for staff: the result is an ordinary order, marked with its group order.

---

## Automation rules

Setup → **Automation rules** (`/app/setup/automation-rules`): "when X happens, do Y" rules, run the moment the event happens. No code needed.

### Triggers

| Trigger | When |
| --- | --- |
| `order.placed` | Every new order |
| `order.production_stage_changed` | Every stage move |
| `customer.created` | A new sign-up or a staff-created customer. *Needs `AUTOMATION_EXPANDED_TRIGGERS_ENABLED`* |
| `order.delivered` | Once, when an order reaches Delivered. *Needs the same setting* |

Conditions compare a field: equals, not equals, greater than, ≥, less than, ≤, contains or exists.

### Actions

| Action | Does |
| --- | --- |
| **Tag customer** | Adds a coloured label |
| **Post order comment** | An internal note on the order |
| **Send alert email** | To a staff inbox (not for customer emails) |
| **Set production stage** | Moves the stage on |
| **Create task** | A row in My tasks. Assign it to "owner" to reach whoever owns the customer or order. *Needs the setting above* |
| **Assign owner** | Sets the customer's or order's owner. *Needs the setting above* |

### Ideas

- Order placed and lifetime value over your VIP line → tag "VIP" and create a task for the owner ("VIP order: call to thank", due in 1 day).
- Customer created with a company email domain → assign your B2B lead as owner.
- Order delivered → a task to chase a review.

---

## Marketing email opt-outs and suppressions

Every marketing email (cart reminder, re-order reminder, win-back, NPS request) checks the customer's consent **and** the suppression list before it sends.

- **Customers opt out** with the one-click unsubscribe link in the email footer, on the site's `/email-preferences` page, or with the marketing switches on their account profile. They can leave one stream (say win-back) and keep the others.
- **Staff**: Customers → **Email suppressions** (`/app/email-suppressions`) to list, add or remove. Pick *manual_admin* when a customer asks by phone.
- **Only remove a suppression with the customer's say-so.** Re-subscribing someone who opted out breaks the Spam Act.
- **One address not getting any emails?** Check this list first.

---

## Reports

Path: `/app/reports`. Pick a date range at the top (7 days, 30 days, this or last month, last quarter). Five tabs:

| Tab | What's in it |
| --- | --- |
| **Sales overview** | Revenue, orders, conversion, refunds, payment mix, where and when orders come from |
| **Traffic & SEO** | Google Search Console and GA4 figures, refreshed daily. This replaced the old SEO analytics page, whose link now lands here |
| **Production** | Capacity, on-time delivery, SLA breaches, proof turnaround, reprints, blanks forecast, time in each stage, staff throughput, supplier lead times |
| **Customers** | RFM, cohorts and lifetime value, churn queue, new vs returning, Studio use, re-order rate, top customers |
| **Catalog & supply** | Top products, decoration mix, supplier mix, site search, stock and variant velocity |

Above the tabs:

- **System health** pill: "All systems healthy", "Degraded" or "Outage detected".
- **Today's operational tiles**.
- **Scheduled jobs** card: when each automatic job last ran.
- **Annotations**: date-stamped notes drawn over the charts ("price rise", "new supplier"), so a jump in a chart has its reason next to it.
- **Alerts**: checked each night. Staff get an email when a figure crosses its line: SLA breach %, orders breaching now, reprint rate, capacity, or how much revenue the top 10 customers make up. Each alert has a cooldown so it doesn't repeat every day.

Each chart has a **?** that says what it measures. A monthly digest of the reports goes to staff on the 2nd.

---

## Setup and handy tools

- **Supplier documents** (Setup → Supplier documents): our own paperwork, such as the ABN certificate, insurance and the modern slavery statement. Upload once; every signed-in customer can download it from Account → Documents.
- **Cmd-K** (Ctrl-K on Windows): find an order, quote, customer, cart or product from anywhere, by number, name or email. **?** shows every keyboard shortcut.
- **Suggestion** (the pill at the top of every page): takes a picture of the page you're on and emails your idea or problem with it.
- **New-order alerts**: while the Orders list is open, a new order pops a message and puts a count in the browser tab.
- **Recently viewed**: the last few orders, customers and products you opened, on the Orders list.
- **Status banner**: a notice across the top of the admin (info, warning or critical). Dismiss it once per browser.
- **Staff visits don't count**: logging in to the admin marks your browser as staff, so your own visits to the site stay out of the analytics.
- **System map** (a tab on Help & guide): diagrams of the stage flow, who does what, and which system owns which data.

---

## What runs automatically

You don't have to do anything for these. Times are UTC (Sydney is UTC+10, or +11 in daylight saving). Most jobs that email customers have an on/off setting on the server. **Re-order reminders are on**, so a change to them reaches customers the next night.

| When (UTC) | What |
| --- | --- |
| Every minute | Backend health check (engineering is emailed if it restarts unexpectedly or runs short of memory) |
| Every 10 minutes | Stage changes that couldn't be sent straight away are retried |
| Every 15 minutes | AS Colour dropship order status |
| Hourly | Team stores opening and closing; unfinished POS sales tidied |
| Every 4 hours | AusPost tracking (the first scan marks the order shipped) |
| 01:30 | Search popularity |
| 02:00 | "Frequently bought together" suggestions |
| 03:00 | AS Colour stock |
| 03:30 | PostHog groups copied to customer tags |
| 04:00 | FashionBiz stock |
| 05:00 | Aussie Pacific stock; Traffic & SEO figures |
| 05:30 | Legend Life stock |
| 06:00 | Tier price lists rebuilt from current cost |
| 06:30 | New AS Colour colours and sizes |
| 07:00 | Nightly catalogue sync and its report; a read-only check of recent order pricing |
| 08:00 | Stale-order scan (red badge, owner task, manager email) and the accepted-quote-with-no-order check |
| 09:00 | Overdue task reminders (when switched on) |
| 21:30 weekdays | "Your jobs today" email to each owner |
| 22:00 | NPS requests (14 days after delivery); the monthly digest on the 2nd |
| 22:30 weekdays | Proof reminders (when switched on) |
| 23:00 | Quote expiry (when switched on) |
| 23:15 | Abandoned-cart reminders |
| 23:30 | Re-order reminders |
| 23:45 | Report alerts |
| Monday 00:00 | Win-back emails |
| Sunday 17:00 | Product photo check |
| Sunday 19:00 | AS Colour photo repair |

The Scheduled jobs card on Reports shows when each one last ran.

---

## Common tasks: where to go

| I want to… | Go to |
| --- | --- |
| See what needs me today | Jobs → Your day |
| See where a job is up to | Its card on the Jobs board, or the job from any order or quote |
| Reply so the answer comes back to the job | Job → the reply box at the top of the diary |
| Answer a contact-form enquiry | Jobs → New → open it (it's already a job), or reply to the staff email from Gmail |
| Chase a customer who hasn't answered | Their card on the board → Chase |
| Park a job until a date | Job → diary → Follow up on |
| Record a phone call | Job → Log call / note |
| Price a bigger job | Job → Price it / Edit in pricer |
| Send a quote or accept link | Job → Quote → Email customer… (or Copy link) |
| Convert an accepted quote by hand | Job → Convert to order |
| Close a duplicate enquiry | Job → More → Close: handled on another job |
| Close a job the customer collected, or one with nothing to make (gang sheet, artwork fix, setup charge) | Job → Close job |
| Invoice, deposit or payment link | Job → Invoice & pay |
| Order the blanks | Job → Blanks |
| Move a stage by hand | Job → Change stage |
| Send a screen job to DSP | Job → More → Send to DSP |
| Refund, edit or cancel an order | Job → More → Medusa order page |
| Enter sizes for a "sizes to come" line | Job → Lines → Enter sizes |
| Log a reject | Job → Production → Rejects |
| Add a photo of the print on the press | Job → Production → Production photos (upload from your phone) |
| Add someone to the stage emails | Job → Owner & CC → Watchers |
| Plan the week | Production → Production calendar |
| Group today's press setups | Production → Print queue |
| Save settings that worked | Production → Print recipes → link it to the order |
| See where waste is coming from | Production → Rejects |
| See what's on my plate | My tasks |
| Ring up a walk-in | POS (Card (QR link) for a card payment) |
| Find a customer's unfinished cart | Customers → Open carts → Convert to quote |
| Mark a customer tax-exempt | Customer page → Tax status |
| Give a customer tier pricing | Customer page → Customer pricing tier |
| Set payment terms | Customer page → Payment terms |
| Assign a customer to a teammate | Customer page → Account owner |
| Tag a customer VIP or Wholesale | Customer page → Tags + notes |
| Call a customer back on a set day | Customer page → Tasks → add a task due that day |
| Read a customer's history before a call | Customer page → Customer journey |
| Add a school, club or business | Customers → Organisations → New organisation |
| Let an organisation buy on account | Organisations → the organisation → Account |
| Set up a team store | Customers → Team stores |
| Stocktake a held-stock row | Organisation → Inventory → the row → Adjust |
| Take a held-stock order by phone | Sidebar → New order |
| Publish new supplier styles | Read the nightly sync report, then Product data |
| Find products missing from the shop menu | Product data → Taxonomy audit |
| Find products with dead photos | Product data → Browse & manage → Broken image |
| Write a product description | Product page → AI description |
| Add a lookbook photo | Storefront → Lookbook |
| Change the home page product rows | Storefront → Home sections |
| Stop marketing emails to an address | Customers → Email suppressions |
| Share our ABN or insurance certificate | Setup → Supplier documents |
| Tax invoice | Customer side: Account → Orders → the order → Tax invoice |
| Anonymise a customer (right to be forgotten) | Ask engineering. There's no button in the admin on purpose |

---

## When something looks wrong

### Where everything runs

Day to day none of this matters. It's here for when something is down and you need to know which provider to check.

| Piece | What it does | Provider |
| --- | --- | --- |
| Customer site | scprints.com.au | Vercel |
| Backend and this admin | api.scprints.com.au: the server, scheduled jobs, the admin | Fly.io (Sydney) |
| Database | Orders, customers, products: the source of truth | DigitalOcean Managed Postgres (Sydney) |
| File storage | Artwork, mockups, lookbook photos, mood boards | Cloudflare R2 |
| Search | The site's search bar and listings | Meilisearch on Fly.io (Sydney) |
| Background work | Events, scheduled jobs, locking (private, not on the internet) | Redis on Fly.io (Sydney) |
| Email | Sends from `orders@scprints.com.au`; customer replies to job addresses come back through it too | Resend |
| Payments | Card payments and payment links | Stripe, **live mode** |
| Analytics and SEO | Site visits, search figures | PostHog, GA4, Google Search Console |

**Stripe is in live mode. Every checkout is a real payment: there is no test shop.**

### What to check

- **Customer site won't load**: [vercel-status.com](https://www.vercel-status.com/), then check whether the admin loads. If the admin is down too, it's the backend.
- **Admin down or erroring**: [status.flyio.net](https://status.flyio.net/). Engineering gets an email when the backend restarts unexpectedly or runs short of memory.
- **Images or uploads broken**: [cloudflarestatus.com](https://www.cloudflarestatus.com/).
- **Emails not arriving**: the Resend dashboard. If it's one address, check Email suppressions first.
- **A product is missing from search**: saving it in the admin sends it to search again. If lots are missing, tell engineering: the search index is rebuilt from the database.
- **"Database connection refused"**: [status.digitalocean.com](https://status.digitalocean.com/).
- **An automatic job seems not to have run**: the Scheduled jobs card on Reports shows when each last ran. Most customer emails have an on/off setting; engineering can check whether it's on.
- **One order looks wrong**: open the job and read its diary. Every email, stage change and note is there, newest first.

Deploys: the site updates when engineering pushes to GitHub. The backend is deployed by hand and switches over only once the new version is healthy, so a deploy doesn't take the admin down. The full hosting playbook is [`HOSTING.md`](./HOSTING.md).

---

## Glossary

- **Job**: an enquiry, a quote and/or the order it became, worked from one screen.
- **Next action**: the one button the job wants pressed next, and who it's waiting on (us, the customer or a supplier).
- **Needed by**: the customer's own date. Jobs that will miss it show as late or at risk.
- **Production stage**: where the order is on the floor (Received → In production → Quality check → Shipped → Delivered).
- **Artwork stage**: the parallel track for the customer's proof (Not started → In review → Awaiting approval → Approved).
- **Blanks stage**: the parallel track for the supplier garment order (Not ordered → Ordered → Received).
- **Stale**: a stage that has sat past its limit in business days. Each stage has its own limit.
- **Owner**: the staff member responsible for a customer or job. It passes from customer to order, and the rotation fills gaps. Different from a quote's assignee, who is answering that one quote.
- **Watcher**: an extra email address CC'd on an order's stage emails.
- **Task**: a staff to-do tied to a customer, order, quote or organisation, with one assignee.
- **Audit log**: the record of staff actions (tags, notes, owner changes, watchers, automation rules), shown as the purple "Activity" track on the Customer journey.
- **LTV**: lifetime value, the total of a customer's orders that weren't cancelled.
- **NPS**: the 1–5 score customers leave after delivery.
- **Pricing tier**: a flat price for a known customer, which hides the public quantity ladder from them.
- **Recipe**: saved production settings (mesh count, ink and so on).
- **Suppression**: a marketing-email opt-out by email address (works for guests too), for every stream or just one.
- **Organisation**: a school, club or business whose members buy together.
- **Our range**: an organisation's own designs that members can re-order from the site.
- **On account**: an organisation that pays by invoice on terms instead of by card at checkout.
- **Order link**: a no-login link for one person to choose their garments; the organisation pays.
- **Team store**: a private pre-order store. Each buyer pays, and the orders print as one run when it closes.
- **Held stock**: printed garments we keep on the racks for an organisation.
- **Print on demand**: we print only when ordered; nothing is held.
- **Fulfilment order**: an order placed against an organisation's held-stock or print-on-demand designs, through the portal or New order.
- **Destination**: a ship-to address in an organisation's network. One organisation usually has several.
- **Primary contact**: the customer an organisation's fulfilment orders are placed under. The member who actually ordered is kept on the order too.
- **Draft (product)**: a product that isn't on the site yet. New supplier styles arrive as drafts.
- **Dropship**: ordering the blanks from AS Colour or Aussie Pacific straight from the job, instead of on the supplier's own website.

---

## If something doesn't match this guide

The admin changes often. If a page doesn't behave the way this guide says:

1. Check the **Help & guide** page in the admin. It's changed in the same commit as the admin page it describes.
2. The feature may be switched off on the server (most automatic emails have an on/off setting).
3. Tell engineering, and say which section of this guide is wrong so it can be fixed.

Engineering rules and detail are in [`/CLAUDE.md`](../CLAUDE.md) and [`Docs/reference/`](./reference/).
