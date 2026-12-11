import { withFetchRetry } from "../fetch-retry"

const API = "https://api.example.com"
const res = (status: number) => new Response(status === 200 ? "ok" : "Bad Gateway", { status })

function setup(...answers: (number | Error)[]) {
  const native = jest.fn(async () => {
    const next = answers.shift()
    if (next instanceof Error) throw next
    return res(next ?? 200)
  })
  return { native, fetch: withFetchRetry(native as unknown as typeof fetch, API, 0) }
}

describe("withFetchRetry", () => {
  it("retries a backend read once after a Bad Gateway", async () => {
    const { native, fetch } = setup(502, 200)
    expect((await fetch(`${API}/store/products?handle=tee`)).status).toBe(200)
    expect(native).toHaveBeenCalledTimes(2)
  })

  it("gives up after one gateway retry and returns the error answer", async () => {
    const { native, fetch } = setup(503, 504, 200)
    expect((await fetch(new Request(`${API}/store/regions`))).status).toBe(504)
    expect(native).toHaveBeenCalledTimes(2)
  })

  it("never repeats a write, another host or an ordinary error", async () => {
    for (const [url, init, status] of [
      [`${API}/store/carts`, { method: "POST" }, 502],
      ["https://api.stripe.com/v1/x", undefined, 502],
      [`${API}.evil.example/store/x`, undefined, 502],
      [`${API}/store/products`, undefined, 500],
    ] as const) {
      const { native, fetch } = setup(status, 200)
      expect((await fetch(url, init)).status).toBe(status)
      expect(native).toHaveBeenCalledTimes(1)
    }
  })

  it("retries a connection that never opened, even for a write, up to 3 tries", async () => {
    const { native, fetch } = setup(new TypeError("fetch failed"), new TypeError("fetch failed"), 200)
    expect((await fetch(`${API}/store/carts`, { method: "POST" })).status).toBe(200)
    expect(native).toHaveBeenCalledTimes(3)
  })

  it("does not retry a deliberate abort", async () => {
    const abort = Object.assign(new Error("aborted"), { name: "AbortError" })
    const { native, fetch } = setup(abort, 200)
    await expect(fetch(`${API}/store/products`)).rejects.toThrow("aborted")
    expect(native).toHaveBeenCalledTimes(1)
  })
})
