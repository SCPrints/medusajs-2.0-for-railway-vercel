import type { ReactNode } from "react"

import { Blush, Brow, Eye, INK, Ink, Mouth, Sweat, fillPath, mirror, type P, type Props } from "../ink"
import s from "./christmas.module.css"

/*
 * Original Christmas mascots, drawn in code in the same manga ink + cel paint
 * style as the Halloween cast (shared kit in ../ink.tsx): filled calligraphic
 * outlines through a wobble filter, a grained paint layer offset ~1px from
 * the ink, two shadow tones + screentone + hatch in the bottom-right, light
 * from the top-left. It's an Australian Christmas: a roo pulls the sleigh
 * and the snowman wears zinc. Colours are literal (decorations don't follow
 * brand tokens). No third-party characters, names or logos.
 */

type XY = readonly [number, number]

/** Line weight from the light: thin on the top-left, thick on the bottom-right. */
function W(pts: readonly XY[], lo = 1.2, hi = 3.4): P[] {
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length
  const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length
  return pts.map(([x, y]) => {
    const a = Math.atan2(y - cy, x - cx)
    return [x, y, lo + ((hi - lo) * (1 + Math.cos(a - Math.PI / 4))) / 2] as const
  })
}

/** Open stroke tapered to nothing at both ends. */
const T = (pts: readonly XY[], w = 1.2): P[] =>
  pts.map(([x, y], i) => [x, y, i === 0 || i === pts.length - 1 ? 0.3 : w] as const)

/** Straight-sided polygon: points near each corner keep the spline's edges straight. */
function edges(pts: readonly XY[], k = 0.12): XY[] {
  const out: XY[] = []
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]
    out.push(
      a,
      [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k],
      [a[0] + (b[0] - a[0]) * (1 - k), a[1] + (b[1] - a[1]) * (1 - k)]
    )
  })
  return out
}

function starPts(cx: number, cy: number, outer: number, inner: number): XY[] {
  return Array.from({ length: 10 }, (_, i) => {
    const a = ((-90 + i * 36) * Math.PI) / 180
    const r = i % 2 ? inner : outer
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const
  })
}

/** Fluffy round outline (pompoms, puffs): alternating bumps around a circle. */
function blob(cx: number, cy: number, r: number, bump = 0.12, n = 12): XY[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    const rr = r * (1 + (i % 2 ? bump : -bump / 2))
    return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)] as const
  })
}

/** Colour layer: misregistered ~1px from the ink, paper grain. */
const Paint = ({ children, at = "1.1 0.8" }: { children: ReactNode; at?: string }) => (
  <g className={s.paint} transform={`translate(${at})`} filter="url(#hw-grain)">
    {children}
  </g>
)

/** Ink layer: wobbled so no curve is perfect. */
const Lines = ({ children }: { children: ReactNode }) => (
  <g className={s.ink} filter="url(#hw-wobble)">
    {children}
  </g>
)

/**
 * Cel shading inside one shape: deep tone (hatched) → mid tone (screentone)
 * → base, each shifted toward the light, so the shadow is two crescents on
 * the bottom-right. `far` = how deep the shadow reaches, in user units.
 */
function Cel({ id, d, base, mid, deep, far = 9 }: { id: string; d: string; base: string; mid: string; deep: string; far?: number }) {
  const near = Math.max(2, far * 0.4)
  return (
    <>
      <clipPath id={id}>
        <path d={d} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <path d={d} fill={deep} />
        <path d={d} fill="url(#hw-hatch)" opacity="0.4" />
        <path d={d} fill={mid} transform={`translate(${-near} ${-near * 0.8})`} />
        <path d={d} fill="url(#hw-tone)" opacity="0.26" transform={`translate(${-near} ${-near * 0.8})`} />
        <path d={d} fill={base} transform={`translate(${-far} ${-far * 0.8})`} />
      </g>
    </>
  )
}

/** Two eyes (the right one bigger), brows, blush and a mouth. */
function Face({ x, y, gap, r = 5, mouth = 12, smile = false, brows = true }: { x: number; y: number; gap: number; r?: number; mouth?: number; smile?: boolean; brows?: boolean }) {
  const l = x - gap / 2
  const rt = x + gap / 2
  return (
    <>
      {brows ? (
        <>
          <Brow x1={l - r} y1={y - r * 1.9} x2={l + r} y2={y - r * 2.1} w={r * 0.45} />
          <Brow x1={rt - r} y1={y - r * 2.3} x2={rt + r * 1.2} y2={y - r * 2} w={r * 0.5} />
        </>
      ) : null}
      <g className={s.blink}>
        <Eye cx={l} cy={y} rx={r} ry={r * 1.4} />
        <Eye cx={rt} cy={y - 1} rx={r * 1.15} ry={r * 1.6} />
      </g>
      <Blush x={l - r * 2.7} y={y + r * 1.9} />
      <Blush x={rt + r * 1.3} y={y + r * 1.7} />
      {smile ? (
        <Ink d={T([[x - mouth / 2, y + r * 2.3], [x, y + r * 2.3 + mouth * 0.35], [x + mouth / 2, y + r * 2.2]], 1.5)} />
      ) : (
        <Mouth cx={x} cy={y + r * 2.7} w={mouth} h={mouth * 0.62} />
      )}
    </>
  )
}

const RED = { base: "#e8414e", mid: "#c22c3a", deep: "#8f1b28" }
const FUR = { base: "#fbf8f3", mid: "#dfe1ef", deep: "#b9bfdc" }
const SKIN = { base: "#ffd3b0", mid: "#f4ab86", deep: "#d98366" }
const PINE = { base: "#2fa35f", mid: "#1f7a45", deep: "#135530" }
const GOLD = { base: "#ffd23f", mid: "#f5a623", deep: "#d9800f" }
const SNOW = { base: "#f6f9ff", mid: "#cfdcf2", deep: "#a9bbdf" }
const PINK = { base: "#ff2e63", mid: "#d81b50", deep: "#9e1238" }

