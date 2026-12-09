import { designTextLayers, googleFontUrl, isGoogleFont, textColour } from "../design-text-layers"

describe("designTextLayers", () => {
  it("reads typed text and its font per side, including curved and grouped text", () => {
    const design = {
      sideLayouts: [
        // order 171's front, as stored
        { side: "front", objects: [{ type: "IText", text: "Titch", fontFamily: "Pacifico", fontWeight: "normal", fontStyle: "normal", fill: "#111827", charSpacing: 0 }] },
        { side: "back", objects: [
          { type: "Image", src: "https://example.com/a.png" },
          { type: "Text", text: "Curved", fontFamily: "Oswald", fontWeight: "bold", fill: "#fff", path: { type: "Path" } },
          { type: "Group", objects: [{ type: "Textbox", text: "In group", fontFamily: "Anton", fontStyle: "italic", charSpacing: 100 }] },
          { type: "IText", text: "   " },
        ] },
        { side: "left_sleeve", objects: [] },
      ],
    }
    expect(designTextLayers(design)).toEqual([
      { side: "front", text: "Titch", fontFamily: "Pacifico", bold: false, italic: false, fill: "#111827", charSpacing: 0, curved: false },
      { side: "back", text: "Curved", fontFamily: "Oswald", bold: true, italic: false, fill: "#fff", charSpacing: 0, curved: true },
      { side: "back", text: "In group", fontFamily: "Anton", bold: false, italic: true, fill: null, charSpacing: 100, curved: false },
    ])
  })

  it("returns nothing for designs without layouts", () => {
    expect(designTextLayers(null)).toEqual([])
    expect(designTextLayers({ sideLayouts: "x" })).toEqual([])
  })

  it("links Google fonts but not system fonts", () => {
    expect(isGoogleFont("Playfair Display")).toBe(true)
    expect(isGoogleFont("Arial")).toBe(false)
    expect(googleFontUrl("Playfair Display")).toBe("https://fonts.google.com/specimen/Playfair+Display")
  })
})

describe("textColour", () => {
  it("names Studio swatches and flags the text tool's starting colours", () => {
    expect(textColour("#111827")).toEqual({ name: "Ink black", defaultOn: "light" })
    expect(textColour("#FFFFFF")).toEqual({ name: "White", defaultOn: "dark" })
    expect(textColour("#1d4ed8")).toEqual({ name: "Royal blue", defaultOn: null })
    expect(textColour("#123456")).toEqual({ name: "Custom colour", defaultOn: null })
  })
})
