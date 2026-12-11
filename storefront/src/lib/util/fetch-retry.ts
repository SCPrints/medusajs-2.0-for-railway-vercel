const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Server-side fetch resilience for `next build` + runtime (installed in config.ts).
 *
 * 1. A thrown fetch means the request never reached the server (DNS, connect,
 *    reset), so it is retried up to 3 times, even for writes. Observed
 *    2026-05-29: three builds each died on a different page with
 *    `UND_ERR_CONNECT_TIMEOUT` to a healthy backend.
 * 2. A read (GET/HEAD) to our backend answered 502/503/504 (Fly's proxy while a
 *    machine restarts or stalls) is retried once. Writes are not: the backend
 *    may have done the work. Shoppers saw "Bad Gateway" on product pages, Aug–Nov 2026.
 *
 * Other HTTP errors resolve as before. Deliberate aborts are never retried.
 */
export function withFetchRetry(
  nativeFetch: typeof fetch,
  backendUrl: string,
  delayMs = 300
): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let lastError: unknown
    let gatewayRetried = false
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await nativeFetch(input, init)
        if (!gatewayRetried && [502, 503, 504].includes(res.status) && isBackendRead(input, init, backendUrl)) {
          gatewayRetried = true
          await res.body?.cancel().catch(() => {})
          await sleep(delayMs)
          return await nativeFetch(input, init)
        }
        return res
      } catch (error) {
        if ((error as Error)?.name === "AbortError" || init?.signal?.aborted) throw error
        lastError = error
        if (attempt < 3) await sleep(delayMs * attempt)
      }
    }
    throw lastError
  }
}

function isBackendRead(input: RequestInfo | URL, init: RequestInit | undefined, backendUrl: string): boolean {
  const req = typeof input === "object" && "method" in input ? input : null
  const method = (init?.method ?? req?.method ?? "GET").toUpperCase()
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
  return (method === "GET" || method === "HEAD") && url.startsWith(`${backendUrl.replace(/\/+$/, "")}/`)
}