/* ---- Sleepy star ------------------------------------------------------ */

const STAR = starPts(56, 58, 48, 23)

/** Tree-topper on the night shift: naps through December. */
export function Star(props: Props) {
  const d = fillPath(W(STAR))
  return (
    <svg viewBox="0 0 112 108" {...props}>
      <Paint>
        <Cel id="xm-star" d={d} {...GOLD} far={10} />
        <ellipse cx="42" cy="38" rx="7" ry="3.6" fill="#fff6c8" transform="rotate(-38 42 38)" />
      </Paint>
      <Lines>
        <Ink d={W(STAR, 1.1, 3.6)} closed />
        <Ink d={T([[38, 58], [44, 62.5], [50, 58.5]], 1.7)} />
        <Ink d={T([[60, 57], [67, 62.5], [75, 56.5]], 1.9)} />
        <Blush x={30} y={69} />
        <Blush x={73} y={67} />
        <Ink d={T([[51, 71], [56, 74], [61, 71]], 1.3)} />
        <path d="M86 18h8l-8 9h8M98 6h6l-6 7h6" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </Lines>
    </svg>
  )
}

/* ---- HO HO HO! -------------------------------------------------------- */

const H = (x: number, y = 0): P[][] => [
  [[x, 10 + y, 2.2], [x - 1, 30 + y, 5.2], [x, 50 + y, 2.6]],
  [[x + 14, 9 + y, 2.0], [x + 14, 30 + y, 5.0], [x + 15, 50 + y, 2.8]],
  T([[x - 1, 30 + y], [x + 7, 29 + y], [x + 15, 28 + y]], 3.6),
]
const O = (x: number, y = 0): P[] => [[x, 10 + y, 2.4], [x - 10, 30 + y, 5.4], [x, 50 + y, 4.2], [x + 10, 30 + y, 2.4], [x + 1, 9 + y, 2.4]]

/** Hand-lettered "HO HO HO!" for beside Santa in the chimney. */
export function HoHoHo(props: Props) {
  const red = "#c1121f"
  return (
    <svg viewBox="0 0 196 66" {...props}>
      <g className={s.ink} filter="url(#hw-wobble)">
        {[8, 68, 128].map((x, i) => (
          <g key={x}>
            {H(x, i % 2 ? 4 : 0).map((d, j) => (
              <Ink key={j} d={d} fill={red} />
            ))}
            <Ink d={O(x + 34, i % 2 ? 4 : 0)} fill={red} />
          </g>
        ))}
        <Ink d={[[186, 6, 5], [185, 38, 1.6]]} fill={red} />
        <circle cx="185" cy="50" r="3.6" fill={red} />
      </g>
    </svg>
  )
}

/* ---- Santa ------------------------------------------------------------ */

const COAT: XY[] = [[8, 136], [12, 118], [28, 106], [100, 106], [116, 118], [120, 136]]
const ARM: XY[] = [[96, 114], [102, 100], [108, 90], [118, 90], [116, 102], [108, 118]]
const FACE: XY[] = [[34, 60], [46, 52], [62, 50], [78, 52], [88, 60], [90, 74], [82, 88], [62, 92], [42, 88], [32, 74]]
const BEARD: XY[] = [
  [30, 72], [24, 88], [26, 104], [36, 118], [50, 126], [64, 130], [80, 126], [92, 116], [98, 100], [96, 84], [90, 72],
  [82, 82], [72, 86], [62, 88], [52, 86], [42, 82],
]
const STACHE_L: XY[] = [[62, 84], [54, 78], [44, 80], [37, 87], [45, 91], [55, 90]]
const STACHE_R = mirror(W(STACHE_L), 62)
const HAT: XY[] = [[24, 50], [30, 30], [44, 15], [62, 8], [82, 10], [98, 20], [108, 34], [111, 46], [102, 44], [96, 34], [93, 46], [96, 50]]
const BRIM: XY[] = [[18, 50], [22, 40], [40, 36], [62, 35], [84, 36], [100, 40], [106, 50], [100, 58], [84, 60], [62, 61], [40, 60], [22, 58]]
const POM = W(blob(111, 52, 9.5), 1, 2.6)

const MITT: XY[] = [[108, 84], [110, 72], [118, 68], [124, 74], [124, 84], [118, 90]]
const THUMB: XY[] = [[110, 80], [104, 76], [104, 70], [110, 72]]
const CUFF_W = W(blob(113, 90, 7, 0.1, 10), 0.8, 2)

/** The waving arm (drawn twice: one per frame). */
function Mitten({ paint }: { paint?: boolean }) {
  return paint ? (
    <>
      <path d={fillPath(W(ARM))} fill={RED.base} />
      <path d={fillPath(W(THUMB))} fill={PINE.base} />
      <path d={fillPath(W(MITT))} fill={PINE.base} />
      <path d={fillPath(CUFF_W)} fill={FUR.base} />
    </>
  ) : (
    <>
      <Ink d={W(ARM)} closed />
      <Ink d={W(THUMB, 0.6, 1.6)} closed />
      <Ink d={W(MITT, 0.8, 2.2)} closed />
      <Ink d={CUFF_W} closed />
    </>
  )
}

