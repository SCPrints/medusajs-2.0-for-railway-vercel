import { isOrderFullyPaid, linksToClose } from "../close-paid-links"

describe("isOrderFullyPaid", () => {
  it("is paid when the paid total covers the order (raw values as Medusa returns them)", () => {
    expect(isOrderFullyPaid({ raw_current_order_total: { value: "515" }, raw_paid_total: { value: "515" } })).toBe(true)
  })
  it("is not paid after a deposit only", () => {
    expect(isOrderFullyPaid({ current_order_total: 840, paid_total: 420 })).toBe(false)
  })
  it("is not paid once the payment was refunded", () => {
    expect(isOrderFullyPaid({ current_order_total: 95, paid_total: 95, refunded_total: 95 })).toBe(false)
  })
  it("is not paid with no summary or a $0 order", () => {
    expect(isOrderFullyPaid(null)).toBe(false)
    expect(isOrderFullyPaid({ current_order_total: 0, paid_total: 0 })).toBe(false)
  })
})

describe("linksToClose", () => {
  const links = [
    { id: "spl_a", stripe_link_id: "plink_a", status: "open" },
    { id: "spl_b", stripe_link_id: "plink_b", status: "open" },
    { id: "spl_c", stripe_link_id: "plink_c", status: "paid" },
  ]
  it("closes every open link when the order was paid another way", () => {
    expect(linksToClose(links, null)).toEqual(["spl_a", "spl_b"])
  })
  it("leaves the link that made this payment to its own webhook", () => {
    expect(linksToClose(links, "plink_a")).toEqual(["spl_b"])
  })
})
