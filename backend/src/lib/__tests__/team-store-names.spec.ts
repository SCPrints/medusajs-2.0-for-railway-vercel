import { sampleBlockReason } from "../sample-line"
import { designPrintAreas, namedLineUnits, runQuoteLines, summariseRun } from "../team-store"

describe("namedLineUnits (names on garments)", () => {
  it("one line of 1 per name, the unnamed rest together; blanks dropped, names cleaned", () => {
    expect(namedLineUnits(4, ["  J.  SMITH ", "", "K. LEE"], true)).toEqual([
      { quantity: 1, name: "J. SMITH" },
      { quantity: 1, name: "K. LEE" },
      { quantity: 2 },
    ])
  })
  it("ignores names when the item doesn't ask, and never more names than garments", () => {
    expect(namedLineUnits(2, ["A"], false)).toEqual([{ quantity: 2 }])
    expect(namedLineUnits(1, ["A", "B"], true)).toEqual([{ quantity: 1, name: "A" }])
    expect(namedLineUnits(1, ["x".repeat(50)], true)[0].name).toHaveLength(30)
  })
})

describe("names reach the production run", () => {
  const line = (size: string, qty: number, name?: string) => ({
    quantity: qty,
    unit_price: 80,
    title: "Fleece",
    metadata: { team_store_id: "ts", team_store_item_id: "i1", team_store_size: size, ...(name ? { team_store_name: name } : {}) },
  })
  it("lists each size's names on its run line", () => {
    const s = summariseRun("ts", [
      { id: "o1", status: "pending", items: [line("M", 1, "K. LEE"), line("M", 1)] },
      { id: "o2", status: "pending", items: [line("M", 1, "J. SMITH"), line("L", 1)] },
    ])
    expect(s.items[0].sizes).toEqual([{ size: "M", quantity: 3, names: ["J. SMITH", "K. LEE"] }, { size: "L", quantity: 1 }])
    expect(runQuoteLines(s).map((l) => l.description)).toEqual(["Names (M): J. SMITH, K. LEE", null])
  })
})

describe("no samples on team store lines", () => {
  it("blocks the one-garment sample", () => {
    expect(sampleBlockReason({ team_store_id: "ts", customizerDesign: {} }, "Tee")).toMatch(/team store/i)
  })
})

describe("sizeSurcharges (bigger sizes cost more)", () => {
  const { sizeSurcharges } = require("../team-store")
  it("adds each size's marked-up cost over the cheapest size; standard sizes add nothing", () => {
    const prices = new Map([["s", 30.5], ["m", 30.5], ["4xl", 34.1], ["5xl", 36.25]])
    const extra = sizeSurcharges(["s", "m", "4xl", "5xl", "nop"], prices)
    expect([...extra]).toEqual([["s", 0], ["m", 0], ["4xl", 3.6], ["5xl", 5.75], ["nop", 0]])
  })
})

describe("designPrintAreas", () => {
  it("lists each side with its method and size, rounded", () => {
    const design = {
      prints: [
        { side: "front", approxCm: { width: 6.04, height: 9 } },
        { side: "back", approxCm: { width: 24, height: 11.13 } },
        { side: "left_sleeve" },
      ],
      sideDecorationMethods: { front: "embroidery" },
    }
    expect(designPrintAreas(design)).toEqual([
      { side: "front", method: "embroidery", width_cm: 6, height_cm: 9 },
      { side: "back", method: "print", width_cm: 24, height_cm: 11.1 },
    ])
    expect(designPrintAreas(null)).toEqual([])
  })
})