/** Santa's drawing as a group, so the village can put him in its chimney. */
export function SantaFig() {
  const coat = fillPath(W(COAT))
  const face = fillPath(W(FACE))
  const beard = fillPath(W(BEARD))
  const hat = fillPath(W(HAT))
  const brim = fillPath(W(BRIM))
  return (
    <>
      <Paint>
        <Cel id="xm-santa-coat" d={coat} {...RED} far={12} />
        <g className={s.fA}>
          <Mitten paint />
        </g>
        <g className={s.fB} transform="rotate(-16 100 114)">
          <Mitten paint />
        </g>
        <Cel id="xm-santa-face" d={face} {...SKIN} far={7} />
        <ellipse cx="44" cy="79" rx="6" ry="4" fill="#ff9aa2" />
        <ellipse cx="81" cy="78" rx="6" ry="4" fill="#ff9aa2" />
        <Cel id="xm-santa-beard" d={beard} {...FUR} far={10} />
        <path d={fillPath(W(STACHE_L))} fill={FUR.base} />
        <path d={fillPath(STACHE_R)} fill={FUR.mid} />
        <Cel id="xm-santa-hat" d={hat} {...RED} far={10} />
        <Cel id="xm-santa-brim" d={brim} {...FUR} far={6} />
        <path d={fillPath(POM)} fill={FUR.base} />
        <path d="M30 44c10-5 24-7 32-7-12 2-22 5-30 9z" fill="#fff" />
      </Paint>
      <Lines>
        <Ink d={W(COAT)} closed />
        <g className={s.fA}>
          <Mitten />
        </g>
        <g className={s.fB} transform="rotate(-16 100 114)">
          <Mitten />
        </g>
        <Ink d={W(FACE, 1, 2.6)} closed />
        <Ink d={W(BEARD)} closed />
        <Ink d={T([[40, 104], [46, 112], [48, 120]], 1)} />
        <Ink d={T([[84, 102], [80, 112], [76, 118]], 1.2)} />
        <Ink d={W(STACHE_L, 0.8, 2)} closed />
        <Ink d={STACHE_R} closed />
        <circle cx="62" cy="78" r="5.6" fill="#ff6b6b" />
        <circle cx="60.4" cy="76.4" r="1.6" fill="#fff" />
        <Ink d={W(starPts(62, 78, 5.8, 5.6), 0.6, 1.8)} closed />
        <Mouth cx={62} cy={97} w={14} h={9} />
        <g className={s.blink}>
          <Eye cx={51} cy={69} rx={4.4} ry={6} />
          <Eye cx={73} cy={68} rx={5} ry={7} />
        </g>
        <path d="M42 62c4-5 10-6 14-3-3 2-9 3-14 3zM68 59c5-3 11-2 14 2-5 1-10 0-14-2z" fill={FUR.base} />
        <Ink d={T([[42, 62], [49, 57.5], [56, 59.5]], 1.2)} />
        <Ink d={T([[68, 59.5], [75, 56.5], [82, 61]], 1.3)} />
        <Ink d={W(HAT)} closed />
        <Ink d={W(BRIM, 1, 3)} closed />
        <Ink d={POM} closed />
      </Lines>
    </>
  )
}

/** Wears the SC tee under the suit; it's 38 degrees and the jacket stays on. */
export function Santa(props: Props) {
  return (
    <svg viewBox="0 0 128 136" {...props}>
      <SantaFig />
    </svg>
  )
}

/* ---- Christmas roo ---------------------------------------------------- */

const ROO_HEAD: XY[] = [[30, 44], [34, 34], [44, 26], [58, 24], [68, 30], [70, 42], [64, 52], [52, 56], [40, 54], [30, 51]]
const ROO_EAR_L: XY[] = [[47, 28], [43, 12], [47, 3], [54, 13], [56, 26]]
const ROO_EAR_R: XY[] = [[58, 26], [62, 10], [69, 3], [71, 16], [66, 30]]
const ANTLER_L: XY[] = [[48, 24], [40, 18], [30, 14], [22, 8], [20, 4], [25, 5], [32, 10], [31, 2], [35, 1], [37, 10], [44, 16], [52, 22]]
const ANTLER_R = mirror(W(ANTLER_L), 58)
const ROO_BODY: XY[] = [[58, 52], [72, 56], [82, 70], [90, 90], [94, 108], [88, 122], [70, 128], [50, 126], [40, 114], [40, 94], [44, 74], [50, 60]]
const ROO_BELLY: XY[] = [[50, 76], [64, 72], [74, 84], [76, 104], [66, 120], [52, 118], [46, 100]]
const ROO_THIGH: XY[] = [[62, 96], [80, 96], [92, 110], [86, 126], [66, 128], [58, 116]]
const ROO_ARM: XY[] = [[50, 70], [42, 78], [38, 86], [43, 90], [49, 84], [56, 78]]
const ROO_TAIL: XY[] = [[86, 112], [100, 118], [112, 124], [118, 132], [110, 134], [96, 128], [84, 124]]
const ROO_FOOT: XY[] = [[44, 122], [30, 126], [14, 128], [10, 134], [30, 137], [56, 135], [66, 126]]
const FUR_ROO = { base: "#d08b4f", mid: "#a8652f", deep: "#7e4a22" }

