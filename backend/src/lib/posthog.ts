import { PostHog } from "posthog-node"
import { requestContextStore } from "./request-context"

const apiKey = process.env.POSTHOG_API_KEY ?? ""
const host = process.env.POSTHOG_HOST

let _client: PostHog | null = null

export function getPostHog(): PostHog | null {
  if (!apiKey) return null
  if (!_client) {
    _client = new PostHog(apiKey, {
      ...(host ? { host } : {}),
      enableExceptionAutocapture: true,
    })
  }
  return _client
}

/**
 * Capture an event with automatic request context injection.
 */
export function captureEvent(
  distinctId: string,
  event: string,
  properties?: Record<string, any>
) {
  const ph = getPostHog()
  if (!ph) return

  const context = requestContextStore.get()
  const enrichedProps = {
    ...properties,
    requestId: context?.requestId,
    traceId: context?.traceId,
  }

  ph.capture({
    distinctId,
    event,
    properties: enrichedProps,
  })
}

const VISIT_ID = /^[\x21-\x7e]{1,200}$/

/**
 * The browser's PostHog ids, sent with a form so a server-side event lands on
 * the same person and visit (and so on the visit's traffic source). Ids come
 * from the client: keep only short printable strings, else null.
 */
export function readVisitIds(
  raw: unknown
): { distinct_id: string; session_id: string | null } | null {
  if (!raw || typeof raw !== "object") return null
  const { distinct_id, session_id } = raw as Record<string, unknown>
  if (typeof distinct_id !== "string" || !VISIT_ID.test(distinct_id)) return null
  return {
    distinct_id,
    session_id: typeof session_id === "string" && VISIT_ID.test(session_id) ? session_id : null,
  }
}

// Flush on clean shutdown so no events are dropped.
process.on("SIGTERM", async () => {
  await _client?.shutdown()
})
process.on("SIGINT", async () => {
  await _client?.shutdown()
})
