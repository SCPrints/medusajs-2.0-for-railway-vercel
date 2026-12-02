import { groupStoreItems } from "./group-items"

const item = (id: string, group_label: string | null) =>
  ({ id, title: "Tee", product_handle: "t", colour: id, unit_price: 1, thumbnail: null, mockups: [], sizes: [], group_label }) as any

describe("groupStoreItems", () => {
  it("puts same-labelled items on one card, keeps the rest separate, in first-seen order", () => {
    const groups = groupStoreItems([item("a", "Bowline tee"), item("b", null), item("c", " bowline TEE "), item("d", null)])
    expect(groups.map((g) => g.map((i) => i.id))).toEqual([["a", "c"], ["b"], ["d"]])
  })
})
