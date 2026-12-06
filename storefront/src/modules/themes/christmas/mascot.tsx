"use client"

import type { ComponentType, CSSProperties, SVGProps } from "react"

import { usePageHidden } from "../halloween/use-page-hidden"
import { Lights } from "./art"
import { Bell, Bow, CandyCane, Confetti, GiftTag, GingerbreadCookie, MiniTree, ParcelStamp, Snowglobe, StarBadge, SwayBauble, WaxSeal } from "./icons"
import s from "./christmas.module.css"

type Entry = {
  label: string
  /** One-line personality note (shown on the review sheet). */
  note: string
  C: ComponentType<SVGProps<SVGSVGElement>>
}

/** Every Christmas mascot. Keys are the `name` prop of <ChristmasMascot>. */
export const MASCOTS = {
  tag: { label: "Gift tag", note: "Hanging tag; the ribbon tail flutters.", C: GiftTag },
  tree: { label: "Mini tree", note: "Ornaments twinkle in turn.", C: MiniTree },
  "candy-cane": { label: "Candy cane", note: "Gentle tilt, a gleam across the stripes.", C: CandyCane },
  bell: { label: "Bell", note: "Swings and chimes.", C: Bell },
  stamp: { label: "Parcel stamp", note: "Peeks up and settles.", C: ParcelStamp },
  star: { label: "Star", note: "Twinkles, with two sparkles.", C: StarBadge },
  bauble: { label: "Bauble", note: "Sways on its string.", C: SwayBauble },
  gingerbread: { label: "Gingerbread", note: "Bobs gently.", C: GingerbreadCookie },
  snowglobe: { label: "Snowglobe", note: "Rocks on its base; snow specks drift.", C: Snowglobe },
  bow: { label: "Bow", note: "Loops gently flex.", C: Bow },
  seal: { label: "Wax seal", note: "Pressed now and then.", C: WaxSeal },
  confetti: { label: "Starburst", note: "Confetti ring turns slowly.", C: Confetti },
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
