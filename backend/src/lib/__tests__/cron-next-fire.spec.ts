import { nextFireUtc } from "../cron-next-fire"

// Saturday 19 Dec 2026, 10:07 UTC.
const from = new Date("2026-12-19T10:07:00.000Z")
const next = (expr: string) => nextFireUtc(expr, from)?.toISOString() ?? null

describe("nextFireUtc", () => {
  it("reads plain times and wildcards", () => {
    expect(next("0 22 * * *")).toBe("2026-12-19T22:00:00.000Z")
    expect(next("* * * * *")).toBe("2026-12-19T10:08:00.000Z")
  })

  it("reads steps, lists and ranges (they used to be read as every value)", () => {
    expect(next("*/15 * * * *")).toBe("2026-12-19T10:15:00.000Z")
    expect(next("0,30 * * * *")).toBe("2026-12-19T10:30:00.000Z")
    expect(next("0 */6 * * *")).toBe("2026-12-19T12:00:00.000Z")
    // Weekdays only: Saturday and Sunday are skipped.
    expect(next("0 22 * * 1-5")).toBe("2026-12-21T22:00:00.000Z")
    expect(next("0 20 * * 7")).toBe("2026-12-20T20:00:00.000Z")
  })

  it("gives no time for an expression it can't read", () => {
    expect(next("0 22 * * MON")).toBeNull()
    expect(next("61 * * * *")).toBeNull()
    expect(next("0 22 * *")).toBeNull()
  })
})
