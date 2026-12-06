"use client"

import type { ComponentType, CSSProperties, SVGProps } from "react"

import { usePageHidden } from "../halloween/use-page-hidden"
import { Lights } from "./art"
import { Bauble, GumNuts, Hibiscus, Horizon, Parcel, Patch, Pines, Seal, Starburst, Sun, Tide, Wave } from "./icons"
import s from "./christmas.module.css"

type Entry = {
  label: string
  /** One-line personality note (shown on the review sheet). */
  note: string
  C: ComponentType<SVGProps<SVGSVGElement>>
}

/** Every Christmas mascot. Keys are the `name` prop of <ChristmasMascot>. */
export const MASCOTS = {
  sun: { label: "Santa-hat sun", note: "Rays pulse, the disc bobs.", C: Sun },
  wave: { label: "Barrel wave", note: "Swells; the foam lines slide.", C: Wave },
  pines: { label: "Norfolk pines", note: "The grove sways, stars twinkle.", C: Pines },
  hibiscus: { label: "Hibiscus", note: "Blossom breathes, leaves sway.", C: Hibiscus },
  parcel: { label: "Parcel", note: "Hovers; the gum bough sways.", C: Parcel },
  starburst: { label: "Starburst", note: "Star swings, confetti halo breathes.", C: Starburst },
  bauble: { label: "Bauble", note: "Swings; its gold star glints.", C: Bauble },
  patch: { label: "Embroidered patch", note: "Chevrons shift, the sprig sways.", C: Patch },
  tide: { label: "Tide", note: "Water undulates, foam bubbles.", C: Tide },
  gumnuts: { label: "Gum nuts", note: "Sprig sways, the nuts bob.", C: GumNuts },
  seal: { label: "Wax seal", note: "Stamps; the ticks flash.", C: Seal },
  horizon: { label: "Outback star", note: "Strata drift, the star glints.", C: Horizon },
  lights: { label: "Fairy lights", note: "Two swags, twinkling.", C: Lights },
} satisfies Record<string, Entry>

export type ChristmasMascotName = keyof typeof MASCOTS
export const MASCOT_NAMES = Object.keys(MASCOTS) as ChristmasMascotName[]

type Props = {
  name: ChristmasMascotName
  /** Rendered width in px (height follows the artwork's aspect). */
  size?: number
  /** Gentle idle motion (off under prefers-reduced-motion). */
  animate?: boolean
  /** Decorative by default (aria-hidden). Pass false to expose the label to AT. */
  decorative?: boolean
  className?: string
  style?: CSSProperties
}

/**
 * Drop-in Christmas mascot: `<ChristmasMascot name="santa" size={120} />`.
 * Pair with `SeasonalMascot` (themes/components) to lazy-load it only when
 * the theme is active.
 */
export function ChristmasMascot({ name, size = 120, animate = true, decorative = true, className, style }: Props) {
  const hidden = usePageHidden()
  const m = MASCOTS[name]
  const cls = [s.mascot, animate ? s.idle : s.still, hidden ? s.paused : "", className ?? ""].filter(Boolean).join(" ")
  return (
    <m.C
      className={cls}
      style={{ width: size, ...style }}
      focusable="false"
      data-mascot={name}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": m.label })}
    />
  )
}
