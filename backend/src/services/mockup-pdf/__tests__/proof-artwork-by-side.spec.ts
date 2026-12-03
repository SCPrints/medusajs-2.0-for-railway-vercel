import { proofArtworkBySide } from "../service"

describe("proofArtworkBySide: the 'as it will print' panel follows the newest proof", () => {
  it("uses a proof's artwork even when it was saved without a design (order #154)", () => {
    const meta = {
      revised_proofs: [
        { line_item_id: "li_1", side: "front", url: "https://x/m.jpg", artwork_url: "https://x/new.png", uploaded_at: "2026-12-03T11:17:13Z" },
      ],
    }
    expect(proofArtworkBySide(meta, ["li_1"]).get("front")).toBe("https://x/new.png")
  })

  it("newest proof per side wins, even if it has no artwork file", () => {
    const meta = {
      revised_proofs: [
        { line_item_id: "li_1", side: "front", artwork_url: "https://x/old.png", uploaded_at: "2026-12-01T00:00:00Z" },
        { line_item_id: "li_2", side: "front", artwork_url: "https://x/new.png", uploaded_at: "2026-12-02T00:00:00Z" },
        { line_item_id: "li_1", side: "back", artwork_url: "https://x/back.png", uploaded_at: "2026-12-01T00:00:00Z" },
        { line_item_id: "li_1", side: "back", artwork_url: null, uploaded_at: "2026-12-03T00:00:00Z" },
        { line_item_id: "other", side: "left_sleeve", artwork_url: "https://x/s.png", uploaded_at: "2026-12-03T00:00:00Z" },
      ],
    }
    const out = proofArtworkBySide(meta, ["li_1", "li_2"])
    expect(out.get("front")).toBe("https://x/new.png")
    expect(out.has("back")).toBe(false)
    expect(out.has("left_sleeve")).toBe(false)
  })

  it("no proofs → nothing", () => {
    expect(proofArtworkBySide({}, ["li_1"]).size).toBe(0)
    expect(proofArtworkBySide(null, ["li_1"]).size).toBe(0)
  })
})
