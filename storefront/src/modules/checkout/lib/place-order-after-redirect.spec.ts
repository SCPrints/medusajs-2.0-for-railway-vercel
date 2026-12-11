import { placeOrderAfterRedirect } from "./place-order-after-redirect"

const noSleep = { sleep: async () => {} }

describe("placeOrderAfterRedirect", () => {
  it("stops at the first success (placeOrder redirected)", async () => {
    const placeOrder = jest.fn().mockResolvedValue(undefined)
    expect(await placeOrderAfterRedirect(placeOrder, noSleep)).toBeNull()
    expect(placeOrder).toHaveBeenCalledTimes(1)
  })

  it("tries again while Stripe's notice is still completing the cart", async () => {
    const placeOrder = jest
      .fn()
      .mockResolvedValueOnce({ error: "Cart is already being completed by another request" })
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(undefined)
    expect(await placeOrderAfterRedirect(placeOrder, noSleep)).toBeNull()
    expect(placeOrder).toHaveBeenCalledTimes(3)
  })

  it("gives up after the set number of tries and returns the last error", async () => {
    const sleep = jest.fn(async () => {})
    const placeOrder = jest.fn().mockResolvedValue({ error: "Payment not authorised" })
    expect(await placeOrderAfterRedirect(placeOrder, { tries: 3, waitMs: 10, sleep })).toBe("Payment not authorised")
    expect(placeOrder).toHaveBeenCalledTimes(3)
    expect(sleep).toHaveBeenCalledTimes(2)
  })
})
