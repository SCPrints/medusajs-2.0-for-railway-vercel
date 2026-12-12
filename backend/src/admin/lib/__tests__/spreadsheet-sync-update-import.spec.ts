import { PRODUCT_IMPORT_CSV_HEADERS } from "../product-import-template-csv"
import { parseCsv } from "../csv-import"
import {
  buildBatchUpdatesFromParsedCsv,
  buildVariantGarmentDataByProductId,
  computeProductUpdateColumnCandidates,
  computeProductUpdatePreview,
  findVariantRowForCsvSku,
  parsedCsvHasVariantGarmentSourceRows,
  PRODUCT_UPDATE_BATCH_CHUNK_SIZE,
  PRODUCT_UPDATE_BATCH_CHUNK_SIZE_MEDIA,
  productUpdateBatchChunkSize,
  spreadsheetHeadersIgnoringPatchable,
  validateProductUpdateHeaders,
  VARIANT_GARMENT_METADATA_CSV_KEY,
} from "../spreadsheet-sync-update-import"

const emptyRow = (): Record<string, string> => {
  const r: Record<string, string> = {}
  for (const h of PRODUCT_IMPORT_CSV_HEADERS) {
    r[h.toLowerCase()] = ""
  }
  return r
}

const buildCsv = (rows: Record<string, string>[]): string => {
  const lines = [PRODUCT_IMPORT_CSV_HEADERS.join(",")]
  for (const row of rows) {
    lines.push(PRODUCT_IMPORT_CSV_HEADERS.map((h) => row[h.toLowerCase()] ?? "").join(","))
  }
  return lines.join("\n")
}

