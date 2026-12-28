# Customer lifecycle and CRM: reminders, automation rules, ownership, tasks, marketing compliance, quote conversion

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## Customer lifecycle / CRM

Subscriber-driven and cron-driven nudges to keep customers engaged. **Every send-based cron is gated behind an `*_ENABLED=true` flag** so accidental boots don't spam customers.

### Abandoned cart reminders

**Status (5 Dec 2026): OFF and not working.** The storefront call that records abandoned carts (`fetch("/api/abandoned-cart")` in `cart-engagement`) was removed on 21 Apr 2026 (e62aab9b), so nothing fills `abandoned_cart_followups`; the table does not exist in the production database and no reminder has ever been sent from it. The flag was ON until 5 Dec, logging an error every morning; it is now `ABANDONED_CART_REMINDERS_ENABLED=false` (Fly v559). To bring the feature back, record carts again first (or build candidates from open carts, `findOpenCarts`), then turn the flag on. The unused public `/abandoned-cart` address (and the storefront relay to it) was removed 28 Dec 2026: it stored whatever anyone sent it.
Daily cron at `15 23 * * *` UTC scans carts in the 6-72h window and sends a single reminder if consent allows. Marks converted on order placement.

| Component | Path |
| --- | --- |
| Daily job (`15 23 * * *`) | [backend/src/jobs/send-abandoned-cart-reminders.ts](../../backend/src/jobs/send-abandoned-cart-reminders.ts) |
| Send + idempotency | [backend/src/services/abandoned-cart-reminders/](../../backend/src/services/abandoned-cart-reminders/) |
| Mark-converted subscriber | [backend/src/subscribers/abandoned-cart-mark-converted.ts](../../backend/src/subscribers/abandoned-cart-mark-converted.ts) |
| Email template | [backend/src/modules/email-notifications/templates/cart-reminder.tsx](../../backend/src/modules/email-notifications/templates/cart-reminder.tsx) |

**Env**: `ABANDONED_CART_REMINDERS_ENABLED=true` required. **Tuning**: `ABANDONED_CART_AGE_MIN_HOURS` (default 6), `ABANDONED_CART_AGE_MAX_HOURS` (default 72), `ABANDONED_CART_MAX_SENDS_PER_RUN` (default 50). **Storage**: `abandoned_cart_followups` table; stamped with `reminder_sent_at` and `converted_at`. **Consent**: skips customers with `marketing_consent_email = false`; guests still messaged.

### Reorder reminders, win-back, monthly digest
Email cadence keeping repeat / dormant customers warm and producing an internal monthly performance report.

