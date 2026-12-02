"use client"

import { useEffect, useState } from "react"

type Props = {
  /** The selected artwork's printed size on the garment, in cm. */
  widthCm: number
  heightCm: number
  /** Resize the selected artwork (shape kept) so this side measures `cm`. */
  onResize: (dimension: "width" | "height", cm: number) => void
}

const fmt = (cm: number) => (Math.round(cm * 10) / 10).toString()

/** One cm field. Applies on Enter or when the field loses focus; Escape restores the measured size. */
function CmField({
  label,
  value,
  onCommit,
}: {
  label: string
  value: number
  onCommit: (cm: number) => void
}) {
  const [draft, setDraft] = useState(fmt(value))
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    if (!editing) setDraft(fmt(value))
  }, [value, editing])

  const commit = () => {
    setEditing(false)
    const cm = Number(draft.replace(",", "."))
    if (Number.isFinite(cm) && cm > 0 && fmt(cm) !== fmt(value)) onCommit(cm)
    else setDraft(fmt(value))
  }

  return (
    <label className="flex items-center gap-1">
      <span className="text-ui-fg-subtle">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        min={0.5}
        step={0.1}
        aria-label={`Print ${label === "W" ? "width" : "height"} in cm`}
        value={draft}
        onFocus={() => setEditing(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur()
          if (e.key === "Escape") {
            setDraft(fmt(value))
            setEditing(false)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
        className="h-8 w-16 rounded-sm border border-ui-border-base bg-ui-bg-base px-1.5 text-right text-xs text-ui-fg-base"
      />
      <span className="text-ui-fg-subtle">cm</span>
    </label>
  )
}

/**
 * Exact print size for the selected artwork: type a width or height and the
 * artwork scales to it, keeping its shape and centre. Lets staff make a chest
 * logo the same size on every garment of a screen job.
 */
export default function PrintSizeInput({ widthCm, heightCm, onResize }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs">
      <span className="font-semibold text-ui-fg-base">Print size</span>
      <CmField label="W" value={widthCm} onCommit={(cm) => onResize("width", cm)} />
      <span aria-hidden className="text-ui-fg-muted">×</span>
      <CmField label="H" value={heightCm} onCommit={(cm) => onResize("height", cm)} />
    </div>
  )
}
