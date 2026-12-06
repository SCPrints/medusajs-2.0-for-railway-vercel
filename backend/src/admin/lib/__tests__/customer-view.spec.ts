import { readCustomerView, setCustomerView, subscribeCustomerView } from "../customer-view-store"

const g = globalThis as any

describe("customer view switch", () => {
  let store: Map<string, string>
  beforeEach(() => {
    store = new Map()
    g.window = new EventTarget()
    g.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    }
  })
  afterEach(() => {
    delete g.window
    delete g.localStorage
  })

  it("is off until switched on, and remembers the choice for the browser", () => {
    expect(readCustomerView()).toBe(false)
    setCustomerView(true)
    expect(readCustomerView()).toBe(true)
    expect(store.get("scp:customer-view")).toBe("1")
    setCustomerView(false)
    expect(readCustomerView()).toBe(false)
    expect(store.has("scp:customer-view")).toBe(false)
  })

  it("tells every open component (pricer, job lines) when it changes", () => {
    const seen: boolean[] = []
    const stop = subscribeCustomerView(() => seen.push(readCustomerView()))
    setCustomerView(true)
    setCustomerView(false)
    stop()
    setCustomerView(true)
    expect(seen).toEqual([true, false])
  })

  it("still works in a private window where localStorage throws", () => {
    g.localStorage = { getItem: () => { throw new Error("denied") }, setItem: () => { throw new Error("denied") }, removeItem: () => { throw new Error("denied") } }
    setCustomerView(true)
    expect(readCustomerView()).toBe(true)
    setCustomerView(false)
    expect(readCustomerView()).toBe(false)
  })
})
