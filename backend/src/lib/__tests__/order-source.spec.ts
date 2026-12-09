import { orderSource, orderSourceSubjectTag } from "../order-source"

describe("orderSource", () => {
  it("online store checkout = has a cart", () => {
    expect(orderSource({}, true)).toEqual({ by: "online", label: "Checked out on the online store" })
  })

  it("no cart and no marker = draft order made by staff", () => {
    expect(orderSource({}, false)?.by).toBe("staff")
  })

  it("POS sale is staff", () => {
    expect(orderSource({ pos_session_id: "pos_1" }, false)).toEqual({ by: "staff", label: "POS sale" })
  })

  it("quote: staff convert vs customer accepting online", () => {
    const meta = { source: "quote_convert", quote_public_id: "Q-1042" }
    expect(orderSource({ ...meta, converted_via: "admin" }, false)).toEqual({
      by: "staff",
      label: "Converted from quote Q-1042 in admin",
    })
    expect(orderSource({ ...meta, converted_via: "customer" }, false)).toEqual({
      by: "online",
      label: "Customer accepted quote Q-1042 online",
    })
  })

  it("fulfilment: portal is online, admin entry is staff", () => {
    expect(orderSource({ fulfillment_order: true, source: "portal" }, null)?.by).toBe("online")
    expect(orderSource({ fulfillment_order: true, source: "manual_admin" }, null)?.by).toBe("staff")
  })

  it("unknown cart and no marker = no label rather than a wrong one", () => {
    expect(orderSource({}, null)).toBeNull()
    expect(orderSourceSubjectTag(null)).toBe("")
  })

  it("subject tags", () => {
    expect(orderSourceSubjectTag({ by: "staff", label: "" })).toBe("[Staff] ")
    expect(orderSourceSubjectTag({ by: "online", label: "" })).toBe("[Online] ")
  })
})
