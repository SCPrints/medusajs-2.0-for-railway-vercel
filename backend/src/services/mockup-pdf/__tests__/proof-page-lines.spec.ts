import { isProofPageLine } from "../service"

// Review 2-29: garments converted with "sizes to come" were dropped from the proof PDF.
describe("isProofPageLine", () => {
  it("keeps garments, including ones still waiting on sizes", () => {
    expect(isProofPageLine({ metadata: { customizerDesign: {} } })).toBe(true)
    expect(
      isProofPageLine({ metadata: { quote_custom_line: true, sizes_pending: { colour: "Black" }, customizerDesign: {} } })
    ).toBe(true)
  })

  it("leaves out quote fee lines", () => {
    expect(isProofPageLine({ metadata: { quote_custom_line: true } })).toBe(false)
  })
})
