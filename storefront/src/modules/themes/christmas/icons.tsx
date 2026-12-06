import { useId, type SVGProps } from "react"

import s from "./christmas.module.css"

/*
 * The Christmas icon set: Sean's 12 subjects (6 Dec 2026), redrawn the same
 * day with depth (metallic gold, satin, glass, bevelled stars, highlights,
 * cast shadows) after the flat originals read as too basic. Every icon is a
 * 120 x 120 viewBox; the animation hooks are module classes, pivots in
 * christmas.module.css in viewBox units. An element with an animated class
 * never carries a transform attribute (CSS would replace it). Gradient, clip
 * and mask ids come from useId so two copies on one page never share one.
 * No SVG filters: they are costly on animated elements.
 */

type Props = SVGProps<SVGSVGElement>
type Stop = readonly [offset: number, color: string, opacity?: number]

function useIds() {
  const base = useId().replace(/[^a-zA-Z0-9]/g, "")
  return { id: (n: string) => `${n}${base}`, url: (n: string) => `url(#${n}${base})` }
}

const stops = (list: readonly Stop[]) =>
  list.map(([o, c, a], i) => <stop key={i} offset={o} stopColor={c} stopOpacity={a ?? 1} />)

function Lin({ id, list, x1 = 0, y1 = 0, x2 = 0, y2 = 1 }: { id: string; list: readonly Stop[]; x1?: number; y1?: number; x2?: number; y2?: number }) {
  return (
    <linearGradient id={id} x1={x1} y1={y1} x2={x2} y2={y2}>
      {stops(list)}
    </linearGradient>
  )
}

function Rad({ id, list, cx = 0.5, cy = 0.5, r = 0.5, fx, fy }: { id: string; list: readonly Stop[]; cx?: number; cy?: number; r?: number; fx?: number; fy?: number }) {
  return (
    <radialGradient id={id} cx={cx} cy={cy} r={r} fx={fx} fy={fy}>
      {stops(list)}
    </radialGradient>
  )
}

/** Polished gold, lit from the left (use across a shape, x2=1 y2=0). */
const GOLD: readonly Stop[] = [[0, "#7c4f08"], [0.2, "#e9b949"], [0.4, "#fff3c4"], [0.66, "#dda22c"], [1, "#6e4506"]]
const SATIN_RED: readonly Stop[] = [[0, "#ff7479"], [0.45, "#d81b33"], [1, "#8a0a1e"]]
const SATIN_GREEN: readonly Stop[] = [[0, "#6fd98c"], [0.5, "#23894a"], [1, "#0f522a"]]
const SHADOW: readonly Stop[] = [[0, "#2a1a0a", 0.3], [1, "#2a1a0a", 0]]
const GLOW: readonly Stop[] = [[0, "#ffd75e", 0.6], [0.5, "#ffd75e", 0.2], [1, "#ffd75e", 0]]

