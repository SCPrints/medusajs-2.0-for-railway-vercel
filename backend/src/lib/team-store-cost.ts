import { embroideryCostExMajor, fullColourFloorExMajor } from "./quote-pricing"
import { resolveScpTierIndexForQuantity, type ScpPrintSizeId } from "./scp-dtf-print-pricing"
import type { DesignPrintArea } from "./team-store"

/**
 * Embroidery stitches per cm² of the logo's box. shortcut: a size-only guess
 * (a 6 × 9 cm emblem ≈ 6.5k, a 24 × 11 cm back ≈ 32k); use the real count from
 * the digitised file when we have it.
 */
export const STITCHES_PER_CM2 = 120
const MIN_STITCHES = 3000

/** Smallest print size the artwork fits, either way up (A6 = 10 × 15, A4 = 21 × 30, A3 = 29 × 42). */
export function printSizeFor(widthCm: number, heightCm: number): ScpPrintSizeId {
  const [s, l] = [Math.min(widthCm, heightCm), Math.max(widthCm, heightCm)]
  if (s <= 10 && l <= 15) return "up_to_a6"
  if (s <= 21 && l <= 30) return "up_to_a4"
  if (s <= 29 && l <= 42) return "up_to_a3"
  return "oversize"
}

export type DecorationCost = { side: string; method: string; detail: string; cost: number | null }

const inc = (ex: number) => Math.round(ex * 1.1 * 100) / 100

/**
 * Our cost per garment for each decorated position (inc GST, like the garment
 * cost), from the Job pricer's cost model: DTF roll or Supacolour floor for
 * prints, operator time or GAA for embroidery. Screen print has no per-design
 * cost here (it depends on colours) and comes back null.
 */
export function decorationCosts(areas: DesignPrintArea[], quantity: number): DecorationCost[] {
  const qty = Math.max(1, Math.round(quantity) || 1)
  return areas.map((a) => {
    if (a.method === "embroidery") {
      const stitches = Math.max(MIN_STITCHES, Math.round((a.width_cm * a.height_cm * STITCHES_PER_CM2) / 500) * 500)
      return { side: a.side, method: a.method, detail: `about ${stitches.toLocaleString("en-AU")} stitches`, cost: inc(embroideryCostExMajor(stitches, qty)) }
    }
    if (a.method === "screen") return { side: a.side, method: a.method, detail: "priced on the job", cost: null }
    const size = printSizeFor(a.width_cm, a.height_cm)
    return {
      side: a.side,
      method: a.method,
      detail: size.replace("up_to_", "").toUpperCase(),
      cost: inc(fullColourFloorExMajor(size, resolveScpTierIndexForQuantity(qty))),
    }
  })
}
