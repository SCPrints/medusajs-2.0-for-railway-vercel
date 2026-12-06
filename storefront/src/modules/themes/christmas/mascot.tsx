"use client"

import type { ComponentType, CSSProperties, SVGProps } from "react"

import { InkDefs } from "../ink"
import { usePageHidden } from "../halloween/use-page-hidden"
import { Bauble, Baubles, Gingerbread, HoHoHo, Lights, Present, Roo, Santa, Sleigh, Snowman, Star, Stocking, Tree, Village } from "./art"
import s from "./christmas.module.css"

type Entry = {
  label: string
  /** One-line personality note (shown on the review sheet). */
  note: string
  C: ComponentType<SVGProps<SVGSVGElement>>
}

/** Every Christmas mascot. Keys are the `name` prop of <ChristmasMascot>. */
export const MASCOTS = {
  santa: { label: "Santa", note: "Wears the SC tee under the suit. It's 38 degrees and the jacket stays on.", C: Santa },
  roo: { label: "Christmas roo", note: "Pulls the sleigh in summer. The antlers are clip-on; the attitude is real.", C: Roo },
  snowman: { label: "Beach snowman", note: "SPF 50 and zinc, reapplied hourly. Still losing about a centimetre a day.", C: Snowman },
  tree: { label: "Tree", note: "Decorated with test prints. Every bauble is a colour proof.", C: Tree },
  present: { label: "Present", note: "Every delivery box is a present now. Do not shake.", C: Present },
  gingerbread: { label: "Gingerbread", note: "Got the full DTF treatment: icing front and back.", C: Gingerbread },
  star: { label: "Sleepy star", note: "Up all night on top of the tree; naps through December.", C: Star },
  hohoho: { label: "HO HO HO!", note: "Santa's catchphrase, hand-lettered, bouncing on the beat.", C: HoHoHo },
  bauble: { label: "Bauble", note: "Hangs around the front desk on a thread, answering the phone.", C: Bauble },
  baubles: { label: "Bauble trio", note: "Same tree, three opinions on Pantone.", C: Baubles },
  stocking: { label: "Stocking", note: "Hung by the press with care. Still empty.", C: Stocking },
  sleigh: { label: "Sleigh", note: "Express shipping, Australia-wide. One roo, no reindeer.", C: Sleigh },
  lights: { label: "Fairy lights", note: "Two bulbs are always out. Nobody knows which two.", C: Lights },
  village: { label: "Village", note: "Snow on the roofs in December, in Sydney. Santa is in the chimney.", C: Village },
} satisfies Record<string, Entry>

export type ChristmasMascotName = keyof typeof MASCOTS
export const MASCOT_NAMES = Object.keys(MASCOTS) as ChristmasMascotName[]

type Props = {
  name: ChristmasMascotName
  /** Rendered width in px (height follows the artwork's aspect). */
  size?: number
  /** Idle 2–3 frame hold loop (still respects prefers-reduced-motion). */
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
    <>
      <InkDefs />
      <m.C
        className={cls}
        style={{ width: size, ...style }}
        focusable="false"
        data-mascot={name}
        {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": m.label })}
      />
    </>
  )
}
