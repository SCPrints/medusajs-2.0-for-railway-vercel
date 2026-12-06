"use client"

import { useEffect, useRef, useState } from "react"

import { usePageHidden, useReducedMotion } from "../halloween/use-page-hidden"
import { Flake } from "./art"
import { MiniTree, Snowglobe, StarBadge } from "./icons"
import s from "./christmas.module.css"

/** Snowflakes: left %, size px, fall seconds, delay seconds. Fixed so SSR-free renders stay stable. */
const FLAKES: [number, number, number, number][] = [
  [4, 10, 9, 0], [14, 7, 11, -4], [22, 12, 10, -7], [31, 8, 12, -2], [40, 11, 9.5, -5],
  [49, 7, 13, -9], [57, 10, 10.5, -1], [66, 8, 12.5, -6], [74, 12, 9, -3], [83, 7, 11.5, -8],
  [90, 10, 10, -4.5], [96, 8, 12, -0.5],
]

/**
 * Christmas overlay for the home hero: summer-night tint, a twinkling star top
 * right, light snowfall over the right of the photo, and a snowglobe with a
 * little tree at the bottom right. Everything is aria-hidden and
 * pointer-events: none. No snowfall or CSS motion under reduced motion; the
 * motion pauses while the tab is hidden or the hero is scrolled away.
 */
export default function ChristmasHeroArt() {
  const layerRef = useRef<HTMLDivElement>(null)
  const hidden = usePageHidden()
  const reduced = useReducedMotion()
  const [onScreen, setOnScreen] = useState(true)

  useEffect(() => {
    const el = layerRef.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const running = !hidden && !reduced && onScreen

  return (
    <div
      ref={layerRef}
      aria-hidden
      className={`${s.layer}${running ? "" : ` ${s.paused}`}`}
      data-testid="christmas-hero-art"
    >
      <div className={s.night} />
      {!reduced ? (
        <div className={s.snow}>
          {FLAKES.map(([left, size, dur, delay]) => (
            <Flake
              key={left}
              className={s.flake}
              focusable="false"
              style={{ left: `${left}%`, width: size, animationDuration: `${dur}s`, animationDelay: `${delay}s` }}
            />
          ))}
        </div>
      ) : null}
      <StarBadge className={s.star} focusable="false" />
      <MiniTree className={s.ground} focusable="false" />
      <Snowglobe className={s.globe} focusable="false" />
    </div>
  )
}
