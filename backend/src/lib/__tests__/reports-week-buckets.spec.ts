import { buildWeekBuckets, parseDateRange } from "../reports/orders"

describe("buildWeekBuckets", () => {
  it("starts each week at Monday midnight in Sydney", () => {
    const { buckets, findBucket } = buildWeekBuckets(
      new Date("2026-12-09T03:00:00Z"), // Wed 9 Dec, Sydney
      new Date("2026-12-20T03:00:00Z")
    )
    expect(buckets.map((b) => b.label)).toEqual(["2026-12-07", "2026-12-14"])
    // Mon 14 Dec 9:30 am in Sydney is still Sunday in UTC: it belongs to the 14 Dec week.
    expect(buckets[findBucket("2026-12-13T22:30:00Z")].label).toBe("2026-12-14")
    // Sun 13 Dec 11 pm in Sydney stays in the week before.
    expect(buckets[findBucket("2026-12-13T12:00:00Z")].label).toBe("2026-12-07")
  })

  it("keeps Monday midnight across the end of daylight saving", () => {
    const { buckets } = buildWeekBuckets(new Date("2026-03-31T00:00:00Z"), new Date("2026-04-10T00:00:00Z"))
    expect(buckets.map((b) => [b.label, b.start.toISOString()])).toEqual([
      ["2026-03-30", "2026-03-29T13:00:00.000Z"], // UTC+11
      ["2026-04-06", "2026-04-05T14:00:00.000Z"], // UTC+10
    ])
  })
})

describe("parseDateRange", () => {
  it("keeps a normal range as asked", () => {
    const { from, to } = parseDateRange({ from: "2026-11-01T00:00:00.000Z", to: "2026-11-30T00:00:00.000Z" })
    expect([from.toISOString(), to.toISOString()]).toEqual(["2026-11-01T00:00:00.000Z", "2026-11-30T00:00:00.000Z"])
  })

  it("pulls in a year far in the past or the future", () => {
    const { from, to } = parseDateRange({ from: "0001-01-01T00:00:00.000Z", to: "9999-12-31T00:00:00.000Z" })
    expect(from.toISOString()).toBe("2020-01-01T00:00:00.000Z")
    expect(to.getTime()).toBeLessThan(Date.now() + 3 * 86_400_000)
  })
})
