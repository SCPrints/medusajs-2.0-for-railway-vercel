import { NextRequest, NextResponse } from "next/server"
import { enforceRateLimit, readJsonBounded } from "@lib/util/api-guard"
import { leadRelayHeaders } from "@lib/util/lead-relay"

/**
 * Studio "Save to my designs" for a signed-out shopper → backend
 * POST /store/designs/guest, which keeps the design and emails them a link.
 * It emails whatever address is typed, so it is rate-limited, bot-checked
 * (listed in instrumentation-client.ts) and only reachable through here.
 */
// Vercel refuses a body over 4.5 MB before this runs.
const MAX_BODY_BYTES = 4.5 * 1024 * 1024

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, { name: "guest-design", limit: 5, windowMs: 60_000 })
  if (limited) return limited
  const parsed = await readJsonBounded(req, MAX_BODY_BYTES)
  if (!parsed.ok) return parsed.response

  const backend = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL?.replace(/\/+$/, "")
  if (!backend) return NextResponse.json({ message: "Saving is unavailable right now." }, { status: 500 })
  try {
    const res = await fetch(`${backend}/store/designs/guest`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? "",
        ...(await leadRelayHeaders()),
      },
      body: JSON.stringify(parsed.data),
      cache: "no-store",
    })
    const body = await res.json().catch(() => null)
    return NextResponse.json(body ?? {}, { status: res.status })
  } catch (err) {
    console.error("Guest design relay failed", err)
    return NextResponse.json({ message: "We couldn't send the email just now. Please try again." }, { status: 502 })
  }
}
