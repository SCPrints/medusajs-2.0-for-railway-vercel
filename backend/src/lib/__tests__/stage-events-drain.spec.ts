jest.mock("../audit-log", () => ({ writeAudit: jest.fn(async () => undefined) }))

import { DRAIN_STAGE_EVENTS_SQL, drainPendingStageEvents } from "../stage-events"

// Review 2-17: the drain read the queue in the UPDATE's RETURNING, which is the
// value after the update (always []), so queued proof emails were deleted unsent.
// The SQL itself was run against Postgres 16 by scripts/portal-e2e/check-stage-drain-sql.mjs.
describe("drainPendingStageEvents", () => {
  it("returns the queue as read before it is emptied", () => {
    const sql = DRAIN_STAGE_EVENTS_SQL.toLowerCase().replace(/\s+/g, " ")
    expect(sql).toContain("for update")
    expect(sql).toContain("returning o.id, taken.events")
    expect(sql).not.toMatch(/returning id, metadata->/)
  })

  it("re-emits every queued event it took", async () => {
    const event = { name: "order.production_stage_changed", data: { order_id: "order_1", to_stage: "awaiting_approval" } }
    const raw = jest.fn(async () => ({ rows: [{ id: "order_1", events: [event, { junk: true }] }] }))
    const emit = jest.fn(async () => undefined)
    const container: any = {
      resolve: (key: string) =>
        key === "__pg_connection__" ? { raw } : key === "logger" ? { error: jest.fn() } : { emit },
    }
    const res = await drainPendingStageEvents(container)
    expect(res).toEqual({ orders: 1, emitted: 1, failed: 0 })
    expect(emit).toHaveBeenCalledWith({ name: event.name, data: event.data })
  })
})
