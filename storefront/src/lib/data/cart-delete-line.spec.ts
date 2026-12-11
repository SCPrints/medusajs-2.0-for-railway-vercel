const deleteLine = jest.fn()
jest.mock("@lib/config", () => ({ MEDUSA_BACKEND_URL: "http://backend", sdk: { store: { cart: { deleteLineItem: (...a: unknown[]) => deleteLine(...a) } } } }))
jest.mock("./cookies", () => ({ getAuthHeaders: async () => ({}), getCartId: async () => "cart_1", removeCartId: jest.fn(), setCartId: jest.fn() }))
jest.mock("./products", () => ({ getProductsById: jest.fn() }))
jest.mock("./regions", () => ({ getRegion: jest.fn() }))
jest.mock("./team-stores", () => ({ getTeamStorePassword: jest.fn() }))
jest.mock("@lib/util/lead-relay", () => ({ leadRelayHeaders: async () => ({}) }))
jest.mock("next/cache", () => ({ revalidateTag: jest.fn(), updateTag: jest.fn() }))
jest.mock("next/navigation", () => ({ redirect: jest.fn() }))

import { updateTag } from "next/cache"
import { deleteLineItem } from "./cart"

const fetchError = (status: number, message: string) => Object.assign(new Error(message), { status, statusText: "" })

describe("deleteLineItem", () => {
  beforeEach(() => jest.clearAllMocks())

  it("a line that's already gone counts as deleted (a second save of a Studio edit)", async () => {
    deleteLine.mockRejectedValueOnce(fetchError(404, "Line item with id: cali_1 was not found."))
    await expect(deleteLineItem("cali_1")).resolves.toBeUndefined()
    expect(updateTag).toHaveBeenCalledWith("cart")
  })

  it("any other failure still throws", async () => {
    deleteLine.mockRejectedValueOnce(fetchError(500, "Database unavailable"))
    await expect(deleteLineItem("cali_1")).rejects.toThrow("Database unavailable")
  })
})