/** Pulls the sleigh in summer. The antlers are clip-on; the attitude is real. */
export function Roo(props: Props) {
  return (
    <svg viewBox="0 0 124 140" {...props}>
      <Paint>
        <path d={fillPath(W(ANTLER_L))} fill="#9c6634" />
        <path d={fillPath(ANTLER_R)} fill="#7e4f26" />
        <Cel id="xm-roo-tail" d={fillPath(W(ROO_TAIL))} {...FUR_ROO} far={5} />
        <Cel id="xm-roo-body" d={fillPath(W(ROO_BODY))} {...FUR_ROO} far={12} />
        <path d={fillPath(W(ROO_BELLY))} fill="#f4d7ad" />
        <Cel id="xm-roo-thigh" d={fillPath(W(ROO_THIGH))} {...FUR_ROO} far={7} />
        <Cel id="xm-roo-foot" d={fillPath(W(ROO_FOOT))} {...FUR_ROO} far={4} />
        <path d={fillPath(W(ROO_ARM))} fill={FUR_ROO.base} />
        <path d={fillPath(W(ROO_EAR_L))} fill={FUR_ROO.base} />
        <path d={fillPath(W(ROO_EAR_R))} fill={FUR_ROO.mid} />
        <path d="M49 24l-3-14 6 10zM62 24l5-15 1 13z" fill="#ffb0a0" />
        <Cel id="xm-roo-head" d={fillPath(W(ROO_HEAD))} {...FUR_ROO} far={7} />
        <path d="M34 42c4-8 12-14 20-15-8 3-14 8-18 16z" fill="#f0b47e" />
      </Paint>
      <Lines>
        <Ink d={W(ANTLER_L, 0.8, 2.2)} closed />
        <Ink d={ANTLER_R} closed />
        <Ink d={W(ROO_TAIL)} closed />
        <Ink d={W(ROO_BODY)} closed />
        <Ink d={T([[50, 102], [62, 108], [74, 102]], 1.4)} />
        <Ink d={W(ROO_THIGH, 0.8, 2.6)} closed />
        <Ink d={W(ROO_FOOT)} closed />
        <Ink d={W(ROO_ARM, 0.8, 2)} closed />
        <Ink d={W(ROO_EAR_L)} closed />
        <Ink d={W(ROO_EAR_R)} closed />
        <Ink d={W(ROO_HEAD)} closed />
        <circle cx="28.5" cy="46" r="4.8" fill="#ff3b3b" />
        <circle cx="27" cy="44.4" r="1.4" fill="#fff" />
        <Ink d={W(starPts(28.5, 46, 5, 4.8), 0.5, 1.6)} closed />
        <Brow x1={41} y1={28} x2={49} y2={27} w={2} />
        <Brow x1={55} y1={26} x2={64} y2={28} w={2.2} />
        <g className={s.blink}>
          <Eye cx={45} cy={36} rx={4} ry={6} />
          <Eye cx={58} cy={35} rx={4.4} ry={6.6} />
        </g>
        <Ink d={T([[34, 52], [40, 54.5], [46, 51]], 1.3)} />
        <Blush x={50} y={46} />
      </Lines>
    </svg>
  )
}

/* ---- Beach snowman ---------------------------------------------------- */

const SM_BASE: XY[] = [[22, 92], [30, 78], [55, 72], [80, 78], [90, 94], [88, 112], [70, 122], [40, 122], [20, 112]]
const SM_HEAD: XY[] = [[34, 48], [40, 36], [55, 32], [70, 36], [78, 50], [74, 66], [56, 74], [40, 70], [33, 60]]
const SM_SCARF: XY[] = [[32, 66], [56, 72], [80, 64], [82, 72], [58, 80], [30, 74]]
const SM_TAIL: XY[] = [[66, 74], [72, 90], [68, 100], [60, 98], [62, 84], [58, 76]]
const SM_NOSE: XY[] = [[56, 56], [74, 60], [80, 64], [72, 64], [56, 62]]

/** SPF 50, reapplied hourly. Still losing about a centimetre a day. */
export function Snowman(props: Props) {
  return (
    <svg viewBox="0 0 112 132" {...props}>
      <Paint>
        <ellipse cx="55" cy="123" rx="46" ry="7" fill="#bfe3ff" />
        <path d="M24 122c10-3 26-2 34 0-12 2-24 2-34 0z" fill="#fff" />
        <Cel id="xm-sm-base" d={fillPath(W(SM_BASE))} {...SNOW} far={11} />
        <path d="M86 108c4 4 5 9 3 13-3-3-4-8-3-13zM24 106c-3 5-3 10-1 14 2-4 3-9 1-14z" fill={SNOW.mid} />
        <Cel id="xm-sm-head" d={fillPath(W(SM_HEAD))} {...SNOW} far={9} />
        <path d={fillPath(W(SM_TAIL))} fill={RED.mid} />
        <path d={fillPath(W(SM_SCARF))} fill={RED.base} />
        <path d="M40 68l4 8M50 71l3 8M62 71l2 8M72 67l2 8" stroke="#fff" strokeWidth="3" />
        <path d={fillPath(W(SM_NOSE))} fill="#ff8a1f" />
        <path d="M63 57l3 6M67 58l2.5 5.6" stroke="#fff" strokeWidth="2.4" />
      </Paint>
      <Lines>
        <Ink d={W(SM_BASE)} closed />
        <Ink d={T([[86, 108], [90, 116], [88, 121]], 1.2)} />
        <Ink d={T([[24, 106], [22, 114], [23, 120]], 1)} />
        <Ink d={W(SM_HEAD)} closed />
        <Ink d={W(SM_TAIL, 0.8, 2.2)} closed />
        <Ink d={W(SM_SCARF, 0.8, 2.4)} closed />
        <Ink d={W(SM_NOSE, 0.6, 1.8)} closed />
        {/* sunnies */}
        <path d="M38 44h14c1 6-2 10-7 10s-8-4-7-10zM58 43h15c1 7-2 11-8 11s-8-5-7-11z" fill={INK} />
        <path d="M42 46l4 0-5 5zM62 45l5 0-6 6z" fill="#7fb8ff" />
        <Ink d={T([[51, 45], [55, 43.5], [59, 45]], 1.4)} />
        <Ink d={T([[38, 45], [33, 42]], 1.2)} />
        <Ink d={T([[73, 44], [78, 41]], 1.4)} />
        <Ink d={T([[48, 64], [55, 66], [62, 64]], 1.4)} />
        {[[46, 90], [55, 98], [55, 110]].map(([x, y]) => (
          <circle key={y} cx={x + 4} cy={y} r="2.6" fill={INK} />
        ))}
        {/* twig arms */}
        <Ink d={T([[24, 86], [12, 76], [4, 70]], 1.8)} />
        <Ink d={T([[12, 76], [8, 82]], 1.2)} />
        <Ink d={T([[86, 86], [98, 76], [106, 64]], 2)} />
        <Ink d={T([[98, 76], [106, 78]], 1.3)} />
        <Sweat x={84} y={34} />
      </Lines>
    </svg>
  )
}

/* ---- Tree ------------------------------------------------------------- */

