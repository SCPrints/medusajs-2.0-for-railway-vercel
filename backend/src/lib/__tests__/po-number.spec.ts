import { resolveOrderPoNumber } from "../po-number"

const containerFor = (order: unknown) => {
  const graph = jest.fn(async () => ({ data: order ? [order] : [] }))
  return { graph, container: { resolve: () => ({ graph }) } }
}

describe("resolveOrderPoNumber", () => {
  it("uses the order's own PO number without a lookup", async () => {
    const { graph, container } = containerFor(null)
    expect(await resolveOrderPoNumber(container, "order_1", { po_number: " PO-7 " })).toBe("PO-7")
    expect(graph).not.toHaveBeenCalled()
  })

  // 14-10: the fallback read order.cart_id, which orders don't have, so it never ran.
  it("falls back to the cart through the order-cart link", async () => {
    const { graph, container } = containerFor({ id: "order_1", metadata: {}, cart: { metadata: { po_number: "PO-123" } } })
    expect(await resolveOrderPoNumber(container, "order_1", {})).toBe("PO-123")
    expect(graph).toHaveBeenCalledWith(expect.objectContaining({ fields: expect.arrayContaining(["cart.metadata"]) }))
  })

  it("is null when neither has one", async () => {
    const { container } = containerFor({ id: "order_1", metadata: null, cart: null })
    expect(await resolveOrderPoNumber(container, "order_1", undefined)).toBeNull()
  })
})
