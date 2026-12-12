import { buildBundleLineMetadata } from "../../../lib/bundle-lines"
import { recomputeScpCartPricingPure } from "../../../lib/recompute-scp-cart-pricing"
import { priceStudioLinesTogether, type POSLineItemInput } from "../checkout"

// A printed tee line as the POS items route stores it (server block included).
const { metadata: base } = buildBundleLineMetadata({
  bundle: { id: "b", handle: "h", title: "t" },
  item: {
    id: "i",
    label: "Tee",
    decoration_type: "print",
    print_positions: { positions: [{ side: "front", method: "print", size_id: "up_to_a4" }] },
  } as any,
  productHandle: "tee",
  artworkUrl: "https://cdn/logo.png",
  notes: null,
  addToken: "tok",
})
const metadata = {
  ...base,
  customizerDesign: {
    ...(base.customizerDesign as object),
    pricing: { server: { print_size_id: "up_to_a4", garment_unit_major: 20 } },
  },
}
const priceAt = (quantity: number) =>
  recomputeScpCartPricingPure([{ id: "x", quantity, unit_price: 0, metadata, variant: { metadata: null } }], null).prices.get("x")!

const container: any = {
  resolve: () => ({ graph: async () => ({ data: [] }) }),
}
const studio = (variant_id: string): POSLineItemInput => ({
  kind: "customizer",
  variant_id,
  product_id: "p",
  product_title: "Tee",
  variant_title: variant_id,
  quantity: 4,
  unit_price_cents: Math.round(priceAt(4) * 100),
  metadata,
})

describe("priceStudioLinesTogether", () => {
  it("prices 5 sizes x 4 at the 20-unit tier, not each size's 4", async () => {
    expect(priceAt(20)).toBeLessThan(priceAt(4))
    const sizes = ["S", "M", "L", "XL", "2XL"].map(studio)
    const plain: POSLineItemInput = { ...studio("blank"), kind: "standard", unit_price_cents: 1234, metadata: {} }
    const out = await priceStudioLinesTogether(container, [...sizes, plain], null)
    for (const line of out.slice(0, 5)) expect(line.unit_price_cents).toBe(Math.round(priceAt(20) * 100))
    expect(out[5].unit_price_cents).toBe(1234)
  })

  it("a line whose quantity staff changed after adding is priced at the new quantity", async () => {
    const [out] = await priceStudioLinesTogether(container, [{ ...studio("S"), quantity: 12 }], null)
    expect(out.unit_price_cents).toBe(Math.round(priceAt(12) * 100))
  })
})
