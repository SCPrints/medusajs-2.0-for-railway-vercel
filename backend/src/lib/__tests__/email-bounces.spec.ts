import { bouncedSince, lastBounces } from "../email-bounces"

const container = (rows: Array<{ email: string; created_at: string }>, fail = false) => {
  const list = jest.fn(async () => {
    if (fail) throw new Error("db down")
    return rows
  })
  return { c: { resolve: () => ({ listEmailSuppressions: list }) }, list }
}

describe("lastBounces / bouncedSince", () => {
  it("finds the latest bounce per address, case-insensitively", async () => {
    const { c, list } = container([
      { email: "pat@club.example", created_at: "2026-12-01T00:00:00Z" },
      { email: "Pat@Club.example", created_at: "2026-12-10T00:00:00Z" },
    ])
    const b = await lastBounces(c, ["PAT@club.example", null, "pat@club.example"])
    expect(list).toHaveBeenCalledWith({ email: ["pat@club.example"], reason: "bounce" }, { take: 4 })
    expect(bouncedSince(b, "pat@club.example", "2026-12-05T00:00:00Z")).toBe(true)
    expect(bouncedSince(b, "pat@club.example", "2026-12-11T00:00:00Z")).toBe(false)
    expect(bouncedSince(b, "sam@club.example", null)).toBe(false)
  })

  it("reads a failed lookup as no bounces", async () => {
    const { c } = container([], true)
    expect((await lastBounces(c, ["pat@club.example"])).size).toBe(0)
  })

  it("asks nothing for no addresses", async () => {
    const { c, list } = container([])
    await lastBounces(c, [null, undefined])
    expect(list).not.toHaveBeenCalled()
  })
})