| Feature | Job | Schedule | Email template | Env gate |
| --- | --- | --- | --- | --- |
| Reorder reminders | [send-reorder-reminders.ts](../../backend/src/jobs/send-reorder-reminders.ts) | `30 23 * * *` | [reorder-reminder.tsx](../../backend/src/modules/email-notifications/templates/reorder-reminder.tsx) | `REORDER_REMINDERS_ENABLED` |
| Win-back | [send-winback-emails.ts](../../backend/src/jobs/send-winback-emails.ts) | `0 0 * * 1` (weekly Monday) | [winback.tsx](../../backend/src/modules/email-notifications/templates/winback.tsx) | `WINBACK_EMAILS_ENABLED` |
| Monthly digest (internal) | [send-monthly-digest.ts](../../backend/src/jobs/send-monthly-digest.ts) | `0 22 * * *` daily, gated to the 2nd in-handler (a monthly `0 22 2 * *` cron overflows Node's setTimeout >24.85 days and loops) | [monthly-digest.tsx](../../backend/src/modules/email-notifications/templates/monthly-digest.tsx) | `MONTHLY_DIGEST_RECIPIENTS` (comma-separated emails) |

Services: [reorder-reminders/](../../backend/src/services/reorder-reminders/), [churn-queue/](../../backend/src/services/churn-queue/) (drives win-back; classifies dormancy as drifting / at_risk / lost based on median order gap), [monthly-digest/](../../backend/src/services/monthly-digest/).

**Idempotency**: `customer.metadata.last_reorder_reminder_sent_at` (reorder); win-back uses one per customer per 90 days. Monthly digest skips silently if `MONTHLY_DIGEST_RECIPIENTS` is unset.

### Automation rules engine
Fire-on-event rules: conditions on order/stage changes trigger actions (tag customer, post comment, send alert, advance stage).

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/automation-rule/](../../backend/src/modules/automation-rule/) |
| Migration | [backend/src/modules/automation-rule/migrations/Migration20260516200001.ts](../../backend/src/modules/automation-rule/migrations/Migration20260516200001.ts) |
| Evaluator + dispatcher | [backend/src/services/automation-rules/evaluate.ts](../../backend/src/services/automation-rules/evaluate.ts) |
| `order.placed` subscriber | [backend/src/subscribers/automation-on-order-placed.ts](../../backend/src/subscribers/automation-on-order-placed.ts) |
| `stage_changed` subscriber | [backend/src/subscribers/automation-on-stage-changed.ts](../../backend/src/subscribers/automation-on-stage-changed.ts) |
| Admin REST | [backend/src/api/admin/admin-workspace/automation-rules/](../../backend/src/api/admin/admin-workspace/automation-rules/) |
| Admin CRUD page | [backend/src/admin/routes/automation-rules/page.tsx](../../backend/src/admin/routes/automation-rules/page.tsx) |

