import type { SVGProps } from "react"

import s from "./christmas.module.css"

/*
 * Christmas weather and header decor: fairy lights and snowflakes. The
 * characters and objects placed around the site are Sean's icon set in
 * ./icons.tsx.
 */

type Props = SVGProps<SVGSVGElement>
type XY = readonly [number, number]

const LIGHT_COLOURS = ["#ff4d5e", "#ffd23f", "#5be38a", "#59c3ff", "#ff7ab8"]

/**
 * Two shallow swags across the header's top-right corner; u = 0..2 along the
 * wire. Kept shallow so the bulbs stay above the header's Account/Cart links.
 */
function swag(u: number): XY {
  const seg = u < 1 ? 0 : 1
  const t = u - seg
  const [x0, y0] = seg ? [110, 4] : [10, 3]
  const [x1, y1] = seg ? [220, 3] : [110, 4]
  return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 8 * 4 * t * (1 - t)]
}
const WIRE = Array.from({ length: 21 }, (_, i) => swag(i / 10))
const BULBS = [0.18, 0.4, 0.6, 0.82, 1.18, 1.4, 1.6, 1.82].map((u, i) => {
  const [x, y] = swag(u)
  return { x, y: y - 1, c: LIGHT_COLOURS[i % LIGHT_COLOURS.length], tilt: i % 2 ? 10 : -10 }
})

/** Fairy lights for the header; the two frames cross-fade so bulbs twinkle. */
export function Lights(props: Props) {
  const bulb = (b: (typeof BULBS)[number], glow: boolean) => (
    <g key={`${b.x}${glow}`} transform={`rotate(${b.tilt} ${b.x} ${b.y})`}>
      {glow ? <circle cx={b.x} cy={b.y + 8.5} r="7.5" fill={b.c} opacity="0.35" /> : null}
      <rect x={b.x - 2.4} y={b.y} width="4.8" height="4" rx="1" fill="#2b4a3a" />
      <ellipse cx={b.x} cy={b.y + 8.5} rx="3.5" ry="5" fill={b.c} />
      <ellipse cx={b.x - 1.1} cy={b.y + 7} rx="1" ry="1.7" fill="#fff" opacity="0.85" />
    </g>
  )
  return (
    <svg viewBox="0 0 224 30" {...props}>
      <path d={`M${WIRE.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}`} fill="none" stroke="#0e2c1f" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      <g className={s.fA}>{BULBS.map((b, i) => bulb(b, i % 2 === 0))}</g>
      <g className={s.fB}>{BULBS.map((b, i) => bulb(b, i % 2 === 1))}</g>
      {/* holly pinning the left end */}
      <path d="M10 3c-4-5-11-5-14-2 4 0 4 3 7 3-2 2-2 5 0 7 2-3 5-5 7-8z" fill="#2e9e5b" />
      <path d="M10 3c6-3 13-2 15 3-4-1-6 2-9 1 1 3 0 5-3 6 0-4-1-7-3-10z" fill="#1f7f47" />
      <circle cx="8" cy="7" r="2.6" fill="#d7263d" />
      <circle cx="12.5" cy="8" r="2.6" fill="#a91d32" />
    </svg>
  )
}

/** Small six-arm flake for the snowfall. */
export function Flake(props: Props) {
  return (
    <svg viewBox="-10 -10 20 20" {...props}>
      <g stroke="#fff" strokeWidth="1.8" strokeLinecap="round">
        {[0, 60, 120].map((a) => (
          <path key={a} d="M0 -8V8M-3 -6l3 2 3-2M-3 6l3-2 3 2" transform={`rotate(${a})`} fill="none" />
        ))}
      </g>
    </svg>
  )
}
