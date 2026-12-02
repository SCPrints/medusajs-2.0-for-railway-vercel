import type { TeamStoreItem } from "@lib/data/team-stores"

/**
 * Store items as cards: items sharing a label (e.g. "Bowline tee" in five
 * colours) become one card with a colour picker; the rest stay one card each.
 * Order follows the first item of each group.
 */
export function groupStoreItems(items: TeamStoreItem[]): TeamStoreItem[][] {
  const groups = new Map<string, TeamStoreItem[]>()
  for (const item of items) {
    const label = item.group_label?.trim().toLowerCase()
    const key = label ? `g:${label}` : `i:${item.id}`
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return Array.from(groups.values())
}
