import { savedLinePrintSize } from "./saved-cart"

describe("savedLinePrintSize", () => {
  it("sends designed lines back through the pricing route at their own size", () => {
    expect(savedLinePrintSize({ customizerDesign: { pricing: { server: { print_size_id: "up_to_a3" } } } })).toBe("up_to_a3")
    expect(savedLinePrintSize({ printPlacement: { side: "front" }, print_size_id: "up_to_a4" })).toBe("up_to_a4")
    expect(savedLinePrintSize({ customizerDesign: {} })).toBe("up_to_a6")
  })

  it("leaves plain lines on the plain add", () => {
    expect(savedLinePrintSize({ product_handle: "tee" })).toBeNull()
    expect(savedLinePrintSize(undefined)).toBeNull()
  })
})
