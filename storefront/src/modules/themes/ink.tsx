import type { SVGProps } from "react"

/*
 * Shared drawing kit for the seasonal mascots: manga ink + cel paint.
 *
 * Every outline is a FILLED calligraphic ribbon (`inkPath`): a centreline of
 * [x, y, width] points, thick on the shadow side and the outer silhouette,
 * thin on the lit side and interior detail, tapered to nothing at the ends.
 * `InkDefs` provides the hand-wobble + paper-grain filters and the screentone
 * and hatch patterns the art references. Moved out of the Halloween art so
 * every theme's chunk shares it without loading another theme's artwork.
 */

export type Props = SVGProps<SVGSVGElement>
export type P = readonly [number, number, number]

export const INK = "#1f1235"
export const PALE = "#f8f1ff"
export const TONGUE = "#ff5c8a"

const r1 = (n: number) => Math.round(n * 10) / 10

type Sample = { x: number; y: number; nx: number; ny: number; w: number }

/** Catmull-Rom centreline through `pts`, `steps` samples per segment. */
function samples(pts: readonly P[], closed: boolean, steps = 6): Sample[] {
  const n = pts.length
  const at = (i: number) =>
    closed ? pts[((i % n) + n) % n] : pts[Math.min(Math.max(i, 0), n - 1)]
  const segs = closed ? n : n - 1
  const out: Sample[] = []
  const push = (i: number, t: number) => {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    const t2 = t * t
    const t3 = t2 * t
    const pos = (k: 0 | 1) =>
      0.5 *
      (2 * p1[k] +
        (-p0[k] + p2[k]) * t +
        (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
        (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)
    const der = (k: 0 | 1) =>
      0.5 *
      (-p0[k] +
        p2[k] +
        2 * (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t +
        3 * (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t2)
    const dx = der(0)
    const dy = der(1)
    const len = Math.hypot(dx, dy) || 1
    out.push({
      x: pos(0),
      y: pos(1),
      nx: -dy / len,
      ny: dx / len,
      w: p1[2] + (p2[2] - p1[2]) * t,
    })
  }
  for (let i = 0; i < segs; i++) for (let k = 0; k < steps; k++) push(i, k / steps)
  if (!closed) push(segs - 1, 1)
  return out
}

const poly = (pts: { x: number; y: number }[]) =>
  pts.map((p) => `${r1(p.x)} ${r1(p.y)}`).join("L")

/** Smooth fill through the centreline. */
export function fillPath(pts: readonly P[], closed = true): string {
  return `M${poly(samples(pts, closed))}${closed ? "Z" : ""}`
}

/**
 * Calligraphic ribbon around the centreline. Open strokes taper with their
 * end widths; closed ones are a ring (use fillRule="evenodd").
 */
export function inkPath(pts: readonly P[], closed = false): string {
  const sm = samples(pts, closed)
  const left = sm.map((p) => ({ x: p.x + (p.nx * p.w) / 2, y: p.y + (p.ny * p.w) / 2 }))
  const right = sm.map((p) => ({ x: p.x - (p.nx * p.w) / 2, y: p.y - (p.ny * p.w) / 2 }))
  if (closed) return `M${poly(left)}ZM${poly(right)}Z`
  return `M${poly(left)}L${poly(right.reverse())}Z`
}

export const mirror = (pts: readonly P[], axis: number): P[] =>
  pts.map(([x, y, w]) => [2 * axis - x, y, w] as const)

/** Wobbly ring: a circle with per-point jitter, thin top-left → thick bottom-right. */
export function ring(cx: number, cy: number, r: number, jitter: number[], wMin: number, wMax: number): P[] {
  return jitter.map((j, i) => {
    const a = (i / jitter.length) * Math.PI * 2 - Math.PI * 0.75
    const rr = r + j
    // light from top-left: widest at the bottom-right (a ≈ π/4)
    const shade = (1 - Math.cos(a - Math.PI / 4)) / 2
    return [cx + rr * Math.cos(a), cy + rr * Math.sin(a), wMin + (wMax - wMin) * shade] as const
  })
}

export const Ink = ({ d, closed, fill = INK }: { d: readonly P[]; closed?: boolean; fill?: string }) => (
  <path d={inkPath(d, closed)} fill={fill} fillRule={closed ? "evenodd" : undefined} />
)

/**
 * Shared defs: hand-wobble + paper-grain filters, screentone + hatch
 * patterns. Render once per document region (ids are stable; duplicates
 * are harmless — the first wins and they're identical).
 */
export function InkDefs() {
  return (
    <svg width="0" height="0" aria-hidden focusable="false" style={{ position: "absolute" }}>
      <defs>
        <filter id="hw-wobble" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="1" seed="7" result="t" />
          <feDisplacementMap in="SourceGraphic" in2="t" scale="1.4" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="hw-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="3" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.16 0" result="g" />
          <feComposite in="g" in2="SourceGraphic" operator="in" result="gi" />
          <feBlend in="SourceGraphic" in2="gi" mode="multiply" />
        </filter>
        <pattern id="hw-tone" width="3" height="3" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="0.75" fill={INK} />
        </pattern>
        <pattern id="hw-tone-pale" width="3" height="3" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="0.75" fill={PALE} />
        </pattern>
        <pattern id="hw-hatch" width="3.5" height="3.5" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
          <rect width="0.9" height="3.5" fill={INK} />
        </pattern>
      </defs>
    </svg>
  )
}

/* ---- Face parts ------------------------------------------------------- */

/** Tall oval eye: thick upper lid, big iris, two highlights, thin lower line. */
export function Eye({ cx, cy, rx, ry, ink = INK, iris = ink }: { cx: number; cy: number; rx: number; ry: number; ink?: string; iris?: string }) {
  const lid: P[] = [
    [cx - rx * 1.05, cy - ry * 0.1, 0.4],
    [cx - rx * 0.5, cy - ry * 0.95, rx * 0.42],
    [cx + rx * 0.4, cy - ry * 0.95, rx * 0.4],
    [cx + rx * 1.05, cy - ry * 0.05, 0.4],
  ]
  const lower: P[] = [
    [cx - rx * 0.95, cy + ry * 0.2, 0.3],
    [cx, cy + ry * 1.0, rx * 0.18],
    [cx + rx * 0.95, cy + ry * 0.25, 0.3],
  ]
  return (
    <>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#fff" />
      <ellipse cx={cx + rx * 0.08} cy={cy + ry * 0.12} rx={rx * 0.62} ry={ry * 0.68} fill={iris} />
      <ellipse cx={cx - rx * 0.22} cy={cy - ry * 0.3} rx={rx * 0.26} ry={ry * 0.22} fill="#fff" />
      <circle cx={cx + rx * 0.3} cy={cy + ry * 0.4} r={rx * 0.12} fill="#fff" />
      <Ink d={lid} fill={ink} />
      <Ink d={lower} fill={ink} />
    </>
  )
}

/** Eyebrow drawn outside the head line, tapered both ends. */
export const Brow = ({ x1, y1, x2, y2, w = 2.2, ink = INK }: { x1: number; y1: number; x2: number; y2: number; w?: number; ink?: string }) => (
  <Ink d={[[x1, y1, 0.4], [(x1 + x2) / 2, (y1 + y2) / 2 - 1.2, w], [x2, y2, 0.5]]} fill={ink} />
)

/** Cheek blush: three short hatch lines. */
export const Blush = ({ x, y, ink = INK }: { x: number; y: number; ink?: string }) => (
  <>
    {[0, 1, 2].map((i) => (
      <Ink key={i} d={[[x + i * 3, y + 3, 0.3], [x + i * 3 + 2.4, y - 2, 1.0], [x + i * 3 + 3.2, y - 3.6, 0.3]]} fill={ink} />
    ))}
  </>
)

export const Sweat = ({ x, y }: { x: number; y: number }) => (
  <>
    <path d={`M${x} ${y}c-3 4-4 6-4 8a4 4 0 0 0 8 0c0-2-1-4-4-8z`} fill="#8ad3ff" />
    <Ink d={[[x - 0.5, y + 1, 0.4], [x - 3.6, y + 7, 1.4], [x - 1, y + 12, 1.2], [x + 3, y + 10, 0.9], [x + 3.4, y + 6, 0.4]]} />
  </>
)

/** Open mouth with one tooth and a tongue. */
export function Mouth({ cx, cy, w, h }: { cx: number; cy: number; w: number; h: number }) {
  const lip: P[] = [
    [cx - w * 0.5, cy - h * 0.05, 0.9],
    [cx - w * 0.25, cy - h * 0.5, 1.4],
    [cx + w * 0.25, cy - h * 0.5, 1.5],
    [cx + w * 0.5, cy - h * 0.05, 1.8],
    [cx + w * 0.28, cy + h * 0.5, 2.2],
    [cx - w * 0.28, cy + h * 0.5, 1.8],
  ]
  return (
    <>
      <path d={fillPath(lip)} fill={INK} />
      <path d={`M${cx - w * 0.22} ${cy + h * 0.1}q${w * 0.22} ${h * 0.55} ${w * 0.46} 0z`} fill={TONGUE} />
      <path d={`M${cx - w * 0.12} ${cy - h * 0.4}h${w * 0.16}v${h * 0.3}h-${w * 0.16}z`} fill="#fff" />
      <Ink d={lip} closed />
    </>
  )
}