const f = (v: number) => +v.toFixed(2)
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
function mix(a: string, b: string, t: number) {
  const A = rgb(a)
  const B = rgb(b)
  return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("")}`
}

/** Five-point star with ten bevelled facets, lit from the top left. */
function BevelStar({ cx, cy, R, r }: { cx: number; cy: number; R: number; r: number }) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = ((-90 + i * 36) * Math.PI) / 180
    const d = i % 2 ? r : R
    return [cx + d * Math.cos(a), cy + d * Math.sin(a)] as const
  })
  return (
    <g>
      {pts.map((p, i) => {
        const q = pts[(i + 1) % 10]
        // The facet slopes away from the centre, across its outer edge p→q.
        let nx = -(q[1] - p[1])
        let ny = q[0] - p[0]
        if (nx * ((p[0] + q[0]) / 2 - cx) + ny * ((p[1] + q[1]) / 2 - cy) < 0) [nx, ny] = [-nx, -ny]
        const t = (1 - (nx + ny) / Math.hypot(nx, ny) / Math.SQRT2) / 2
        const fill = t < 0.5 ? mix("#9a5f08", "#f2b632", t * 2) : mix("#f2b632", "#fff6d2", (t - 0.5) * 2)
        return <polygon key={i} points={`${cx},${cy} ${f(p[0])},${f(p[1])} ${f(q[0])},${f(q[1])}`} fill={fill} />
      })}
      <polygon points={pts.map(([x, y]) => `${f(x)},${f(y)}`).join(" ")} stroke="#8a5a0b" strokeWidth="0.8" strokeLinejoin="round" />
    </g>
  )
}

/** Four-point sparkle with a white core. */
function Sparkle({ x, y, r, className, fill = "#f5b82e" }: { x: number; y: number; r: number; className?: string; fill?: string }) {
  const k = r * 0.2
  return (
    <g className={className}>
      <path d={`M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z`} fill={fill} />
      <circle cx={x} cy={y} r={r * 0.18} fill="#fff" />
    </g>
  )
}

const LEAF_TOP = "M0 0Q4 -2 6 -6Q8 -3 13 -7Q14 -3 20 -5Q20 -2 25 0Z"
const LEAF_BOTTOM = "M0 0H25Q20 2 20 5Q14 3 13 7Q8 3 6 6Q4 2 0 0Z"

function Berry({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r="3.3" fill="#9a0c20" />
      <circle cx={x - 0.6} cy={y - 0.6} r="2.5" fill="#dc2a3f" />
      <circle cx={x - 1.2} cy={y - 1.3} r="0.9" fill="#fff" opacity="0.85" />
    </g>
  )
}

/** Two folded holly leaves and three berries, centred on the berries. */
function Holly({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  const leaf = (
    <>
      <path d={LEAF_TOP} fill="#3d9d5b" />
      <path d={LEAF_BOTTOM} fill="#1d6a37" />
      <path d="M1 0Q12 -0.6 23 0" stroke="#8fdcaa" strokeWidth="0.8" strokeLinecap="round" opacity="0.8" />
    </>
  )
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g transform="rotate(18)">{leaf}</g>
      <g transform="scale(-1 1) rotate(18)">{leaf}</g>
      <Berry x={0} y={-3} />
      <Berry x={-4} y={1.6} />
      <Berry x={4} y={1.6} />
    </g>
  )
}

/** Small fir, darker on its shaded right half. */
function Fir({ x, y, h }: { x: number; y: number; h: number }) {
  const w = h * 0.4
  const tiers = [
    [1, 0.55, 0.7],
    [0.78, 0.3, 0.88],
    [0.54, 0.06, 1],
  ] as const
  return (
    <g>
      <rect x={x - h * 0.05} y={y - h * 0.1} width={h * 0.1} height={h * 0.12} fill="#5b3415" />
      {tiers.map(([top, base, ww], i) => (
        <g key={i}>
          <path d={`M${x} ${f(y - h * top)}L${f(x + w * ww)} ${f(y - h * base)}H${f(x - w * ww)}Z`} fill="#2a8d4f" />
          <path d={`M${x} ${f(y - h * top)}L${f(x + w * ww)} ${f(y - h * base)}H${x}Z`} fill="#17633a" />
        </g>
      ))}
    </g>
  )
}

/** Zig-zag from one point to another (piped icing). */
function zig(x1: number, y1: number, x2: number, y2: number, n: number, amp: number) {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy)
  const px = (-dy / len) * amp
  const py = (dx / len) * amp
  let d = `M${x1} ${y1}`
  for (let i = 1; i <= n; i++) {
    const side = i === n ? 0 : i % 2 ? 1 : -1
    d += `L${f(x1 + (dx * i) / n + px * side)} ${f(y1 + (dy * i) / n + py * side)}`
  }
  return d
}

/* ------------------------------------------------------------------------ */

const TAG = "M47 24H73L88 39V101Q88 108 81 108H39Q32 108 32 101V39Z"
const TAG_STITCH = "M49 29H71L83 41V99Q83 103 79 103H41Q37 103 37 99V41Z"
const LOOP_L = "M60 40C51 30 41 33 44 41C46 47 54 44 60 40Z"

/** Kraft gift tag on twine, tied with a satin bow; the bow tails flutter. */
export function GiftTag(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Lin id={id("paper")} list={[[0, "#f9e8c8"], [1, "#e0b87c"]]} />
        <Lin id={id("sheen")} x2={1} y2={0} list={[[0, "#fff", 0.5], [0.4, "#fff", 0], [1, "#5a3a12", 0.16]]} />
        <Lin id={id("ribbon")} list={SATIN_RED} />
        <Lin id={id("eyelet")} x2={1} y2={1} list={GOLD} />
      </defs>
      <g className={s.tagHang}>
        <path d="M60 4C55 15 65 27 60 40" stroke="#9c6a35" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M60 4C65 15 55 27 60 40" stroke="#d8ab6c" strokeWidth="1.8" strokeLinecap="round" />
        <path d={TAG} fill="#5a3a12" opacity="0.18" transform="translate(2 3)" />
        <path d={TAG} fill={url("paper")} stroke="#a7783f" strokeWidth="1.2" strokeLinejoin="round" />
        <path d={TAG} fill={url("sheen")} />
        <path d={TAG_STITCH} stroke="#b4874d" strokeWidth="1" strokeDasharray="3 2.4" opacity="0.85" />
        <circle cx="60" cy="40" r="6.5" fill={url("eyelet")} />
        <circle cx="60" cy="40" r="3.4" fill="#4a2f14" />
        <Holly x={60} y={74} scale={0.82} />
        <path d="M46 91H74M50 97H70" stroke="#b4874d" strokeWidth="1.3" strokeLinecap="round" opacity="0.7" />
        <g className={s.tagTail}>
          <path d="M62 41C72 45 82 41 97 47L91 51L99 56C84 56 72 51 60 44Z" fill={url("ribbon")} />
          <path d="M61 43C70 52 78 54 90 62L84 64L89 70C78 66 69 58 59 45Z" fill={url("ribbon")} />
        </g>
        <path d={LOOP_L} fill={url("ribbon")} />
        <path d={LOOP_L} fill={url("ribbon")} transform="matrix(-1 0 0 1 120 0)" />
        <path d="M58 39C52 33 46 33 45.5 37.5M62 39C68 33 74 33 74.5 37.5" stroke="#ffb3b3" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
        <ellipse cx="60" cy="40.5" rx="4" ry="3.6" fill="#a50f25" />
        <ellipse cx="59" cy="39.3" rx="1.6" ry="1" fill="#ffa0a0" opacity="0.7" />
      </g>
    </svg>
  )
}

const TIER1 = "M60 14C64 24 71 34 78 41Q74 45 70 42Q65 46 60 43Q55 46 50 42Q46 45 42 41C49 34 56 24 60 14Z"
const TIER2 = "M60 27C65 39 76 53 87 64Q82 69 77 65Q72 70 66 66Q60 71 54 66Q48 70 43 65Q38 69 33 64C44 53 55 39 60 27Z"
const TIER3 = "M60 42C66 56 80 74 96 90Q90 96 84 91Q78 97 72 92Q66 98 60 93Q54 98 48 92Q42 97 36 91Q30 96 24 90C40 74 54 56 60 42Z"

function Ornament({ x, y, r, c, d }: { x: number; y: number; r: number; c: string; d: string }) {
  return (
    <g>
      <rect x={x - r * 0.32} y={y - r - 1.6} width={r * 0.64} height="2.2" rx="0.6" fill="#e0b24a" />
      <circle cx={x} cy={y} r={r} fill={d} />
      <circle cx={x - r * 0.18} cy={y - r * 0.18} r={r * 0.78} fill={c} />
      <circle cx={x - r * 0.36} cy={y - r * 0.38} r={r * 0.28} fill="#fff" opacity="0.85" />
    </g>
  )
}

function Bulb({ x, y, c, className }: { x: number; y: number; c: string; className?: string }) {
  return (
    <g className={className}>
      <circle cx={x} cy={y} r="3.8" fill={c} opacity="0.45" />
      <circle cx={x} cy={y} r="2.1" fill={c} />
      <circle cx={x - 0.6} cy={y - 0.6} r="0.8" fill="#fff" />
    </g>
  )
}

function Present({ x, y, w, h, box, lid, ribbon }: { x: number; y: number; w: number; h: number; box: string; lid: string; ribbon: string }) {
  const cx = x + w / 2
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="1" fill={box} />
      <rect x={x + w * 0.72} y={y} width={w * 0.28} height={h} fill="#000" opacity="0.16" />
      <rect x={cx - 1.6} y={y} width="3.2" height={h} fill={ribbon} />
      <rect x={x - 1.5} y={y - 4} width={w + 3} height="5" rx="1" fill={lid} />
      <rect x={cx - 1.6} y={y - 4} width="3.2" height="5" fill={ribbon} />
      <path d={`M${cx} ${y - 4}c-3 -5 -8 -3 -6 0zM${cx} ${y - 4}c3 -5 8 -3 6 0z`} fill={ribbon} />
    </g>
  )
}

/** Layered fir with a gold bead garland, baubles and twinkling lights. */
export function MiniTree(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Lin id={id("pine")} x2={1} y2={0.5} list={[[0, "#5fcf80"], [0.5, "#2a8f4c"], [1, "#125a2f"]]} />
        <Lin id={id("trunk")} x2={1} y2={0} list={[[0, "#9a5a28"], [1, "#5b3212"]]} />
        <Rad id={id("shadow")} list={SHADOW} />
        <Rad id={id("glow")} list={GLOW} />
        <clipPath id={id("t2")}>
          <path d={TIER2} />
        </clipPath>
        <clipPath id={id("t3")}>
          <path d={TIER3} />
        </clipPath>
      </defs>
      <ellipse cx="60" cy="109" rx="42" ry="5" fill={url("shadow")} />
      <rect x="55" y="88" width="10" height="17" rx="1.5" fill={url("trunk")} />
      <path d={TIER3} fill={url("pine")} />
      <path d={TIER2} fill="#0b3d20" opacity="0.4" transform="translate(0 4)" clipPath={url("t3")} />
      <path d={TIER2} fill={url("pine")} />
      <g clipPath={url("t2")}>
        <path d={TIER1} fill="#0b3d20" opacity="0.4" transform="translate(0 4)" />
      </g>
      <path d={TIER1} fill={url("pine")} />
      <path d="M53 27l-3 4M47 53l-3 3M41 77l-4 4M55 60l-2 3M49 84l-3 3M57 36l-2 3" stroke="#a5ebb9" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      <path d="M40 58Q60 70 82 56M32 82Q60 96 90 79" stroke="#f6c445" strokeWidth="2.8" strokeLinecap="round" strokeDasharray="0 4.4" />
      <Ornament x={52} y={36} r={3.6} c="#e8343f" d="#8e0b1f" />
      <Ornament x={70} y={53} r={4.2} c="#f7c948" d="#a86b0a" />
      <Ornament x={46} y={64} r={4.2} c="#4f9be8" d="#1f4f9c" />
      <Ornament x={78} y={81} r={4.6} c="#e8343f" d="#8e0b1f" />
      <Ornament x={58} y={78} r={4.2} c="#f7c948" d="#a86b0a" />
      <Bulb x={64} y={28} c="#ffe066" className={s.treeDotA} />
      <Bulb x={38} y={81} c="#ff8fa8" className={s.treeDotA} />
      <Bulb x={70} y={90} c="#ffe066" className={s.treeDotA} />
      <Bulb x={55} y={50} c="#7ad0ff" className={s.treeDotB} />
      <Bulb x={80} y={66} c="#ffe066" className={s.treeDotB} />
      <Bulb x={50} y={74} c="#ff8fa8" className={s.treeDotB} />
      <circle cx="60" cy="14" r="16" fill={url("glow")} />
      <BevelStar cx={60} cy={15} R={11} r={4.8} />
      <Present x={28} y={93} w={20} h={15} box="#c8142d" lid="#9e0f22" ribbon="#f4c24d" />
      <Present x={73} y={97} w={16} h={11} box="#1f7f45" lid="#145c31" ribbon="#e8343f" />
    </svg>
  )
}

const CANE = "M42 106V40A28 28 0 0 1 98 40V60A8 8 0 0 1 82 60V40A12 12 0 0 0 58 40V106A8 8 0 0 1 42 106Z"
const STRIPES = Array.from({ length: 14 }, (_, k) => `M20 ${30 + k * 12}L110 ${-10 + k * 12}`).join("")
const PINSTRIPES = Array.from({ length: 14 }, (_, k) => `M20 ${35.5 + k * 12}L110 ${-4.5 + k * 12}`).join("")
const CANE_BOW = "M50 80C41 69 30 72 33 80C35 86 44 84 50 80Z"

/** Glossy striped candy cane with a green satin bow; a gleam slides across. */
export function CandyCane(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <clipPath id={id("cane")}>
          <path d={CANE} />
        </clipPath>
        <Lin id={id("bow")} list={SATIN_GREEN} />
      </defs>
      <g className={s.caneSway}>
        <g clipPath={url("cane")}>
          <rect x="30" y="0" width="80" height="120" fill="#fdfdfd" />
          <path d={STRIPES} stroke="#d0152f" strokeWidth="6.5" />
          <path d={PINSTRIPES} stroke="#2f9e55" strokeWidth="1.6" />
          <path d={CANE} stroke="#4a0d16" strokeOpacity="0.22" strokeWidth="8" />
          <path d="M46.5 104V40A23.5 23.5 0 0 1 70 16.5" stroke="#fff" strokeOpacity="0.75" strokeWidth="3.4" strokeLinecap="round" />
          <g className={s.caneShine}>
            <rect x="14" y="0" width="10" height="120" fill="#fff" fillOpacity="0.55" transform="skewX(-18)" />
          </g>
        </g>
        <path d={CANE} stroke="#c6ccd5" strokeWidth="1" />
        <path d="M48 82L40 100L45 97.5L47 102L52 84Z" fill={url("bow")} />
        <path d="M52 82L60 99L55 97L53.5 101.5L48 84Z" fill={url("bow")} />
        <path d="M42 77.5Q50 79.5 58 77.5V83Q50 85 42 83Z" fill={url("bow")} />
        <path d={CANE_BOW} fill={url("bow")} />
        <path d={CANE_BOW} fill={url("bow")} transform="matrix(-1 0 0 1 100 0)" />
        <path d="M48 79C43 73.5 36.5 73.5 35.5 77M52 79C57 73.5 63.5 73.5 64.5 77" stroke="#b6f0c8" strokeWidth="1.1" strokeLinecap="round" opacity="0.7" />
        <ellipse cx="50" cy="80.5" rx="4" ry="3.6" fill="#16602f" />
      </g>
    </svg>
  )
}

const BELL = "M60 22C45 22 38.5 33 37.5 49C36.5 65 33 75 25 83.5Q22.5 87.5 27 89.5H93Q97.5 87.5 95 83.5C87 75 83.5 65 82.5 49C81.5 33 75 22 60 22Z"

/** Polished brass bell with holly; it swings, the clapper lags, chimes flash. */
export function Bell(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Lin id={id("brass")} x2={1} y2={0} list={GOLD} />
        <Lin id={id("rim")} x2={1} y2={0} list={[[0, "#5e3a04"], [0.25, "#e2ae3a"], [0.42, "#fff0b8"], [0.7, "#c08414"], [1, "#5e3a04"]]} />
        <Rad id={id("ball")} fx={0.35} fy={0.35} list={[[0, "#fff1c1"], [0.5, "#e0a82e"], [1, "#7c4f08"]]} />
      </defs>
      <path className={s.chimeMark} d="M15 40C9 48 9 60 15 68M23 46C19.5 51 19.5 57 23 62" stroke="#e0a82e" strokeWidth="2.4" strokeLinecap="round" />
      <path className={s.chimeMark} d="M105 40C111 48 111 60 105 68M97 46C100.5 51 100.5 57 97 62" stroke="#e0a82e" strokeWidth="2.4" strokeLinecap="round" />
      <g className={s.bellBody}>
        <circle cx="60" cy="9.5" r="5" stroke={url("brass")} strokeWidth="3" />
        <rect x="53" y="14" width="14" height="10" rx="2.5" fill={url("brass")} />
        <path d={BELL} fill={url("brass")} />
        <path d="M33.5 71C48 67.5 72 67.5 86.5 71M32 77C47 73.5 73 73.5 88 77" stroke="#94600a" strokeWidth="1.3" opacity="0.8" />
        <path d="M34 74C48 70.5 72 70.5 86 74" stroke="#fff1c1" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="0 4" opacity="0.9" />
        <path d="M47 31C42 41 41.5 55 39.5 70" stroke="#fff" strokeOpacity="0.6" strokeWidth="3.2" strokeLinecap="round" />
        <ellipse cx="46" cy="37" rx="2" ry="3.6" transform="rotate(20 46 37)" fill="#fff" fillOpacity="0.85" />
        <ellipse cx="60" cy="91" rx="35" ry="4.5" fill="#4a2c05" />
        <g className={s.bellClapper}>
          <path d="M60 84V92" stroke="#7c4f08" strokeWidth="2" />
          <circle cx="60" cy="95" r="6.5" fill={url("ball")} />
        </g>
        <path d="M24 85C40 80 80 80 96 85L95.5 91.5C80 87 40 87 24.5 91.5Z" fill={url("rim")} />
        <Holly x={60} y={22} scale={0.95} />
      </g>
    </svg>
  )
}

const PERF = [
  ...Array.from({ length: 13 }, (_, k) => [18 + 7 * k, 14]),
  ...Array.from({ length: 13 }, (_, k) => [18 + 7 * k, 106]),
  ...Array.from({ length: 12 }, (_, k) => [18, 14 + (92 / 13) * (k + 1)]),
  ...Array.from({ length: 12 }, (_, k) => [102, 14 + (92 / 13) * (k + 1)]),
]

/** Christmas postage stamp (snowy cottage at night, postmarked); it peeks. */
export function ParcelStamp(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <mask id={id("perf")}>
          <rect x="18" y="14" width="84" height="92" fill="#fff" />
          {PERF.map(([x, y], i) => (
            <circle key={i} cx={f(x)} cy={f(y)} r="2.6" fill="#000" />
          ))}
        </mask>
        <clipPath id={id("pic")}>
          <rect x="27" y="23" width="66" height="74" rx="1.5" />
        </clipPath>
        <Lin id={id("sky")} list={[[0, "#0b2a4a"], [0.6, "#1d5679"], [1, "#4a8fae"]]} />
        <Lin id={id("snow")} list={[[0, "#ffffff"], [1, "#cfe2f1"]]} />
        <Rad id={id("glow")} list={GLOW} />
        <Rad id={id("window")} list={[[0, "#ffe08a", 0.8], [1, "#ffe08a", 0]]} />
      </defs>
      <g className={s.stampBadge}>
        <g transform="rotate(-5 60 60)">
          <rect x="18" y="14" width="84" height="92" fill="#3a1d0a" opacity="0.2" mask={url("perf")} transform="translate(2.5 3)" />
          <rect x="18" y="14" width="84" height="92" fill="#fffaf0" mask={url("perf")} />
          <g clipPath={url("pic")}>
            <rect x="27" y="23" width="66" height="74" fill={url("sky")} />
            <path d="M33 30h.01M58 28h.01M70 40h.01M86 50h.01M36 52h.01M64 52h.01" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
            <circle cx="42" cy="38" r="12" fill={url("glow")} />
            <BevelStar cx={42} cy={39} R={6} r={2.6} />
            <path d="M27 74Q46 62 66 70T93 66V97H27Z" fill="#d8e7f4" />
            <Fir x={80} y={80} h={24} />
            <Fir x={88} y={84} h={16} />
            <rect x="56" y="60" width="4" height="8" fill="#7a0a1a" />
            <rect x="40" y="68" width="22" height="15" fill="#b3122a" />
            <rect x="57" y="68" width="5" height="15" fill="#000" opacity="0.18" />
            <circle cx="46.5" cy="74.5" r="7" fill={url("window")} />
            <rect x="44" y="72" width="5" height="5" fill="#ffd76a" />
            <path d="M46.5 72V77M44 74.5H49" stroke="#b3122a" strokeWidth="0.7" />
            <rect x="52.5" y="74" width="5" height="9" rx="1" fill="#5e0814" />
            <path d="M37 69L51 57L65 69Q62 71 59 69Q55.5 71.5 52 69Q48.5 71.5 45 69Q41 71.5 37 69Z" fill="#fff" />
            <path d="M51 57L65 69Q62 71 59 69L51 61Z" fill="#cfe0ee" />
            <ellipse cx="58" cy="59.5" rx="3" ry="1.3" fill="#fff" />
            <path d="M27 86Q60 76 93 88V97H27Z" fill={url("snow")} />
          </g>
          <rect x="27" y="23" width="66" height="74" rx="1.5" stroke="#c8102e" strokeWidth="1.6" />
          <g stroke="#1f2a44" strokeOpacity="0.5">
            <circle cx="88" cy="30" r="13" strokeWidth="1.6" />
            <circle cx="88" cy="30" r="9.5" strokeWidth="0.9" />
            <path d="M80 30H96" strokeWidth="0.9" />
            <path d="M52 24q3 -2.5 6 0t6 0t6 0M52 30q3 -2.5 6 0t6 0t6 0M52 36q3 -2.5 6 0t6 0t6 0" strokeWidth="1.3" />
          </g>
        </g>
      </g>
    </svg>
  )
}

/** Bevelled gold star in a soft glow, with sparkles. */
export function StarBadge(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Rad id={id("glow")} list={GLOW} />
      </defs>
      <circle cx="60" cy="60" r="50" fill={url("glow")} />
      <g className={s.starMain}>
        <BevelStar cx={60} cy={64} R={40} r={17} />
      </g>
      <Sparkle className={s.sparkleDot} x={99} y={22} r={10} />
      <Sparkle className={`${s.sparkleDot} ${s.sparkleDelay}`} x={20} y={98} r={7.5} />
      <circle className={`${s.sparkleDot} ${s.sparkleDelay}`} cx="103" cy="46" r="2.4" fill="#e23a3a" />
      <circle className={s.sparkleDot} cx="17" cy="74" r="2" fill="#2f9e55" />
    </svg>
  )
}

/** Glossy red bauble with a gold band, swaying on its string. */
export function SwayBauble(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Rad id={id("ball")} fx={0.34} fy={0.3} list={[[0, "#ff8a8a"], [0.22, "#e8283f"], [0.7, "#a30d22"], [1, "#560510"]]} />
        <Lin id={id("gold")} x2={1} y2={0} list={GOLD} />
      </defs>
      <g className={s.baublePivot}>
        <path d="M60 0V21" stroke="#c99a3c" strokeWidth="1.6" />
        <circle cx="60" cy="24" r="3.6" stroke="#c99a3c" strokeWidth="2" />
        <circle cx="60" cy="72" r="34" fill={url("ball")} />
        <path d="M26.6 66C40 74.5 80 74.5 93.4 66L93.6 77C80 85.5 40 85.5 26.4 77Z" fill={url("gold")} />
        <path d="M28.5 71.5C41 79.5 79 79.5 91.5 71.5" stroke="#fff6d8" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="0 5.5" />
        <path d="M30 56C42 62.5 78 62.5 90 56M31 88C43 94.5 77 94.5 89 88" stroke="#f4c24d" strokeWidth="1.3" opacity="0.85" />
        <path d="M50.5 28.5Q60 25.5 69.5 28.5V38Q60 40.5 50.5 38Z" fill={url("gold")} />
        <path d="M54 28V38.6M57.2 27.3V39.3M60.4 27V39.5M63.6 27.3V39.3M66.8 28V38.6" stroke="#8a5a0b" strokeWidth="0.8" opacity="0.6" />
        <ellipse cx="45" cy="55" rx="8" ry="14" transform="rotate(40 45 55)" fill="#fff" fillOpacity="0.26" />
        <ellipse cx="42.5" cy="51" rx="2.6" ry="4.8" transform="rotate(40 42.5 51)" fill="#fff" fillOpacity="0.9" />
        <path d="M86 88A30 30 0 0 1 68 101" stroke="#ff9a9a" strokeOpacity="0.55" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    </svg>
  )
}

const GINGER =
  "M25 7C29 7 32 10 32 14C32 16 31.2 17.6 30 18.7L38.5 21.5C40.6 22.2 41.7 24.5 41 26.6C40.3 28.6 38.1 29.7 36 29L32 27.6V33L36.8 41.2C37.9 43.1 37.3 45.5 35.4 46.6C33.5 47.7 31.1 47.1 30 45.2L25 36.8L20 45.2C18.9 47.1 16.5 47.7 14.6 46.6C12.7 45.5 12.1 43.1 13.2 41.2L18 33V27.6L14 29C11.9 29.7 9.7 28.6 9 26.6C8.3 24.5 9.4 22.2 11.5 21.5L20 18.7C18.8 17.6 18 16 18 14C18 10 21 7 25 7Z"
const ICING = [zig(12.9, 21.4, 14.2, 28.3, 6, 0.55), zig(37.1, 21.4, 35.8, 28.3, 6, 0.55), zig(14.4, 39.4, 21.2, 42.5, 7, 0.55), zig(35.6, 39.4, 28.8, 42.5, 7, 0.55)].join("")

function Gumdrop({ x, y, c, d }: { x: number; y: number; c: string; d: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r="1.3" fill={d} />
      <circle cx={x - 0.25} cy={y - 0.25} r="1" fill={c} />
      <circle cx={x - 0.5} cy={y - 0.55} r="0.35" fill="#fff" />
    </g>
  )
}

/** Baked gingerbread man with piped icing and gumdrop buttons; it bobs. */
export function GingerbreadCookie(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Rad id={id("bake")} cy={0.45} r={0.62} list={[[0, "#dc9750"], [0.6, "#b86d2e"], [1, "#8a4618"]]} />
        <Rad id={id("shadow")} list={SHADOW} />
      </defs>
      <ellipse cx="60" cy="106" rx="32" ry="4.5" fill={url("shadow")} />
      <g className={s.gingerBob}>
        <g transform="translate(60 6) scale(2.35) translate(-25 -7)">
          <path d={GINGER} fill="#5e2c0c" transform="translate(0.5 0.7)" />
          <path d={GINGER} fill={url("bake")} />
          <path d="M21 25.5h.01M28.6 30.5h.01M15.8 24.6h.01M34 24h.01M19.2 38h.01M31 38.5h.01M25 10.3h.01M23 34h.01" stroke="#7a3d14" strokeWidth="0.6" strokeLinecap="round" opacity="0.55" />
          <ellipse cx="22.6" cy="10.4" rx="2.2" ry="1.1" transform="rotate(-25 22.6 10.4)" fill="#fff" opacity="0.2" />
          <path d={ICING} stroke="#fffaf0" strokeWidth="0.75" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="22.4" cy="13.2" r="1.15" fill="#3b1d0b" />
          <circle cx="27.6" cy="13.2" r="1.15" fill="#3b1d0b" />
          <circle cx="22.05" cy="12.85" r="0.38" fill="#fff" />
          <circle cx="27.25" cy="12.85" r="0.38" fill="#fff" />
          <circle cx="20.7" cy="15.6" r="1.15" fill="#ff6f86" opacity="0.45" />
          <circle cx="29.3" cy="15.6" r="1.15" fill="#ff6f86" opacity="0.45" />
          <path d="M22.6 16.3Q25 18.4 27.4 16.3" stroke="#fffaf0" strokeWidth="0.7" strokeLinecap="round" />
          <path d="M25 19.9L22 18.3V21.5ZM25 19.9L28 18.3V21.5Z" fill="#d81b33" />
          <circle cx="25" cy="19.9" r="0.75" fill="#9e0f22" />
          <Gumdrop x={25} y={24.2} c="#ef3a4c" d="#9e0f22" />
          <Gumdrop x={25} y={28.2} c="#3cc36a" d="#16602f" />
          <Gumdrop x={25} y={32.2} c="#ef3a4c" d="#9e0f22" />
        </g>
      </g>
    </svg>
  )
}

const GLOBE_DOTS = [
  [38, 30, 1.6],
  [52, 24, 1.3],
  [70, 27, 1.7],
  [84, 38, 1.3],
  [46, 44, 1.2],
  [76, 47, 1.5],
  [32, 52, 1.3],
  [63, 38, 1.1],
  [58, 52, 1.2],
] as const

/** Glass snowglobe on a turned-wood base: cottage, firs, drifting snow. */
export function Snowglobe(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <clipPath id={id("glass")}>
          <circle cx="60" cy="50" r="35.2" />
        </clipPath>
        <Lin id={id("water")} list={[[0, "#235f8e"], [0.55, "#6aaedb"], [1, "#cfe7f7"]]} />
        <Lin id={id("wood")} x2={1} y2={0} list={[[0, "#4e2810"], [0.25, "#9a5a28"], [0.45, "#b9733a"], [0.75, "#7a421b"], [1, "#4e2810"]]} />
        <Lin id={id("gold")} x2={1} y2={0} list={GOLD} />
        <Lin id={id("snow")} list={[[0, "#ffffff"], [1, "#d4e6f4"]]} />
        <Rad id={id("window")} list={[[0, "#ffe08a", 0.85], [1, "#ffe08a", 0]]} />
        <Rad id={id("shadow")} list={SHADOW} />
      </defs>
      <ellipse cx="60" cy="112" rx="38" ry="4.5" fill={url("shadow")} />
      <g className={s.globeRock}>
        <path d="M34 88H86L91 107Q92 111.5 87.5 111.5H32.5Q28 111.5 29 107Z" fill={url("wood")} />
        <path d="M31.4 97H88.6L89.8 102H30.2Z" fill={url("gold")} />
        <ellipse cx="60" cy="88" rx="27" ry="5" fill="#3f200b" />
        <circle cx="60" cy="50" r="36" fill={url("water")} />
        <g clipPath={url("glass")}>
          <path d="M22 72Q40 58 62 66T100 62V90H22Z" fill="#e3eef8" />
          <Fir x={40} y={74} h={28} />
          <Fir x={82} y={70} h={32} />
          <rect x="63" y="54" width="4" height="8" fill="#7a0a1a" />
          <rect x="50" y="63" width="20" height="13" fill="#b3122a" />
          <rect x="65" y="63" width="5" height="13" fill="#000" opacity="0.18" />
          <circle cx="56" cy="69" r="7" fill={url("window")} />
          <rect x="53.5" y="66.5" width="5" height="5" fill="#ffd76a" />
          <path d="M56 66.5V71.5M53.5 69H58.5" stroke="#b3122a" strokeWidth="0.7" />
          <path d="M47 64L60 53L73 64Q70 66 67 64Q63.5 66.5 60 64Q56.5 66.5 53 64Q50 66 47 64Z" fill="#fff" />
          <path d="M60 53L73 64Q70 66 67 64L60 57Z" fill="#cfe0ee" />
          <path d="M22 78Q60 69 98 78V90H22Z" fill={url("snow")} />
          {GLOBE_DOTS.map(([x, y, r], i) => (
            <circle key={i} className={s.globeDot} cx={x} cy={y} r={r} fill="#fff" />
          ))}
        </g>
        <circle cx="60" cy="50" r="36" stroke="#a6d4f2" strokeWidth="1.6" />
        <path d="M33 34A31 31 0 0 1 52 20" stroke="#fff" strokeOpacity="0.85" strokeWidth="4" strokeLinecap="round" />
        <circle cx="35.5" cy="42" r="2.2" fill="#fff" fillOpacity="0.85" />
        <path d="M90 58A31 31 0 0 1 80 75" stroke="#fff" strokeOpacity="0.4" strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="60" cy="86.5" rx="26" ry="4.2" stroke={url("gold")} strokeWidth="2.4" />
      </g>
    </svg>
  )
}

const BOW_LOOP = "M58 50C46 30 22 21 15.5 35.5C10.5 47.5 26 62 58 56Z"
const BOW_INSIDE = "M51 49.5C42 40.5 29 36.5 25.5 42C23 47 33.5 52.5 50 53Z"
const BOW_TAIL = "M56 56C50 70 42 84 35 101L43.5 96.5L48 104.5C52 88 58 72 63 58Z"
const MIRROR = "matrix(-1 0 0 1 120 0)"

/** Red satin bow; its loops gently flex. */
export function Bow(props: Props) {
  const { id, url } = useIds()
  const loop = (
    <>
      <path d={BOW_LOOP} fill={url("satin")} />
      <path d={BOW_INSIDE} fill="#6d0718" opacity="0.85" />
      <path d="M55 46C45 33 30 26 21 31" stroke="#ffb3b3" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
      <path d="M57 55C42 57 25 55 19 46" stroke="#5e0612" strokeWidth="1.2" strokeLinecap="round" opacity="0.35" />
    </>
  )
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Lin id={id("satin")} list={SATIN_RED} />
        <Lin id={id("tail")} list={[[0, "#c8142d"], [1, "#7d0a1c"]]} />
      </defs>
      <path d={BOW_TAIL} fill={url("tail")} />
      <path d={BOW_TAIL} fill={url("tail")} transform={MIRROR} />
      <path d="M57 60C53 72 47 84 41 96" stroke="#ff8f8f" strokeWidth="1.2" strokeLinecap="round" opacity="0.45" />
      <g className={s.bowLeft}>{loop}</g>
      <g className={s.bowRight}>
        <g transform={MIRROR}>{loop}</g>
      </g>
      <rect x="51.5" y="43.5" width="17" height="17" rx="5.5" fill={url("satin")} />
      <path d="M55 46Q53.5 52 55 58M65 46Q66.5 52 65 58" stroke="#8c0b1f" strokeWidth="1" opacity="0.45" />
      <path d="M56 46.5Q60 45.5 64 46.5" stroke="#ffc2c2" strokeWidth="1.4" strokeLinecap="round" opacity="0.75" />
    </svg>
  )
}

function blob(cx: number, cy: number, radius: (a: number) => number, n: number) {
  const P = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    const r = radius(a)
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
  })
  let d = `M${f(P[0][0])} ${f(P[0][1])}`
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [P[(i - 1 + n) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]]
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`
  }
  return `${d}Z`
}

