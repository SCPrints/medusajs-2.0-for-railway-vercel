# Stripe payment links

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## Stripe payment links — auto-link to orders

Staff create a Stripe-hosted Payment Link for an order (deposit / balance / full / one-off "manual") from the order-deposit widget. When the customer pays, a dedicated webhook receives `checkout.session.completed`, creates a fresh `payment_collection` against the order, runs `markPaymentCollectionAsPaidWorkflow`, and stamps a summary entry on `order.metadata.stripe_payment_links[]`. No manual reconciliation against the Stripe dashboard.

| Component | Path |
| --- | --- |
| Module + service + migration | [backend/src/modules/stripe-payment-link/](../../backend/src/modules/stripe-payment-link/) |
| Stripe SDK wrapper + create-link + webhook handler | [backend/src/services/stripe-payment-link/](../../backend/src/services/stripe-payment-link/) |
| Admin API — create / list links | [backend/src/api/admin/orders/\[id\]/payment-link/route.ts](../../backend/src/api/admin/orders/[id]/payment-link/route.ts) |
| Admin API — deactivate link | [backend/src/api/admin/orders/\[id\]/payment-link/\[link_id\]/route.ts](../../backend/src/api/admin/orders/[id]/payment-link/[link_id]/route.ts) |
| Switch off links once paid | [backend/src/subscribers/payment-captured-close-links.ts](../../backend/src/subscribers/payment-captured-close-links.ts) + [close-paid-links.ts](../../backend/src/services/stripe-payment-link/close-paid-links.ts): on `payment.captured`, when the order is fully paid (net of refunds) every other open link is deactivated in Stripe and marked `deactivated`. The link that made the payment is left to its webhook. Until 12 Dec 2026 nothing did this: 8 orders marked paid by hand kept live links, and the invoice email still showed their Pay by card button. |
| Switch off links on cancel | [payment-links-on-order-cancelled.ts](../../backend/src/subscribers/payment-links-on-order-cancelled.ts): on `order.canceled`, every open link on the order, and on the quote it came from, is deactivated. |
| Webhook endpoint | [backend/src/api/hooks/stripe-payment-link/route.ts](../../backend/src/api/hooks/stripe-payment-link/route.ts) |
| Raw-body middleware registration | [backend/src/api/middlewares.ts](../../backend/src/api/middlewares.ts) |
| Admin widget (extends deposit widget) | [backend/src/admin/components/job/widgets/order-deposit.tsx](../../backend/src/admin/components/job/widgets/order-deposit.tsx) |
| Payment-mix report tweak (attribute via metadata.real_gateway) | [backend/src/api/admin/reports/payment-mix/route.ts](../../backend/src/api/admin/reports/payment-mix/route.ts) |

**Why a second webhook endpoint?** Medusa's built-in Stripe provider owns `/hooks/payment/stripe_stripe` and tries to match every PaymentIntent against an existing cart-checkout payment_session. Payment Links don't have one, so we route them through a separate endpoint with its own signing secret. Configure two Stripe webhook endpoints in the dashboard:
- Existing: `{backend}/hooks/payment/stripe_stripe` (Medusa-owned, cart checkout)
- New: `{backend}/hooks/stripe-payment-link` subscribed to **only** `checkout.session.completed`

**Why a new `payment_collection` per link?** `markPaymentCollectionAsPaidWorkflow` requires `status === "not_paid"`, so we can't append to the cart's existing collection. Each link = one collection = one Payment row.

**Provider attribution caveat**: `markPaymentCollectionAsPaidWorkflow` hard-codes `provider_id = "pp_system_default"`. The handler stamps `payment.metadata.real_gateway = "stripe_payment_link"`; the payment-mix report reads that metadata so revenue is bucketed under Stripe.

**Idempotency**: two layers. (1) `stripe_payment_link_event` table — Stripe event ID as PK; unique-violation on insert returns 200 `{idempotent: true}`. (2) row.status === "paid" short-circuits inside the handler. Belt-and-braces: `restrictions.completed_sessions.limit = 1` on the Stripe Payment Link prevents a single link being paid twice.

**Local dev**: `stripe listen --forward-to localhost:9000/hooks/stripe-payment-link` (Stripe CLI) — the printed `whsec_...` is your `STRIPE_PAYMENT_LINK_WEBHOOK_SECRET`. Note this is a separate secret from `STRIPE_WEBHOOK_SECRET`.

**Quote-anchored links**: the data model + webhook already support `quote_id` (handler looks up `quote.metadata.cart_id → order` if the quote has converted). Admin UI on the quote detail page is deferred to v1.1.