const TREE: XY[] = [
  [55, 12], [68, 30], [62, 31], [78, 52], [70, 53], [90, 78], [81, 79], [100, 104], [76, 108], [55, 110], [34, 108],
  [10, 104], [29, 79], [20, 78], [40, 53], [32, 52], [48, 31], [42, 30],
]
const POT = edges([[34, 116], [76, 116], [72, 136], [38, 136]])
const BAUBLES: [number, number, string][] = [
  [30, 96, "#00b7eb"],
  [82, 94, "#ff2e63"],
  [42, 44, "#ffd23f"],
  [72, 62, "#3b2a55"],
]

/** Decorated with test prints. Every bauble is a colour proof. */
export function Tree(props: Props) {
  const tree = fillPath(W(TREE))
  return (
    <svg viewBox="0 0 112 140" {...props}>
      <Paint>
        <rect x="48" y="104" width="14" height="14" fill="#7e4a22" />
        <Cel id="xm-tree-pot" d={fillPath(W(POT))} {...PINK} far={6} />
        <Cel id="xm-tree" d={tree} {...PINE} far={12} />
        <path d="M30 76c6-10 12-18 18-24-4 8-9 16-14 25z" fill="#7fd99a" />
        <path d="M22 100c10-6 50-10 70-12" fill="none" stroke="#ffc83d" strokeWidth="2.6" />
        <path d="M36 66c10 4 26 4 40-2" fill="none" stroke="#ffc83d" strokeWidth="2.2" />
        {BAUBLES.map(([x, y, c]) => (
          <g key={c}>
            <circle cx={x} cy={y} r="6" fill={c} />
            <circle cx={x - 2} cy={y - 2} r="1.6" fill="#fff" />
          </g>
        ))}
        <Cel id="xm-tree-star" d={fillPath(W(starPts(55, 12, 11, 5)))} {...GOLD} far={3} />
      </Paint>
      <Lines>
        <Ink d={W(TREE)} closed />
        <Ink d={W(POT)} closed />
        <Ink d={T([[38, 122], [55, 123], [73, 122]], 1.2)} />
        {BAUBLES.map(([x, y, c]) => (
          <Ink key={c} d={W(starPts(x, y, 6.2, 6), 0.6, 1.8)} closed />
        ))}
        <Ink d={W(starPts(55, 12, 11, 5), 0.6, 1.8)} closed />
        <Face x={55} y={68} gap={18} r={4.2} mouth={11} />
      </Lines>
    </svg>
  )
}

/* ---- Present ---------------------------------------------------------- */

const BOX_FRONT = edges([[16, 52], [74, 60], [74, 114], [18, 106]])
const BOX_SIDE = edges([[74, 60], [106, 48], [104, 100], [74, 114]])
const BOX_TOP = edges([[16, 52], [50, 40], [106, 48], [74, 60]])
const BOW_L: XY[] = [[60, 46], [48, 42], [36, 34], [34, 24], [44, 22], [54, 32], [60, 42]]
const BOW_R: XY[] = [[64, 46], [76, 42], [88, 34], [92, 24], [82, 22], [70, 32], [64, 42]]

/** Every delivery box is a present now. Do not shake. */
export function Present(props: Props) {
  return (
    <svg viewBox="0 0 120 118" {...props}>
      <Paint>
        <Cel id="xm-box-front" d={fillPath(W(BOX_FRONT))} {...PINK} far={9} />
        <Cel id="xm-box-side" d={fillPath(W(BOX_SIDE))} base={PINK.mid} mid={PINK.deep} deep="#6e0c26" far={8} />
        <path d={fillPath(W(BOX_TOP))} fill="#ff6f91" />
        {/* ribbon: across the top and down the side */}
        <path d="M30 47l10-3 52 10-10 3zM60 42l10 1-12 15-10-1z" fill={GOLD.base} />
        <path d="M86 52l10-4-1 50-10 5z" fill={GOLD.mid} />
        <path d={fillPath(W(BOW_L))} fill={GOLD.base} />
        <path d={fillPath(W(BOW_R))} fill={GOLD.mid} />
        <circle cx="62" cy="44" r="5" fill={GOLD.base} />
        <path d="M24 60l14 2-2 8-14-2z" fill="#fff8e6" />
      </Paint>
      <Lines>
        <Ink d={W(BOX_FRONT)} closed />
        <Ink d={W(BOX_SIDE)} closed />
        <Ink d={W(BOX_TOP, 1, 2.2)} closed />
        <Ink d={T([[86, 52], [85, 76], [85, 103]], 1)} />
        <Ink d={T([[96, 48], [95, 74], [95, 98]], 1.2)} />
        <Ink d={W(BOW_L, 0.8, 2)} closed />
        <Ink d={W(BOW_R, 0.8, 2.2)} closed />
        <Ink d={W(starPts(62, 44, 5, 4.8), 0.6, 1.6)} closed />
        <Ink d={T([[24, 60], [38, 62], [36, 70], [22, 68], [24, 60]], 0.8)} />
        <Face x={45} y={80} gap={22} r={4.6} mouth={13} />
      </Lines>
    </svg>
  )
}

/* ---- Gingerbread ------------------------------------------------------ */

const GINGER: XY[] = [
  [55, 8], [70, 12], [76, 26], [72, 40], [66, 46], [86, 50], [100, 56], [100, 66], [88, 68], [72, 66], [74, 86],
  [86, 108], [84, 120], [72, 120], [56, 100], [40, 120], [28, 120], [26, 108], [38, 86], [38, 66], [22, 68],
  [10, 66], [10, 56], [24, 50], [44, 46], [38, 40], [34, 26], [40, 12],
]
const GB = { base: "#c97b3c", mid: "#a05a26", deep: "#7a3f17" }

