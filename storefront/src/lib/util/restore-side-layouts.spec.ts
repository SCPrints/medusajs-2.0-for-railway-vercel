import { restoreArchivedSideLayouts } from "./restore-side-layouts"

const full = [{ side: "front", objects: [{ type: "Group", objects: [{ type: "Path", path: [["M", 0, 0]] }] }] }]
const light = [{ side: "front", objects: [{ type: "Group", objects: [] }] }]
const base: any = { version: 2, type: "fabric_customizer", variantId: "v1" }

describe("restoreArchivedSideLayouts", () => {
  const realFetch = global.fetch
  afterEach(() => {
    global.fetch = realFetch
  })
  const fetchReturning = (body: unknown) => jest.fn(async () => ({ ok: true, json: async () => body })) as any

  it("swaps the light copy for the archive and drops the archive fields", async () => {
    global.fetch = fetchReturning(full)
    const out = await restoreArchivedSideLayouts({ ...base, sideLayouts: light, sideLayouts_archived_url: "https://pub-x.r2.dev/a.json", sideLayouts_light: true })
    expect(out).toEqual({ ...base, sideLayouts: full })
  })

  it("restores the older empty-layouts archives too", async () => {
    global.fetch = fetchReturning({ sideLayouts: full })
    const out = await restoreArchivedSideLayouts({ ...base, sideLayouts: [], sideLayouts_archived_url: "https://pub-x.r2.dev/a.json" })
    expect(out.sideLayouts).toEqual(full)
  })

  it("leaves full inline layouts and unarchived designs alone", async () => {
    global.fetch = jest.fn() as any
    const stale = { ...base, sideLayouts: full, sideLayouts_archived_url: "https://pub-x.r2.dev/old.json" }
    expect(await restoreArchivedSideLayouts(stale)).toBe(stale)
    const plain = { ...base, sideLayouts: full }
    expect(await restoreArchivedSideLayouts(plain)).toBe(plain)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it("never fetches a link outside our bucket", async () => {
    global.fetch = jest.fn() as any
    for (const url of ["http://pub-x.r2.dev/a.json", "https://169.254.169.254/latest", "https://evil.example/r2.dev"]) {
      const design = { ...base, sideLayouts: light, sideLayouts_archived_url: url, sideLayouts_light: true }
      expect(await restoreArchivedSideLayouts(design)).toBe(design)
    }
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it("keeps the light copy when the archive can't be fetched", async () => {
    global.fetch = jest.fn(async () => ({ ok: false })) as any
    const design = { ...base, sideLayouts: light, sideLayouts_archived_url: "https://pub-x.r2.dev/a.json", sideLayouts_light: true }
    expect(await restoreArchivedSideLayouts(design)).toBe(design)
  })
})
