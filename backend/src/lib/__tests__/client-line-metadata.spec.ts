import {
  allowlistClientLineMetadata,
  isFixedPriceLine,
  stripServerTrustMetadata,
} from "../client-line-metadata"
import { stripLineItemTrustMetadataMiddleware } from "../../api/middlewares/strip-line-item-trust-metadata"

const poisoned = () => ({
  customizerDesign: {
    artifacts: [{ side: "front", print_size_id: "up_to_a6" }],
    pricing: {
      client: { estimate: 30 },
      server: { garment_unit_major: 0.01, print_size_id: "up_to_a6" },
    },
  },
  product_handle: "staple-tee",
  quote_locked_price: true,
  price_override: { by: "attacker", reason: "lol" },
  decorationDesign: { stitches: 1 },
  vectorization_for_order: true,
  dtfGangsheetSheetSize: "30cm × 40cm",
})

describe("allowlistClientLineMetadata (scp add descriptor)", () => {
  it("keeps customizerDesign + owned keys, drops the rest, and removes pricing.server", () => {
    const { metadata, dropped } = allowlistClientLineMetadata(poisoned())
    expect(metadata.customizerDesign).toEqual({
      artifacts: [{ side: "front", print_size_id: "up_to_a6" }],
      pricing: { client: { estimate: 30 } },
    })
    expect(metadata.product_handle).toBe("staple-tee")
    for (const k of ["quote_locked_price", "price_override", "decorationDesign", "vectorization_for_order", "dtfGangsheetSheetSize"]) {
      expect(metadata).not.toHaveProperty(k)
    }
    expect(dropped.sort()).toEqual(
      ["decorationDesign", "dtfGangsheetSheetSize", "price_override", "quote_locked_price", "vectorization_for_order"].sort()
    )
  })

  it("keeps the bundle and group-order display keys; the pack-discount ids come via server_metadata", () => {
    const { metadata, dropped } = allowlistClientLineMetadata({
      bundle_id: "b1",
      bundle_item_id: "bi1",
      artwork_url: "https://r2/a.png",
      printNotes: "left chest",
      group_order_id: "go1",
      group_order_participants: [{ id: "p1" }],
    })
    expect(dropped.sort()).toEqual(["bundle_id", "bundle_item_id"])
    expect(Object.keys(metadata).sort()).toEqual(
      ["artwork_url", "group_order_id", "group_order_participants", "printNotes"].sort()
    )
  })

  it("tolerates missing / non-object metadata", () => {
    expect(allowlistClientLineMetadata(undefined)).toEqual({ metadata: {}, dropped: [] })
    expect(allowlistClientLineMetadata("nope")).toEqual({ metadata: {}, dropped: [] })
  })
})

describe("stripServerTrustMetadata (core line-items routes)", () => {
  it("deletes only the trust keys and pricing.server", () => {
    const out = stripServerTrustMetadata(poisoned())!
    expect(out).not.toHaveProperty("quote_locked_price")
    expect(out).not.toHaveProperty("price_override")
    expect(out).not.toHaveProperty("decorationDesign")
    expect((out.customizerDesign as any).pricing).toEqual({ client: { estimate: 30 } })
    expect(out.vectorization_for_order).toBe(true)
    expect(out.dtfGangsheetSheetSize).toBe("30cm × 40cm")
  })

  it("drops a line weight a shopper sends (it would set the shipping price)", () => {
    expect(stripServerTrustMetadata({ weight_grams: 1, note: "x" })).toEqual({ note: "x" })
    expect(allowlistClientLineMetadata({ weight_grams: 1 }).metadata).toEqual({})
  })

  it("returns undefined for non-object metadata", () => {
    expect(stripServerTrustMetadata(undefined)).toBeUndefined()
    expect(stripServerTrustMetadata(null)).toBeUndefined()
  })
})

describe("stripLineItemTrustMetadataMiddleware", () => {
  it("strips req.body.metadata and req.validatedBody.metadata, then calls next", () => {
    const req: any = {
      body: { variant_id: "v1", quantity: 2, metadata: poisoned() },
      validatedBody: { variant_id: "v1", quantity: 2, metadata: poisoned() },
    }
    const next = jest.fn()

    stripLineItemTrustMetadataMiddleware(req, {} as any, next)

    for (const b of [req.body, req.validatedBody]) {
      expect(b.metadata).not.toHaveProperty("quote_locked_price")
      expect(b.metadata).not.toHaveProperty("price_override")
      expect(b.metadata).not.toHaveProperty("decorationDesign")
      expect(b.metadata.customizerDesign.pricing).not.toHaveProperty("server")
      expect(b.metadata.vectorization_for_order).toBe(true)
      expect(b.quantity).toBe(2)
    }
    expect(next).toHaveBeenCalledTimes(1)
  })

  it("strips every line of a new cart (POST /store/carts items[])", () => {
    const req: any = {
      body: { region_id: "r1", items: [{ variant_id: "v1", quantity: 1, metadata: poisoned() }, { variant_id: "v2", quantity: 1 }] },
    }
    const next = jest.fn()
    stripLineItemTrustMetadataMiddleware(req, {} as any, next)
    const meta = req.body.items[0].metadata
    expect(meta).not.toHaveProperty("price_override")
    expect(meta).not.toHaveProperty("decorationDesign")
    expect(meta.customizerDesign.pricing).not.toHaveProperty("server")
    expect(req.body.items[1]).toEqual({ variant_id: "v2", quantity: 1 })
    expect(next).toHaveBeenCalledTimes(1)
  })

  it("leaves a body without metadata alone", () => {
    const req: any = { body: { quantity: 3 } }
    const next = jest.fn()
    stripLineItemTrustMetadataMiddleware(req, {} as any, next)
    expect(req.body).toEqual({ quantity: 3 })
    expect(next).toHaveBeenCalledTimes(1)
  })
})

describe("isFixedPriceLine", () => {
  it("team store, quote, override and embroidery-panel lines are fixed", () => {
    for (const m of [
      { team_store_locked_price: true },
      { quote_locked_price: true },
      { price_override: true },
      { decorationDesign: { method: "embroidery" } },
    ]) {
      expect(isFixedPriceLine(m)).toBe(true)
    }
  })

  it("a normal Studio line is not", () => {
    expect(isFixedPriceLine({ customizerDesign: {}, team_store_locked_price: false })).toBe(false)
    expect(isFixedPriceLine(null)).toBe(false)
  })
})

describe("bundle ids are server-only", () => {
  it("a client can't tag a line into a discounted pack", () => {
    const tagged = { bundle_id: "bun_1", bundle_item_id: "bi_1", bundle_title: "Club pack" }
    expect(stripServerTrustMetadata(tagged)).toEqual({ bundle_title: "Club pack" })
    expect(allowlistClientLineMetadata(tagged).metadata).toEqual({ bundle_title: "Club pack" })
  })
})
