"use client"

import { usePageHidden } from "../halloween/use-page-hidden"
import { Bauble } from "./icons"
import s from "./christmas.module.css"

/** Bauble hanging beside the hero's "Shop the range" button. */
export default function ChristmasCtaMascot() {
  const hidden = usePageHidden()
  return (
    <Bauble
      aria-hidden
      focusable="false"
      className={`${s.cta}${hidden ? ` ${s.paused}` : ""}`}
      data-testid="christmas-cta-bauble"
    />
  )
}