function snowflake(cx: number, cy: number, R: number) {
  let d = ""
  for (let k = 0; k < 6; k++) {
    const a = ((k * 60 - 90) * Math.PI) / 180
    d += `M${cx} ${cy}L${f(cx + Math.cos(a) * R)} ${f(cy + Math.sin(a) * R)}`
    for (const [at, len] of [
      [0.5, 0.32],
      [0.78, 0.22],
    ]) {
      const bx = cx + Math.cos(a) * R * at
      const by = cy + Math.sin(a) * R * at
      for (const side of [-1, 1]) {
        const b = a + (side * Math.PI) / 4
        d += `M${f(bx)} ${f(by)}L${f(bx + Math.cos(b) * R * len)} ${f(by + Math.sin(b) * R * len)}`
      }
    }
  }
  return d
}

const bump = (a: number, at: number, w: number, h: number) => h * Math.exp(-(((a - at) / w) ** 2))
const SEAL = blob(60, 56, (a) => 37 + 2.2 * Math.sin(5 * a + 0.6) + 1.3 * Math.sin(11 * a + 2.1) + bump(a, 1.05, 0.16, 6) + bump(a, 2.35, 0.13, 4.5), 40)
const SEAL_FLAKE = snowflake(60, 56, 16)
const SEAL_RIBBON = "M52 78L30 112L38.5 108L41 116.5L63 82Z"

