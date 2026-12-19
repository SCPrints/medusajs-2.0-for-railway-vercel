/**
 * AS Colour's clearance ("Outlet") list, read from the public product search
 * its website uses (Searchspring site z52tpr, category "Outlet").
 *
 * Outlet styles whose code doesn't end in "S" look current in the trade API,
 * so the nightly sync can't tell they are clearance stock. On 12 Dec 2026 six
 * live products were on it (4045, 4007, 4027, 5650, 4530, 4580) and nothing
 * had caught them. This only FLAGS them in the report: never hides, never
 * removes. Staff decide.
 */

const OUTLET_SEARCH = "https://z52tpr.a.searchspring.io/api/search/search.json"

type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json: () => Promise<any> }>

/** Style codes (upper case) on AS Colour's Outlet list. Throws if the list can't be read. */
export async function fetchAsColourOutletCodes(fetchImpl: FetchLike = fetch as unknown as FetchLike): Promise<Set<string>> {
  const codes = new Set<string>()
  for (let page = 1; page <= 20; page++) {
    const qs = new URLSearchParams({
      siteId: "z52tpr",
      resultsFormat: "native",
      resultsPerPage: "100",
      page: String(page),
      "bgfilter.categories_hierarchy": "Outlet",
    })
    const res = await fetchImpl(`${OUTLET_SEARCH}?${qs}`, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error(`AS Colour outlet list answered ${res.status}`)
    const body = await res.json()
    for (const r of body?.results ?? []) {
      const sku = String(r?.sku ?? "").trim().toUpperCase()
      if (sku) codes.add(sku)
    }
    if (!body?.pagination?.nextPage) break
  }
  // An empty list means the search changed, not that the outlet sold out.
  if (!codes.size) throw new Error("AS Colour outlet list came back empty")
  return codes
}

/** Pure: our live products whose supplier code is on the clearance list. */
export const liveOnClearance = <T extends { status: string; code: string | null }>(ours: T[], clearance: Set<string>): T[] =>
  ours.filter((p) => p.status === "published" && !!p.code && clearance.has(p.code.toUpperCase()))
