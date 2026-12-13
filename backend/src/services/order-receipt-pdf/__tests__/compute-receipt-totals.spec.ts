import { computeReceiptTotals } from "../service"

// retrieveOrder-shaped input: item unit_price/quantity + shipping_methods.amount
// + summary.raw_current_order_total are the fields it reliably decorates.

describe("computeReceiptTotals", () => {
  it("reads BigNumber-object line values from Medusa 2.21 (order #117)", () => {
    const big = (n: number) => ({ valueOf: () => n })
    const out = computeReceiptTotals({
      id: "o117",
      items: [
        { id: "a", title: "Staple Tee", unit_price: big(32.49), quantity: big(1) },
        { id: "b", title: "Artwork", unit_price: big(30), quantity: big(2) },
      ],
      summary: { raw_current_order_total: { value: 92.49 } },
    })
    expect(out.items?.[0].unit_price).toBeCloseTo(32.49, 2)
    expect(out.item_subtotal).toBeCloseTo(92.49, 2)
    expect(out.gst_included).toBe(true)
    expect(out.tax_total).toBeCloseTo(8.41, 2)
  })

  it("shows a promo code's saving so the lines add up (review 2-26)", () => {
    const out = computeReceiptTotals({
      id: "promo",
      items: [{ id: "li", title: "Staple Tee", unit_price: 20, quantity: 10 }],
      shipping_methods: [{ name: "Standard", amount: 15 }],
      summary: { raw_current_order_total: { value: 180 } },
    })
    expect(out.discount_total).toBeCloseTo(35, 2)
    expect(out.tax_total).toBeCloseTo(16.36, 2)
    expect(Number(out.item_subtotal) + Number(out.shipping_subtotal) - Number(out.discount_total)).toBeCloseTo(
      Number(out.total),
      2
    )
  })

  it("no discount row when the lines already add up", () => {
    const out = computeReceiptTotals({
      id: "plain",
      items: [{ id: "li", title: "Staple Tee", unit_price: 20, quantity: 10 }],
      shipping_methods: [{ name: "Standard", amount: 15 }],
      summary: { raw_current_order_total: { value: 215 } },
    })
    expect(out.discount_total).toBe(0)
  })

  it("treats a pre-GST order's total as GST-inclusive (order #41)", () => {
    const out = computeReceiptTotals({
      id: "o41",
      items: [{ id: "li", title: "Relax Hood", unit_price: 71.38, quantity: 10 }],
      shipping_methods: [{ name: "Standard Shipping (AU)", amount: 20 }],
      summary: { raw_current_order_total: { value: 733.8 } },
    })
    // no GST was added on top → total is GST-inclusive, GST = total / 11
    expect(out.gst_included).toBe(true)
    expect(out.item_subtotal).toBeCloseTo(713.8, 2)
    expect(out.shipping_subtotal).toBeCloseTo(20, 2)
    expect(out.tax_total).toBeCloseTo(66.71, 2)
    expect(out.total).toBeCloseTo(733.8, 2)
    // items + shipping already sum to total (GST embedded, not added)
    expect(Number(out.item_subtotal) + Number(out.shipping_subtotal)).toBeCloseTo(
      Number(out.total),
      2
    )
  })

  it("shows GST added-on-top for a post-24-Jun order (probe: $168.30 order)", () => {
    // Real retrieveOrder shape (probed order #43): top-level total undecorated,
    // total lives in summary.raw_*_order_total, current === original when unrefunded.
    const out = computeReceiptTotals({
      id: "oGST",
      items: [{ id: "a", unit_price: 142, quantity: 1 }],
      shipping_methods: [{ amount: 11 }],
      summary: {
        raw_current_order_total: { value: 168.3 },
        raw_original_order_total: { value: 168.3 },
      },
    })
    expect(out.gst_included).toBe(false)
    expect(out.item_subtotal).toBeCloseTo(142, 2)
    expect(out.shipping_subtotal).toBeCloseTo(11, 2)
    expect(out.tax_total).toBeCloseTo(15.3, 2) // 10% of (142 + 11)
    expect(out.total).toBeCloseTo(168.3, 2)
    // ex-GST lines + GST = total
    expect(
      Number(out.item_subtotal) + Number(out.shipping_subtotal) + Number(out.tax_total)
    ).toBeCloseTo(Number(out.total), 2)
  })

  it("invoices the SALE total via paid_total for a fully-refunded order (#43)", () => {
    // Real probed shape of prod #43: original_order_total AND current_order_total
    // BOTH collapse to 0 on a full refund; paid_total (gross captured) still
    // carries the placed $168.30. The invoice must show that, not the ex-GST $153.
    const out = computeReceiptTotals({
      id: "oRefunded",
      items: [{ id: "a", unit_price: 71, quantity: 2 }],
      shipping_methods: [{ amount: 11 }],
      summary: {
        raw_original_order_total: { value: 0 },
        original_order_total: 0,
        raw_current_order_total: { value: 0 },
        current_order_total: 0,
        raw_paid_total: { value: 168.3 },
        paid_total: 168.3,
        refunded_total: 168.3,
      },
    })
    expect(out.total).toBeCloseTo(168.3, 2)
    expect(out.tax_total).toBeCloseTo(15.3, 2)
    expect(out.gst_included).toBe(false)
  })

  it("derives paid/balance from the payments sum", () => {
    const base = {
      id: "oPartial",
      metadata: { balance_due_at: "2026-08-20T00:00:00.000Z" },
      items: [{ id: "a", unit_price: 100, quantity: 2 }],
      summary: { raw_current_order_total: { value: 220 } },
    }
    // deposit paid, balance owing
    const partial = computeReceiptTotals(base, 100)
    expect(partial.paid_total).toBeCloseTo(100, 2)
    expect(partial.balance_due).toBeCloseTo(120, 2)
    expect(partial.due_at).toBe("2026-08-20T00:00:00.000Z")
    // fully paid (overpay clamps to 0, never negative)
    const paid = computeReceiptTotals(base, 220.004)
    expect(paid.balance_due).toBe(0)
    // unknown payment state → nulls, PDF omits the block
    const unknown = computeReceiptTotals(base)
    expect(unknown.paid_total).toBeNull()
    expect(unknown.balance_due).toBeNull()
    // no payments at all (draft / on-account order) → full balance due
    const unpaid = computeReceiptTotals(base, 0)
    expect(unpaid.paid_total).toBe(0)
    expect(unpaid.balance_due).toBeCloseTo(220, 2)
  })

  it("invoices the CURRENT total after order edits (order #44 regression)", () => {
    // Real probed shape of prod #44 after two confirmed order edits (shirt
    // swap + added $70 embroidery line): current=238.28 is what's owed;
    // original=168.28 is a stale mid-edit value. The old original-first
    // chain printed balance due $28.08 and silently dropped the $70 line.
    const out = computeReceiptTotals(
      {
        id: "oEdited",
        items: [
          { id: "polos", unit_price: 66.55 / 3, quantity: 3 },
          { id: "shirts", unit_price: 36.4, quantity: 2 },
          { id: "emb", unit_price: 63.64, quantity: 1 },
        ],
        shipping_methods: [{ amount: 13.64 }],
        summary: {
          raw_current_order_total: { value: 238.28 },
          current_order_total: 238.28,
          raw_original_order_total: { value: 168.28 },
          original_order_total: 168.28,
          raw_paid_total: { value: 140.2 },
          paid_total: 140.2,
        },
      },
      140.2
    )
    expect(out.total).toBeCloseTo(238.28, 2)
    expect(out.balance_due).toBeCloseTo(98.08, 2)
  })

  it("owes nothing on a cancelled on-account order (test order #142)", () => {
    const base = {
      id: "oCancelled",
      metadata: { balance_due_at: "2026-12-25T00:00:00.000Z" },
      items: [{ id: "a", unit_price: 75.9, quantity: 2 }],
      shipping_methods: [{ amount: 19 }],
      summary: { raw_current_order_total: { value: 170.8 } },
    }
    const live = computeReceiptTotals({ ...base, status: "pending" }, 0)
    expect(live.cancelled).toBe(false)
    expect(live.balance_due).toBeCloseTo(170.8, 2)
    expect(live.due_at).toBe("2026-12-25T00:00:00.000Z")

    const out = computeReceiptTotals(
      { ...base, status: "canceled", canceled_at: "2026-11-25T19:10:00.000Z" },
      0
    )
    expect(out.cancelled).toBe(true)
    expect(out.balance_due).toBe(0)
    expect(out.due_at).toBeNull()
    // the sale itself is still documented
    expect(out.total).toBeCloseTo(170.8, 2)
    // unknown payment state stays unknown
    expect(computeReceiptTotals({ ...base, status: "canceled" }).balance_due).toBeNull()
  })

  it("keeps a tax-exempt order at $0 GST", () => {
    const out = computeReceiptTotals({
      id: "oExempt",
      metadata: { tax_exempt: true },
      items: [{ id: "a", unit_price: 100, quantity: 2 }],
      shipping_methods: [{ amount: 10 }],
      summary: { raw_current_order_total: { value: 210 } },
    })
    expect(out.gst_included).toBe(false)
    expect(out.tax_total).toBeCloseTo(0, 2)
  })
})