describe("spreadsheet-sync-update-import", () => {
  it("productUpdateBatchChunkSize uses smaller batches for the variant image column", () => {
    expect(productUpdateBatchChunkSize(["product title"])).toBe(PRODUCT_UPDATE_BATCH_CHUNK_SIZE)
    expect(productUpdateBatchChunkSize([VARIANT_GARMENT_METADATA_CSV_KEY])).toBe(
      PRODUCT_UPDATE_BATCH_CHUNK_SIZE_MEDIA
    )
  })

  it("validateProductUpdateHeaders requires product id column", () => {
    const parsed = parseCsv("Product Handle,Variant SKU\nfoo,bar")
    expect(validateProductUpdateHeaders(parsed)).toContain("product id")
  })

  it("computeProductUpdatePreview errors when product id missing on a row", () => {
    const r = emptyRow()
    r["product title"] = "T"
    r["variant sku"] = "SKU"
    const parsed = parseCsv(buildCsv([r]))
    const p = computeProductUpdatePreview(parsed)
    expect(p.validationErrors.some((e) => e.includes("Product Id"))).toBe(true)
  })

  it("buildBatchUpdatesFromParsedCsv builds patch from first row per product id", () => {
    const r1 = emptyRow()
    r1["product id"] = "prod_test_1"
    r1["product title"] = "Updated Title"
    r1["product collection id"] = "pcol_x"
    r1["product type id"] = "ptyp_y"
    r1["product tag 1 id"] = "ptag_z"
    r1["variant sku"] = "SKU-A"

    const r2 = emptyRow()
    r2["product id"] = "prod_test_1"
    r2["product title"] = "Ignored second row title"
    r2["variant sku"] = "SKU-B"

    const parsed = parseCsv(buildCsv([r1, r2]))
    const { updates, errors } = buildBatchUpdatesFromParsedCsv(parsed)

    expect(errors.length).toBe(0)
    expect(updates.length).toBe(1)
    expect(updates[0]).toMatchObject({
      id: "prod_test_1",
      title: "Updated Title",
      collection_id: "pcol_x",
      type_id: "ptyp_y",
    })
  })

  it("buildBatchUpdatesFromParsedCsv errors when product has only id", () => {
    const r = emptyRow()
    r["product id"] = "prod_only_id"
    r["variant sku"] = "SKU"
    const parsed = parseCsv(buildCsv([r]))
    const { updates, errors } = buildBatchUpdatesFromParsedCsv(parsed)
    expect(updates.length).toBe(0)
    expect(errors.some((e) => e.includes("no non-empty"))).toBe(true)
  })

  it("buildBatchUpdatesFromParsedCsv only applies selected columns", () => {
    const r = emptyRow()
    r["product id"] = "prod_a"
    r["product title"] = "Keep Title"
    r["product subtitle"] = "Sub A"
    r["product collection id"] = "pcol_x"
    r["variant sku"] = "SKU1"
    const parsed = parseCsv(buildCsv([r]))
    const sel = new Set<string>(["product title"])
    const { updates, errors } = buildBatchUpdatesFromParsedCsv(parsed, { enabledCsvKeys: sel })
    expect(errors.length).toBe(0)
    expect(updates.length).toBe(1)
    expect(updates[0]).toEqual({ id: "prod_a", title: "Keep Title" })
  })

  it("buildBatchUpdatesFromParsedCsv rejects empty column selection", () => {
    const r = emptyRow()
    r["product id"] = "prod_a"
    r["product title"] = "T"
    r["variant sku"] = "S"
    const parsed = parseCsv(buildCsv([r]))
    const { updates, errors } = buildBatchUpdatesFromParsedCsv(parsed, { enabledCsvKeys: new Set() })
    expect(updates.length).toBe(0)
    expect(errors.some((e) => e.includes("Select at least one"))).toBe(true)
  })

  it("computeProductUpdateColumnCandidates counts first row per Product Id only", () => {
    const r1 = emptyRow()
    r1["product id"] = "prod_1"
    r1["product title"] = "T1"
    r1["variant sku"] = "A"

    const r2 = emptyRow()
    r2["product id"] = "prod_2"
    r2["product title"] = "T2"
    r2["product subtitle"] = "Second row subtitle only"
    r2["variant sku"] = "B"

    const parsed = parseCsv(buildCsv([r1, r2]))
    const cand = computeProductUpdateColumnCandidates(parsed)
    const title = cand.find((c) => c.csvKey === "product title")
    const sub = cand.find((c) => c.csvKey === "product subtitle")
    expect(title?.affectedProductCount).toBe(2)
    expect(sub?.affectedProductCount).toBe(1)
  })

  describe("never writes images, thumbnail, tags or sales channels (13 Dec 2026)", () => {
    it("a full export row patches the plain fields only, even with every column enabled", () => {
      const r = emptyRow()
      r["product id"] = "prod_g1"
      r["product title"] = "T"
      r["product thumbnail"] = "https://cdn.example.com/t.jpg"
      r["product image 1 url"] = "https://cdn.example.com/a.jpg"
      r["product image 2 url"] = "https://cdn.example.com/b.jpg"
      r["product tag 1 id"] = "ptag_z"
      r["product sales channel 1 id"] = "sc_1"
      r["variant sku"] = "SKU"
      const parsed = parseCsv(buildCsv([r]))
      const every = new Set(computeProductUpdateColumnCandidates(parsed).map((c) => c.csvKey))
      const { updates, errors } = buildBatchUpdatesFromParsedCsv(parsed, { enabledCsvKeys: every })
      expect(errors.length).toBe(0)
      expect(updates).toEqual([{ id: "prod_g1", title: "T" }])
      expect(buildBatchUpdatesFromParsedCsv(parsed).updates).toEqual([{ id: "prod_g1", title: "T" }])
    })

    it("spreadsheetHeadersIgnoringPatchable consumes the two image source headers (not listed as ignored extras)", () => {
      const r = emptyRow()
      r["product id"] = "prod_g6"
      r["product image 1 url"] = "https://cdn.example.com/a.jpg"
      r["product image 2 url"] = "https://cdn.example.com/b.jpg"
      r["variant sku"] = "SKU"
      const parsed = parseCsv(buildCsv([r]))
      const extras = spreadsheetHeadersIgnoringPatchable(parsed)
      expect(extras).not.toContain("product image 1 url")
      expect(extras).not.toContain("product image 2 url")
    })
  })

  describe("variant garment metadata (per-row, PDP)", () => {
    it("buildBatchUpdatesFromParsedCsv yields no product patches when only variant garment column is selected", () => {
      const r1 = emptyRow()
      r1["product id"] = "prod_v1"
      r1["variant sku"] = "SKU-A"
      r1["product image 1 url"] = "https://cdn.example.com/a.jpg"
      r1["variant option 1 name"] = "Size"
      r1["variant option 1 value"] = "M"
      r1["variant title"] = "M / Navy"

      const r2 = emptyRow()
      r2["product id"] = "prod_v1"
      r2["variant sku"] = "SKU-B"
      r2["product image 1 url"] = "https://cdn.example.com/b.jpg"
      r2["variant option 1 value"] = "L"
      r2["variant title"] = "L / Navy"

      const parsed = parseCsv(buildCsv([r1, r2]))
      const { updates, errors } = buildBatchUpdatesFromParsedCsv(parsed, {
        enabledCsvKeys: new Set([VARIANT_GARMENT_METADATA_CSV_KEY]),
      })
      expect(errors.length).toBe(0)
      expect(updates.length).toBe(0)
    })

    it("buildVariantGarmentDataByProductId collects last row per SKU and merges colour", () => {
      const r1 = emptyRow()
      r1["product id"] = "prod_v2"
      r1["variant sku"] = "SKU-X"
      r1["product image 1 url"] = "https://cdn.example.com/first.jpg"
      r1["variant option 2 name"] = "Colour"
      r1["variant option 2 value"] = "Red"

      const r2 = emptyRow()
      r2["product id"] = "prod_v2"
      r2["variant sku"] = "SKU-X"
      r2["product image 1 url"] = "https://cdn.example.com/second.jpg"
      r2["product image 2 url"] = "https://cdn.example.com/back.jpg"
      r2["variant option 2 value"] = "Red"

      const parsed = parseCsv(buildCsv([r1, r2]))
      const { byProduct, errors } = buildVariantGarmentDataByProductId(parsed, new Set([VARIANT_GARMENT_METADATA_CSV_KEY]))
      expect(errors.length).toBe(0)
      const m = byProduct.get("prod_v2")
      expect(m?.size).toBe(1)
      expect(m?.get("SKU-X")).toMatchObject({
        front: "https://cdn.example.com/second.jpg",
        back: "https://cdn.example.com/back.jpg",
        color: "Red",
      })
    })

    it("computeProductUpdateColumnCandidates includes variant garment when gallery + variant sku headers exist", () => {
      const r = emptyRow()
      r["product id"] = "prod_v3"
      r["variant sku"] = "S"
      r["product image 1 url"] = "https://cdn.example.com/a.jpg"
      const parsed = parseCsv(buildCsv([r]))
      const cand = computeProductUpdateColumnCandidates(parsed)
      const vg = cand.find((c) => c.csvKey === VARIANT_GARMENT_METADATA_CSV_KEY)
      expect(vg).toBeTruthy()
      expect(vg?.affectedProductCount).toBe(1)
    })

    it("parsedCsvHasVariantGarmentSourceRows is true when any row has sku + image url", () => {
      const r = emptyRow()
      r["product id"] = "p"
      r["variant sku"] = "ABC"
      r["product image 1 url"] = "https://x.com/a.jpg"
      const parsed = parseCsv(buildCsv([r]))
      expect(parsedCsvHasVariantGarmentSourceRows(parsed)).toBe(true)
    })

    it("findVariantRowForCsvSku matches case-insensitively", () => {
      const variants = [{ id: "v1", sku: "5001-LGREY-F-XS" }]
      expect(findVariantRowForCsvSku(variants, "5001-lgrey-f-xs")?.id).toBe("v1")
      expect(findVariantRowForCsvSku(variants, "5001-LGREY-F-XS")?.id).toBe("v1")
    })
  })

  describe("supplier + dimensions patches", () => {
    it("patches product dimensions when length/width/height columns are enabled", () => {
      const r = emptyRow()
      r["product id"] = "prod_dim"
      r["product length"] = "30"
      r["product width"] = "20.5"
      r["product height"] = "5"
      r["variant sku"] = "SKU"

      const parsed = parseCsv(buildCsv([r]))
      const { updates, errors } = buildBatchUpdatesFromParsedCsv(parsed, {
        enabledCsvKeys: new Set(["product length", "product width", "product height"]),
      })
      expect(errors.length).toBe(0)
      expect(updates[0]).toEqual({
        id: "prod_dim",
        length: 30,
        width: 20.5,
        height: 5,
      })
    })

    it("ignores non-numeric / blank dimension cells", () => {
      const r = emptyRow()
      r["product id"] = "prod_dim_bad"
      r["product length"] = "abc"
      r["product width"] = ""
      r["product height"] = "10"
      r["product title"] = "Keep"
      r["variant sku"] = "SKU"

      const parsed = parseCsv(buildCsv([r]))
      const { updates, errors } = buildBatchUpdatesFromParsedCsv(parsed, {
        enabledCsvKeys: new Set([
          "product title",
          "product length",
          "product width",
          "product height",
        ]),
      })
      expect(errors.length).toBe(0)
      expect(updates[0]).toEqual({ id: "prod_dim_bad", title: "Keep", height: 10 })
    })

    it("emits brand cell as a side effect when product brand column is enabled", () => {
      const headers = [...PRODUCT_IMPORT_CSV_HEADERS]
      const lines = [
        headers.join(","),
        [...headers]
          .map((h) => {
            if (h === "Product Id") return "prod_br"
            if (h === "Variant SKU") return "SKU"
            if (h === "Product Brand") return "Biz Collection"
            return ""
          })
          .join(","),
      ]
      const parsed = parseCsv(lines.join("\n"))
      const { updates, errors, brandValueByProductId } = buildBatchUpdatesFromParsedCsv(parsed, {
        enabledCsvKeys: new Set(["product brand"]),
      })
      expect(errors.length).toBe(0)
      /** Brand never goes onto patch.metadata — it's a side-channel value linked separately. */
      expect(updates).toEqual([])
      expect(brandValueByProductId.get("prod_br")).toBe("Biz Collection")
    })

    it("falls back to the legacy 'Product Supplier' header when 'Product Brand' is missing", () => {
      const headers = [...PRODUCT_IMPORT_CSV_HEADERS, "Product Supplier"]
      const lines = [
        headers.join(","),
        [...headers]
          .map((h) => {
            if (h === "Product Id") return "prod_legacy"
            if (h === "Variant SKU") return "SKU"
            if (h === "Product Supplier") return "DNC Workwear"
            return ""
          })
          .join(","),
      ]
      const parsed = parseCsv(lines.join("\n"))
      const { brandValueByProductId } = buildBatchUpdatesFromParsedCsv(parsed, {
        enabledCsvKeys: new Set(["product brand"]),
      })
      expect(brandValueByProductId.get("prod_legacy")).toBe("DNC Workwear")
    })

    it("computeProductUpdateColumnCandidates surfaces dimension + brand columns when present", () => {
      const headers = [...PRODUCT_IMPORT_CSV_HEADERS]
      const dataRow = headers
        .map((h) => {
          if (h === "Product Id") return "prod_can"
          if (h === "Variant SKU") return "SKU"
          if (h === "Product Length") return "30"
          if (h === "Product Width") return "20"
          if (h === "Product Height") return "5"
          if (h === "Product Brand") return "AS Colour"
          return ""
        })
        .join(",")
      const parsed = parseCsv(`${headers.join(",")}\n${dataRow}`)
      const cand = computeProductUpdateColumnCandidates(parsed)
      const keys = new Set(cand.map((c) => c.csvKey))
      expect(keys.has("product length")).toBe(true)
      expect(keys.has("product width")).toBe(true)
      expect(keys.has("product height")).toBe(true)
      expect(keys.has("product brand")).toBe(true)
    })
  })
})