/** Got the full DTF treatment: icing front and back. */
export function Gingerbread(props: Props) {
  const zig = (x: number, y: number, vertical = false): XY[] =>
    vertical
      ? [[x, y], [x + 4, y + 2.5], [x, y + 5], [x + 4, y + 7.5], [x, y + 10]]
      : [[x, y], [x + 2.5, y + 4], [x + 5, y], [x + 7.5, y + 4], [x + 10, y]]
  return (
    <svg viewBox="0 0 110 128" {...props}>
      <Paint>
        <Cel id="xm-ginger" d={fillPath(W(GINGER))} {...GB} far={10} />
        <path d="M42 16c4-6 10-8 16-7-6 2-11 4-14 9z" fill="#e9a466" />
        <rect x="44" y="70" width="24" height="22" rx="3" fill="#fff6ea" />
      </Paint>
      <Lines>
        <Ink d={W(GINGER)} closed />
        {[zig(90, 54, true), zig(16, 56, true), zig(28, 108), zig(72, 108)].map((d, i) => (
          <Ink key={i} d={T(d, 1.6)} fill="#fff" />
        ))}
        {/* the print: SC, in brand pink */}
        <Ink d={T([[53, 75], [48, 74.5], [48, 79.5], [53, 81.5], [53, 86.5], [47.5, 86.5]], 1.9)} fill="#ff2e63" />
        <Ink d={T([[64, 75], [58.5, 75.5], [57.5, 81], [58.5, 86.5], [64, 86.5]], 1.9)} fill="#ff2e63" />
        <Ink d={T([[44, 70], [44, 92], [68, 92], [68, 70], [44, 70]], 0.6)} />
        <Face x={55} y={28} gap={15} r={3.6} mouth={10} smile />
      </Lines>
    </svg>
  )
}

/* ---- Bauble on a thread ---------------------------------------------- */

const BALL = W(starPts(35, 76, 26, 25.4))

/** Hangs around the front desk on a thread, answering the phone. */
export function Bauble(props: Props) {
  return (
    <svg viewBox="0 0 70 112" {...props}>
      <Lines>
        <Ink d={T([[35, 0], [35.5, 24], [35, 44]], 0.9)} />
      </Lines>
      <g className={s.dangle}>
        <Paint>
          <Cel id="xm-bauble" d={fillPath(BALL)} {...RED} far={10} />
          <path d="M10 82c16 6 34 6 50 0v8c-16 6-34 6-50 0z" fill="#fff" />
          <ellipse cx="24" cy="62" rx="6" ry="3.4" fill="#ffb3b8" transform="rotate(-40 24 62)" />
          <rect x="28" y="44" width="14" height="9" rx="2" fill={GOLD.base} />
        </Paint>
        <Lines>
          <Ink d={BALL} closed />
          <Ink d={T([[28, 44], [35, 43], [42, 44], [42, 53], [28, 53], [28, 44]], 1)} />
          <Ink d={T([[11, 82], [35, 87], [59, 82]], 1)} />
          <Ink d={T([[11, 90], [35, 95], [59, 90]], 1.2)} />
          <Face x={35} y={70} gap={16} r={3.6} mouth={9} smile />
        </Lines>
      </g>
    </svg>
  )
}

/* ---- Bauble trio ------------------------------------------------------ */

const TRIO: { x: number; y: number; r: number; c: typeof RED; mood: "happy" | "cross" | "shock" }[] = [
  { x: 28, y: 60, r: 17, c: RED, mood: "happy" },
  { x: 66, y: 68, r: 19, c: GOLD, mood: "cross" },
  { x: 104, y: 58, r: 16, c: { base: "#3fb8f0", mid: "#1f8fcf", deep: "#14619a" }, mood: "shock" },
]

/** Same tree, three opinions on Pantone. */
export function Baubles(props: Props) {
  return (
    <svg viewBox="0 0 132 96" {...props}>
      <Paint>
        <path d="M2 14c30-8 60-10 128-4-40 2-90 4-128 8z" fill={PINE.mid} />
        {TRIO.map((b) => (
          <g key={b.mood}>
            <Cel id={`xm-trio-${b.mood}`} d={fillPath(W(starPts(b.x, b.y, b.r, b.r - 0.6)))} {...b.c} far={b.r * 0.4} />
            <ellipse cx={b.x - b.r * 0.4} cy={b.y - b.r * 0.45} rx={b.r * 0.22} ry={b.r * 0.12} fill="#fff" opacity="0.8" transform={`rotate(-40 ${b.x - b.r * 0.4} ${b.y - b.r * 0.45})`} />
            <rect x={b.x - 4} y={b.y - b.r - 5} width="8" height="6" rx="1.5" fill={GOLD.base} />
          </g>
        ))}
      </Paint>
      <Lines>
        <Ink d={T([[2, 14], [40, 9], [80, 9], [130, 12]], 2.2)} fill={PINE.deep} />
        {[[14, 12], [34, 8], [56, 9], [80, 8], [102, 10], [122, 11]].map(([x, y]) => (
          <Ink key={x} d={T([[x, y], [x + 4, y - 6]], 1.1)} fill={PINE.deep} />
        ))}
        {TRIO.map((b) => (
          <g key={b.mood}>
            <Ink d={T([[b.x, 12], [b.x, b.y - b.r - 5]], 0.8)} />
            <Ink d={W(starPts(b.x, b.y, b.r, b.r - 0.6))} closed />
            <g className={s.blink}>
              <Eye cx={b.x - b.r * 0.3} cy={b.y - 1} rx={b.r * 0.2} ry={b.r * 0.3} />
              <Eye cx={b.x + b.r * 0.3} cy={b.y - 2} rx={b.r * 0.22} ry={b.r * 0.33} />
            </g>
            {b.mood === "happy" ? <Ink d={T([[b.x - 5, b.y + 7], [b.x, b.y + 10], [b.x + 5, b.y + 7]], 1.4)} /> : null}
            {b.mood === "cross" ? (
              <>
                <Brow x1={b.x - 10} y1={b.y - 10} x2={b.x - 2} y2={b.y - 7} w={2.4} />
                <Brow x1={b.x + 2} y1={b.y - 7} x2={b.x + 10} y2={b.y - 10} w={2.4} />
                <Ink d={T([[b.x - 5, b.y + 9], [b.x, b.y + 7], [b.x + 5, b.y + 9]], 1.4)} />
              </>
            ) : null}
            {b.mood === "shock" ? <ellipse cx={b.x} cy={b.y + 8} rx="2.6" ry="3.4" fill={INK} /> : null}
          </g>
        ))}
        <Blush x={14} y={66} />
        <Blush x={94} y={64} />
      </Lines>
    </svg>
  )
}

