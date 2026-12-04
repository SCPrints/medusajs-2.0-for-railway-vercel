"use client"

import { useEffect, useState } from "react"

type Props = {
  value: number
  min: number
  max?: number
  step?: number
  onCommit: (n: number) => void
  className?: string
  "aria-label"?: string
}

/**
 * Number box the customer can clear and retype. Clamping on every keystroke
 * (Math.max(1, …)) turned an emptied box into "1", so typing 60 gave 160.
 * Whole numbers from min up apply as typed (capped at max); anything else
 * goes back to the last good value on blur.
 */
export default function NumberInput({ value, min, max, step, onCommit, className, ...rest }: Props) {
  const [text, setText] = useState(String(value))
  // Follow outside changes (+/- buttons, an AI estimate filling the box).
  useEffect(() => setText(String(value)), [value])
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={step}
      value={text}
      aria-label={rest["aria-label"]}
      onChange={(e) => {
        setText(e.target.value)
        const n = Number(e.target.value)
        if (e.target.value.trim() !== "" && Number.isFinite(n) && n >= min) onCommit(Math.min(max ?? Infinity, n))
      }}
      onBlur={() => setText(String(value))}
      className={className}
    />
  )
}
