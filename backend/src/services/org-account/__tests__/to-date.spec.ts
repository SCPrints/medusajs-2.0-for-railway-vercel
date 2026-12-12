import { toDate } from "../schemas"

describe("toDate (PO expiry)", () => {
  it("runs a bare date to the end of that Sydney day, daylight saving or not", () => {
    expect(toDate("2027-03-31")!.toISOString()).toBe("2027-03-31T12:59:59.999Z") // AEDT
    expect(toDate("2026-07-31")!.toISOString()).toBe("2026-07-31T13:59:59.999Z") // AEST
  })
  it("keeps full timestamps, clears on empty, leaves undefined alone", () => {
    expect(toDate("2020-01-01T00:00:00Z")!.toISOString()).toBe("2020-01-01T00:00:00.000Z")
    expect(toDate("")).toBeNull()
    expect(toDate(undefined)).toBeUndefined()
  })
})
