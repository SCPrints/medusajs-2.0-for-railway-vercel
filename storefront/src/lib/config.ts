import Medusa from "@medusajs/js-sdk"
import { withFetchRetry } from "@lib/util/fetch-retry"

/** Medusa HTTP origin (server + client). Also used for custom store routes (e.g. SCP cart pricing). */
export const MEDUSA_BACKEND_URL =
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL?.trim() || "http://localhost:9000"

// Retries dropped backend calls on the server; see fetch-retry.ts. Lives here
// because every data fetcher imports `sdk`, so it is in place before any call,
// including build-time prerender where `instrumentation.register()` may not run.
if (
  typeof window === "undefined" &&
  !(globalThis as { __scpFetchRetry?: boolean }).__scpFetchRetry
) {
  ;(globalThis as { __scpFetchRetry?: boolean }).__scpFetchRetry = true
  globalThis.fetch = withFetchRetry(globalThis.fetch.bind(globalThis), MEDUSA_BACKEND_URL)
}

export const sdk = new Medusa({
  baseUrl: MEDUSA_BACKEND_URL,
  debug: process.env.NODE_ENV === "development",
  publishableKey: process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY,
})
