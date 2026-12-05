const PAGE_SIZE = 100

export { buildCsv, downloadCsv } from "./reports/csv"

export async function fetchAllPaginated<TItem, TQuery extends { limit: number; offset: number }>(
  listFn: (q: TQuery) => Promise<{ count?: number } & Record<string, unknown>>,
  collectionKey: string,
  baseQuery: Omit<TQuery, "limit" | "offset"> = {} as Omit<TQuery, "limit" | "offset">,
  pageSize: number = PAGE_SIZE
): Promise<TItem[]> {
  const out: TItem[] = []
  let offset = 0
  while (true) {
    const query = { ...baseQuery, limit: pageSize, offset } as TQuery
    const res = await listFn(query)
    const batch = (res[collectionKey] as TItem[] | undefined) ?? []
    out.push(...batch)
    if (batch.length === 0) {
      break
    }
    if (batch.length < pageSize) {
      break
    }
    offset += batch.length
    if (typeof res.count === "number" && offset >= res.count) {
      break
    }
  }
  return out
}
