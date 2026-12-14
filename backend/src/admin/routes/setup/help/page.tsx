import {
  Badge,
  Container,
  Heading,
  Tabs,
  Text,
} from "@medusajs/ui"
import { useEffect, useState } from "react"
import SystemMapPage from "../../system-map/page"
import { HelpTooltip } from "../../../components/reports/help-tooltip"
import { AppLink } from "../../../lib/nav"

/**
 * In-admin staff guide (`/app/setup/help`; `/app/help` redirects here).
 * Written for staff who can't browse the repo: where things are and what to
 * press. `Docs/STAFF_GUIDE.md` covers the same ground at more length, and
 * `Docs/reference/` holds the engineering detail. Rewritten against the
 * admin's code on 6 Dec 2026: when a page or the job window changes, change
 * the matching section here in the same commit.
 */

type Section = {
  id: string
  title: string
  body: React.ReactNode
}

const SECTIONS: Section[] = [
  {
    id: "start-here",
    title: "Start here: Jobs",
    body: (
      <>
        <Text>
          Open <AppLink href="/app/jobs" className="underline">Jobs</AppLink> first thing. A <strong>job</strong> is an enquiry, a quote and/or the order it became. The admin lands you here when you log in. The line under the heading shows what&apos;s owed, and how many jobs are late or at risk against the customer&apos;s needed-by date.
        </Text>

        <Text className="mt-3 font-semibold">The board (the default view)</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Your day</strong>: the strip at the top says how many of your jobs are waiting on you, with a button for the first one. A red line under it lists customer emails nobody has answered yet.</li>
          <li><strong>Columns</strong>: New, Quote, Payment, Artwork, Blanks, Production, and Sent · awaiting payment (shipped but still owing). Every open job is one card.</li>
          <li><strong>The dot</strong> on a card says whose move it is: red is us, blue the customer, orange a supplier. The day count turns orange, then red, the longer it waits. A small blue dot by the name means the customer has written since you last opened the job.</li>
          <li><strong>The card&apos;s button</strong> is the next step. One-click steps run straight from the card; the ones that email the customer ask once first. <strong>Chase</strong> drafts a reminder to a customer who hasn&apos;t answered (you see it before it sends). <strong>Take it</strong> makes an unowned job yours; click the owner&apos;s avatar to hand it to someone else.</li>
          <li><strong>Filters</strong>: Everyone or Mine + unowned, Our move, Due this week, and one chip per decoration method. Done and Lost (last 90 days) sit at the right end.</li>
        </ul>

        <Text className="mt-3 font-semibold">The list view</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>List view</strong> (top right) shows folders instead: Mine, Needs us, New, Quoting, Quote sent, Payment, Artwork, Blanks, Production, Done and Lost. Longest wait first, with the next step on each row.</li>
          <li>Website enquiries (contact form, BYO, Studio price request, &quot;email me a quote&quot; from the cart) arrive in <strong>New</strong> on their own. A possible bot has a <strong>Spam</strong> button that moves it to Lost.</li>
          <li><strong>+ New job</strong> is for a phone call or walk-in. The search box looks through every folder.</li>
        </ul>

        <Text size="xsmall" className="text-ui-fg-muted mt-2">
          Click a job and it opens <strong>beside the board or list</strong> (on a narrower screen the list steps aside; <strong>← Board</strong> or <strong>← Jobs</strong> brings it back). <strong>Price it</strong> opens the Job pricer over the job and closes back to it. Each weekday morning, everyone who owns open jobs gets a &quot;Your jobs today&quot; email.
        </Text>
      </>
    ),
  },
  {
    id: "sidebar",
    title: "Finding your way: the sidebar",
    body: (
      <>
        <Text>Jobs and POS sit at the top. Click a group to see what&apos;s inside.</Text>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>Jobs</strong>: your daily home (above). Replaced Today, Quotes and Enquiries; their old links still land here.</li>
          <li><strong>POS</strong>: walk-in sales.</li>
          <li><strong>Orders</strong> ▸ Production (print queue, recipes, calendar, rejects), My tasks, and Medusa&apos;s Draft orders. Medusa&apos;s own order list is where refunds, order edits and cancelling live.</li>
          <li><strong>Products</strong> ▸ Product data, Brands, Shop categories, Print profiles, 3D measurements, Bundles, Bottle shops, plus Medusa&apos;s Collections, Categories and Options.</li>
          <li><strong>Inventory</strong>: Medusa&apos;s stock pages.</li>
          <li><strong>Customers</strong> ▸ Organisations, Owner rotation, Email suppressions, Open carts, Team stores, plus Medusa&apos;s Customer groups.</li>
          <li><strong>Promotions</strong> and <strong>Price lists</strong>: Medusa standard.</li>
          <li><strong>Reports</strong>: sales, traffic and SEO, production, customers, catalogue.</li>
          <li><strong>Storefront</strong>: a page linking Lookbook and Home sections.</li>
          <li><strong>Dropship</strong>: AS Colour, Aussie Pacific and Bottle shop tabs.</li>
          <li><strong>Setup</strong>: a page linking Automation rules, Help &amp; guide (this page) and Supplier documents.</li>
          <li><strong>New order</strong>: a held-stock order for an organisation, taken by phone or email (see <em>Held stock and fulfilment orders</em>).</li>
          <li><strong>Settings</strong> (at the bottom): Medusa&apos;s regions, shipping, users and store details.</li>
        </ul>
        <Text size="xsmall" className="text-ui-fg-muted mt-2">
          Pages with no sidebar entry: the Job pricer (it opens over a job), the fulfilment order list (<AppLink href="/app/fulfillment" className="underline">/app/fulfillment</AppLink>) and the System map (a tab on this page). Old links still work: pages that moved redirect to their new home. Press <code>Cmd-K</code> to jump to any order, quote, customer, cart or product, and <code>?</code> for the keyboard shortcuts.
        </Text>
      </>
    ),
  },
  {
    id: "job-window",
    title: "The job window",
    body: (
      <>
        <Text>
          Open a job from the board or list, from <strong>Open job</strong> at the top of Medusa&apos;s order page, from <strong>Open order</strong> on a POS receipt, or at <code>/app/jobs/&lt;order id, quote id, Q-number or order number&gt;</code>. The whole job is on one screen.
        </Text>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>Header</strong>: the customer (click for their customer page), email and phone, owner (<strong>Take it</strong> if there isn&apos;t one), who else has the job open right now, the Q-number and order number, PO number and PO document, rush request, on-account due date, cost centre, and the customer&apos;s <strong>needed by</strong> date (click to set or change it). Quoted, or total and owing, on the right.</li>
          <li><strong>Phase strip</strong>: Enquiry → Quoted → Accepted → Paid → Artwork → Blanks → Production → Shipped → Delivered, with the date each was reached.</li>
          <li><strong>Action bar</strong>: who the job is waiting on and for how many business days, the one button to press, then only the tools that apply. On an order: <strong>Proof</strong>, <strong>Invoice &amp; pay</strong> (invoice, deposit, payment links, record a payment), <strong>Blanks</strong> (send to AS Colour or Aussie Pacific) and <strong>Change stage</strong>. On a quote: <strong>Edit quote</strong> or <strong>Edit in pricer</strong>. <strong>More</strong> holds Send to DSP, Drive folder, the Medusa order page (refund, edit, cancel), Add a task, Copy job link and <strong>Close: handled on another job</strong> for a customer who enquired twice. <strong>Close job</strong>, next to Change stage, is for an order the customer has collected (a gang sheet handed over at the counter) or one with nothing to print, buy or post (an artwork fix, a setup charge): Artwork through Delivered are ticked off in one go, with no email to the customer. Money still owing keeps the job on Chase balance.</li>
          <li><strong>Not ready</strong>: Start production asks for a reason if approved artwork, arrived blanks or a paid deposit is missing; the line under the bar says what&apos;s missing.</li>
        </ul>

        <Text className="mt-3 font-semibold">The sections (click a heading to open it)</Text>
        <div className="mt-2 overflow-hidden rounded-md border border-ui-border-base">
          <table className="w-full text-sm">
            <thead className="bg-ui-bg-subtle text-ui-fg-subtle">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium">Section</th>
                <th className="px-3 py-1.5 text-left font-medium">What&apos;s in it</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border-base">
              <tr><td className="px-3 py-1">Lines</td><td className="px-3 py-1">One row per garment and colour with the sizes, margin when the Job pricer priced it, then total / paid / owing, the deposit and any open pay link. A line quoted without sizes shows <strong>Sizes to confirm</strong> and, once it&apos;s an order, an <strong>Enter sizes</strong> form. Always open.</td></tr>
              <tr><td className="px-3 py-1">Artwork</td><td className="px-3 py-1">What the customer marked on the proof when they asked for changes (numbered pins) and who signed it off, the brand kit, print files and mockups, revised proofs, print sizes and positions in mm, DTF gang sheet, screen colour check, DPI and vectorising flags.</td></tr>
              <tr><td className="px-3 py-1">Quote</td><td className="px-3 py-1">On jobs that started as a quote: Email customer…, status, assignee, the lines, the Studio popup and the mood board. Once it&apos;s an order, new lines go on with <strong>Add to order</strong>.</td></tr>
              <tr><td className="px-3 py-1">Production</td><td className="px-3 py-1">Stage tracks (artwork / blanks / production), print recipes, production photos, rejects, packing check, and the customer&apos;s problem reports and size-swap requests (deciding one doesn&apos;t email them: use Reply).</td></tr>
              <tr><td className="px-3 py-1">Delivery</td><td className="px-3 py-1">Delivery address (or pick-up), team order details (packing, roster, names and numbers), split deliveries, shipping decision, fulfilment context, AS Colour / Aussie Pacific / bottle-shop dropship, AusPost parcels, Drive folder.</td></tr>
              <tr><td className="px-3 py-1">Owner &amp; CC</td><td className="px-3 py-1">Order owner, watchers (up to 5 extra emails CC&apos;d on stage emails), NPS score.</td></tr>
              <tr><td className="px-3 py-1">Organisation range</td><td className="px-3 py-1">Under the sections, on jobs with Studio designs: put the designs into the customer&apos;s organisation range so their colleagues can re-order them, and file the order under that organisation.</td></tr>
              <tr><td className="px-3 py-1">The diary</td><td className="px-3 py-1">Right column: every email in and out (with their attachments), call, note, stage change and task, newest first. Unanswered customer emails are highlighted; runs of routine updates fold into &quot;N updates&quot;. Open tasks are pinned on top with a Done button.</td></tr>
            </tbody>
          </table>
        </div>

        <ul className="mt-3 list-disc pl-5 text-sm space-y-1">
          <li><strong>Send email</strong> goes from <code>orders@scprints.com.au</code>. Every email about a job carries a reply-to address that belongs to the job, so the customer&apos;s answer lands back in the diary and the job jumps to &quot;waiting on us&quot;. <strong>Log call / note</strong> records anything off-system and counts as answering.</li>
          <li><strong>Follow up on &lt;date&gt;</strong> parks a job that&apos;s waiting on the customer until that day; then it comes back as &quot;Follow up&quot;.</li>
          <li>
            <strong>Stale badge (red)</strong>
            <HelpTooltip text={{
              title: "Stale order",
              body: "Each track has its own limit in business days (artwork in review 2, awaiting approval 4, blanks ordered 5, in production 3, QC 2). Flagged by the daily 08:00 UTC scan; clears when the stage moves. The owner gets a task once per stuck stay.",
            }} />
            {" shows at the very top when a stage has sat past its limit and clears when the stage moves. The owner gets a task in "}
            <AppLink href="/app/tasks" className="underline">My tasks</AppLink>.
          </li>
          <li><strong>Production photos</strong>: the latest photo appears in the customer&apos;s next stage email.</li>
          <li><strong>Medusa&apos;s order page</strong> (<code>/app/orders/&lt;id&gt;</code>) keeps refunds, order edits, returns and cancelling, with a one-line <strong>Open job</strong> bar at the top.</li>
        </ul>
      </>
    ),
  },
  {
    id: "quotes",
    title: "Quotes and the Job pricer",
    body: (
      <>
        <Text>
          Every enquiry is a job from the moment it lands: contact form, BYO form, Studio price request, &quot;email me a quote&quot; from the cart, or a job staff start with <strong>+ New job</strong>. It shows in <AppLink href="/app/jobs?folder=new" className="underline">Jobs → New</AppLink> until someone answers it. The staff email for a contact-form enquiry has an <strong>Open the job</strong> button, and replying to it from Gmail puts your answer on the job too.
        </Text>
        <Text className="mt-2">
          Move through: <strong>new → quoted → accepted → order</strong> (unpaid, invoice and card link emailed). Lost and expired close the loop.
        </Text>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>Build it in the job&apos;s Quote section</strong>: lines from the catalogue (live prices) or designed in the Studio popup, status, assignee, and the mood board (up to 5 reference images from the BYO form).</li>
          <li><strong>The Job pricer</strong> is the quoting calculator for bigger jobs: garment groups with a colour × size grid, decoration positions and setups, recalculated as you type, with cost and margin. <strong>Price it</strong> or <strong>Edit in pricer</strong> opens it over the job; saving puts its lines on the quote and leaves hand-made lines alone.</li>
          <li><strong>Email customer…</strong> is the one way to send it. If every line has a price it sends the quote with the accept-and-pay link; if not, the design-approval link (they approve the mockup or ask for changes, you price it, send again). <strong>Copy link</strong> gives you the same link for pasting into an Outlook reply.</li>
          <li><strong>Accepting is ordering.</strong> The customer gives a delivery address (or picks pick-up) on the accept page; the order is created at the quoted prices, the tax invoice is emailed and a card payment link is offered.</li>
          <li><strong>Accepted but no order?</strong> The job is flagged within a business day and the owner gets a task. Convert by hand from the job (&quot;Convert to order&quot; asks for the address).</li>
          <li><strong>Quote expiry</strong>: daily 23:00 UTC, <em>quoted</em> quotes past their expiry flip to <em>expired</em> (switched on with <code>QUOTE_EXPIRY_CRON_ENABLED</code>).</li>
          <li><strong>Cancelled orders don&apos;t un-accept the quote.</strong> The quote stays <em>accepted</em> with a note; the customer needs a fresh quote to re-order.</li>
          <li><strong>Open carts</strong>: Studio carts never checked out are under Customers → <AppLink href="/app/open-carts" className="underline">Open carts</AppLink> (and on the customer&apos;s page). Search by email, name, <code>cart_…</code> or <code>cali_…</code>; <strong>Convert to quote</strong> turns one into a job with the designs intact.</li>
        </ul>
      </>
    ),
  },
  {
    id: "customer-detail",
    title: "The customer page",
    body: (
      <ul className="list-disc pl-5 text-sm space-y-1">
        <li><strong>Lifetime value</strong> (top): LTV / orders / AOV / last-order tiles. &quot;Suggest VIP tag&quot; appears once they cross the threshold.</li>
        <li><strong>Account owner</strong>: the staff member responsible for this customer. New orders take the same owner (see <em>Account &amp; order ownership</em>).</li>
        <li><strong>Tags + notes</strong>: coloured labels (VIP, Wholesale, Tricky) and pinnable internal notes. For a follow-up reminder, add a task due that day. Every change writes an audit row on the Customer journey.</li>
        <li><strong>Tax status</strong>: mark tax-exempt (council, NFP, school) so invoices render without GST. Snapshots onto orders at placement.</li>
        <li><strong>Payment terms</strong>: days until payment is due (or prepaid). A quote converted to an order prints &quot;Due by …&quot; on the tax invoice.</li>
        <li><strong>Customer pricing tier</strong>: put a known or repeat customer on a tier (see <em>Pricing tiers</em>).</li>
        <li><strong>Tasks</strong>: open tasks tied to this customer, with a quick-add form.</li>
        <li><strong>Open carts</strong>: anything they built and never checked out, with their designs.</li>
        <li><strong>Customer journey</strong>: one timeline of site visits, orders, NPS, saved designs, tag changes and every audit row (purple &quot;Activity&quot; badge: owner changes, notes, organisation joins, unsubscribes, automation rules). Read it before a sales call.</li>
        <li><strong>Order list</strong>: Medusa standard.</li>
      </ul>
    ),
  },
  {
    id: "owner-rotation",
    title: "Account & order ownership",
    body: (
      <>
        <Text>
          Every customer and every order can have an &quot;owner&quot;: the staff member responsible for them. Stale jobs, customer replies, quote follow-ups and re-order chases land with a known person instead of falling through the cracks.
        </Text>

        <Text className="mt-3 font-semibold">How it works</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Manual assignment always wins.</strong> Pick an owner in the <em>Account owner</em> widget on the customer page, under Owner &amp; CC on the job, with <strong>Take it</strong>, or from the avatar on a board card.</li>
          <li><strong>The order inherits the customer&apos;s owner.</strong> Someone else handling one job? Change it on that job.</li>
          <li><strong>Rotation fills the gaps.</strong> When a customer with no owner orders, the next teammate in the rotation (longest since their last pick) is stamped on both the customer and the order. This runs while <code>OWNER_AUTOSTAMP_ENABLED</code> is on.</li>
        </ul>

        <Text className="mt-3 font-semibold">Setting up rotation</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li>Customers → <AppLink href="/app/rotation" className="underline">Owner rotation</AppLink>: switch who&apos;s in the rotation.</li>
          <li><strong>On leave?</strong> Switch their <em>Enabled</em> off. They stay in the history but are skipped. Switch back on when they return.</li>
          <li><strong>Position</strong> only breaks ties. Most setups leave it at 100.</li>
        </ul>

        <Text className="mt-3 font-semibold">What owners are used for</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Job flags</strong>: customer replies, accepted quotes with no order, proof change requests and stuck stages create a task for the owner. A stale order still stuck after <code>STALE_ORDER_ESCALATION_DAYS</code> (default 3) emails the manager once.</li>
          <li><strong>Automation rules</strong>: the <em>Create task</em> action can assign to &quot;owner&quot;, which means whoever owns that customer or order when the rule fires.</li>
          <li><strong>The board</strong>: Mine + unowned, and each card&apos;s avatar.</li>
        </ul>
      </>
    ),
  },
  {
    id: "pricing-tiers",
    title: "Pricing tiers: discounted pricing for known customers",
    body: (
      <>
        <Text>
          Nine customer tiers give known customers a flat below-retail price without showing the rate on the public site. A tiered customer who logs in sees <strong>one flat price per variant</strong> on the product page and in the Studio; the public quantity ladder is hidden for them.
        </Text>

        <Text className="mt-3 font-semibold">
          The tiers
          <HelpTooltip text={{
            title: "Tier maths",
            body: "Each tier multiplier is applied to the variant's ex-GST cost and gives the GST-inclusive selling price. Costs come from variant.metadata.cost_price_ex_gst_minor, written by every supplier importer. A nightly job at 06:00 UTC rebuilds every tier price list from current cost, so supplier price rises follow within about a day.",
          }} />
        </Text>
        <Text size="xsmall" className="text-ui-fg-muted">
          The multiplier is applied to ex-GST cost and gives the GST-inclusive selling price.
        </Text>
        <div className="mt-2 overflow-hidden rounded-md border border-ui-border-base">
          <table className="w-full text-sm">
            <thead className="bg-ui-bg-subtle text-ui-fg-subtle">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium">Tier</th>
                <th className="px-3 py-1.5 text-left font-medium">Multiplier</th>
                <th className="px-3 py-1.5 text-left font-medium">Example: cost $5.40 →</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border-base">
              <tr><td className="px-3 py-1">Wholesale (resellers)</td><td className="px-3 py-1 tabular-nums">1.20×</td><td className="px-3 py-1 tabular-nums">$6.48</td></tr>
              <tr><td className="px-3 py-1">Platinum</td><td className="px-3 py-1 tabular-nums">1.30×</td><td className="px-3 py-1 tabular-nums">$7.02</td></tr>
              <tr><td className="px-3 py-1">Gold Plus</td><td className="px-3 py-1 tabular-nums">1.35×</td><td className="px-3 py-1 tabular-nums">$7.29</td></tr>
              <tr><td className="px-3 py-1">Gold</td><td className="px-3 py-1 tabular-nums">1.40×</td><td className="px-3 py-1 tabular-nums">$7.56</td></tr>
              <tr><td className="px-3 py-1">Silver Plus</td><td className="px-3 py-1 tabular-nums">1.45×</td><td className="px-3 py-1 tabular-nums">$7.83</td></tr>
              <tr><td className="px-3 py-1">Silver</td><td className="px-3 py-1 tabular-nums">1.50×</td><td className="px-3 py-1 tabular-nums">$8.10</td></tr>
              <tr><td className="px-3 py-1">Bronze Plus</td><td className="px-3 py-1 tabular-nums">1.55×</td><td className="px-3 py-1 tabular-nums">$8.37</td></tr>
              <tr><td className="px-3 py-1">Bronze</td><td className="px-3 py-1 tabular-nums">1.60×</td><td className="px-3 py-1 tabular-nums">$8.64</td></tr>
              <tr><td className="px-3 py-1">Member</td><td className="px-3 py-1 tabular-nums">1.65×</td><td className="px-3 py-1 tabular-nums">$8.91</td></tr>
              <tr className="bg-ui-bg-subtle/40 text-ui-fg-subtle">
                <td className="px-3 py-1">Public retail (no tier)</td>
                <td className="px-3 py-1 tabular-nums">quantity ladder</td>
                <td className="px-3 py-1 tabular-nums">varies by qty</td>
              </tr>
            </tbody>
          </table>
        </div>

        <Text className="mt-4 font-semibold">Who sees what</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Visitors and signed-in customers with no tier</strong>: the public quantity ladder.</li>
          <li><strong>Signed-in customers with a tier</strong>: one flat price (<em>cost × tier multiplier</em>) on the product page, in the Studio, cart and checkout, with a &quot;Your &lt;Tier&gt; pricing&quot; tag. The ladder is hidden so they don&apos;t see retail rates they aren&apos;t paying.</li>
        </ul>

        <Text className="mt-4 font-semibold">Assigning a tier</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li>Customer page → <strong>Customer pricing tier</strong> → pick the tier → <em>Save</em>. It applies on their next page load (an open cart may need a refresh). &quot;No tier&quot; puts them back on the public ladder.</li>
          <li>An organisation&apos;s <strong>Default pricing tier</strong> puts its members on that tier when they join (and when it&apos;s set).</li>
          <li>If a customer ever lands in <em>two</em> tiers, the widget warns and offers &quot;Clear all tier memberships&quot;. The highest-margin tier wins until you fix it.</li>
        </ul>

        <Text size="xsmall" className="text-ui-fg-muted mt-3">
          Under the hood: nine customer groups (&quot;Tier: Wholesale&quot; … &quot;Tier: Member&quot;), each with its own override price list. Wholesale (1.20×) is the thinnest margin, for resellers only. Platinum (1.30×) is for top retail accounts. Member (1.65×) is the entry tier.
        </Text>
      </>
    ),
  },
  {
    id: "tasks",
    title: "My tasks (staff to-do)",
    body: (
      <>
        <Text>
          Orders → <AppLink href="/app/tasks" className="underline">My tasks</AppLink>: your own queue. Tabs: <strong>Today</strong> (due today), <strong>Overdue</strong> (past due, still open), <strong>All active</strong> (everything open that&apos;s yours) and <strong>Everyone</strong> (every open task, whoever has it).
        </Text>

        <Text className="mt-3 font-semibold">Where tasks come from</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>You</strong>: the quick-add form on My tasks, the Tasks widget on a customer page, or More → Add a task on a job. Pick assignee, title, due date, priority and notes.</li>
          <li><strong>Job flags</strong>: a customer reply, an accepted quote with no order, a proof change request, a problem report or size swap from the portal, a names-and-numbers request, or a team store under its minimum. Each makes one task for the job&apos;s owner (a second signal of the same kind doesn&apos;t make another).</li>
          <li><strong>Stuck stages</strong>: the daily stale scan makes a task for the order&apos;s owner, priority high (urgent after 7 days).</li>
          <li><strong>Automation rules</strong> with the Create task action.</li>
        </ul>

        <Text className="mt-3 font-semibold">Each row</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Anchor pill</strong>: the customer, order, quote or organisation it&apos;s tied to. Click to jump.</li>
          <li><strong>Priority colour</strong>: grey (low), blue (normal), orange (high), red (urgent). Due date turns red when past.</li>
          <li><strong>Start</strong> marks it in progress; <strong>Done</strong> closes it. Tasks on a job are pinned at the top of its diary with the same Done button.</li>
        </ul>
      </>
    ),
  },
  {
    id: "pos",
    title: "Point of sale: walk-in sales",
    body: (
      <>
        <Text>
          <AppLink href="/app/pos" className="underline">POS</AppLink> is the till, for a customer who walks into the studio and wants to buy on the spot. Three panels: products on the left, cart in the middle, checkout (customer + payment) on the right.
        </Text>

        <Text className="mt-3 font-semibold">Adding items</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Standard products</strong>: search by name, SKU or handle. Single-variant products add straight away; multi-variant products expand so you can pick size and colour.</li>
          <li><strong>Custom designs</strong>: <strong>+ Add custom design</strong> opens the Studio in a popup tied to this sale. Design it, click <strong>Add to cart</strong>, and the line appears in the till within about 2 seconds tagged <strong>Custom</strong>. If the popup is blocked, allow popups for the admin.</li>
          <li><strong>Override a price</strong>: click the price on any cart line.</li>
          <li>The same standard variant added twice merges; custom lines stay separate.</li>
        </ul>

        <Text className="mt-3 font-semibold">Discounts and promo codes</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Promo codes</strong>: type any saved Medusa promotion code and click Add. Codes can stack.</li>
          <li><strong>Manual discount</strong>: a dollar amount off the whole sale, shown as a &quot;Walk-in discount&quot; line so the books stay clean.</li>
        </ul>

        <Text className="mt-3 font-semibold">Customer (or walk-in)</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>With a customer</strong>: search by email or name, or <strong>+ New customer</strong>. Pick an existing customer and <strong>Repeat last order</strong> copies their last order into the cart (custom designs skipped).</li>
          <li><strong>+ Walk-in (no email)</strong>: for a true scan-and-go sale. The order goes against the walk-in inbox (<code>walkin@scprints.com.au</code>); you can still email a receipt afterwards.</li>
        </ul>

        <Text className="mt-3 font-semibold">Payment</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Pay cash</strong>: creates the order and marks it paid. The receipt shows the order number.</li>
          <li><strong>Card (QR link)</strong>: creates the order and a Stripe payment link shown as a QR code. The customer scans and pays on their phone; the receipt flips to &quot;Payment received&quot; when Stripe confirms. <strong>Copy link</strong> if a QR code is awkward.</li>
        </ul>

        <Text className="mt-3 font-semibold">After payment</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Email receipt</strong>: type an address and Send.</li>
          <li><strong>Customer walked out with goods → mark delivered</strong>: moves the order through every stage in one click. Only for stock pickups; custom jobs should go through the stages so the customer gets the proof email.</li>
          <li><strong>Open order</strong>: opens the job in a new tab.</li>
          <li><strong>New transaction</strong>: clears the till for the next customer.</li>
        </ul>

        <Text className="mt-3 font-semibold">Parking a sale</Text>
        <Text size="small">
          <strong>Park sale</strong> saves the cart and opens a fresh one for the next customer. <strong>Parked (N)</strong> at the top lists your parked sales; click one to resume. You only see your own.
        </Text>

        <Text size="xsmall" className="text-ui-fg-muted mt-3">
          A till session lasts 4 hours and unfinished ones are tidied hourly. POS orders are real orders: they count towards LTV and move through the stages like any other. Cash is reported as &quot;Cash&quot; in the payment-mix report. The studio&apos;s address is stamped on every POS order so GST works out correctly (the customer never sees it).
        </Text>
      </>
    ),
  },
  {
    id: "production",
    title: "Production tooling",
    body: (
      <>
        <Text size="small" className="text-ui-fg-subtle mb-2">
          Shop-floor tools are tabs on Orders → <AppLink href="/app/production" className="underline">Production</AppLink>. Per-order tools (stages, recipes, photos, rejects, packing) are in the job&apos;s Production section. Which jobs are at which stage is the Artwork, Blanks and Production columns of <AppLink href="/app/jobs" className="underline">Jobs</AppLink>.
        </Text>
        <ul className="list-disc pl-5 text-sm space-y-1">
          <li><strong>Print queue</strong>: today&apos;s in-production orders grouped by decoration and ink so similar setups run back-to-back (below).</li>
          <li><strong>Print recipes</strong>: a library of settings that worked (mesh count, flash temp, ink, embroidery file). Link a recipe to an order so the operator has the right setup.</li>
          <li><strong>Production calendar</strong>: every order in progress against its deadline, coloured by stage. Red = stale. Click a bar to open it.</li>
          <li><strong>Rejects</strong>: waste by reason and by supplier brand over any date range. Evidence when chasing supplier credits.</li>
        </ul>
      </>
    ),
  },
  {
    id: "print-queue",
    title: "Print queue optimiser",
    body: (
      <>
        <Text>
          <AppLink href="/app/production?tab=print-queue" className="underline">Production → Print queue</AppLink> buckets every <strong>in-production</strong> order by decoration method and ink colours, so the press is set up once per bucket instead of once per order.
        </Text>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>Buckets</strong>: orders with the same method and colours group together, e.g. <code>screen_print · black,white</code> is one bucket, <code>screen_print · black,red</code> another.</li>
          <li><strong>Bucket order</strong>: buckets with stale orders first, then most units, then alphabetical.</li>
          <li><strong>Within a bucket</strong>: stale, then earliest deadline, then oldest. Click a row to open the job.</li>
          <li><strong>Mixed orders</strong>: an order that&apos;s printed and embroidered shows in both buckets. That&apos;s deliberate.</li>
          <li><strong>Unknown bucket</strong>: orders without Studio decoration details. Check those before running.</li>
        </ul>
        <Text size="xsmall" className="text-ui-fg-muted mt-2">
          A suggestion, not a lock: work from what the press is already set up for. It&apos;s worked out live; refresh to pick up new orders.
        </Text>
      </>
    ),
  },
  {
    id: "catalogue",
    title: "Products and the catalogue",
    body: (
      <>
        <Text className="font-semibold">Products ▸ the pages</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><AppLink href="/app/product-data" className="underline">Product data</AppLink>: tabs for <strong>Browse &amp; manage</strong> (search, filters, bulk actions, data-quality flags such as Missing image and Broken image, and <strong>Scan images</strong>), <strong>Import new products</strong> and <strong>Update existing</strong> (spreadsheets), <strong>Types &amp; tags</strong>, <strong>Taxonomy audit</strong> (products missing a type, audience tag or shop category), and the AS Colour, FashionBiz, Aussie Pacific and Gildan importers.</li>
          <li><AppLink href="/app/brands" className="underline">Brands</AppLink>: every supplier brand, one level of parent → child (FashionBiz → Biz Collection). The site&apos;s /brands pages read this list. Don&apos;t change a handle after launch: it&apos;s in the URL.</li>
          <li><AppLink href="/app/shop-categories" className="underline">Shop categories</AppLink>: the shop menu&apos;s audience × garment tree with a product count per category, so empty menu links stand out. Click a row to rename, hide from the menu, remove a misfiled product or pin one.</li>
          <li><AppLink href="/app/print-profiles" className="underline">Print profiles</AppLink>: what can be printed where, with which technique, at what size. Assign on the product page or in bulk; the Studio enforces it.</li>
          <li><AppLink href="/app/garment-measurements" className="underline">3D measurements</AppLink>: per-size garment measurements for the 3D views. Internal only.</li>
          <li><AppLink href="/app/bundles" className="underline">Bundles</AppLink>: ready-made uniform packs on the site&apos;s /bundles page. Each item has its decoration positions; decoration is priced at checkout from the same rate card as the Studio. Optional pack discount (up to 30%).</li>
          <li><AppLink href="/app/bottle-shops" className="underline">Bottle shops</AppLink>: partners who supply branded spirit bottles. A shop needs an email for the job&apos;s &quot;Send to bottle shop&quot; button to work.</li>
        </ul>

        <Text className="mt-3 font-semibold">On a product page</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li>Right column: <strong>Brand</strong>, <strong>Print profile</strong> (or full-custom locations for this product), <strong>Compliance</strong>, <strong>3D measurements</strong> and <strong>AI description</strong>.</li>
          <li>Main column: <strong>Variant weights</strong> (feed the shipping price) and <strong>Bottle setup</strong> (marks a product as a bottle and picks its bottle shop).</li>
          <li>On a variant: <strong>Bulk pricing</strong> (its quantity ladder) and <strong>Cross-cart bulk aggregation</strong>.</li>
        </ul>

        <Text size="xsmall" className="text-ui-fg-muted mt-2">
          New supplier styles come in as <strong>drafts</strong> (see <a href="#supplier-integrations" className="underline">Suppliers</a>): check the nightly report, then publish. Product images are never replaced wholesale: the weekly image check flags dead photos (the Broken image filter) and the repair job fixes AS Colour ones on its own.
        </Text>
      </>
    ),
  },
  {
    id: "ai-description",
    title: "AI product descriptions",
    body: (
      <>
        <Text>
          Product page → <strong>AI description</strong>. Click <em>Generate drafts</em> and you get 3 drafts (short → standard → detailed) in the SC Prints voice. Pick one, edit it if needed, and click <em>Apply</em> to write it onto the product.
        </Text>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>Optional hint</strong>: &quot;lean into the heavyweight cotton&quot; or &quot;team kit&quot; steers the drafts.</li>
          <li><strong>What it sees</strong>: title, brand, type, weight, tags, sizes and colours, and safe metadata. Never SKUs, cost, stock or supplier codes.</li>
          <li><strong>Not configured?</strong> The widget says so instead of failing quietly (engineering sets <code>AI_PROVIDER</code> and its key).</li>
        </ul>
      </>
    ),
  },
  {
    id: "storefront",
    title: "Storefront: lookbook and home page",
    body: (
      <ul className="list-disc pl-5 text-sm space-y-1">
        <li>
          <AppLink href="/app/storefront/lookbook" className="underline">Lookbook</AppLink>: photos of real jobs, shown at /lookbook. Tag tiles by theme (sports, corporate, school, embroidery) for the filter chips, and link a tile to its garments so &quot;Start a job like this&quot; goes to the right product. Photos with the same job make one page at /lookbook/&lt;job&gt; and show on those garments&apos; product pages. Switch <em>Published</em> off to hide a tile without deleting it; lower weight shows earlier.
        </li>
        <li>
          <AppLink href="/app/storefront/home-sections" className="underline">Home sections</AppLink>: the product rows on the home page, top to bottom by weight. Each has a title, optional subtitle and a hand-picked list of products and bundles. A product marked &quot;Unresolved&quot; no longer exists: remove or replace it.
        </li>
      </ul>
    ),
  },
  {
    id: "organisations",
    title: "Organisations (schools, clubs, businesses)",
    body: (
      <>
        <Text>
          Customers → <AppLink href="/app/organisations" className="underline">Organisations</AppLink>: schools, clubs and businesses as accounts. Customers join as members with a role. Members use the organisation&apos;s page in their account on the site (the &quot;portal&quot;).
        </Text>

        <Text className="mt-3 font-semibold">The tabs</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Overview</strong>: name, contact, <strong>Default pricing tier</strong> (members go on that tier), <strong>Tax-exempt</strong> (snapshots onto every member order), notes, the primary contact, and switches for the optional portal tabs (<em>Order links</em> and <em>Brand kit</em>).</li>
          <li>
            <strong>Members</strong>
            <HelpTooltip text={{
              title: "Member roles",
              bullets: [
                "owner — full control: invite and remove members, change roles, place and cancel orders",
                "purchaser — can place orders and cancel them within 24 hours; can't manage members",
                "viewer — read-only",
              ],
            }} />
            {": owner / purchaser / viewer. Owners can also manage members themselves on the site."}
          </li>
          <li><strong>Account</strong>: buying on account. <em>Can pay on account</em> (no card at checkout), payment terms, credit limit, the accounts-payable email (gets every tax invoice), blanket purchase orders and cost centres. Amounts are inc GST.</li>
          <li><strong>Brand kit</strong>: read-only here; the organisation&apos;s owner edits it on the site. The job window links to it.</li>
          <li><strong>Designs</strong>, <strong>Destinations</strong>, <strong>Inventory</strong>: held stock and restocks (see <em>Held stock and fulfilment orders</em>).</li>
        </ul>

        <Text className="mt-3 font-semibold">What members see on the site</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Our range</strong>: the organisation&apos;s own designs, each with its price per garment, to order again without the Studio. Add a job&apos;s designs from the job&apos;s <em>Organisation range</em> panel.</li>
          <li><strong>Orders</strong>, <strong>Invoices</strong>, <strong>Destinations</strong>, <strong>People</strong> and <strong>Members</strong> (owner only).</li>
          <li><strong>Drafts &amp; approvals</strong>: carts saved as drafts or sent for approval (a member over their spend limit lands here).</li>
          <li><strong>Order links</strong> (when switched on): the organisation pays, and each person gets their own no-login link to pick their garments. &quot;Add everything to cart&quot; makes one order on the account.</li>
          <li>Approved artwork and Inventory only show when the organisation has some.</li>
        </ul>

        <Text size="xsmall" className="text-ui-fg-muted mt-2">
          Members added before they have a login are guest records; when they sign up and confirm their email, their memberships move onto the new account. Members paying for their own garments is a <a href="#team-stores" className="underline">team store</a>, not an order link.
        </Text>
      </>
    ),
  },
  {
    id: "team-stores",
    title: "Team stores",
    body: (
      <>
        <Text>
          Customers → <AppLink href="/app/team-stores" className="underline">Team stores</AppLink>: a private pre-order store for a club, school or company at <code>/team-store/&lt;handle&gt;</code> (optional password), with the organisation&apos;s own garments at fixed prices. Each buyer pays for their own order; when the store closes, all its orders print as one run.
        </Text>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>Set it up</strong>: details and dates, then <strong>Add an item</strong> (one garment in one colour), design it in the Studio and set the price inc GST (and a cost estimate if you like). Items with the same name show as one card where the buyer picks the colour.</li>
          <li><strong>Approval</strong>: send the organiser the approval link (or copy it). The store opens on its own at the opening date once approved, and closes on its own at the closing date. <strong>Back to draft</strong> reopens it for changes.</li>
          <li><strong>The run</strong>: at close the store becomes one job on the Jobs board (&quot;Run production on the team store&quot;). <strong>Run job →</strong> opens it. The buyers&apos; own orders are kept off the board. <strong>Move all orders</strong> moves every order in the run to a stage together; <strong>Mark completed</strong> when it&apos;s done.</li>
          <li><strong>Under the minimum?</strong> The owner gets a task to print anyway or refund.</li>
          <li>Everything ships together to the organisation&apos;s destination, so buyers don&apos;t pick a shipping option.</li>
        </ul>
      </>
    ),
  },
  {
    id: "fulfillment-service",
    title: "Held stock and fulfilment orders",
    body: (
      <>
        <Text>
          For organisations that restock the same printed garments again and again (Lifegrain is the first). Set up on the organisation&apos;s <strong>Designs</strong>, <strong>Destinations</strong> and <strong>Inventory</strong> tabs; members see live stock on the site and order without the Studio. A one-off custom job is a normal order instead.
        </Text>

        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li>
            <strong>Designs</strong>
            <HelpTooltip text={{
              title: "Organisation designs",
              body: "Pre-approved artwork for this organisation. The thumbnail is shown to the customer; the print file is staff-only and never sent to the site. Attached to every fulfilment order line so production sees the right file without a new proof.",
            }} />
            {": a thumbnail (customers see it) and a print file (staff only)."}
          </li>
          <li><strong>Destinations</strong>: the ship-to addresses (one per shop or site) with delivery notes. Customers see them read-only and email us to change them.</li>
          <li><strong>Inventory</strong>: one row per design × garment variant, with unit price and cost, fulfilment mode, on hand, reserved, reorder point and lead time. <strong>Adjust</strong> sets on hand to a stocktake count; <strong>Receive</strong> adds a finished print run.</li>
        </ul>

        <Text className="mt-3 font-semibold">Fulfilment modes</Text>
        <div className="mt-2 overflow-hidden rounded-md border border-ui-border-base">
          <table className="w-full text-sm">
            <thead className="bg-ui-bg-subtle text-ui-fg-subtle">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium">Mode</th>
                <th className="px-3 py-1.5 text-left font-medium">Means</th>
                <th className="px-3 py-1.5 text-left font-medium">When ordered</th>
                <th className="px-3 py-1.5 text-left font-medium">When shipped</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border-base">
              <tr>
                <td className="px-3 py-1"><strong>Held stock</strong></td>
                <td className="px-3 py-1">Printed garments on our racks. The customer sees the live count.</td>
                <td className="px-3 py-1">Reserved</td>
                <td className="px-3 py-1">Taken off on hand and reserved</td>
              </tr>
              <tr>
                <td className="px-3 py-1"><strong>Print on demand</strong></td>
                <td className="px-3 py-1">We print only when ordered. No stock held.</td>
                <td className="px-3 py-1">A print task is created (unassigned)</td>
                <td className="px-3 py-1">No stock change</td>
              </tr>
            </tbody>
          </table>
        </div>

        <ul className="mt-3 list-disc pl-5 text-sm space-y-1">
          <li><strong>Ordering more than we hold</strong> is allowed: the site warns the customer it adds lead time, and a high-priority print task is made for the shortfall.</li>
          <li><strong>Taking an order by phone or email</strong>: <AppLink href="/app/fulfillment/new" className="underline">New order</AppLink> in the sidebar (pick design, then sizes, then destination). The list is at <AppLink href="/app/fulfillment" className="underline">/app/fulfillment</AppLink> (no sidebar entry). It won&apos;t submit until the organisation has a primary contact.</li>
          <li><strong>Cancelling</strong>: owners and purchasers can cancel on the site within 24 hours; that releases held stock. Print-on-demand tasks aren&apos;t cancelled for you.</li>
          <li>Changes you make here show on the customer&apos;s pages at their next load.</li>
        </ul>
      </>
    ),
  },
  {
    id: "group-orders",
    title: "Group orders (customer-driven)",
    body: (
      <>
        <Text>
          A customer can turn any saved design into a group order without contacting us.
        </Text>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>How</strong>: on the site, Account → Designs → &quot;Use for a group order&quot; → title and deadline → share the link. Teammates add their name and size. The organiser converts it to one cart and checks out as normal.</li>
          <li><strong>Sizes</strong> are matched to the real garment sizes; any that don&apos;t match are listed as <em>skipped</em> for the organiser to fix. Converting twice gives the same cart.</li>
          <li><strong>Privacy</strong>: only the signed-in organiser sees names and sizes; everyone else with the link sees a count.</li>
        </ul>
        <Text size="xsmall" className="text-ui-fg-muted mt-2">
          Nothing changes for staff: the result is an ordinary order, stamped with its group order id.
        </Text>
      </>
    ),
  },
  {
    id: "automation-rules",
    title: "Automation rules (no-code)",
    body: (
      <>
        <Text>
          Setup → <AppLink href="/app/setup/automation-rules" className="underline">Automation rules</AppLink>: &quot;when X happens, do Y&quot; rules, run the moment the event happens.
        </Text>

        <Text className="mt-3 font-semibold">Triggers</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><code>order.placed</code>: every new order.</li>
          <li><code>order.production_stage_changed</code>: every stage move.</li>
          <li><code>customer.created</code>: a new sign-up or staff-created customer.<em> Needs <code>AUTOMATION_EXPANDED_TRIGGERS_ENABLED</code>.</em></li>
          <li><code>order.delivered</code>: once, when an order reaches delivered.<em> Needs the same setting.</em></li>
        </ul>

        <Text className="mt-3 font-semibold">Actions</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Tag customer</strong>: adds a coloured label.</li>
          <li><strong>Post order comment</strong>: an internal note on the order.</li>
          <li><strong>Send alert email</strong>: to a staff inbox (not for customer emails).</li>
          <li><strong>Set production stage</strong>: moves the stage on.</li>
          <li><strong>Create task</strong>: a row in <AppLink href="/app/tasks" className="underline">My tasks</AppLink>. Assign it to &quot;owner&quot; to reach whoever owns the customer or order.<em> Needs the setting above.</em></li>
          <li><strong>Assign owner</strong>: sets the customer&apos;s or order&apos;s owner.<em> Needs the setting above.</em></li>
        </ul>

        <Text className="mt-3 font-semibold">Ideas</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li>Order placed and lifetime value ≥ 1500 → tag &quot;VIP&quot; and create a task for the owner (&quot;VIP order: call to thank&quot;, due in 1 day).</li>
          <li>Customer created with a company email domain → assign your B2B lead as owner.</li>
          <li>Order delivered → task to chase a review.</li>
        </ul>
      </>
    ),
  },
  {
    id: "marketing-compliance",
    title: "Marketing email opt-out & suppression",
    body: (
      <>
        <Text>
          Every marketing email (cart reminder, re-order reminder, win-back, NPS) checks the customer&apos;s consent <strong>and</strong> the suppression list before it sends.
        </Text>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>Customers opt out</strong> with the one-click unsubscribe link in the email footer, or on the site&apos;s <code>/email-preferences</code> page. They can leave one stream (say win-back) and keep the others.</li>
          <li><strong>Staff</strong>: Customers → <AppLink href="/app/email-suppressions" className="underline">Email suppressions</AppLink> to list, add or remove. Pick <em>manual_admin</em> when a customer asks by phone. Only remove one with the customer&apos;s say-so: re-subscribing someone who opted out breaks the Spam Act.</li>
          <li><strong>One address not getting emails at all?</strong> Check this list first.</li>
        </ul>
      </>
    ),
  },
  {
    id: "supplier-integrations",
    title: "Suppliers and dropship",
    body: (
      <>
        <Text>
          Seven suppliers feed the catalogue. Every one records the ex-GST cost on each variant, which drives the public price ladder and the tier prices.
        </Text>
        <div className="mt-2 overflow-hidden rounded-md border border-ui-border-base">
          <table className="w-full text-sm">
            <thead className="bg-ui-bg-subtle text-ui-fg-subtle">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium">Supplier</th>
                <th className="px-3 py-1.5 text-left font-medium">New styles</th>
                <th className="px-3 py-1.5 text-left font-medium">Stock</th>
                <th className="px-3 py-1.5 text-left font-medium">Dropship</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border-base">
              <tr><td className="px-3 py-1">AS Colour</td><td className="px-3 py-1">Nightly sync (API)</td><td className="px-3 py-1">Daily 03:00 UTC; new colours and sizes 06:30</td><td className="px-3 py-1">Yes, status checked every 15 min</td></tr>
              <tr><td className="px-3 py-1">FashionBiz (Biz Collection, Biz Care, Biz Corporates, Syzmik)</td><td className="px-3 py-1">Nightly sync (API)</td><td className="px-3 py-1">Daily 04:00 UTC</td><td className="px-3 py-1">No: order on their portal</td></tr>
              <tr><td className="px-3 py-1">Aussie Pacific</td><td className="px-3 py-1">Nightly sync (API)</td><td className="px-3 py-1">Daily 05:00 UTC</td><td className="px-3 py-1">Yes</td></tr>
              <tr><td className="px-3 py-1">Legend Life (Stormtech, Legend, Stedman and 12 more)</td><td className="px-3 py-1">Nightly sync (API)</td><td className="px-3 py-1">Daily 05:30 UTC</td><td className="px-3 py-1">No</td></tr>
              <tr><td className="px-3 py-1">Gildan (Gildan, American Apparel, Comfort Colors)</td><td className="px-3 py-1">Spreadsheet: Product data → Gildan Import</td><td className="px-3 py-1">None: always available</td><td className="px-3 py-1">No</td></tr>
              <tr><td className="px-3 py-1">JB&apos;s Wear (JB&apos;s, Podium, Colours of Cotton, Johnny Bobbin)</td><td className="px-3 py-1">Spreadsheet, run by engineering</td><td className="px-3 py-1">None: always available</td><td className="px-3 py-1">No</td></tr>
              <tr><td className="px-3 py-1">Shaka Wear (via Prime Example)</td><td className="px-3 py-1">A fixed list of 6 styles</td><td className="px-3 py-1">None: always available</td><td className="px-3 py-1">No</td></tr>
            </tbody>
          </table>
        </div>

        <Text className="mt-4 font-semibold">The nightly catalogue sync</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li>At 07:00 UTC it adds new AS Colour, FashionBiz, Aussie Pacific and Legend Life styles as <strong>drafts</strong>, and hides (never deletes) styles the supplier has discontinued. Nothing new goes live until it&apos;s reviewed and published.</li>
          <li>It emails a report of what was added, hidden, held back and anything that went wrong. If the sync seems to add nothing, read that email first.</li>
          <li>If a feed suddenly drops lots of styles, the sync holds them back instead of hiding them, and lists them in the report.</li>
        </ul>

        <Text className="mt-4 font-semibold">Dropship</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>From a job</strong>: <strong>Blanks</strong> in the action bar (or the Delivery section) sends the order to AS Colour or Aussie Pacific and marks the blanks as ordered. Ordering from anyone else? Log the supplier and reference in the diary, then set Blanks to Ordered in Change stage.</li>
          <li><strong>The queues</strong>: <AppLink href="/app/dropship" className="underline">Dropship</AppLink> has a tab each for AS Colour, Aussie Pacific and bottle shops. Jobs still waiting on sizes stay in view so they aren&apos;t forgotten.</li>
          <li><strong>Bottle shops</strong>: the job&apos;s &quot;Send to bottle shop&quot; emails the shop the lines and ship-to address.</li>
        </ul>

        <Text size="xsmall" className="text-ui-fg-muted mt-3">
          Products imported but missing from the shop menu or filters? <AppLink href="/app/product-data?tab=taxonomy-audit" className="underline">Product data → Taxonomy audit</AppLink> shows what each one is missing. Engineering detail (API shapes, scripts, settings) is in <code>Docs/reference/catalog-importers.md</code>.
        </Text>
      </>
    ),
  },
  {
    id: "reports",
    title: "Reports",
    body: (
      <>
        <Text>
          <AppLink href="/app/reports" className="underline">Reports</AppLink>: pick a date range at the top (7 days, 30 days, this or last month, last quarter). Five tabs:
        </Text>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>Sales overview</strong>: revenue, orders, conversion, refunds, payment mix, where and when orders come from.</li>
          <li><strong>Traffic &amp; SEO</strong>: Google Search Console and GA4 figures, refreshed daily. This was the old SEO analytics page.</li>
          <li><strong>Production</strong>: capacity, on-time delivery, SLA breaches, proof turnaround, reprints, blanks forecast, time in each stage, staff throughput, supplier lead times.</li>
          <li><strong>Customers</strong>: RFM, cohorts and lifetime value, churn queue, new vs returning, Studio use, re-order rate, top customers.</li>
          <li><strong>Catalog &amp; supply</strong>: top products, decoration mix, supplier mix, site search, stock and variant velocity.</li>
        </ul>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>Above the tabs</strong>: the system health pill, today&apos;s operational tiles, the scheduled jobs card (when each last ran), <strong>annotations</strong> (date-stamped notes drawn over the charts, e.g. &quot;price rise&quot;) and <strong>alerts</strong>.</li>
          <li><strong>Alerts</strong> are checked nightly (23:45 UTC) and email staff when a figure crosses its line: SLA breach %, orders breaching now, reprint rate, capacity, or how much revenue the top 10 customers make up. Each has a cooldown so it doesn&apos;t repeat daily.</li>
          <li>Each chart has a <code>?</code> that says what it measures. A monthly digest goes to staff on the 2nd.</li>
        </ul>
      </>
    ),
  },
  {
    id: "setup-and-tools",
    title: "Setup and handy tools",
    body: (
      <ul className="list-disc pl-5 text-sm space-y-1">
        <li><AppLink href="/app/setup/supplier-documents" className="underline">Supplier documents</AppLink> (Setup): our own paperwork (ABN certificate, insurance, modern slavery statement). Upload once; every signed-in customer can download it from Account → Documents.</li>
        <li><strong>Cmd-K</strong> (Ctrl-K on Windows): find an order, quote, customer, cart or product from anywhere, by number, name or email. <strong>?</strong> shows every keyboard shortcut.</li>
        <li><strong>Suggestion</strong> (the pill at the top of every page): takes a picture of the page you&apos;re on and emails your idea or problem with it.</li>
        <li><strong>New-order alerts</strong>: while the Orders list is open, a new order pops a toast and puts a count in the browser tab.</li>
        <li><strong>Recently viewed</strong>: the last few orders, customers and products you opened, on the Orders list.</li>
        <li><strong>Status banner</strong>: a notice across the top of the admin (info, warning or critical); dismiss it once per browser.</li>
        <li>Logging in to the admin marks your browser as staff, so your own visits to the site don&apos;t count in the analytics.</li>
      </ul>
    ),
  },
  {
    id: "hosting",
    title: "Where everything runs (hosting)",
    body: (
      <>
        <Text>
          Day to day none of this matters. It&apos;s here for when something is down and you need to know which provider to check.
        </Text>

        <div className="mt-2 overflow-hidden rounded-md border border-ui-border-base">
          <table className="w-full text-sm">
            <thead className="bg-ui-bg-subtle text-ui-fg-subtle">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium">Piece</th>
                <th className="px-3 py-1.5 text-left font-medium">What it does</th>
                <th className="px-3 py-1.5 text-left font-medium">Provider</th>
                <th className="px-3 py-1.5 text-left font-medium">Region</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border-base">
              <tr><td className="px-3 py-1">Customer site</td><td className="px-3 py-1">scprints.com.au</td><td className="px-3 py-1">Vercel</td><td className="px-3 py-1">Global (Sydney edge)</td></tr>
              <tr><td className="px-3 py-1">Backend + this admin</td><td className="px-3 py-1">api.scprints.com.au: Medusa server, scheduled jobs, the admin</td><td className="px-3 py-1">Fly.io</td><td className="px-3 py-1">Sydney</td></tr>
              <tr><td className="px-3 py-1">Database</td><td className="px-3 py-1">Orders, customers, products: the source of truth</td><td className="px-3 py-1">DigitalOcean Managed Postgres</td><td className="px-3 py-1">Sydney</td></tr>
              <tr><td className="px-3 py-1">File storage</td><td className="px-3 py-1">Artwork, mockups, lookbook photos, mood boards</td><td className="px-3 py-1">Cloudflare R2</td><td className="px-3 py-1">Oceania</td></tr>
              <tr><td className="px-3 py-1">Search</td><td className="px-3 py-1">The site&apos;s search bar and listings</td><td className="px-3 py-1">Meilisearch on Fly.io</td><td className="px-3 py-1">Sydney</td></tr>
              <tr><td className="px-3 py-1">Background work</td><td className="px-3 py-1">Events, scheduled jobs, locking (private, not on the internet)</td><td className="px-3 py-1">Redis on Fly.io</td><td className="px-3 py-1">Sydney</td></tr>
            </tbody>
          </table>
        </div>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>Emails</strong>: Resend, from <code>orders@scprints.com.au</code>. Customer replies to job addresses come back through Resend too.</li>
          <li><strong>Payments</strong>: Stripe in <strong>live mode</strong>. Every checkout is a real payment: there is no test shop.</li>
          <li><strong>Analytics &amp; SEO</strong>: PostHog, GA4 and Google Search Console.</li>
        </ul>

        <Text className="mt-3 font-semibold">When something looks wrong</Text>
        <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
          <li><strong>Customer site won&apos;t load</strong>: <a href="https://www.vercel-status.com/" className="underline" target="_blank" rel="noreferrer">vercel-status.com</a>, then check the admin loads (if it doesn&apos;t, it&apos;s the backend).</li>
          <li><strong>Admin down or erroring</strong>: <a href="https://status.flyio.net/" className="underline" target="_blank" rel="noreferrer">status.flyio.net</a>. Engineering gets an email when the backend restarts unexpectedly or runs short of memory.</li>
          <li><strong>Images or uploads broken</strong>: <a href="https://www.cloudflarestatus.com/" className="underline" target="_blank" rel="noreferrer">cloudflarestatus.com</a>.</li>
          <li><strong>Emails not arriving</strong>: the Resend dashboard. If it&apos;s one address, check <a href="#marketing-compliance" className="underline">Email suppressions</a> first.</li>
          <li><strong>A product is missing from search</strong>: saving it in the admin sends it to search again. If lots are missing, tell engineering: the search index is rebuilt from the database.</li>
          <li><strong>&quot;Database connection refused&quot;</strong>: <a href="https://status.digitalocean.com/" className="underline" target="_blank" rel="noreferrer">status.digitalocean.com</a>.</li>
        </ul>

        <Text size="xsmall" className="text-ui-fg-muted mt-3">
          Deploys: the site updates when engineering pushes to GitHub; the backend is deployed by hand and switches over only once the new version is healthy, so a deploy doesn&apos;t take the admin down. The full playbook is <code>Docs/HOSTING.md</code>.
        </Text>
      </>
    ),
  },
  {
    id: "automatic",
    title: "What runs automatically",
    body: (
      <>
        <Text>
          Times are UTC (Sydney is UTC+10, +11 in daylight saving). Most jobs that email customers have an on/off setting on the server; <strong>re-order reminders are on</strong>, so a change to them reaches customers the next night.
        </Text>
        <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
          <li><strong>All day</strong>: backend health check (every minute), dropship order status (every 15 min), team stores opening and closing (hourly), AusPost tracking (every 4 hours; the first scan marks the order shipped), unfinished POS sales tidied (hourly).</li>
          <li><strong>01:30–02:00</strong>: search popularity; &quot;frequently bought together&quot;.</li>
          <li><strong>03:00–05:30</strong>: supplier stock (AS Colour, FashionBiz, Aussie Pacific, Legend Life); PostHog cohorts to customer tags; Traffic &amp; SEO figures.</li>
          <li><strong>06:00–07:00</strong>: tier price lists rebuilt; new AS Colour colours and sizes; the nightly catalogue sync and its report; a read-only check of recent order pricing.</li>
          <li><strong>08:00</strong>: stale-order scan (red badge, owner task, manager escalation) and the accepted-quote-with-no-order check.</li>
          <li><strong>09:00</strong>: overdue tasks (when switched on).</li>
          <li><strong>21:30 weekdays</strong>: &quot;Your jobs today&quot; email to each owner.</li>
          <li><strong>22:00–23:45</strong>: NPS requests (14 days after delivery); proof reminders (weekdays, when switched on); quote expiry (when switched on); abandoned-cart reminders; re-order reminders; report alerts. The monthly digest goes on the 2nd.</li>
          <li><strong>Weekly</strong>: win-back emails (Monday 00:00); product image check (Sunday 17:00) and the AS Colour image repair after it (Sunday 19:00).</li>
        </ul>
        <Text size="xsmall" className="text-ui-fg-muted mt-2">
          Every marketing email checks consent and the suppression list first. The scheduled jobs card on <AppLink href="/app/reports" className="underline">Reports</AppLink> shows when each last ran.
        </Text>
      </>
    ),
  },
  {
    id: "common-tasks",
    title: "Common tasks → where to go",
    body: (
      <div className="grid grid-cols-1 small:grid-cols-2 gap-2 text-sm">
        <div><strong>What needs me today?</strong> <AppLink href="/app/jobs" className="underline">Jobs</AppLink> → Your day</div>
        <div><strong>Where is a job up to?</strong> Its card on the Jobs board, or the job from any order or quote</div>
        <div><strong>Reply so the answer comes back to the job</strong> Job → the reply box at the top of the diary</div>
        <div><strong>Chase a customer who hasn&apos;t answered</strong> Their card on the board → Chase</div>
        <div><strong>Park a job until a date</strong> Job → diary → Follow up on</div>
        <div><strong>Price a bigger job</strong> Job → Price it / Edit in pricer</div>
        <div><strong>Send a quote or accept link</strong> Job → Quote → Email customer… (or Copy link)</div>
        <div><strong>Convert an accepted quote by hand</strong> Job → Convert to order</div>
        <div><strong>Close a duplicate enquiry</strong> Job → More → Close: handled on another job</div>
        <div><strong>Close a job the customer collected, or one with nothing to make</strong> Job → Close job</div>
        <div><strong>Invoice, deposit or payment link</strong> Job → Invoice &amp; pay</div>
        <div><strong>Order the blanks</strong> Job → Blanks</div>
        <div><strong>Move a stage by hand</strong> Job → Change stage</div>
        <div><strong>Send a screen job to DSP</strong> Job → More → Send to DSP</div>
        <div><strong>Refund, edit or cancel an order</strong> Job → More → Medusa order page</div>
        <div><strong>Enter sizes for a &quot;sizes to come&quot; line</strong> Job → Lines → Enter sizes</div>
        <div><strong>Log a reject</strong> Job → Production → Rejects</div>
        <div><strong>Photo of the press</strong> Job → Production → Production photos</div>
        <div><strong>Add someone to the stage emails</strong> Job → Owner &amp; CC → Watchers</div>
        <div><strong>Plan the week</strong> <AppLink href="/app/production?tab=calendar" className="underline">Production → Production calendar</AppLink></div>
        <div><strong>Group today&apos;s press setups</strong> <AppLink href="/app/production?tab=print-queue" className="underline">Production → Print queue</AppLink></div>
        <div><strong>Save settings that worked</strong> <AppLink href="/app/production?tab=print-recipes" className="underline">Production → Print recipes</AppLink></div>
        <div><strong>What&apos;s on my plate?</strong> <AppLink href="/app/tasks" className="underline">My tasks</AppLink></div>
        <div><strong>Ring up a walk-in</strong> <AppLink href="/app/pos" className="underline">POS</AppLink> (Card (QR link) for a card payment)</div>
        <div><strong>Find a customer&apos;s unfinished cart</strong> <AppLink href="/app/open-carts" className="underline">Open carts</AppLink> → Convert to quote</div>
        <div><strong>Mark a customer tax-exempt</strong> Customer page → Tax status</div>
        <div><strong>Give a customer tier pricing</strong> Customer page → Customer pricing tier</div>
        <div><strong>Set payment terms</strong> Customer page → Payment terms</div>
        <div><strong>Assign a customer to a teammate</strong> Customer page → Account owner</div>
        <div><strong>Follow up with a customer on Tuesday</strong> Customer page → Tasks → add a task due that day</div>
        <div><strong>Add a school, club or business</strong> <AppLink href="/app/organisations" className="underline">Organisations</AppLink></div>
        <div><strong>Let an organisation buy on account</strong> Organisations → the organisation → Account</div>
        <div><strong>Set up a team store</strong> <AppLink href="/app/team-stores" className="underline">Team stores</AppLink></div>
        <div><strong>Stocktake a held-stock row</strong> Organisation → Inventory → row → Adjust</div>
        <div><strong>Publish new supplier styles</strong> Read the nightly sync report, then <AppLink href="/app/product-data" className="underline">Product data</AppLink></div>
        <div><strong>Find products with dead photos</strong> Product data → Browse &amp; manage → Broken image</div>
        <div><strong>Write a product description</strong> Product page → AI description</div>
        <div><strong>Add a lookbook photo</strong> <AppLink href="/app/storefront/lookbook" className="underline">Storefront → Lookbook</AppLink></div>
        <div><strong>Stop marketing emails to an address</strong> <AppLink href="/app/email-suppressions" className="underline">Email suppressions</AppLink></div>
        <div><strong>Share our ABN or insurance certificate</strong> <AppLink href="/app/setup/supplier-documents" className="underline">Supplier documents</AppLink></div>
        <div><strong>Tax invoice</strong> Customer side: Account → Orders → the order → Tax invoice</div>
      </div>
    ),
  },
  {
    id: "glossary",
    title: "Glossary",
    body: (
      <dl className="text-sm space-y-1">
        <div><dt className="font-semibold inline">Job</dt> <dd className="inline">: an enquiry, a quote and/or the order it became, worked from one screen.</dd></div>
        <div><dt className="font-semibold inline">Next action</dt> <dd className="inline">: the one button the job wants pressed next, and who it&apos;s waiting on (us, the customer, a supplier).</dd></div>
        <div><dt className="font-semibold inline">Production stage</dt> <dd className="inline">: where the order is on the floor (received → in production → quality check → shipped → delivered).</dd></div>
        <div><dt className="font-semibold inline">Artwork stage</dt> <dd className="inline">: the parallel track for the customer&apos;s proof (pending → in review → awaiting approval → approved).</dd></div>
        <div><dt className="font-semibold inline">Blanks stage</dt> <dd className="inline">: the parallel track for the supplier garment order (not started → ordered → arrived).</dd></div>
        <div><dt className="font-semibold inline">Stale</dt> <dd className="inline">: a stage that has sat past its limit in business days (each stage has its own).</dd></div>
        <div><dt className="font-semibold inline">Needed by</dt> <dd className="inline">: the customer&apos;s own date. Jobs that will miss it show as late or at risk.</dd></div>
        <div><dt className="font-semibold inline">LTV</dt> <dd className="inline">: lifetime value, the total of a customer&apos;s orders that weren&apos;t cancelled.</dd></div>
        <div><dt className="font-semibold inline">NPS</dt> <dd className="inline">: the 1–5 score customers leave after delivery.</dd></div>
        <div><dt className="font-semibold inline">Watcher</dt> <dd className="inline">: an extra email CC&apos;d on an order&apos;s stage emails.</dd></div>
        <div><dt className="font-semibold inline">Owner</dt> <dd className="inline">: the staff member responsible for a customer or job. Passes from customer to order; the rotation fills gaps. Different from a quote&apos;s assignee, who is answering that one quote.</dd></div>
        <div><dt className="font-semibold inline">Task</dt> <dd className="inline">: a staff to-do tied to a customer, order, quote or organisation, with one assignee.</dd></div>
        <div><dt className="font-semibold inline">Audit log</dt> <dd className="inline">: the record of staff actions (tags, notes, owner changes, watchers, automation rules), shown as the purple &quot;Activity&quot; track on the Customer journey.</dd></div>
        <div><dt className="font-semibold inline">Pricing tier</dt> <dd className="inline">: a flat price for a known customer (cost × 1.20 to 1.65), hiding the public quantity ladder.</dd></div>
        <div><dt className="font-semibold inline">Recipe</dt> <dd className="inline">: saved production settings (mesh count, ink, etc.).</dd></div>
        <div><dt className="font-semibold inline">Suppression</dt> <dd className="inline">: a marketing-email opt-out, by email address (works for guests too), for every stream or one.</dd></div>
        <div><dt className="font-semibold inline">Organisation</dt> <dd className="inline">: a school, club or business whose members buy together.</dd></div>
        <div><dt className="font-semibold inline">Our range</dt> <dd className="inline">: an organisation&apos;s own designs that members can re-order from the site.</dd></div>
        <div><dt className="font-semibold inline">On account</dt> <dd className="inline">: an organisation that pays by invoice on terms instead of by card at checkout.</dd></div>
        <div><dt className="font-semibold inline">Order link</dt> <dd className="inline">: a no-login link for one person to choose their garments; the organisation pays.</dd></div>
        <div><dt className="font-semibold inline">Team store</dt> <dd className="inline">: a private pre-order store; each buyer pays, and the orders print as one run at close.</dd></div>
        <div><dt className="font-semibold inline">Held stock</dt> <dd className="inline">: printed garments we keep on the racks for an organisation.</dd></div>
        <div><dt className="font-semibold inline">Print on demand</dt> <dd className="inline">: we print only when ordered; nothing held.</dd></div>
        <div><dt className="font-semibold inline">Primary contact</dt> <dd className="inline">: the customer an organisation&apos;s fulfilment orders are placed under; the member who actually ordered is kept on the order too.</dd></div>
        <div><dt className="font-semibold inline">Draft (product)</dt> <dd className="inline">: a product that isn&apos;t on the site yet. New supplier styles arrive as drafts.</dd></div>
      </dl>
    ),
  },
]

