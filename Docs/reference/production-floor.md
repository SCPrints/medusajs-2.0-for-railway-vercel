# Production floor: print queue, recipes, calendar, rejects, mockup PDF, order timeline

Reference notes moved out of `CLAUDE.md` on 5 Dec 2026 (unchanged). `CLAUDE.md` keeps the rules and the index of these files. A section name in quotes that is not in this file is in another file in this folder: grep `Docs/reference/` for it.

## Production-floor stack

Operator surfaces beyond the customer-facing production-stage tracker. All live in admin; some surface customer-visible signals via emails or automation rules.

### Print queue (daily job batching)
Groups today's queued orders by decoration method + colour signature to minimise setup changes (screen swaps, thread/ink changes). Operators see the suggested run order on the queue page.

| Component | Path |
| --- | --- |
| Pure batching logic | [backend/src/services/print-queue/build.ts](../../backend/src/services/print-queue/build.ts) |
| Container wrapper | [backend/src/services/print-queue/get-queue.ts](../../backend/src/services/print-queue/get-queue.ts) |
| Admin route | [backend/src/api/admin/print-queue/route.ts](../../backend/src/api/admin/print-queue/route.ts) |
| Admin page | [backend/src/admin/routes/production/tabs/print-queue.tsx](../../backend/src/admin/routes/production/tabs/print-queue.tsx) (Print queue tab of `/app/production`) |

Stale orders float to top, tiebreak by `created_at`. Colour signature is normalised (lowercased, sorted, deduped) so the same ink mix on different orders clusters together.

### Print recipes (reusable production specs)
Operators capture step-by-step instructions (ink mix, screen settings, placement guides) linked to product / variant / customer. Shows on the order detail for any order containing the linked SKU.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/print-recipe/](../../backend/src/modules/print-recipe/) |
| Migration | [backend/src/modules/print-recipe/migrations/Migration20260620000000.ts](../../backend/src/modules/print-recipe/migrations/Migration20260620000000.ts) |
| Admin REST | [backend/src/api/admin/print-recipes/](../../backend/src/api/admin/print-recipes/) |
| Admin CRUD page | [backend/src/admin/routes/production/tabs/print-recipes.tsx](../../backend/src/admin/routes/production/tabs/print-recipes.tsx) (Print recipes tab of `/app/production`) |
| Order-detail widget | [backend/src/admin/components/job/widgets/order-print-recipes.tsx](../../backend/src/admin/components/job/widgets/order-print-recipes.tsx) |
| Per-line print notes | [backend/src/admin/widgets/order-line-print-notes.tsx](../../backend/src/admin/widgets/order-line-print-notes.tsx) |

`recipe_json` is unvalidated JSONB — flexible for per-method variation, no enforced contract.

### Production calendar
Week / month view of orders by upcoming stage transitions. Reads stage-change dates from `order.metadata.production_stage_history`.

| Component | Path |
| --- | --- |
| Admin route | [backend/src/api/admin/production-calendar/route.ts](../../backend/src/api/admin/production-calendar/route.ts) |
| Admin calendar page | [backend/src/admin/routes/production/tabs/production-calendar.tsx](../../backend/src/admin/routes/production/tabs/production-calendar.tsx) (Calendar tab of `/app/production`) |
| Production dashboard (tabs hub) | [backend/src/admin/routes/production/page.tsx](../../backend/src/admin/routes/production/page.tsx) |

### Production rejects (QC defect log)
Log misprints / defects per order with reason + cost; aggregates show defect rates per supplier brand for trend analysis.

| Component | Path |
| --- | --- |
| Module | [backend/src/modules/production-reject/](../../backend/src/modules/production-reject/) |
| Migration | [backend/src/modules/production-reject/migrations/Migration20260619000000.ts](../../backend/src/modules/production-reject/migrations/Migration20260619000000.ts) |
| Admin REST | [backend/src/api/admin/production-rejects/](../../backend/src/api/admin/production-rejects/) |
| Admin report page | [backend/src/admin/routes/production/tabs/production-rejects.tsx](../../backend/src/admin/routes/production/tabs/production-rejects.tsx) (Rejects tab of `/app/production`) |
| Order-detail widget | [backend/src/admin/components/job/widgets/order-rejects.tsx](../../backend/src/admin/components/job/widgets/order-rejects.tsx) |

### Mockup PDF generator
Customer-facing approval PDF (one page per garment side, sizes table, watermarked mockups, branded header). Built with `pdfkit` + `sharp`; smart background removal.

