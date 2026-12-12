import { useSearchParams } from "react-router-dom"

/**
 * The open tab of a tabbed admin hub, kept in `?tab=` so links can deep-link into a tab
 * (e.g. `/app/production?tab=rejects`). Read from the router, not once at mount: pages stay
 * mounted between in-app hops, so a link to another tab of the same hub did nothing.
 */
export function useHubTab<T extends string>(tabs: readonly T[], fallback: T): [T, (v: string) => void] {
  const [params, setParams] = useSearchParams()
  const raw = params.get("tab")
  const tab = tabs.includes(raw as T) ? (raw as T) : fallback
  const change = (v: string) =>
    setParams((p) => {
      const next = new URLSearchParams(p)
      next.set("tab", v)
      return next
    }, { replace: true })
  return [tab, change]
}