/* ---- Stocking --------------------------------------------------------- */

const STOCK: XY[] = [[22, 28], [62, 28], [62, 78], [80, 88], [86, 104], [76, 118], [54, 118], [30, 106], [22, 86]]
const CUFF: XY[] = [[16, 10], [66, 8], [70, 20], [66, 32], [18, 34], [14, 22]]

/** Hung by the press with care. Still empty. */
export function Stocking(props: Props) {
  const sock = fillPath(W(STOCK))
  return (
    <svg viewBox="0 0 92 126" {...props}>
      <Paint>
        <Cel id="xm-stock" d={sock} {...RED} far={10} />
        <clipPath id="xm-stock-clip">
          <path d={sock} />
        </clipPath>
        <g clipPath="url(#xm-stock-clip)">
          <path d="M66 86c10 2 18 8 22 18v20H60z" fill={PINE.base} />
          <path d="M18 96c8 0 14 6 16 14l-2 10H14z" fill={PINE.mid} />
        </g>
        <Cel id="xm-stock-cuff" d={fillPath(W(CUFF))} {...FUR} far={6} />
      </Paint>
      <Lines>
        <Ink d={T([[22, 12], [16, 0], [10, 4], [14, 12]], 1.2)} />
        <Ink d={W(STOCK)} closed />
        <Ink d={T([[66, 86], [76, 92], [84, 102]], 1)} />
        <Ink d={T([[18, 96], [28, 100], [33, 110]], 1)} />
        <Ink d={W(CUFF, 1, 2.8)} closed />
        <Face x={42} y={54} gap={16} r={4} mouth={8} />
      </Lines>
    </svg>
  )
}

/* ---- Sleigh (flies across the hero) ---------------------------------- */

const SLEIGH: XY[] = [[60, 30], [64, 44], [74, 52], [120, 52], [134, 40], [138, 26], [130, 22], [126, 32], [116, 38], [80, 38], [74, 28]]
const SACK: XY[] = [[88, 38], [86, 24], [96, 12], [108, 14], [114, 26], [112, 38]]
const FLY_ROO: XY[] = [[6, 30], [14, 22], [24, 22], [34, 26], [44, 30], [54, 34], [48, 38], [36, 40], [24, 40], [14, 36]]
const FLY_HEAD: XY[] = [[2, 24], [6, 18], [14, 16], [20, 20], [18, 28], [8, 30]]

/** Express shipping, Australia-wide. One roo, no reindeer. */
export function Sleigh(props: Props) {
  return (
    <svg viewBox="0 0 150 72" {...props}>
      <Paint>
        <path d={fillPath(W(SACK))} fill="#b07a45" />
        <rect x="76" y="28" width="12" height="12" fill={PINK.base} />
        <rect x="114" y="24" width="12" height="14" fill="#2ec4b6" />
        <Cel id="xm-sleigh" d={fillPath(W(SLEIGH))} {...RED} far={6} />
        <path d={fillPath(W(FLY_ROO))} fill={FUR_ROO.base} />
        <path d={fillPath(W(FLY_HEAD))} fill={FUR_ROO.base} />
        <path d="M12 16l-2-10 5 8zM16 17l3-10 1 10z" fill={FUR_ROO.mid} />
      </Paint>
      <Lines>
        <Ink d={W(SACK, 0.8, 2)} closed />
        <Ink d={T([[76, 28], [88, 28], [88, 40]], 0.8)} />
        <Ink d={T([[114, 24], [126, 24], [126, 38]], 0.8)} />
        <Ink d={W(SLEIGH)} closed />
        <Ink d={T([[56, 58], [70, 62], [124, 62], [138, 56], [142, 48]], 2.4)} fill="#c58a12" />
        <Ink d={T([[78, 52], [80, 61]], 1.2)} />
        <Ink d={T([[118, 52], [116, 61]], 1.2)} />
        <Ink d={T([[16, 26], [40, 30], [64, 34]], 0.8)} fill="#c58a12" />
        <Ink d={W(FLY_ROO, 0.8, 2)} closed />
        <Ink d={W(FLY_HEAD, 0.6, 1.6)} closed />
        <Ink d={T([[44, 36], [56, 44], [66, 46]], 2.2)} />
        <Ink d={T([[36, 38], [44, 46], [50, 52]], 1.8)} />
        <Ink d={T([[22, 38], [20, 46]], 1.4)} />
        <Ink d={T([[12, 16], [8, 6], [4, 4]], 1.2)} fill="#7e4f26" />
        <Ink d={T([[16, 16], [20, 6], [24, 4]], 1.2)} fill="#7e4f26" />
        <circle cx="2.5" cy="25" r="2.4" fill="#ff3b3b" />
        <circle cx="11" cy="22" r="1.4" fill={INK} />
      </Lines>
    </svg>
  )
}

/* ---- Fairy lights (header) ------------------------------------------- */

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
const WIRE: XY[] = Array.from({ length: 21 }, (_, i) => swag(i / 10))
const BULBS = [0.18, 0.4, 0.6, 0.82, 1.18, 1.4, 1.6, 1.82].map((u, i) => {
  const [x, y] = swag(u)
  return { x, y: y - 1, c: LIGHT_COLOURS[i % LIGHT_COLOURS.length], tilt: i % 2 ? 10 : -10 }
})

