import { createPaymentLink, deactivatePaymentLink } from "../create-link"
import {
  closeLinksForCancelledOrder,
  isOrderFullyPaid,
  linksToClose,
  replaceStaleAmountLinks,
  staleAmountLinks,
} from "../close-paid-links"

jest.mock("../create-link", () => ({ createPaymentLink: jest.fn(), deactivatePaymentLink: jest.fn() }))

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

describe("staleAmountLinks", () => {
  const link = (id: string, scenario: string, amount: unknown, status = "open") => ({ id, scenario, amount, status })

  it("switches off the full link still charging the old total (order #184: $96.59 → $81.59 owing)", () => {
    expect(staleAmountLinks([link("a", "full", "96.59")], 8159)).toEqual(["a"])
  })

  it("keeps a link that already charges what's owed, and deposit / manual links staff set", () => {
    const links = [link("a", "full", { value: "81.59" }), link("d", "deposit", 40), link("m", "manual", 10), link("p", "full", 96.59, "paid")]
    expect(staleAmountLinks(links, 8159)).toEqual([])
  })

  it("catches a stale balance link too", () => {
    expect(staleAmountLinks([link("b", "balance", 25)], 4000)).toEqual(["b"])
  })
})

describe("replaceStaleAmountLinks", () => {
  const container = (links: any[], summary: Record<string, unknown>) => {
    const locked: string[] = []
    const services: Record<string, any> = {
      locking: { execute: (key: string, job: () => Promise<unknown>) => (locked.push(key), job()) },
      stripe_payment_link: { listStripePaymentLinks: async () => links },
      order: { retrieveOrder: async () => ({ id: "order_1", display_id: 184, currency_code: "aud", summary }) },
    }
    return { locked, resolve: (key: string) => services[key] } as any
  }
  beforeEach(() => jest.clearAllMocks())

  it("switches off the $96.59 link and opens one for $81.59 (order #184), under a per-order lock", async () => {
    const c = container([{ id: "spl_1", status: "open", scenario: "full", amount: "96.59", quote_id: "qt_1" }], { current_order_total: 81.59, paid_total: 0 })
    expect(await replaceStaleAmountLinks(c, "order_1")).toBe(1)
    expect(c.locked).toEqual(["pay-link:order_1"])
    expect(deactivatePaymentLink).toHaveBeenCalledWith(c, "spl_1")
    expect(createPaymentLink).toHaveBeenCalledWith(c, {
      amountCents: 8159, currency: "aud", scenario: "full", label: "Order #184", orderId: "order_1", quoteId: "qt_1",
    })
  })

  it("asks for the balance once something is paid", async () => {
    const c = container([{ id: "spl_1", status: "open", scenario: "full", amount: 145 }], { current_order_total: 145, paid_total: 120 })
    await replaceStaleAmountLinks(c, "order_1")
    expect(createPaymentLink).toHaveBeenCalledWith(c, expect.objectContaining({ amountCents: 2500, scenario: "balance", label: "Balance — Order #184" }))
  })

  it("touches nothing when the open link already matches, or there is no link", async () => {
    expect(await replaceStaleAmountLinks(container([{ id: "spl_1", status: "open", scenario: "full", amount: 81.59 }], { current_order_total: 81.59 }), "order_1")).toBe(0)
    expect(await replaceStaleAmountLinks(container([], { current_order_total: 81.59 }), "order_1")).toBe(0)
    expect(deactivatePaymentLink).not.toHaveBeenCalled()
    expect(createPaymentLink).not.toHaveBeenCalled()
  })
})

describe("closeLinksForCancelledOrder", () => {
  const scope = (quoteId: string | null) => {
    const logger = { error: jest.fn() }
    const list = jest.fn(async (filter: any) => (filter.order_id ? [{ id: "spl_1" }, { id: "spl_2" }] : [{ id: "spl_2" }, { id: "spl_q" }]))
    const retrieveOrder = jest.fn(async () => ({ metadata: quoteId ? { quote_id: quoteId } : {} }))
    const resolve = (key: string) =>
      key === "order" ? { retrieveOrder } : key === "logger" ? logger : { listStripePaymentLinks: list }
    return { resolve, list, logger } as any
  }
  beforeEach(() => (deactivatePaymentLink as jest.Mock).mockReset())

  it("switches off the order's links and its quote's, once each", async () => {
    expect(await closeLinksForCancelledOrder(scope("qt_1"), "order_1")).toBe(3)
    expect((deactivatePaymentLink as jest.Mock).mock.calls.map((call) => call[1])).toEqual(["spl_1", "spl_2", "spl_q"])
  })

  it("only looks at the order when there is no quote, and carries on past a failure", async () => {
    ;(deactivatePaymentLink as jest.Mock).mockRejectedValueOnce(new Error("Stripe down"))
    const c = scope(null)
    expect(await closeLinksForCancelledOrder(c, "order_1")).toBe(1)
    expect(c.list).toHaveBeenCalledTimes(1)
    expect(c.logger.error).toHaveBeenCalledWith(expect.stringContaining("still live"))
  })
})
