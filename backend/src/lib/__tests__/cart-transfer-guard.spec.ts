import { cartBelongsToSomeoneElse } from "../cart-transfer-guard"

describe("cartBelongsToSomeoneElse", () => {
  it("refuses a cart that belongs to another registered account", () => {
    expect(cartBelongsToSomeoneElse({ customer_id: "cus_a", customer: { has_account: true } }, "cus_b")).toBe(true)
  })
  it("lets a shopper claim a guest cart", () => {
    expect(cartBelongsToSomeoneElse({ customer_id: null }, "cus_b")).toBe(false)
    expect(cartBelongsToSomeoneElse({ customer_id: "cus_guest", customer: { has_account: false } }, "cus_b")).toBe(false)
  })
  it("is fine with their own cart, and with a cart that doesn't exist", () => {
    expect(cartBelongsToSomeoneElse({ customer_id: "cus_b", customer: { has_account: true } }, "cus_b")).toBe(false)
    expect(cartBelongsToSomeoneElse(undefined, "cus_b")).toBe(false)
  })
})
