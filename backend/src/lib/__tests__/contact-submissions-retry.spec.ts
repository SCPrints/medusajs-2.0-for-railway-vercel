// Review 2-21: one failed table check made every later contact-form send fail until a restart.
// `var`: jest.mock is hoisted above these lines, and the pool is built when the module loads.
var query: jest.Mock
var on: jest.Mock
jest.mock("pg", () => {
  query = jest.fn()
  on = jest.fn()
  return { Pool: jest.fn(() => ({ query: (...a: unknown[]) => query(...a), on })) }
})

import { ensureContactSubmissionsTable } from "../contact-submissions"

describe("ensureContactSubmissionsTable", () => {
  it("handles idle connection errors on its pool", () => {
    expect(on).toHaveBeenCalledWith("error", expect.any(Function))
  })

  it("tries again after a failed check, then remembers success", async () => {
    query.mockRejectedValueOnce(new Error("timeout"))
    await expect(ensureContactSubmissionsTable()).rejects.toThrow("timeout")

    query.mockResolvedValue({ rows: [] })
    await expect(ensureContactSubmissionsTable()).resolves.toBeUndefined()
    const calls = query.mock.calls.length
    await ensureContactSubmissionsTable()
    expect(query.mock.calls.length).toBe(calls)
  })
})