const HelpPage = () => {
  const [activeTab, setActiveTab] = useState<"guide" | "system-map">("guide")
  const [active, setActive] = useState<string>(SECTIONS[0].id)

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActive(entry.target.id)
          }
        }
      },
      { rootMargin: "-30% 0px -65% 0px" }
    )
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id)
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [])

  return (
    <Container className="p-0">
      <div className="flex items-center justify-between px-6 py-4 border-b border-ui-border-base">
        <div>
          <Heading level="h1">Help & guide</Heading>
          <Text size="xsmall" className="text-ui-fg-muted">
            Staff guide and system documentation
          </Text>
        </div>
        <Badge color="blue">Updated 6 Dec 2026</Badge>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "guide" | "system-map")}>
        <div className="px-6 pt-4 border-b border-ui-border-base">
          <Tabs.List>
            <Tabs.Trigger value="guide">Guide</Tabs.Trigger>
            <Tabs.Trigger value="system-map">System map</Tabs.Trigger>
          </Tabs.List>
        </div>

        <Tabs.Content value="guide">
          <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr] gap-0">
        <nav className="border-r border-ui-border-base p-4 lg:sticky lg:top-0 lg:self-start lg:max-h-[80vh] lg:overflow-y-auto">
          <ul className="flex flex-col gap-y-1 text-sm">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className={`block rounded-sm px-2 py-1 ${
                    active === s.id
                      ? "bg-ui-bg-subtle font-semibold text-[var(--brand-primary)]"
                      : "text-ui-fg-base hover:bg-ui-bg-subtle"
                  }`}
                >
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="p-6 flex flex-col gap-y-8">
          {SECTIONS.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-24">
              <Heading level="h2" className="mb-3">
                {s.title}
              </Heading>
              <div className="prose prose-sm max-w-none text-ui-fg-base">
                {s.body}
              </div>
            </section>
          ))}

          <div className="mt-8 rounded-md border border-ui-border-base bg-ui-bg-subtle p-4 text-sm">
            <Heading level="h3" className="text-base mb-2">
              The deeper docs
            </Heading>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <span className="font-medium">System map</span>: the <strong>System map tab</strong> above. Diagrams of the stage flow, who does what, and which system owns which data.
              </li>
              <li>
                <code>Docs/STAFF_GUIDE.md</code>: a longer version of this page.
              </li>
              <li>
                <code>CLAUDE.md</code> and <code>Docs/reference/</code>: the engineering rules and the detail per area.
              </li>
            </ul>
          </div>
        </div>
        </div>
        </Tabs.Content>

        <Tabs.Content value="system-map" className="p-0">
          <SystemMapPage />
        </Tabs.Content>
      </Tabs>
    </Container>
  )
}

export default HelpPage
