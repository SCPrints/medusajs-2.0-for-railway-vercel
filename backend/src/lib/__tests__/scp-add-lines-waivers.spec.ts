jest.mock("../scp-line-descriptor", () => ({
  computeScpLineDescriptor: jest.fn(async () => {
    throw new Error("stop after pricing")
  }),
}))

import { computeScpLineDescriptor } from "../scp-line-descriptor"
import { addScpLinesToCart } from "../scp-add-lines"

const scope = {
  resolve: () => ({
    graph: async () => ({ data: [{ id: "cart_1", customer_id: null, items: [] }] }),
  }),
}
const line = { variant_id: "v1", quantity: 24, metadata: {}, print_size_id: "up_to_a4" }
const passedContainer = () => "container" in (computeScpLineDescriptor as jest.Mock).mock.calls[0][0]

describe("addScpLinesToCart digitizing waivers", () => {
  beforeEach(() => (computeScpLineDescriptor as jest.Mock).mockClear())

  it("checks the customer's history by default (batch, bundle and group-order adds)", async () => {
    await expect(addScpLinesToCart(scope, "cart_1", [line])).rejects.toThrow("stop after pricing")
    expect(passedContainer()).toBe(true)
  })

  it("only skips the check when a caller says so", async () => {
    await expect(addScpLinesToCart(scope, "cart_1", [line], { digitizingWaivers: false })).rejects.toThrow()
    expect(passedContainer()).toBe(false)
  })
})
