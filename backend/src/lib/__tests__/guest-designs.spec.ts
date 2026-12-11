import {
  claimGuestDesigns,
  GUEST_DESIGNS_PER_EMAIL_PER_DAY,
  GUEST_DESIGNS_PER_IP_PER_HOUR,
  guestDesignUrl,
  guestKeyMatches,
  guestSendBlocked,
  newGuestKey,
} from "../guest-designs"

describe("guest design link key", () => {
  it("opens with its own key only", () => {
    const { key, hash } = newGuestKey()
    expect(guestKeyMatches(hash, key)).toBe(true)
    expect(guestKeyMatches(hash, key + "x")).toBe(false)
    expect(guestKeyMatches(hash, newGuestKey().key)).toBe(false)
    expect(guestKeyMatches(hash, undefined)).toBe(false)
    expect(guestKeyMatches(null, key)).toBe(false)
    expect(hash).not.toContain(key)
  })
})

describe("guestDesignUrl", () => {
  const env = { ...process.env }
  afterEach(() => (process.env = { ...env }))

  it("points at the garment page with the design and key", () => {
    process.env.STOREFRONT_URL = "https://www.scprints.com.au/"
    process.env.STOREFRONT_DEFAULT_COUNTRY_CODE = "au"
    expect(guestDesignUrl("as-colour-staple-tee-5001", "gdes_1", "k+/=")).toBe(
      "https://www.scprints.com.au/au/products/as-colour-staple-tee-5001?design=gdes_1&key=k%2B%2F%3D"
    )
  })

  it("is null without a shop address", () => {
    delete process.env.STOREFRONT_URL
    expect(guestDesignUrl("tee", "gdes_1", "k")).toBeNull()
  })
})

describe("guestSendBlocked", () => {
  it("lets the first sends through and stops at the caps", () => {
    expect(guestSendBlocked(0, 0)).toBeNull()
    expect(guestSendBlocked(GUEST_DESIGNS_PER_EMAIL_PER_DAY - 1, GUEST_DESIGNS_PER_IP_PER_HOUR - 1)).toBeNull()
    expect(guestSendBlocked(GUEST_DESIGNS_PER_EMAIL_PER_DAY, 0)).toMatch(/this address today/)
    expect(guestSendBlocked(0, GUEST_DESIGNS_PER_IP_PER_HOUR)).toMatch(/last hour/)
  })
})

describe("claimGuestDesigns", () => {
  const guest = {
    id: "gdes_1",
    name: "Staple Tee · 12 Dec 2026",
    thumbnail_url: null,
    base_product_id: "prod_1",
    base_variant_id: "variant_1",
    customizer_metadata: { version: 2 },
  }
  const scopeFor = (customer: any) => {
    const designs = {
      listGuestDesigns: jest.fn(async () => [guest]),
      createDesigns: jest.fn(async (rows: any[]) => rows.map((r, i) => ({ ...r, id: `des_${i}` }))),
      updateGuestDesigns: jest.fn(async () => undefined),
    }
    const customers = {
      retrieveCustomer: jest.fn(async () => customer),
      listCustomers: jest.fn(async () => [customer]),
    }
    return { designs, scope: { resolve: (name: string) => (name === "designs" ? designs : customers) } }
  }

  it("copies a confirmed customer's guest designs into their designs", async () => {
    const { designs, scope } = scopeFor({ id: "cus_1", email: "Pat@Example.com", has_account: true, metadata: {} })
    expect(await claimGuestDesigns(scope, "cus_1")).toBe(1)
    expect(designs.listGuestDesigns).toHaveBeenCalledWith({ email: "pat@example.com", claimed_design_id: null }, { take: 50 })
    expect(designs.createDesigns).toHaveBeenCalledWith([
      expect.objectContaining({ customer_id: "cus_1", name: guest.name, customizer_metadata: { version: 2 } }),
    ])
    expect(designs.updateGuestDesigns).toHaveBeenCalledWith({ id: "gdes_1", claimed_design_id: "des_0" })
  })

  it("leaves them alone while the account's email is unconfirmed", async () => {
    const { designs, scope } = scopeFor({
      id: "cus_1",
      email: "pat@example.com",
      has_account: true,
      metadata: { email_verification_required: true },
    })
    expect(await claimGuestDesigns(scope, "cus_1")).toBe(0)
    expect(designs.createDesigns).not.toHaveBeenCalled()
  })
})