/** Crimson wax seal with an embossed snowflake over gold ribbons; it presses. */
export function WaxSeal(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Rad id={id("wax")} fx={0.38} fy={0.32} list={[[0, "#e8404c"], [0.45, "#b3172a"], [0.85, "#7c0b19"], [1, "#5a0711"]]} />
        <Rad id={id("disk")} list={[[0, "#c42234"], [1, "#9c1122"]]} />
        <Lin id={id("gold")} x2={1} y2={0.4} list={GOLD} />
      </defs>
      <path d={SEAL_RIBBON} fill={url("gold")} />
      <path d={SEAL_RIBBON} fill={url("gold")} transform={MIRROR} />
      <g className={s.sealStamp}>
        <path d={SEAL} fill="#45040e" transform="translate(1.5 2.5)" />
        <path d={SEAL} fill={url("wax")} />
        <circle cx="60.8" cy="56.8" r="28" stroke="#5e0612" strokeOpacity="0.55" strokeWidth="3.2" />
        <circle cx="59.2" cy="55.2" r="28" stroke="#ff8a92" strokeOpacity="0.5" strokeWidth="1.6" />
        <circle cx="60" cy="56" r="27" fill={url("disk")} />
        <circle cx="60" cy="56" r="23.5" stroke="#ff9aa2" strokeOpacity="0.5" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="0 4.2" />
        <path d={SEAL_FLAKE} stroke="#5a0711" strokeOpacity="0.7" strokeWidth="3.4" strokeLinecap="round" transform="translate(1 1)" />
        <path d={SEAL_FLAKE} stroke="#ff8a92" strokeOpacity="0.7" strokeWidth="3.4" strokeLinecap="round" transform="translate(-0.8 -0.8)" />
        <path d={SEAL_FLAKE} stroke="#b81c2e" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M30 40A33 33 0 0 1 46 26" stroke="#fff" strokeOpacity="0.4" strokeWidth="3.5" strokeLinecap="round" />
      </g>
    </svg>
  )
}

