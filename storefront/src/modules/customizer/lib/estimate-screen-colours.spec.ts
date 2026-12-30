import {
  inksForGarment,
  followGarmentDarkness,
  screenConfigsForColours,
  canvasPngForColourCount,
  estimateScreenColoursFromImageData,
  isDarkGarmentColourName,
  quantiseImageDataToColours,
  type ImageDataLike,
} from "./estimate-screen-colours"

/** Build a WxH image where each pixel is picked by a callback. */
const image = (
  width: number,
  height: number,
  pick: (x: number, y: number) => [number, number, number, number]
): ImageDataLike => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pick(x, y)
      const i = (y * width + x) * 4
      data[i] = r
      data[i + 1] = g
      data[i + 2] = b
      data[i + 3] = a
    }
  }
  return { width, height, data }
}

describe("estimateScreenColoursFromImageData", () => {
  it("counts a two-colour flag as 2 spot colours", () => {
    const img = image(40, 40, (x) =>
      x < 20 ? [255, 0, 0, 255] : [255, 255, 255, 255]
    )
    const est = estimateScreenColoursFromImageData(img)
    expect(est.colours).toBe(2)
    expect(est.printable).toBe(true)
  })

  it("ignores transparent background entirely", () => {
    const img = image(40, 40, (x, y) =>
      x > 10 && x < 30 && y > 10 && y < 30 ? [0, 80, 200, 255] : [0, 0, 0, 0]
    )
    const est = estimateScreenColoursFromImageData(img)
    expect(est.colours).toBe(1)
    expect(est.printable).toBe(true)
  })

  it("ignores anti-aliasing noise under the coverage floor", () => {
    // Solid red with a one-pixel border of a blended edge colour (<2% coverage
    // after merging is not guaranteed, so make the edge genuinely tiny).
    const img = image(50, 50, (x, y) =>
      x === 0 && y < 2 ? [128, 64, 64, 255] : [255, 0, 0, 255]
    )
    const est = estimateScreenColoursFromImageData(img)
    expect(est.colours).toBe(1)
  })

  it("merges near-identical shades into one ink", () => {
    const img = image(40, 40, (x) =>
      x < 20 ? [200, 30, 30, 255] : [215, 45, 40, 255]
    )
    const est = estimateScreenColoursFromImageData(img)
    expect(est.colours).toBe(1)
  })

  it("flags a full gradient as not screen-printable", () => {
    const img = image(64, 64, (x, y) => [
      Math.round((x / 63) * 255),
      Math.round((y / 63) * 255),
      128,
      255,
    ])
    const est = estimateScreenColoursFromImageData(img)
    expect(est.printable).toBe(false)
  })

  it("caps the reported colour count at 6 and marks >6 unprintable", () => {
    // 8 distinct, well-separated colours in vertical stripes.
    const palette: Array<[number, number, number]> = [
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [255, 255, 0],
      [255, 0, 255],
      [0, 255, 255],
      [255, 255, 255],
      [30, 30, 30],
    ]
    const img = image(80, 40, (x) => {
      const [r, g, b] = palette[Math.min(7, Math.floor(x / 10))]
      return [r, g, b, 255]
    })
    const est = estimateScreenColoursFromImageData(img)
    expect(est.rawClusters).toBeGreaterThan(6)
    expect(est.colours).toBe(6)
    expect(est.printable).toBe(false)
  })
})

describe("quantiseImageDataToColours", () => {
  it("snaps every opaque pixel to the reduced palette", () => {
    const img = image(40, 40, (x) =>
      x < 15 ? [255, 0, 0, 255] : x < 30 ? [0, 0, 255, 255] : [10, 200, 10, 255]
    )
    const { data, palette } = quantiseImageDataToColours(img, 2)
    expect(palette).toHaveLength(2)
    // Every opaque output pixel must be one of the palette colours.
    const allowed = new Set(palette)
    for (let i = 0; i + 3 < data.length; i += 4) {
      if (data[i + 3] === 0) continue
      const hex = `#${[data[i], data[i + 1], data[i + 2]]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("")}`
      expect(allowed.has(hex)).toBe(true)
    }
  })

  it("preserves transparency", () => {
    const img = image(10, 10, (x) => (x < 5 ? [255, 0, 0, 255] : [0, 0, 0, 0]))
    const { data } = quantiseImageDataToColours(img, 1)
    expect(data[3]).toBe(255)
    expect(data[(0 * 10 + 9) * 4 + 3]).toBe(0)
  })
})

