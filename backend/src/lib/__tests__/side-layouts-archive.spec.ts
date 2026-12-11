import {
  archiveLineDesigns,
  archiveProofDesign,
  restoreProofDesigns,
  archiveSideLayoutsIfLarge,
  lightSideLayouts,
  restoreSideLayouts,
} from "../side-layouts-archive"
import { embroideryDigitizingUnits } from "../scp-decoration-pricing"
import { supacolourDesignShortfalls } from "../scp-supacolour-pricing"
import { designTextLayers } from "../design-text-layers"
import { computeSidePlacements } from "../print-placement"

const bigLayouts = [
  { side: "front", objects: [{ path: "M".repeat(300 * 1024) }] },
]
const smallLayouts = [{ side: "front", objects: [{ src: "https://r2/x.png" }] }]

function mockScope(urls: string[] = []) {
  let n = 0
  const createFiles = jest.fn(async (files: Array<{ filename: string }>) =>
    files.map(() => ({ url: urls[n++] ?? `https://r2/archive-${n}.json` }))
  )
  return { scope: { resolve: () => ({ createFiles }) }, createFiles }
}

describe("archiveSideLayoutsIfLarge", () => {
  it("leaves small designs inline", async () => {
    const { scope, createFiles } = mockScope()
    const design = { sideLayouts: smallLayouts }
    const out = await archiveSideLayoutsIfLarge(scope, design, "quote-q1")
    expect(out).toBe(design)
    expect(createFiles).not.toHaveBeenCalled()
  })

  it("archives large designs and strips inline layouts", async () => {
    const { scope } = mockScope(["https://r2/a.json"])
    const out = await archiveSideLayoutsIfLarge(
      scope,
      { sideLayouts: bigLayouts, artifacts: [] },
      "quote-q1"
    )
    expect(out.sideLayouts).toEqual([{ side: "front", objects: [{}] }]) // the light copy
    expect(out.sideLayouts_light).toBe(true)
    expect(out.sideLayouts_archived_url).toBe("https://r2/a.json")
    expect(out.artifacts).toEqual([])
  })

  it("soft-fails to the inline design when upload throws", async () => {
    const scope = {
      resolve: () => ({
        createFiles: async () => {
          throw new Error("r2 down")
        },
      }),
    }
    const design = { sideLayouts: bigLayouts }
    const out = await archiveSideLayoutsIfLarge(scope, design, "quote-q1")
    expect(out).toBe(design)
  })
})

describe("archiveLineDesigns", () => {
  it("dedupes identical layouts across size lines to one upload", async () => {
    const { scope, createFiles } = mockScope(["https://r2/a.json"])
    const lines = [
      { customizerDesign: { sideLayouts: bigLayouts, variantId: "v1" } },
      { customizerDesign: { sideLayouts: bigLayouts, variantId: "v2" } },
      { customizerDesign: { sideLayouts: smallLayouts, variantId: "v3" } },
    ]
    await archiveLineDesigns(scope, lines, "quote-q1")
    expect(createFiles).toHaveBeenCalledTimes(1)
    expect(
      (lines[0].customizerDesign as any).sideLayouts_archived_url
    ).toBe("https://r2/a.json")
    expect(
      (lines[1].customizerDesign as any).sideLayouts_archived_url
    ).toBe("https://r2/a.json")
    expect((lines[1].customizerDesign as any).variantId).toBe("v2")
    expect((lines[1].customizerDesign as any).sideLayouts_light).toBe(true)
    expect((lines[1].customizerDesign as any).sideLayouts).toEqual([{ side: "front", objects: [{}] }])
    expect((lines[2].customizerDesign as any).sideLayouts).toBe(smallLayouts)
  })
})

