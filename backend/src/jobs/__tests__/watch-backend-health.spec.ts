import { failedEmailTemplates, summariseTemplates } from "../watch-backend-health"

describe("backend health: failed emails", () => {
  it("names each failed email type once, most failures first", () => {
    expect(summariseTemplates(["order-placed", "quote-customer-action", "quote-customer-action", "quote-customer-action"])).toBe(
      "quote-customer-action ×3, order-placed"
    )
    expect(summariseTemplates([])).toBe("")
  })

  it("reads failures since the last look and leaves out its own alert email", async () => {
    const raw = jest.fn(async () => ({ rows: [{ template: "order-placed" }, { template: null }] }))
    const container = { resolve: () => ({ raw }) } as any
    const since = new Date("2026-12-13T00:00:00Z")
    expect(await failedEmailTemplates(container, since)).toEqual(["order-placed", "unknown"])
    const [sql, args] = (raw.mock.calls[0] as unknown) as [string, unknown[]]
    expect(sql).toContain("status = 'failure'")
    expect(args).toEqual([since, "threshold-alert"])
  })
})