describe("isDarkGarmentColourName", () => {
  it("flags dark garment colours", () => {
    for (const name of ["Black", "Navy", "Forest Green", "Kelly Green", "Maroon", "Royal Blue", "Charcoal Marle"]) {
      expect(isDarkGarmentColourName(name)).toBe(true)
    }
  })
  it("passes light garment colours", () => {
    for (const name of ["White", "Natural", "Pale Pink", "Sky Blue", "Grey Marle", "Butter"]) {
      expect(isDarkGarmentColourName(name)).toBe(false)
    }
  })
  it("defaults to not-dark when unknown", () => {
    expect(isDarkGarmentColourName("Fiesta")).toBe(false)
    expect(isDarkGarmentColourName(null)).toBe(false)
  })
})

describe("canvasPngForColourCount", () => {
  it("exports at a fixed width with image smoothing off, then puts it back", () => {
    const art = { imageSmoothing: true }
    let during: unknown = null
    const url = canvasPngForColourCount({
      getWidth: () => 150,
      getObjects: () => [art],
      toDataURL: ({ multiplier }) => {
        during = [art.imageSmoothing, multiplier]
        return "data:image/png;base64,x"
      },
    })
    expect([url, during, art.imageSmoothing]).toEqual(["data:image/png;base64,x", [false, 4], true])
  })
})

describe("inksForGarment", () => {
  const estimate = {
    colours: 3,
    rawClusters: 3,
    printable: true,
    palette: ["#f4f4f4", "#000000", "#b07a3c"],
  }

  it("leaves black unprinted on a black garment only", () => {
    expect(inksForGarment(estimate, true)).toMatchObject({ colours: 2, palette: ["#f4f4f4", "#b07a3c"] })
    expect(inksForGarment(estimate, false)).toBe(estimate)
  })

  it("keeps dark navy, and keeps the one ink of all-black artwork", () => {
    const navy = { ...estimate, palette: ["#0a0a30", "#f4f4f4", "#b07a3c"] }
    expect(inksForGarment(navy, true)).toBe(navy)
    const black = { colours: 1, rawClusters: 1, printable: true, palette: ["#231f20"] }
    expect(inksForGarment(black, true)).toBe(black)
  })
})

describe("followGarmentDarkness", () => {
  const front = { side: "front" as const, colours: 3 }

  it("ticks the white base on a dark shirt and unticks it on a light one", () => {
    const dark = followGarmentDarkness({ front: { ...front, darkGarment: false, darkFor: false } }, true)
    expect(dark.front).toMatchObject({ darkGarment: true, colours: 3 })
    expect(followGarmentDarkness(dark, false).front).toMatchObject({ darkGarment: false })
  })

  it("keeps the customer's own tick until the shirt goes light to dark or back", () => {
    const ticked = { front: { ...front, darkGarment: true, darkFor: false } }
    expect(followGarmentDarkness(ticked, false)).toBe(ticked)
  })

  it("stays on for a colour the server charges it on, even if it was unticked", () => {
    const unticked = { front: { ...front, darkGarment: false, darkFor: true } }
    expect(followGarmentDarkness(unticked, true)).toBe(unticked)
    expect(followGarmentDarkness(unticked, true, true).front?.darkGarment).toBe(true)
  })

  it("corrects a saved design from before the colour was remembered", () => {
    expect(followGarmentDarkness({ front: { ...front, darkGarment: true } }, false).front?.darkGarment).toBe(false)
  })

  it("leaves a slot free for the white base", () => {
    expect(followGarmentDarkness({ front: { ...front, colours: 6 } }, true).front?.colours).toBe(5)
  })
})

describe("screenConfigsForColours", () => {
  // White, black and brown artwork.
  const estimates = {
    front: { colours: 3, rawClusters: 3, printable: true, palette: ["#f4f4f4", "#000000", "#b07a3c"] },
  }
  const onWhite = { front: { side: "front" as const, colours: 3, darkGarment: false } }
  const onBlack = { front: { side: "front" as const, colours: 2, darkGarment: true } }
  const pick = (configs: ReturnType<typeof screenConfigsForColours>) => [
    configs.front?.colours,
    configs.front?.darkGarment,
  ]

  it("adds the white base when black shirts join a white design", () => {
    expect(pick(screenConfigsForColours(onWhite, estimates, "White", ["White", "Black"]))).toEqual([3, true])
    expect(pick(screenConfigsForColours(onWhite, estimates, "White", ["Black"]))).toEqual([2, true])
    expect(pick(screenConfigsForColours(onWhite, estimates, "White", ["White"]))).toEqual([3, false])
  })

  it("counts black ink again when white shirts join a black design", () => {
    expect(pick(screenConfigsForColours(onBlack, estimates, "Black", ["Black", "White"]))).toEqual([3, true])
    expect(pick(screenConfigsForColours(onBlack, estimates, "Black", ["White"]))).toEqual([3, false])
  })

  it("keeps a colour count the customer picked", () => {
    const picked = { front: { ...onBlack.front, coloursAuto: false } }
    expect(pick(screenConfigsForColours(picked, estimates, "Black", ["White"]))).toEqual([2, false])
  })
})
