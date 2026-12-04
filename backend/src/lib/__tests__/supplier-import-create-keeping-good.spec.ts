import { createKeepingGood } from "../supplier-import-pipeline"

const create = async (batch: Array<{ handle: string; bad?: boolean }>) => {
  if (batch.some((p) => p.bad)) throw new Error(`Option value  does not exist for option Size`)
  return batch.map((p) => ({ id: `prod_${p.handle}`, handle: p.handle }))
}

describe("createKeepingGood", () => {
  it("creates the whole batch in one go when it works", async () => {
    const calls: number[] = []
    const r = await createKeepingGood([{ handle: "a" }, { handle: "b" }], async (b) => (calls.push(b.length), create(b)))
    expect(r.created.map((p) => p.handle)).toEqual(["a", "b"])
    expect(r.failed).toEqual([])
    expect(calls).toEqual([2])
  })

  it("keeps the good products when one is bad", async () => {
    const r = await createKeepingGood([{ handle: "a" }, { handle: "s522ml", bad: true }, { handle: "c" }], create)
    expect(r.created.map((p) => p.handle)).toEqual(["a", "c"])
    expect(r.failed).toEqual([{ handle: "s522ml", error: expect.stringContaining("Option value") }])
  })
})
