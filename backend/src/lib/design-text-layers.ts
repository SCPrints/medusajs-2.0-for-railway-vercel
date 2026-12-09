/**
 * Text the customer typed in the Studio (Fabric IText / Text / Textbox), read
 * from a saved `customizerDesign`, so staff can re-set it in the same font
 * instead of working from the small rendered picture. Admin-reachable: no
 * @medusajs/framework imports.
 */

export type DesignTextLayer = {
  side: string
  text: string
  fontFamily: string | null
  bold: boolean
  italic: boolean
  fill: string | null
  /** Fabric charSpacing: thousandths of an em. */
  charSpacing: number
  curved: boolean
}

/** Fonts that ship with the OS; every other Studio font is a Google font. */
const SYSTEM_FONTS = new Set(["arial", "times new roman", "helvetica"])

/**
 * The Studio's text colour swatches, by name. Mirrors TEXT_COLOR_SWATCHES in
 * storefront input-panel.tsx; a hex not listed reads "Custom colour".
 */
export const STUDIO_TEXT_COLOURS: Record<string, string> = {
  "#111827": "Ink black",
  "#ffffff": "White",
  "#ff2e63": "SC Prints pink",
  "#e11d48": "Red",
  "#1d4ed8": "Royal blue",
  "#0f766e": "Teal",
  "#f59e0b": "Amber",
  "#22c55e": "Green",
}

/** The text tool starts on these (input-panel.tsx defaultColor), so the customer may not have picked them. */
const DEFAULT_TEXT_COLOURS: Record<string, string> = {
  "#111827": "light",
  "#ffffff": "dark",
}

export function textColour(fill: string): { name: string; defaultOn: string | null } {
  const hex = fill.trim().toLowerCase()
  return { name: STUDIO_TEXT_COLOURS[hex] ?? "Custom colour", defaultOn: DEFAULT_TEXT_COLOURS[hex] ?? null }
}

export function isGoogleFont(family: string): boolean {
  return !SYSTEM_FONTS.has(family.trim().toLowerCase())
}

export function googleFontUrl(family: string): string {
  return `https://fonts.google.com/specimen/${family.trim().replace(/\s+/g, "+")}`
}

export function designTextLayers(design: unknown): DesignTextLayer[] {
  const layouts = (design as { sideLayouts?: unknown })?.sideLayouts
  if (!Array.isArray(layouts)) return []
  const out: DesignTextLayer[] = []
  const visit = (side: string, objects: unknown) => {
    if (!Array.isArray(objects)) return
    for (const raw of objects) {
      if (!raw || typeof raw !== "object") continue
      const o = raw as Record<string, unknown>
      if (typeof o.type === "string" && /text/i.test(o.type) && typeof o.text === "string" && o.text.trim()) {
        const weight = String(o.fontWeight ?? "normal")
        out.push({
          side,
          text: o.text,
          fontFamily: typeof o.fontFamily === "string" && o.fontFamily ? o.fontFamily : null,
          bold: weight === "bold" || Number(weight) >= 600,
          italic: o.fontStyle === "italic" || o.fontStyle === "oblique",
          fill: typeof o.fill === "string" ? o.fill : null,
          charSpacing: Number(o.charSpacing) || 0,
          curved: !!o.path,
        })
      }
      visit(side, o.objects) // text inside a group
    }
  }
  for (const layout of layouts) {
    const l = layout as { side?: unknown; objects?: unknown }
    if (typeof l?.side === "string") visit(l.side, l.objects)
  }
  return out
}
