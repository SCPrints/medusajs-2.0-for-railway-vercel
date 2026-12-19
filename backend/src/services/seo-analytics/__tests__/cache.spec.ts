import { Modules } from "@medusajs/framework/utils"

import { writeSummary } from "../cache"

const containerWith = (set: jest.Mock) => ({ resolve: (key: string) => (key === Modules.CACHE ? { set } : undefined) })

describe("writeSummary", () => {
  it("keeps the last good report when every source failed", async () => {
    const set = jest.fn()
    await writeSummary(containerWith(set) as any, { status: "error", errors: [{ source: "gsc", message: "down" }] } as any)
    expect(set).not.toHaveBeenCalled()
  })

  it("stores a report that has data, in part or in full", async () => {
    const set = jest.fn()
    await writeSummary(containerWith(set) as any, { status: "partial", errors: [] } as any)
    await writeSummary(containerWith(set) as any, { status: "ok", errors: [] } as any)
    expect(set).toHaveBeenCalledTimes(2)
  })
})
