"use client"

import { InkDefs } from "../ink"
import { usePageHidden } from "../halloween/use-page-hidden"
import { Present } from "./art"
import s from "./christmas.module.css"

/** Present leaning against the hero's "Shop the range" button. */
export default function ChristmasCtaMascot() {
  const hidden = usePageHidden()
  return (
    <>
      <InkDefs />
      <Present
        aria-hidden
        focusable="false"
        className={`${s.cta}${hidden ? ` ${s.paused}` : ""}`}
        data-testid="christmas-cta-present"
      />
    </>
  )
}