/** Two bulbs are always out. Nobody knows which two. */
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
      <Lines>
        <Ink d={T(WIRE, 1.3)} fill="#163326" />
      </Lines>
      <g className={s.fA}>{BULBS.map((b, i) => bulb(b, i % 2 === 0))}</g>
      <g className={s.fB}>{BULBS.map((b, i) => bulb(b, i % 2 === 1))}</g>
      {/* holly pinning the left end */}
      <Paint>
        <path d="M10 3c-4-5-11-5-14-2 4 0 4 3 7 3-2 2-2 5 0 7 2-3 5-5 7-8z" fill={PINE.base} />
        <path d="M10 3c6-3 13-2 15 3-4-1-6 2-9 1 1 3 0 5-3 6 0-4-1-7-3-10z" fill={PINE.mid} />
        <circle cx="8" cy="7" r="2.6" fill="#e8414e" />
        <circle cx="12.5" cy="8" r="2.6" fill="#c22c3a" />
      </Paint>
    </svg>
  )
}

/* ---- Village (hero, bottom-right) ------------------------------------ */

function pine(x: number, base: number, h: number, w: number): XY[] {
  return [
    [x, base - h], [x + w * 0.3, base - h * 0.5], [x + w * 0.16, base - h * 0.48], [x + w * 0.5, base],
    [x - w * 0.5, base], [x - w * 0.16, base - h * 0.48], [x - w * 0.3, base - h * 0.5],
  ]
}
const PINES = [pine(28, 118, 64, 40), pine(60, 120, 40, 28), pine(300, 116, 56, 36)]
const HOUSE_A = edges([[100, 84], [150, 84], [150, 118], [100, 118]])
const ROOF_A: XY[] = [[92, 88], [125, 58], [158, 88], [150, 92], [125, 70], [100, 92]]
const HOUSE_B = edges([[196, 78], [272, 78], [272, 118], [196, 118]])
const ROOF_B: XY[] = [[186, 82], [234, 44], [282, 82], [272, 86], [234, 58], [196, 86]]
const CHIMNEY = edges([[250, 40], [266, 40], [266, 62], [250, 62]])
const GROUND: XY[] = [[0, 118], [40, 113], [80, 117], [120, 112], [170, 116], [220, 110], [270, 115], [320, 110]]
const EAVE_BULBS: XY[] = [[196, 80], [206, 72], [216, 64], [226, 57], [242, 57], [252, 64], [262, 72], [272, 80]]

/**
 * A snowy little street for the bottom of the hero. Santa pops up out of the
 * chimney on house B (clipped so he's only ever above the chimney pot).
 */
export function Village(props: Props) {
  return (
    <svg viewBox="0 0 320 132" {...props}>
      <Paint>
        {PINES.map((p, i) => (
          <Cel key={i} id={`xm-pine-${i}`} d={fillPath(W(p))} {...PINE} far={6} />
        ))}
        <Cel id="xm-house-a" d={fillPath(W(HOUSE_A))} base="#f3d7b6" mid="#d9b28a" deep="#b08560" far={7} />
        <Cel id="xm-house-b" d={fillPath(W(HOUSE_B))} base="#f7e1c4" mid="#ddb991" deep="#b08560" far={8} />
        <rect x="114" y="94" width="16" height="13" fill="#ffd23f" />
        <rect x="210" y="88" width="18" height="14" fill="#ffd23f" />
        <rect x="242" y="96" width="14" height="22" fill="#a0522d" />
        <path d={fillPath(W(ROOF_A))} fill={SNOW.base} />
        <path d={fillPath(W(ROOF_B))} fill={SNOW.base} />
        <path d="M128 62l26 26-4 3-24-21zM238 48l42 34-8 4-36-28z" fill={SNOW.mid} />
      </Paint>
      <clipPath id="xm-chimney-clip">
        <rect x="200" y="-40" width="120" height="81" />
      </clipPath>
      <g clipPath="url(#xm-chimney-clip)">
        <g className={s.pop}>
          <g transform="translate(231.4 0) scale(0.4)">
            <SantaFig />
          </g>
        </g>
      </g>
      <Paint>
        <Cel id="xm-chimney" d={fillPath(W(CHIMNEY))} base="#c0533a" mid="#9a3b27" deep="#6e2616" far={4} />
        <path d="M246 40c4-5 20-5 24 0-6 2-18 2-24 0z" fill={SNOW.base} />
        <path d={`${fillPath(W(GROUND), false)}L320 132L0 132Z`} fill={SNOW.base} />
        <path d="M0 126c60-6 200-6 320-10v16H0z" fill={SNOW.mid} />
      </Paint>
      <Lines>
        {PINES.map((p, i) => (
          <Ink key={i} d={W(p, 0.8, 2.4)} closed />
        ))}
        <Ink d={W(HOUSE_A, 0.8, 2.4)} closed />
        <Ink d={W(HOUSE_B, 0.8, 2.6)} closed />
        <Ink d={T([[114, 94], [130, 94], [130, 107], [114, 107], [114, 94]], 0.8)} />
        <Ink d={T([[122, 94], [122, 107]], 0.8)} />
        <Ink d={T([[210, 88], [228, 88], [228, 102], [210, 102], [210, 88]], 0.8)} />
        <Ink d={T([[219, 88], [219, 102]], 0.8)} />
        <Ink d={T([[242, 118], [242, 96], [256, 96], [256, 118]], 0.9)} />
        <Ink d={W(ROOF_A, 0.8, 2.4)} closed />
        <Ink d={W(ROOF_B, 0.8, 2.6)} closed />
        <Ink d={W(CHIMNEY, 0.8, 2)} closed />
        <Ink d={T(GROUND, 1.6)} />
      </Lines>
      <g className={s.fA}>
        {EAVE_BULBS.map(([x, y], i) => (
          <circle key={x} cx={x} cy={y} r={i % 2 ? 2 : 3.2} fill={LIGHT_COLOURS[i % LIGHT_COLOURS.length]} />
        ))}
      </g>
      <g className={s.fB}>
        {EAVE_BULBS.map(([x, y], i) => (
          <circle key={x} cx={x} cy={y} r={i % 2 ? 3.2 : 2} fill={LIGHT_COLOURS[(i + 2) % LIGHT_COLOURS.length]} />
        ))}
      </g>
    </svg>
  )
}

/** Small six-arm flake for the snowfall (no ink: it's weather, not a character). */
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
