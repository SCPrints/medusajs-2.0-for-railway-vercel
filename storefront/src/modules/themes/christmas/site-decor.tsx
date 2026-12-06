"use client"

import { InkDefs } from "../ink"
import { usePageHidden } from "../halloween/use-page-hidden"
import { Lights } from "./art"
import s from "./christmas.module.css"

/** Fairy lights swagged across the header's top-right corner, twinkling. */
export default function ChristmasSiteDecor() {
  const hidden = usePageHidden()
  return (
    <>
      <InkDefs />
      <Lights
        aria-hidden
        focusable="false"
        className={`${s.lights}${hidden ? ` ${s.paused}` : ""}`}
        data-testid="christmas-lights"
      />
    </>
  )
}