describe("restoreSideLayouts", () => {
  const originalFetch = global.fetch
  afterEach(() => {
    global.fetch = originalFetch
  })

  const fetchReturning = (body: unknown) =>
    (async () => ({ ok: true, json: async () => body })) as any

  it("re-inlines a raw-array archive", async () => {
    global.fetch = fetchReturning(bigLayouts)
    const out = await restoreSideLayouts({
      sideLayouts: [],
      sideLayouts_archived_url: "https://pub-x.r2.dev/a.json",
    })
    expect(out.sideLayouts).toEqual(bigLayouts)
  })

  it("re-inlines a wrapped { sideLayouts } archive (legacy one-off shape)", async () => {
    global.fetch = fetchReturning({ sideLayouts: bigLayouts })
    const out = await restoreSideLayouts({
      sideLayouts_archived_url: "https://pub-x.r2.dev/a.json",
    })
    expect(out.sideLayouts).toEqual(bigLayouts)
  })

  it("returns inline designs untouched without fetching", async () => {
    global.fetch = jest.fn() as any
    const design = { sideLayouts: smallLayouts }
    const out = await restoreSideLayouts(design)
    expect(out).toBe(design)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it("swaps a light copy for the archive and drops the archive fields", async () => {
    global.fetch = fetchReturning(bigLayouts)
    const out = await restoreSideLayouts({
      sideLayouts: [{ side: "front", objects: [{}] }],
      sideLayouts_archived_url: "https://pub-x.r2.dev/a.json",
      sideLayouts_light: true,
      variantId: "v1",
    })
    expect(out).toEqual({ sideLayouts: bigLayouts, variantId: "v1" })
  })

  it("keeps full inline layouts over a leftover archive link", async () => {
    global.fetch = jest.fn() as any
    const design = { sideLayouts: smallLayouts, sideLayouts_archived_url: "https://pub-x.r2.dev/old.json" }
    expect(await restoreSideLayouts(design)).toBe(design)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it("never fetches a link outside our bucket", async () => {
    global.fetch = jest.fn() as any
    for (const url of ["http://pub-x.r2.dev/a.json", "https://sc-prints-redis.internal/a", "https://evil.example/r2.dev", "not a url"]) {
      const design = { sideLayouts: [], sideLayouts_archived_url: url, sideLayouts_light: true }
      expect(await restoreSideLayouts(design)).toBe(design)
    }
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it("soft-fails when the archive fetch errors", async () => {
    global.fetch = (async () => {
      throw new Error("net down")
    }) as any
    const design = { sideLayouts: [], sideLayouts_archived_url: "https://pub-x.r2.dev/a.json" }
    const out = await restoreSideLayouts(design)
    expect(out).toBe(design)
  })
})

describe("proof designs", () => {
  const bigDesign = { objects: [{ path: "M".repeat(40 * 1024) }], canvas: { width: 500, height: 625 } }
  const smallDesign = { objects: [], canvas: { width: 500, height: 625 } }
  const realFetch = global.fetch
  afterEach(() => {
    global.fetch = realFetch
  })

  it("keeps small designs inline and stores large ones as design_url", async () => {
    const { scope, createFiles } = mockScope(["https://r2/proof.json"])
    expect(await archiveProofDesign(scope, smallDesign, "order_1")).toEqual({ design: smallDesign })
    expect(createFiles).not.toHaveBeenCalled()
    expect(await archiveProofDesign(scope, bigDesign, "order_1")).toEqual({ design_url: "https://r2/proof.json" })
  })

  it("keeps a large design inline when the upload fails", async () => {
    const scope = { resolve: () => ({ createFiles: async () => { throw new Error("r2 down") } }) }
    expect(await archiveProofDesign(scope, bigDesign, "order_1")).toEqual({ design: bigDesign })
  })

  it("restores only the asked lines, and leaves a proof alone when the fetch fails", async () => {
    global.fetch = jest.fn(async (url: string) =>
      url.includes("broken")
        ? ({ ok: false } as Response)
        : ({ ok: true, json: async () => bigDesign } as unknown as Response)
    ) as unknown as typeof fetch
    const proofs = [
      { line_item_id: "a", design_url: "https://r2/a.json" },
      { line_item_id: "b", design_url: "https://r2/b.json" },
      { line_item_id: "a", design_url: "https://r2/broken.json" },
      { line_item_id: "a", design: smallDesign },
    ]
    const out = (await restoreProofDesigns(proofs, ["a"])) as any[]
    expect(out[0].design).toEqual(bigDesign)
    expect(out[1]).toBe(proofs[1])
    expect(out[2]).toBe(proofs[2])
    expect(out[3]).toBe(proofs[3])
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })
})

describe("lightSideLayouts", () => {
  // An uploaded SVG becomes a Fabric group of paths (prod: up to 3,491 paths, 3.4 MB).
  const segments = (n: number) => Array.from({ length: n }, (_, i) => ["L", i, i * 2])
  const fullLayouts = [
    {
      side: "front",
      objects: [
        { type: "Image", src: "https://r2/logo.png", left: 100, top: 80, width: 500, height: 300, scaleX: 0.1, scaleY: 0.1, customizerId: "i1" },
        { type: "IText", text: "TEAM SC", fontFamily: "Anton", fill: "#e11d48", left: 100, top: 150, width: 60, height: 20, customizerId: "t1" },
        {
          type: "Group", left: 120, top: 60, width: 80, height: 40, scaleX: 0.5, scaleY: 0.5, customizerId: "g1",
          objects: [
            { type: "Text", text: "EST 1999", fontFamily: "Bebas Neue", fill: "#ffffff" },
            ...Array.from({ length: 400 }, () => ({ type: "Path", path: segments(20) })),
          ],
        },
      ],
    },
    { side: "back", objects: [{ type: "Path", left: 90, top: 70, width: 100, height: 120, customizerId: "p1", path: segments(20000) }] },
  ]
  const design = (sideLayouts: unknown[]) => ({
    type: "fabric_customizer",
    group_id: "grp1",
    canvas: { width: 500, height: 625 },
    prints: [{ side: "front", sizeId: "up_to_a4" }, { side: "back", sizeId: "up_to_a3" }],
    sideDecorationMethods: { front: "embroidery", back: "print" },
    sideEmbroideryConfigs: { front: { stitchCount: 8000, widthMm: 90, heightMm: 60 } },
    pricing: {
      server: {
        full_colour_card: "supacolour",
        print_side_keys: ["front", "back"],
        decorated_locations: [{ side: "front", printSizeId: "up_to_a4" }, { side: "back", printSizeId: "up_to_a3" }],
        print_size_id: "up_to_a4",
      },
    },
    sideLayouts,
  })
  const light = lightSideLayouts(fullLayouts)
  const full = design(fullLayouts)
  const lite = design(light)

  it("drops the vector data and keeps every object, its box, src and text", () => {
    expect(JSON.stringify(fullLayouts).length).toBeGreaterThan(256 * 1024)
    expect(JSON.stringify(light).length).toBeLessThan(4 * 1024)
    const [front, back] = light as any[]
    expect(front.objects.slice(0, 2)).toEqual(fullLayouts[0].objects.slice(0, 2)) // small objects untouched
    expect(front.objects[2]).toEqual({
      type: "Group", left: 120, top: 60, width: 80, height: 40, scaleX: 0.5, scaleY: 0.5, customizerId: "g1",
      objects: [{ type: "Text", text: "EST 1999", fontFamily: "Bebas Neue", fill: "#ffffff" }],
    })
    expect(back.objects[0]).toEqual({ type: "Path", left: 90, top: 70, width: 100, height: 120, customizerId: "p1" })
  })

  // Cart lines are re-priced on every cart change: the light copy must price the same.
  it("prices, places and lists text exactly as the full layouts do", () => {
    const units = embroideryDigitizingUnits({ customizerDesign: full }, "line_1")
    expect(units.length).toBe(1)
    expect(units[0].fingerprintable).toBe(true)
    expect(embroideryDigitizingUnits({ customizerDesign: lite }, "line_1")).toEqual(units)
    const shortfalls = (d: unknown) => supacolourDesignShortfalls([{ id: "line_1", quantity: 3, metadata: { customizerDesign: d } } as any])
    expect(shortfalls(full).length).toBe(2) // front and back are different artwork
    expect(shortfalls(lite)).toEqual(shortfalls(full))
    expect(designTextLayers(full).map((l) => l.text)).toEqual(["TEAM SC", "EST 1999"])
    expect(designTextLayers(lite)).toEqual(designTextLayers(full))
    expect(computeSidePlacements(full).length).toBe(2)
    expect(computeSidePlacements(lite)).toEqual(computeSidePlacements(full))
  })
})