| Component | Path |
| --- | --- |
| Service | [backend/src/services/mockup-pdf/](../../backend/src/services/mockup-pdf/) |
| Admin API | [backend/src/api/admin/orders/[id]/mockup-pdf/route.ts](../../backend/src/api/admin/orders/[id]/mockup-pdf/route.ts) |
| Order-detail download button | [backend/src/admin/components/job/widgets/order-customizer-downloads.tsx](../../backend/src/admin/components/job/widgets/order-customizer-downloads.tsx) |
| Brand assets (logo + fonts) | [backend/src/assets/](../../backend/src/assets/) |

**Background removal**: corner-sampled white detection (threshold ≥220 RGB); edge flood-fill for black. Preserves design black at ≤30 RGB only if background is white. **Image fetch timeout**: 12s per URL; nulls drop silently.

**"Artwork as it will print" panel colour** (16 Dec 2026): the colour list `backend/src/assets/garment-colours.json` first (a fixed copy from 11 Nov 2026; ~1,100 of 2,770 live products are not in it), then `garmentHexFromPhoto` reads it off the page's first mockup: the commonest colour that isn't the photo's edge background; almost nothing off the background = a white garment. Grey with a note only when both fail. Job 189 (Ramo T203HO) was all grey before this.

### Order timeline + presence + watchers + stale + photos
Cluster of widgets on the order detail page giving operators a single pane of glass.

| Component | Path |
| --- | --- |
| Timeline aggregator | [backend/src/services/order-timeline/build.ts](../../backend/src/services/order-timeline/build.ts) |
| Stale-order scanner (`0 8 * * *`) | [backend/src/jobs/scan-stale-orders.ts](../../backend/src/jobs/scan-stale-orders.ts) |
| Stale scan logic | [backend/src/services/stale-orders/scan.ts](../../backend/src/services/stale-orders/scan.ts) |
| Timeline widget | [backend/src/admin/widgets/order-timeline.tsx](../../backend/src/admin/widgets/order-timeline.tsx) |
| Stale badge | [backend/src/admin/widgets/order-stale-badge.tsx](../../backend/src/admin/widgets/order-stale-badge.tsx) |
| Presence heartbeat (every 20s) | [backend/src/admin/widgets/order-presence-heartbeat.tsx](../../backend/src/admin/widgets/order-presence-heartbeat.tsx) |
| Watchers (subscribe to changes) | [backend/src/admin/components/job/widgets/order-watchers.tsx](../../backend/src/admin/components/job/widgets/order-watchers.tsx) |
| Comments audit | [backend/src/admin/widgets/order-comments-audit.tsx](../../backend/src/admin/widgets/order-comments-audit.tsx) |
| Arrival watcher (inbound scan) | [backend/src/admin/widgets/order-arrival-watcher.tsx](../../backend/src/admin/widgets/order-arrival-watcher.tsx) |
| Production photos uploader | [backend/src/admin/components/job/widgets/order-production-photos.tsx](../../backend/src/admin/components/job/widgets/order-production-photos.tsx) |
| Customizer downloads (per-line files) | [backend/src/admin/components/job/widgets/order-customizer-downloads.tsx](../../backend/src/admin/components/job/widgets/order-customizer-downloads.tsx) |
| Customizer print details (size + position in mm via [print-placement.ts](../../backend/src/lib/print-placement.ts)) | [backend/src/admin/components/job/widgets/order-customizer-print-details.tsx](../../backend/src/admin/components/job/widgets/order-customizer-print-details.tsx) |
| Stage audit subscriber | [backend/src/subscribers/order-stage-audit.ts](../../backend/src/subscribers/order-stage-audit.ts) |

**Stale ("stuck") flag**: env-gated. `STALE_ORDER_ALERTS_ENABLED=true` enables; optional Slack digest via `SLACK_PRODUCTION_WEBHOOK_URL`. Each track is judged against its own limit in business days (`STUCK_AFTER_BUSINESS_DAYS` in [scan.ts](../../backend/src/services/stale-orders/scan.ts)): artwork in review 2, awaiting approval 4, blanks ordered 5, in production 3, quality check 2. `received` uses `STALE_ORDER_THRESHOLD_DAYS` (default 3) from the last activity on any track, and only when no other track is at a limited stage. Stamps `is_stale` + `stale_track` / `stale_stage` / `stale_stage_since`; the owner email + task fire once per stuck stay (`stale_notified_key`), so staff clearing the badge doesn't re-trigger them. **Skipped (and un-flagged, their tasks closed, on the next scan)**: cancelled or refunded orders, and team store buyers' orders (`metadata.team_store_id`; `skipStaleCheck`), which wait at Received until the store closes and are followed through the store's run job. Until 12 Dec 2026 AAF's store raised 13 stale alerts for one job.

**Presence heartbeat**: POSTs to `/admin/admin-workspace/presence` every 20s when tab is visible. Powers "X is viewing this order" avatars across tabs.

**Timeline cap**: comments + rejects queries capped at 500 each — large order histories may truncate.
