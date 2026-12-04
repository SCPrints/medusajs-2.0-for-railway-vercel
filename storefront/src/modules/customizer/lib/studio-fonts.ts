/**
 * The Studio's text fonts (Google Fonts). Fabric measures and draws text once,
 * with whatever font is ready at that moment, so text must not reach the canvas
 * before its font has loaded, or it is drawn (and measured) in the fallback serif.
 */
const GOOGLE_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Inter:wght@400;700&family=Oswald:wght@400;700&family=Bebas+Neue&family=Anton&family=Playfair+Display:wght@400;700&family=Pacifico&display=swap"
const GOOGLE_FONTS_LINK_ID = "scp-customizer-text-fonts"
const MAX_WAIT_MS = 3000

let sheetReady: Promise<void> | null = null

/** Adds the font stylesheet once per page; resolves when it has loaded or failed. */
export const loadStudioFontSheet = (): Promise<void> => {
  if (typeof document === "undefined") return Promise.resolve()
  if (sheetReady) return sheetReady
  sheetReady = new Promise<void>((resolve) => {
    const existing = document.getElementById(GOOGLE_FONTS_LINK_ID) as HTMLLinkElement | null
    if (existing?.sheet) return resolve()
    const link = existing ?? document.createElement("link")
    link.addEventListener("load", () => resolve(), { once: true })
    link.addEventListener("error", () => resolve(), { once: true })
    if (!existing) {
      link.id = GOOGLE_FONTS_LINK_ID
      link.rel = "stylesheet"
      link.href = GOOGLE_FONTS_HREF
      document.head.appendChild(link)
    }
  })
  return sheetReady
}

/** Loads every font a saved design's text uses; gives up after 3 s so a slow Google never blocks the design. */
export const loadFontsForObjects = async (objects: Array<{ fontFamily?: unknown }>): Promise<void> => {
  if (typeof document === "undefined" || !(document as any).fonts?.load) return
  const families = new Set(objects.map((o) => o?.fontFamily).filter((f): f is string => typeof f === "string" && !!f))
  if (!families.size) return
  const load = (async () => {
    await loadStudioFontSheet()
    await Promise.all([...families].map((f) => (document as any).fonts.load(`16px "${f}"`).catch(() => [])))
  })()
  await Promise.race([load, new Promise((r) => setTimeout(r, MAX_WAIT_MS))])
}
