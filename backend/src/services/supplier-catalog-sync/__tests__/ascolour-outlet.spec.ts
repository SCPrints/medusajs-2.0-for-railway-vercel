import { fetchAsColourOutletCodes, liveOnClearance } from "../ascolour-outlet"

const page = (skus: string[], nextPage: number) => ({ ok: true, status: 200, json: async () => ({ results: skus.map((sku) => ({ sku })), pagination: { nextPage } }) })

describe("AS Colour outlet list", () => {
  it("reads every page and upper-cases the codes", async () => {
    const urls: string[] = []
    const fetchImpl = jest.fn(async (url: string) => {
      urls.push(url)
      return url.includes("page=1&") ? page(["4045", "4121s"], 2) : page(["5650"], 0)
    })
    const codes = await fetchAsColourOutletCodes(fetchImpl)
    expect([...codes].sort()).toEqual(["4045", "4121S", "5650"])
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(urls[0]).toContain("bgfilter.categories_hierarchy=Outlet")
  })

  it("throws on an error or an empty list, so a broken search never reads as 'nothing on clearance'", async () => {
    await expect(fetchAsColourOutletCodes(async () => ({ ok: false, status: 503, json: async () => ({}) }))).rejects.toThrow("503")
    await expect(fetchAsColourOutletCodes(async () => page([], 0))).rejects.toThrow("empty")
  })

  it("flags only our published products on the list", () => {
    const ours = [
      { id: "a", status: "published", code: "4045" },
      { id: "b", status: "draft", code: "5650" },
      { id: "c", status: "published", code: "5001" },
      { id: "d", status: "published", code: null },
    ]
    expect(liveOnClearance(ours, new Set(["4045", "5650"])).map((p) => p.id)).toEqual(["a"])
  })
})
