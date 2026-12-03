"use client"

import { approveTeamStore, requestTeamStoreChanges } from "@lib/data/team-stores"
import { useState } from "react"

export default function ApproveForm({ handle, sig }: { handle: string; sig: string }) {
  const [name, setName] = useState("")
  const [changes, setChanges] = useState("")
  const [state, setState] = useState<{ done?: "approved" | "changes"; error?: string; busy?: boolean }>({})
  if (state.done === "approved") return <p className="rounded-md bg-green-50 p-4 text-green-800">Thanks — the store is approved. We'll open it and send you the link.</p>
  if (state.done === "changes")
    return (
      <p className="rounded-md bg-green-50 p-4 text-green-800">
        Thanks — we've got your changes. We'll update the store and send you this link again to check.
      </p>
    )
  const hasName = name.trim().length >= 2
  const send = async (kind: "approved" | "changes") => {
    setState({ busy: true })
    const r = kind === "approved" ? await approveTeamStore(handle, sig, name) : await requestTeamStoreChanges(handle, sig, name, changes)
    setState(r.ok ? { done: kind } : { error: r.error })
  }
  return (
    <div className="flex flex-col gap-4 rounded-xl border p-4">
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className="min-h-11 rounded-md border px-3" aria-label="Your name" />
      {state.error ? <p className="text-sm text-red-600">{state.error}</p> : null}
      <div className="flex flex-col gap-2">
        <p className="text-sm">If every item looks right, approve the store.</p>
        <button
          type="button"
          onClick={() => send("approved")}
          disabled={state.busy || !hasName}
          className="min-h-11 rounded-md bg-(--brand-primary) px-4 font-semibold text-white disabled:opacity-50"
        >
          Approve the store
        </button>
      </div>
      <div className="flex flex-col gap-2 border-t pt-4">
        <label htmlFor="team-store-changes" className="text-sm">
          Something to change? Tell us which item and what to change, and we'll send it back to you to check.
        </label>
        <textarea
          id="team-store-changes"
          value={changes}
          onChange={(e) => setChanges(e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder="e.g. Map Mark tee: make the logo a bit smaller"
          className="rounded-md border p-3 text-base"
        />
        <button
          type="button"
          onClick={() => send("changes")}
          disabled={state.busy || !hasName || changes.trim().length < 3}
          className="min-h-11 rounded-md border border-(--brand-primary) px-4 font-semibold text-(--brand-primary) disabled:opacity-50"
        >
          Send my changes
        </button>
      </div>
    </div>
  )
}
