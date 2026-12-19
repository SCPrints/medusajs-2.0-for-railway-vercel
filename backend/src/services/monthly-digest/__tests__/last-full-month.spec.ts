import { lastFullMonth } from "../build-digest"

describe("lastFullMonth", () => {
  it("is the Sydney month before, from midnight on the 1st to midnight on the next 1st", () => {
    // The job runs on the 2nd at 22:00 UTC, which is the morning of the 3rd in Sydney.
    const { from, to } = lastFullMonth(new Date("2026-12-02T22:00:00Z"))
    expect(from.toISOString()).toBe("2026-10-31T13:00:00.000Z") // 1 Nov 00:00 Sydney (UTC+11)
    expect(to.toISOString()).toBe("2026-11-30T13:00:00.000Z") // 1 Dec 00:00 Sydney
  })

  it("goes by Sydney's date when Sydney is already in the next month", () => {
    // 31 Dec 20:00 UTC is 1 Jan 7 am in Sydney: the last full month is December.
    const { from, to } = lastFullMonth(new Date("2026-12-31T20:00:00Z"))
    expect(from.toISOString()).toBe("2026-11-30T13:00:00.000Z")
    expect(to.toISOString()).toBe("2026-12-31T13:00:00.000Z")
  })
})
