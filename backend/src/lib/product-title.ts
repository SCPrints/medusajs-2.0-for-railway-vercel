/**
 * Tidy a product title from a supplier spreadsheet/PDF export. DNC + Ramo
 * titles arrived (May 2026) with line breaks, runs of spaces and words split
 * by a space ("Cott on Sh irt"), which showed on product pages and stopped
 * the type guess from finding the garment word. Pure: the admin importer uses it.
 */
const SPLIT_WORDS: Array<[RegExp, string]> = [
  [/\bSh irt/g, "Shirt"],
  [/\bsh irt/g, "shirt"],
  [/\bCott on\b/g, "Cotton"],
  [/\bcott on\b/g, "cotton"],
]

export function cleanProductTitle(title: string): string {
  let out = title.replace(/\s+/g, " ").trim()
  for (const [re, fix] of SPLIT_WORDS) out = out.replace(re, fix)
  return out
}