const RAYS = Array.from({ length: 16 }, (_, i) => {
  const a = ((i * 22.5 + 11.25) * Math.PI) / 180
  const [r1, r2] = i % 2 ? [27, 33] : [27, 39]
  return `M${f(60 + Math.cos(a) * r1)} ${f(60 + Math.sin(a) * r1)}L${f(60 + Math.cos(a) * r2)} ${f(60 + Math.sin(a) * r2)}`
}).join("")

const CONFETTI_COLOURS = [
  ["#e23a3a", "#ff8a8f"],
  ["#2f9e55", "#7ddc9c"],
  ["#f2b01e", "#ffe08a"],
  ["#3b8fe0", "#9ccdff"],
] as const
const PIECES = Array.from({ length: 12 }, (_, i) => {
  const a = ((i * 30 + (i % 3) * 7) * Math.PI) / 180
  const r = 46 + (i % 2) * 4
  return { x: f(60 + Math.cos(a) * r), y: f(60 + Math.sin(a) * r), rot: (i * 47) % 180, kind: i % 4, colour: CONFETTI_COLOURS[(i * 3) % 4] }
})

/** Gold starburst; a ring of confetti turns slowly around it. */
export function Confetti(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Rad id={id("glow")} list={GLOW} />
      </defs>
      <g className={s.confettiRing}>
        {PIECES.map(({ x, y, rot, kind, colour: [c, light] }, i) => (
          <g key={i} transform={`translate(${x} ${y}) rotate(${rot})`}>
            <g className={s.confettiPip} style={{ animationDelay: `${-i * 0.23}s` }}>
              {kind === 0 ? (
                <>
                  <rect x="-4.5" y="-2.2" width="9" height="4.4" rx="0.7" fill={c} />
                  <rect x="-4.5" y="-2.2" width="9" height="1.7" rx="0.7" fill={light} />
                </>
              ) : kind === 1 ? (
                <path d="M-6 -1C-4 -4 -2 2 0 -1S4 2 6 -1" stroke={c} strokeWidth="2.4" strokeLinecap="round" />
              ) : kind === 2 ? (
                <>
                  <circle r="2.8" fill={c} />
                  <circle cx="-0.8" cy="-0.8" r="1" fill={light} />
                </>
              ) : (
                <path d="M0 -4.5Q0.9 -0.9 4.5 0Q0.9 0.9 0 4.5Q-0.9 0.9 -4.5 0Q-0.9 -0.9 0 -4.5Z" fill={c} />
              )}
            </g>
          </g>
        ))}
      </g>
      <g className={s.burstStar}>
        <circle cx="60" cy="60" r="34" fill={url("glow")} />
        <path d={RAYS} stroke="#f2b632" strokeWidth="2.2" strokeLinecap="round" />
        <BevelStar cx={60} cy={62} R={22} r={9.4} />
      </g>
    </svg>
  )
}
