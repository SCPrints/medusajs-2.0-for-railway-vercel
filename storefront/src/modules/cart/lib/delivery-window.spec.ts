import { addBusinessDays, deliveryWindow, formatDeliveryWindow, teamStoreCloseLabel } from "./delivery-window"

describe("deliveryWindow", () => {
  it("skips weekends", () => {
    // Fri 28 Nov 2025 + 1 business day = Mon 1 Dec
    expect(addBusinessDays(new Date(2025, 10, 28), 1).getDate()).toBe(1)
  })
  it("skips NSW public holidays", () => {
    // Thu 24 Dec 2026 + 1: Christmas, the weekend and Mon 28 don't count = Tue 29
    expect(addBusinessDays(new Date(2026, 11, 24), 1).getDate()).toBe(29)
  })
  it("adds production + transit", () => {
    const w = deliveryWindow(new Date(2025, 10, 24), { low_days: 4, high_days: 7 }) // Mon
    expect(formatDeliveryWindow(w)).toMatch(/Wed,? 3 Dec.*Thu,? 11 Dec/)
  })
})

describe("teamStoreCloseLabel", () => {
  it("shows the close date in Sydney time, from whichever line carries it", () => {
    // 11:59 pm Fri 18 Dec AEDT is 12:59 UTC; 1 am Sat 19 Dec AEDT is still Fri 18 Dec in UTC.
    expect(teamStoreCloseLabel([{ metadata: null }, { metadata: { team_store_closes_at: "2026-12-18T12:59:00.000Z" } }])).toBe("Fri, 18 Dec")
    expect(teamStoreCloseLabel([{ metadata: { team_store_closes_at: "2026-12-18T14:00:00.000Z" } }])).toBe("Sat, 19 Dec")
  })

  it("is null when no line has a date", () => {
    expect(teamStoreCloseLabel([{ metadata: { team_store_id: "ts" } }])).toBeNull()
    expect(teamStoreCloseLabel([{ metadata: { team_store_closes_at: "not a date" } }])).toBeNull()
    expect(teamStoreCloseLabel(undefined)).toBeNull()
  })
})
