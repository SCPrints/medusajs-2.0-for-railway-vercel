// Review 2-19: POS orders named the studio owner as the customer.
import { buildStudioAddress, posAddress } from "../checkout"

const studio = buildStudioAddress()

const containerWith = (customer: any) =>
  ({
    resolve: () => ({
      retrieveCustomer: async () => {
        if (!customer) throw new Error("not found")
        return customer
      },
    }),
  }) as any

describe("posAddress", () => {
  it("keeps the studio's address but never its owner's name, company or phone", async () => {
    const a = await posAddress(containerWith(null), null)
    expect(a.address_1).toBe(studio.address_1)
    expect(a).not.toHaveProperty("first_name")
    expect(a).not.toHaveProperty("last_name")
    expect(a).not.toHaveProperty("company")
    expect(a).not.toHaveProperty("phone")
  })

  it("puts the sale's customer's own name on it", async () => {
    const a = await posAddress(containerWith({ first_name: "Jane", last_name: "Doe", company_name: "Doe Plumbing" }), "cus_1")
    expect(a).toMatchObject({ first_name: "Jane", last_name: "Doe", company: "Doe Plumbing", address_1: studio.address_1 })
  })

  it("a failed customer lookup still keeps the studio's name off", async () => {
    const a = await posAddress(containerWith(null), "cus_gone")
    expect(a).not.toHaveProperty("first_name")
  })
})
