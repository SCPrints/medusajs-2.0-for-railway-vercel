"use client"

import { useEffect, useRef, useState } from "react"

import { InkDefs } from "../ink"
import { usePageHidden, useReducedMotion } from "../halloween/use-page-hidden"
import { Flake, HoHoHo, Sleigh, Snowman, Star, Village } from "./art"
import s from "./christmas.module.css"

/** Flight is quantised to this many ms per frame (8 fps: "on threes"). */
const FRAME_MS = 125

/** Snowflakes: left %, size px, fall seconds, delay seconds. Fixed so SSR-free renders stay stable. */
const FLAKES: [number, number, number, number][] = [
  [4, 10, 9, 0], [14, 7, 11, -4], [22, 12, 10, -7], [31, 8, 12, -2], [40, 11, 9.5, -5],
  [49, 7, 13, -9], [57, 10, 10.5, -1], [66, 8, 12.5, -6], [74, 12, 9, -3], [83, 7, 11.5, -8],
  [90, 10, 10, -4.5], [96, 8, 12, -0.5],
]

type Flight = { start: number; duration: number; dir: 1 | -1; y0: number; amp: number; scale: number }

/**
 * Christmas overlay for the home hero: summer-night tint, a sleepy star top
 * right, light snowfall over the right of the photo, a snowy little street
 * along the bottom with Santa popping out of a chimney ("HO HO HO!" above
 * him), a beach snowman on the grass, and now and then a roo-drawn sleigh
 * flying across on a requestAnimationFrame loop (quantised to 8 fps so it
 * reads as drawn frames). Everything is aria-hidden and pointer-events: none.
 * No sleigh, snowfall or CSS motion under reduced motion; the loop stops
 * while the tab is hidden or the hero is scrolled away.
 */
export default function ChristmasHeroArt() {
  const layerRef = useRef<HTMLDivElement>(null)
  const sleighRef = useRef<HTMLDivElement>(null)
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

  useEffect(() => {
    const layer = layerRef.current
    const el = sleighRef.current
    if (!running || !layer || !el) return

    let flight: Flight | null = null
    let nextSpawn = performance.now() + 1500
    let raf = 0
    let lastFrame = -1
    const park = () => {
      el.style.transform = "translate3d(-300px, -300px, 0)"
    }

    const tick = (raw: number) => {
      raf = requestAnimationFrame(tick)
      const frame = Math.floor(raw / FRAME_MS)
      if (frame === lastFrame) return
      lastFrame = frame
      const now = frame * FRAME_MS
      const w = layer.clientWidth
      const h = layer.clientHeight

      if (!flight && now >= nextSpawn) {
        flight = {
          start: now,
          duration: 9000 + Math.random() * 3000,
          dir: Math.random() < 0.5 ? 1 : -1,
          y0: h * (0.1 + Math.random() * 0.25),
          amp: 10 + Math.random() * 14,
          scale: 0.75 + Math.random() * 0.35,
        }
      }
      if (!flight) return
      const p = (now - flight.start) / flight.duration
      if (p >= 1) {
        flight = null
        nextSpawn = now + 6000 + Math.random() * 8000
        park()
        return
      }
      const span = w + 260
      const x = flight.dir === 1 ? -130 + p * span : w + 130 - p * span
      const phase = p * Math.PI * 4
      const y = flight.y0 + Math.sin(phase) * flight.amp
      const tilt = Math.cos(phase) * 5 * flight.dir
      // The art faces left (the roo leads), so flip it when flying right.
      el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${-flight.dir * flight.scale}, ${flight.scale}) rotate(${tilt}deg)`
    }

    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      park()
    }
  }, [running])

  return (
    <div
      ref={layerRef}
      aria-hidden
      className={`${s.layer}${running ? "" : ` ${s.paused}`}`}
      data-testid="christmas-hero-art"
    >
      <InkDefs />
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
      <Star className={s.star} focusable="false" />
      <Village className={s.village} focusable="false" />
      <HoHoHo className={s.hoho} focusable="false" />
      <Snowman className={s.ground} focusable="false" />
      {!reduced ? (
        <div ref={sleighRef} className={s.sleigh}>
          <Sleigh focusable="false" />
        </div>
      ) : null}
    </div>
  )
}
