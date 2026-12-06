"use client"

import { usePageHidden } from "../halloween/use-page-hidden"
import { GiftTag } from "./icons"
import s from "./christmas.module.css"

/** Gift tag hanging beside the hero's "Shop the range" button. */
export default function ChristmasCtaMascot() {
  const hidden = usePageHidden()
  return (
    <GiftTag
      aria-hidden
      focusable="false"
      className={`${s.cta}${hidden ? ` ${s.paused}` : ""}`}
      data-testid="christmas-cta-tag"
    />
  )
}
