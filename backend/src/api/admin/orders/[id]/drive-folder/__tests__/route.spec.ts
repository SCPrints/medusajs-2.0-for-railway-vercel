import { buildSuggestedName, collectOrderDriveFiles, nextDriveBatch } from "../route"

describe("buildSuggestedName", () => {
  it("joins company, person, and display id", () => {
    expect(
      buildSuggestedName({
        display_id: 79,
        billing_address: {
          company: "SC PRINTS",
          first_name: "Sean",
          last_name: "Mudie",
        },
      })
    ).toBe("SC PRINTS | Sean Mudie | 79")
  })

  it("drops company when absent", () => {
    expect(
      buildSuggestedName({
        display_id: 12,
        billing_address: { company: "  ", first_name: "Jo", last_name: "Steele" },
      })
    ).toBe("Jo Steele | 12")
  })

  it("falls back to shipping address then email", () => {
    expect(
      buildSuggestedName({
        display_id: 3,
        billing_address: null,
        shipping_address: { company: "ALS" },
        email: "jo@example.com",
      })
    ).toBe("ALS | jo@example.com | 3")
  })
})

describe("collectOrderDriveFiles", () => {
  const design = (over: Record<string, unknown> = {}) => ({
    customizerDesign: {
      type: "fabric_customizer",
      artifacts: [
        {
          side: "front",
          mockupUrl: "https://r2.example/mock-front.png",
          printUrl: "https://r2.example/print-front.png",
        },
      ],
      customerOriginalFiles: [
        {
          url: "https://r2.example/logo.svg",
          fileName: "logo.svg",
          mimeType: "image/svg+xml",
        },
      ],
      group_id: "g1",
      ...over,
    },
  })

  it("collects originals and mockups from a customizer line", () => {
    const files = collectOrderDriveFiles([
      { id: "li_1", product_title: "Heavy Tee", metadata: design() },
    ])
    expect(files).toEqual([
      { url: "https://r2.example/logo.svg", name: "logo.svg", mime: "image/svg+xml", target: "files" },
      {
        url: "https://r2.example/mock-front.png",
        name: "Mockup - Heavy Tee - Front.png",
        mime: "image/png",
        target: "mockups",
      },
    ])
  })

  it("dedupes across size lines sharing one design group", () => {
    const files = collectOrderDriveFiles([
      { id: "li_1", product_title: "Heavy Tee", variant_title: "Black / M", metadata: design() },
      { id: "li_2", product_title: "Heavy Tee", variant_title: "Black / L", metadata: design() },
    ])
    expect(files).toHaveLength(2)
  })

  it("skips data: URLs and lines without customizer metadata", () => {
    const files = collectOrderDriveFiles([
      { id: "li_1", product_title: "Plain Tee", metadata: null },
      {
        id: "li_2",
        product_title: "Heavy Tee",
        metadata: design({
          artifacts: [{ side: "front", mockupUrl: "data:image/png;base64,AAAA" }],
          customerOriginalFiles: [],
        }),
      },
    ])
    expect(files).toEqual([])
  })

  it("suffixes colliding file names", () => {
    const files = collectOrderDriveFiles([
      { id: "li_1", product_title: "Tee", metadata: design() },
      {
        id: "li_2",
        product_title: "Tee",
        metadata: design({
          group_id: "g2",
          artifacts: [],
          customerOriginalFiles: [
            { url: "https://r2.example/other.svg", fileName: "logo.svg", mimeType: "image/svg+xml" },
          ],
        }),
      },
    ])
    expect(files.map((f) => f.name)).toContain("logo (2).svg")
  })

  it("includes revised proofs and dedupes against artifact URLs", () => {
    const files = collectOrderDriveFiles(
      [{ id: "li_1", product_title: "Tee", metadata: design() }],
      [
        {
          side: "front",
          url: "https://r2.example/proof-front.png",
          filename: "proof.png",
          mime_type: "image/png",
        },
        // Same URL as the line's own mockup — must not upload twice.
        { side: "front", url: "https://r2.example/mock-front.png" },
      ]
    )
    expect(files.map((f) => f.name)).toContain("Revised proof - front - proof.png")
    expect(files.filter((f) => f.url === "https://r2.example/mock-front.png")).toHaveLength(1)
  })
})

describe("nextDriveBatch", () => {
  const files = ["a", "b", "c", "d", "e"].map((n) => ({
    url: `https://r2/${n}.png`,
    name: `${n}.png`,
    target: "files" as const,
  }))

  it("takes everything when no limit is given (old single-request behaviour)", () => {
    expect(nextDriveBatch(files)).toEqual({ batch: files, remaining: 0 })
  })

  it("takes at most `limit` and counts what is left", () => {
    const { batch, remaining } = nextDriveBatch(files, [], 3)
    expect(batch.map((f) => f.name)).toEqual(["a.png", "b.png", "c.png"])
    expect(remaining).toBe(2)
  })

  it("skips files that already failed, so a batch of failures can't stall the loop", () => {
    const { batch, remaining } = nextDriveBatch(files, ["https://r2/a.png", "https://r2/b.png"], 2)
    expect(batch.map((f) => f.name)).toEqual(["c.png", "d.png"])
    expect(remaining).toBe(1)
  })
})