**Triggers**: `order.placed`, `order.production_stage_changed`.
**Operators**: `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `contains`, `exists`.
**Fields**: `total`, `currency_code`, `line_count`, `quantity_total`, `lifetime_value`, `order_count`.
**Actions**: `tag_customer`, `post_order_comment`, `send_alert_email`, `set_production_stage`.

**Gotcha**: conditions + action payloads are stored as raw JSONB with loose validation. Action kinds are hard-coded in `evaluate.ts`; extending requires a code change. LTV is hydrated inline by `automation-on-order-placed.ts`.

### Customer analytics widgets (LTV, journey, anonymize)
Per-customer signals surfaced on the admin customer detail page.

| Component | Path |
| --- | --- |
| LTV compute | [backend/src/services/customer-ltv/](../../backend/src/services/customer-ltv/) |
| LTV widget | [backend/src/admin/widgets/customer-ltv.tsx](../../backend/src/admin/widgets/customer-ltv.tsx) |
| Journey aggregator | [backend/src/services/customer-journey/](../../backend/src/services/customer-journey/) |
| Journey widget | [backend/src/admin/widgets/customer-journey.tsx](../../backend/src/admin/widgets/customer-journey.tsx) |
| Anonymize (GDPR) | [backend/src/services/customer-anonymize/anonymize.ts](../../backend/src/services/customer-anonymize/anonymize.ts) |
| Recently viewed widget | [backend/src/admin/widgets/recently-viewed.tsx](../../backend/src/admin/widgets/recently-viewed.tsx) + trackers (`-customer`, `-order`, `-product`) |

**Env**: `LTV_VIP_THRESHOLD_AUD` (default 1500; triggers VIP-tag suggestion). **PostHog integration** (journey): needs `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`, `POSTHOG_HOST`. **Anonymize**: hashes email → `redacted-<sha256>@anon.invalid`, blanks PII, deletes newsletter + abandoned_cart rows. Deterministic so re-requests don't conflict.

### PostHog cohort sync (PostHog → Medusa tags)
Daily sync of PostHog cohort membership into Medusa customer tags so segments can drive automation rules.

| Component | Path |
| --- | --- |
| Daily job (`30 3 * * *`) | [backend/src/jobs/sync-posthog-cohorts.ts](../../backend/src/jobs/sync-posthog-cohorts.ts) |
| Sync logic | [backend/src/services/posthog-cohort-sync/](../../backend/src/services/posthog-cohort-sync/) |
| Stats helpers | [backend/src/services/posthog-stats/](../../backend/src/services/posthog-stats/) |

**Env**: `POSTHOG_COHORT_SYNC_ENABLED=true`, plus the PostHog auth trio. **Config format**: `POSTHOG_COHORT_SYNC_LIST="123:Engaged this week:teal,456:Cart but no checkout:amber"` (`cohort_id:tag_label:color`). **Safety**: hard cap of 5000 members per cohort; only deletes tags whose `created_by = "posthog-cohort-sync"` so admin-created tags are never auto-removed.

### Newsletter + consent
Subscriber syncs newsletter consent backwards when a previously-subscribed email registers as a customer.

| Component | Path |
| --- | --- |
| Subscriber | [backend/src/subscribers/newsletter-sync-on-customer-created.ts](../../backend/src/subscribers/newsletter-sync-on-customer-created.ts) |
| Signup route | [backend/src/api/newsletter/route.ts](../../backend/src/api/newsletter/route.ts) |
| Migration script | [backend/src/scripts/migrate-newsletter-to-consent.ts](../../backend/src/scripts/migrate-newsletter-to-consent.ts) |

**Env**: `NEWSLETTER_NOTIFICATION_EMAIL` (admin alerted on new subscribers). **Idempotency**: only sets `marketing_consent_email` if currently unset — never overwrites explicit `false`.

### AI copy (product description drafts)
Generates 3 draft descriptions for a product based on metadata + optional staff hint. OpenAI or Anthropic, configurable per env.

| Component | Path |
| --- | --- |
| Service | [backend/src/services/ai-copy/](../../backend/src/services/ai-copy/) |
| Admin route | [backend/src/api/admin/products/[id]/generate-description/route.ts](../../backend/src/api/admin/products/[id]/generate-description/route.ts) |
| Widget on product detail | [backend/src/admin/widgets/product-ai-description.tsx](../../backend/src/admin/widgets/product-ai-description.tsx) |

**Env**: `AI_PROVIDER` (`openai` | `anthropic`), `OPENAI_API_KEY` + `OPENAI_MODEL` (default `gpt-4o-mini`), `ANTHROPIC_API_KEY` + `ANTHROPIC_MODEL` (default `claude-haiku-4-5`), `AI_REQUEST_TIMEOUT_MS`. Returns 503 if provider unconfigured, 429 on rate limit.

### Cross-sell recommendations
Nightly job computes top-K co-purchased products per product; stored in product metadata for PDP rendering.

| Component | Path |
| --- | --- |
| Nightly job (`0 2 * * *`) | [backend/src/jobs/refresh-cross-sell-recommendations.ts](../../backend/src/jobs/refresh-cross-sell-recommendations.ts) |
| Compute + refresh logic | [backend/src/services/cross-sell-recommendations/](../../backend/src/services/cross-sell-recommendations/) |

**Env gate**: `CROSS_SELL_ENABLED=true` — the job no-ops (logs + returns) without it. **Tuning**: `CROSS_SELL_MAX_PER_PRODUCT`, `CROSS_SELL_MIN_CO_OCCURRENCE`. **Storage**: `product.metadata.cross_sell_product_ids`. **Scale ceiling**: pulls full order history each run — promote to a materialised view past ~10k orders.

### Search event logging
Storefront fire-and-forget POST captures search queries + result counts for trending / zero-result analysis.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/search-log/](../../backend/src/modules/search-log/) |
| Migration | [backend/src/modules/search-log/migrations/Migration20260509000000.ts](../../backend/src/modules/search-log/migrations/Migration20260509000000.ts) |
| Store route | [backend/src/api/store/search-events/route.ts](../../backend/src/api/store/search-events/route.ts) |

Always returns 204 so failures never break UX. Query length validated 1-500 chars; empty queries dropped.

## CRM conventions (Phases 5-11)

### CRM audit log (Phase 5+)
Polymorphic `audit_log` table in [backend/src/modules/admin-workspace/models/audit-log.ts](../../backend/src/modules/admin-workspace/models/audit-log.ts) is the per-entity activity trail behind the customer-journey widget, the order audit endpoint, and the future organisation activity tab. **Always call** `writeAudit({ container, entity, entity_id, action, actor_id?, actor_email?, details? })` from [backend/src/lib/audit-log.ts](../../backend/src/lib/audit-log.ts) — it standardises the vocabulary (`AUDIT_ENTITY` / `AUDIT_ACTION` constants in [backend/src/lib/audit-entities.ts](../../backend/src/lib/audit-entities.ts)), swallows + logs failures so a broken audit row never kills the caller, and mirrors to PostHog as `audit_log_written`. Subscribers that already use it: `order-stage-audit.ts`. Routes that already use it: customer tags/notes CRUD, organisation members add/remove, order watchers, automation rules evaluator.

### CRM marketing-email gate (Phase 5+)
Every marketing-email send path **must** call `shouldSendMarketingEmail({ container, email, customer_id?, template_kind })` from [backend/src/lib/marketing-email.ts](../../backend/src/lib/marketing-email.ts) before invoking the notification module. Returns `{ ok: false, reason: "consent_false" | "suppressed_global" | "suppressed_stream" | "no_email" }` to block, `{ ok: true }` to proceed. Composes a `customer.metadata.marketing_consent_email` check with the `email_suppression` table (unsubscribe links, bounces, complaints). The table check is always on since 13 Dec 2026; it used to sit behind `EMAIL_SUPPRESSION_TABLE_ENABLED`, and with that off an unsubscribe did nothing. Emits `marketing_email_skipped` PostHog event on block so the dashboard can surface "we skipped N emails today due to X". `template_kind` is one of `cart_reminder | reorder_reminder | winback | monthly_digest | nps_request`.

### Quote expiry cron (Phase 5)
[backend/src/jobs/expire-quotes.ts](../../backend/src/jobs/expire-quotes.ts) runs daily at 23:00 UTC (`0 23 * * *`). Walks `quote.status = "quoted"` rows whose `expires_at` is past and transitions them to `"expired"`, appending a `QuoteEvent` (`type: status_changed`) and an `audit_log` row. Opt-in via `QUOTE_EXPIRY_CRON_ENABLED=true`. Selection logic lives in [backend/src/services/quote/expire.ts](../../backend/src/services/quote/expire.ts) as a pure function so it can be unit-tested without the DB.

### Customer & order ownership (Phase 6)
Every customer and every order can have an "owner" (a Medusa admin User). Owner inheritance: when an order is placed, the `order-placed-stamp-owner` subscriber copies the customer's existing owner; if the customer has no owner, it falls back to `pickNextOwner()` (rotation-based) and stamps both the customer and order with the picked user. Gated by `OWNER_AUTOSTAMP_ENABLED=true`.

| Component | Path |
| --- | --- |
| Assignment entity | [backend/src/modules/admin-workspace/models/crm-owner-assignment.ts](../../backend/src/modules/admin-workspace/models/crm-owner-assignment.ts) |
| Rotation entity | [backend/src/modules/admin-workspace/models/crm-owner-rotation.ts](../../backend/src/modules/admin-workspace/models/crm-owner-rotation.ts) |
| Migration | [backend/src/modules/admin-workspace/migrations/Migration20270101000000.ts](../../backend/src/modules/admin-workspace/migrations/Migration20270101000000.ts) |
| Customer↔owner link (isList:false) | [backend/src/links/customer-owner.ts](../../backend/src/links/customer-owner.ts) |
| Order↔owner link (isList:false) | [backend/src/links/order-owner.ts](../../backend/src/links/order-owner.ts) |
| Helpers (setOwner / getOwner / clearOwner / pickNextOwner) | [backend/src/lib/crm-owners.ts](../../backend/src/lib/crm-owners.ts) |
| Admin REST — customer owner | [backend/src/api/admin/customers/[id]/owner/route.ts](../../backend/src/api/admin/customers/[id]/owner/route.ts) |
| Admin REST — order owner | [backend/src/api/admin/orders/[id]/owner/route.ts](../../backend/src/api/admin/orders/[id]/owner/route.ts) |
| Admin REST — rotation CRUD | [backend/src/api/admin/rotation/route.ts](../../backend/src/api/admin/rotation/route.ts) |
| Auto-stamp subscriber | [backend/src/subscribers/order-placed-stamp-owner.ts](../../backend/src/subscribers/order-placed-stamp-owner.ts) |
| Customer owner widget | [backend/src/admin/widgets/customer-owner.tsx](../../backend/src/admin/widgets/customer-owner.tsx) |
| Order owner widget | [backend/src/admin/components/job/widgets/order-owner.tsx](../../backend/src/admin/components/job/widgets/order-owner.tsx) |
| Owner picker (reusable) | [backend/src/admin/components/owner-picker.tsx](../../backend/src/admin/components/owner-picker.tsx) |
| Rotation admin page | [backend/src/admin/routes/rotation/page.tsx](../../backend/src/admin/routes/rotation/page.tsx) |

**Rotation algorithm**: enabled rows are picked in order of oldest `last_picked_at` (or null = never picked) first, with `position` as tiebreaker. The picked row's `last_picked_at` is updated on each pick so subsequent calls rotate fairly. Toggling `enabled=false` pauses a teammate without losing rotation history (re-enabling resumes where they left off).

**Manual assignment always wins over rotation**. Setting an owner via the widgets or REST API never gets overridden by the subscriber — the subscriber only acts when the order has no existing owner.

**Quote `assigned_to`** is a parallel concept (the staff person responding to a quote) — separate from the customer/order owner. Phase 6 doesn't unify them; that's deferred to a follow-up because quote workflows can legitimately have a different person from the long-term account owner.

### Tasks system (Phase 7)
Staff to-do list. Each task has a single assignee, optional anchors (customer / order / quote / organisation), due_at, priority, status. Visible at `/app/tasks` with three buckets — Today / Overdue / All — filtered to the logged-in admin via `req.auth_context.actor_id`. Daily 09:00 UTC cron writes audit + PostHog events for tasks that stay overdue (delivery to email/Slack is deferred to a follow-up).

| Component | Path |
| --- | --- |
| Module + service | [backend/src/modules/task/](../../backend/src/modules/task/) |
| Model | [backend/src/modules/task/models/task.ts](../../backend/src/modules/task/models/task.ts) |
| Migration | [backend/src/modules/task/migrations/Migration20270201000000.ts](../../backend/src/modules/task/migrations/Migration20270201000000.ts) |
| Module registration | [backend/medusa-config.js](../../backend/medusa-config.js) (look for `./src/modules/task`) |
| Customer↔tasks link (isList:true) | [backend/src/links/customer-tasks.ts](../../backend/src/links/customer-tasks.ts) |
| Order↔tasks link (isList:true) | [backend/src/links/order-tasks.ts](../../backend/src/links/order-tasks.ts) |
| Quote↔tasks link (isList:true) | [backend/src/links/quote-tasks.ts](../../backend/src/links/quote-tasks.ts) |
| Organisation↔tasks link (isList:true) | [backend/src/links/organisation-tasks.ts](../../backend/src/links/organisation-tasks.ts) |
| Admin REST — list + create | [backend/src/api/admin/tasks/route.ts](../../backend/src/api/admin/tasks/route.ts) |
| Admin REST — task detail | [backend/src/api/admin/tasks/[id]/route.ts](../../backend/src/api/admin/tasks/[id]/route.ts) |
| Admin REST — my queue | [backend/src/api/admin/tasks/mine/route.ts](../../backend/src/api/admin/tasks/mine/route.ts) |
| Selection logic (pure) | [backend/src/services/tasks/build-candidates.ts](../../backend/src/services/tasks/build-candidates.ts) |
| Overdue cron | [backend/src/jobs/notify-overdue-tasks.ts](../../backend/src/jobs/notify-overdue-tasks.ts) |
| Admin page | [backend/src/admin/routes/tasks/page.tsx](../../backend/src/admin/routes/tasks/page.tsx) |

**Statuses**: `open | in_progress | done | cancelled`. Setting status to `done` or `cancelled` stamps `completed_at` + `completed_by`; flipping back clears them.

**Priorities**: `low | normal | high | urgent` — rendered as coloured badges in the admin page.

**Idempotency for overdue notification**: each task has a `last_overdue_notified_at` column. The cron skips rows that have been notified within the past 23h (one-per-day cadence). Selection logic is a pure function — `selectOverdueForNotification(rows, now)` — tested without the DB.

**Denormalised anchor columns alongside module links** (CLAUDE.md convention): `task.customer_id` / `order_id` / `quote_id` / `organisation_id` are FK strings indexed for the hot-path "my open tasks where customer_id = X" filter. The links layer graph-query traversal (`customer.tasks`) on top for admin widgets.

**Email/Slack delivery + per-context create-task widgets** are deferred to a Phase 7 follow-up. Studio dashboard `tasks_due_today` bucket is also deferred.

### Marketing email compliance (Phase 8)
Centralised opt-out + one-click unsubscribe. Every marketing send path (cart-reminder, reorder-reminder, winback, nps-request) now passes through `shouldSendMarketingEmail()` from [backend/src/lib/marketing-email.ts](../../backend/src/lib/marketing-email.ts), which composes a `customer.metadata.marketing_consent_email` check with the suppression table.

| Component | Path |
| --- | --- |
| Suppression entity | [backend/src/modules/admin-workspace/models/email-suppression.ts](../../backend/src/modules/admin-workspace/models/email-suppression.ts) |
| Migration | [backend/src/modules/admin-workspace/migrations/Migration20270301000000.ts](../../backend/src/modules/admin-workspace/migrations/Migration20270301000000.ts) |
| Signed-token helper | [backend/src/lib/unsubscribe-token.ts](../../backend/src/lib/unsubscribe-token.ts) |
| Public unsubscribe endpoint | [backend/src/api/email/unsubscribe/route.ts](../../backend/src/api/email/unsubscribe/route.ts) |
| Admin REST — list / add | [backend/src/api/admin/email-suppressions/route.ts](../../backend/src/api/admin/email-suppressions/route.ts) |
| Admin REST — remove | [backend/src/api/admin/email-suppressions/[id]/route.ts](../../backend/src/api/admin/email-suppressions/[id]/route.ts) |
| Reorder-reminder gate (new) | [backend/src/services/reorder-reminders/send-reminders.ts](../../backend/src/services/reorder-reminders/send-reminders.ts) |
| NPS gate (new) | [backend/src/services/nps-requests/send-requests.ts](../../backend/src/services/nps-requests/send-requests.ts) |
| Abandoned-cart gate (belt-and-braces) | [backend/src/services/abandoned-cart-reminders/send-reminders.ts](../../backend/src/services/abandoned-cart-reminders/send-reminders.ts) |
| Winback gate (belt-and-braces) | [backend/src/services/churn-queue/send-winback.ts](../../backend/src/services/churn-queue/send-winback.ts) |

**Unsubscribe link shape**: `${BACKEND_URL}/email/unsubscribe?email=<lowered>&kind=<template_kind|all>&sig=<hex16>`. The signature is HMAC-SHA256 over `${email}:${kind}` keyed by `UNSUBSCRIBE_LINK_SECRET`, truncated to 16 hex chars. Same pattern as the NPS link signer.

**Suppression scope**:
- `template_kind = null` → global suppression, blocks every marketing template.
- `template_kind = "winback"` (or another stream key) → per-stream opt-out; the customer still receives other streams.

When a global unsubscribe lands, the public route ALSO flips `customer.metadata.marketing_consent_email = false` so the customer-side preference UI stays consistent.

**The suppression check** is always on (13 Dec 2026; the `EMAIL_SUPPRESSION_TABLE_ENABLED` flag is gone). `/email/unsubscribe` answers GET (the footer link) and POST (RFC 8058 one-click from Gmail / Yahoo, which the `List-Unsubscribe-Post` header asks for).

**Footer + List-Unsubscribe header** are live on the four marketing emails (cart reminder, reorder reminder, win-back, NPS): the senders set the header and the templates carry the link. The storefront page is `/email-preferences`.

### Activity timeline (Phase 9)
The `customer-journey` widget now also surfaces `audit_log` rows where `entity = "customer"`. The audit source is rendered as a purple "Activity" badge alongside the existing Order / NPS / Tag / Design / Browse sources. Each source is independently capped at 200 events so high-volume signals (Resend opens/clicks, automation fires) can't crowd out the orders and design history staff actually need.

| Component | Path |
| --- | --- |
| Journey builder (extended) | [backend/src/services/customer-journey/build.ts](../../backend/src/services/customer-journey/build.ts) |
| Journey widget (purple "Activity" badge) | [backend/src/admin/widgets/customer-journey.tsx](../../backend/src/admin/widgets/customer-journey.tsx) |
| Action-to-label map | `AUDIT_ACTION_LABEL` in [backend/src/services/customer-journey/build.ts](../../backend/src/services/customer-journey/build.ts) |

**Friendly titles**: each `AUDIT_ACTION` constant from `lib/audit-entities.ts` gets a short human label (e.g. `tag_added` → "Tag added", `email_suppressed` → "Unsubscribed"). Unknown actions fall back to the raw verb with underscores converted to spaces, so adding a new `AUDIT_ACTION` in `lib/audit-entities.ts` immediately surfaces on the timeline without a follow-up commit to `AUDIT_ACTION_LABEL`.

**Resend webhook for email opens/clicks** + **organisation activity tab** are deferred to a Phase 9 follow-up. The customer-side audit feed is the load-bearing improvement; per-org timelines + email-engagement signals are nice-to-have add-ons.

### Automation rules expansion (Phase 10)
The automation-rules framework gets 2 new triggers and 2 new actions, gated by `AUTOMATION_EXPANDED_TRIGGERS_ENABLED=true` so existing rules stay unchanged until staff opt in.

**New triggers**:
- `customer.created` — fires when a new customer is created (signup or admin-created). Conditions: `email`, `has_account`.
- `order.delivered` — fires on `order.production_stage_changed` with `to_stage = "delivered"`. Conditions: `total`, `currency_code`, `from_stage`, `lifetime_value`, `order_count`.

**New actions**:
- `create_task` — creates a Phase 7 task. `assignee_user_id` can be a Medusa user ID or the literal `"owner"` sentinel (resolves to the entity's customer owner → order owner at fire time). Optional `due_offset_days`, `priority`, `body`.
- `assign_owner` — calls Phase 6 `setOwner()`. Targets `entity: customer` or `entity: order`.

| Component | Path |
| --- | --- |
| New triggers (subscribers) | [backend/src/subscribers/automation-on-customer-created.ts](../../backend/src/subscribers/automation-on-customer-created.ts), [backend/src/subscribers/automation-on-order-delivered.ts](../../backend/src/subscribers/automation-on-order-delivered.ts) |
| Action `create_task` + `assign_owner` | [backend/src/services/automation-rules/evaluate.ts](../../backend/src/services/automation-rules/evaluate.ts) |
| Admin UI (new TRIGGER_LABELS / TRIGGER_FIELDS / ACTION_LABELS entries) | [backend/src/admin/routes/automation-rules/page.tsx](../../backend/src/admin/routes/automation-rules/page.tsx) |

**Useful rule recipes**:
- `customer.created` → `assign_owner` (entity=customer, user_id=…) — manual override of the rotation pick for VIP signups.
- `order.placed` + `lifetime_value gte 5000` → `create_task` (assignee="owner", title="VIP — call to thank", due_offset_days=1) — outbound follow-up on big orders.
- `order.delivered` → `create_task` (assignee="owner", title="Send NPS request", due_offset_days=3) — handle review chase manually rather than via the lifecycle cron.
- `customer.created` → `tag_customer` (label="new_customer", color="teal") — flag new accounts for the segmentation reports.

**Remaining triggers + actions from the original plan** — `quote.created/accepted/lost`, `order.refunded`, `order.shipment_created`, `organisation.member_added` triggers + `send_customer_email` / `add_to_customer_group` / `add_organisation_member` actions — are deferred to a Phase 10 follow-up. The above 2+2 covers the highest-value rule patterns; the rest layer in cleanly once these are battle-tested.

### Quote→Order auto-conversion + Stale-order escalation (Phase 11)
Closes two loops that were previously manual:

**Quote → Order conversion.** When an order lands that originated from an accepted quote (correlated via `cart.metadata.quote_id` ↔ `quote.metadata.cart_id`), the `quote-on-order-placed` subscriber stamps `quote.metadata.order_id`, transitions the quote to `accepted` if it isn't already, appends a `QuoteEvent` (`type: status_changed`), and writes audit rows on both the quote and customer entities. Idempotent — re-firing finds `metadata.order_id` already set and no-ops.

Cancellation handling **never reverts the quote** (per the planning decision). The `quote-on-order-cancelled` subscriber appends a `QuoteEvent` note + writes an audit row; staff must create a new quote if the customer wants to re-order.

**Stale-order escalation.** The existing daily 08:00 UTC `scan-stale-orders` cron now also calls `notifyStaleOrders()`:
1. Look up the order's owner (or the customer's owner as fallback)
2. Create a Phase 7 Task assigned to the owner ("Investigate stale order #N", due in 1 day, priority `high` or `urgent` after 7 days stale)
3. Write audit + emit `stale_order_notified_owner` PostHog event
4. If `days_in_stage ≥ STALE_ORDER_ESCALATION_DAYS` AND `STALE_ORDER_MANAGER_EMAIL` is set, stamp `order.metadata.stale_escalated_at` (once-per-streak), write audit, emit `stale_order_escalated_to_manager`

| Component | Path |
| --- | --- |
| Conversion subscriber | [backend/src/subscribers/quote-on-order-placed.ts](../../backend/src/subscribers/quote-on-order-placed.ts) |
| Cancellation subscriber | [backend/src/subscribers/quote-on-order-cancelled.ts](../../backend/src/subscribers/quote-on-order-cancelled.ts) |
| Stale-order notify side-effects | [backend/src/services/stale-orders/notify.ts](../../backend/src/services/stale-orders/notify.ts) |
| Scan wiring | [backend/src/services/stale-orders/scan.ts](../../backend/src/services/stale-orders/scan.ts) |
| Cron entrypoint (unchanged schedule) | [backend/src/jobs/scan-stale-orders.ts](../../backend/src/jobs/scan-stale-orders.ts) |

**Actual email delivery** (to the owner + manager) is intentionally not wired here — the task creation + audit + PostHog signals give staff visible surfacing via `/app/tasks` and the order Activity tab. Proper email templates (`stale-order-owner-alert`, `stale-order-manager-escalation`) ship in a follow-up.
