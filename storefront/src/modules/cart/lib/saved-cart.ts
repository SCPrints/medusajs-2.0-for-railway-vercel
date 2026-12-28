/**
 * The print size to re-price a saved line at, or null for a line with no design.
 * A designed line must go back through the pricing route: the plain cart add
 * drops its print price, so it would come back with the print free.
 */
export function savedLinePrintSize(metadata: Record<string, any> | null | undefined): string | null {
  if (!metadata?.customizerDesign && !metadata?.printPlacement) return null
  return metadata.customizerDesign?.pricing?.server?.print_size_id ?? metadata.print_size_id ?? "up_to_a6"
}
