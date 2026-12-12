jest.mock("@lib/data/brands", () => ({ listBrands: async () => [] }))
jest.mock("@lib/data/bundles", () => ({ listBundles: async () => [] }))
jest.mock("@lib/data/lookbook", () => ({ listLookbookJobs: async () => [] }))
jest.mock("@lib/data/products", () => ({ listAllProductHandles: async () => [] }))
jest.mock("@lib/data/shop-categories-menu", () => ({
  listShopCategoriesMenu: async () => [
    {
      handle: "mens",
      name: "Mens",
      total_products: 3,
      subs: [{ handle: "mens-t-shirts", sub_handle: "t-shirts", name: "T-Shirts", product_count: 3 }],
    },
    {
      handle: "workwear",
      name: "Workwear",
      total_products: 1,
      subs: [{ handle: "workwear-hi-viz-polos", sub_handle: "hi-viz-polos", name: "Hi-Viz Polos", product_count: 1 }],
    },
  ],
}))

import sitemap from "./sitemap"

describe("sitemap categories", () => {
  it("lists every category in the shop menu (populated ones), audiences and subs", async () => {
    const urls = (await sitemap()).map((e) => e.url).filter((u) => u.includes("/categories/"))
    expect(urls.map((u) => u.replace(/^.*\/categories\//, ""))).toEqual([
      "mens",
      "mens-t-shirts",
      "workwear",
      "workwear-hi-viz-polos",
    ])
  })
})
