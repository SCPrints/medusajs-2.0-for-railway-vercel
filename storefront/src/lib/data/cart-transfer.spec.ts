const transferCart = jest.fn()
const removeCartId = jest.fn()
jest.mock("@lib/config", () => ({ MEDUSA_BACKEND_URL: "http://backend", sdk: { store: { cart: { transferCart: (...a: unknown[]) => transferCart(...a) } } } }))
jest.mock("./cookies", () => ({ getAuthHeaders: async () => ({}), getCartId: async () => "cart_1", removeCartId: () => removeCartId(), setCartId: jest.fn() }))
jest.mock("./products", () => ({ getProductsById: jest.fn() }))
jest.mock("./regions", () => ({ getRegion: jest.fn() }))
jest.mock("./team-stores", () => ({ getTeamStorePassword: jest.fn() }))
jest.mock("@lib/util/lead-relay", () => ({ leadRelayHeaders: async () => ({}) }))
jest.mock("next/cache", () => ({ revalidateTag: jest.fn(), updateTag: jest.fn() }))
jest.mock("next/navigation", () => ({ redirect: jest.fn() }))

import { transferGuestCartToCustomer } from "./cart"

const fetchError = (status: number, message: string) => Object.assign(new Error(message), { status, statusText: "" })
const auth = { authorization: "Bearer t" }

describe("transferGuestCartToCustomer", () => {
  beforeEach(() => jest.clearAllMocks())

  it("claims the browser's cart for the shopper who just signed in", async () => {
    transferCart.mockResolvedValueOnce({ cart: { id: "cart_1" } })
    await transferGuestCartToCustomer(auth)
    expect(transferCart).toHaveBeenCalledWith("cart_1", {}, auth)
    expect(removeCartId).not.toHaveBeenCalled()
  })

  it("starts a fresh cart when the browser's cart belongs to another account (shared computer)", async () => {
    transferCart.mockRejectedValueOnce(fetchError(403, "This cart belongs to another account."))
    await expect(transferGuestCartToCustomer(auth)).resolves.toBeUndefined()
    expect(removeCartId).toHaveBeenCalled()
  })

  it("keeps the cart when the claim fails for another reason (never blocks sign-in)", async () => {
    transferCart.mockRejectedValueOnce(fetchError(500, "Database unavailable"))
    await expect(transferGuestCartToCustomer(auth)).resolves.toBeUndefined()
    expect(removeCartId).not.toHaveBeenCalled()
  })
})
