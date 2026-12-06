import { useId, type ReactNode, type SVGProps } from "react"

import s from "./christmas.module.css"

/*
 * The Christmas icon set: an Aussie summer Christmas (7 Dec 2026). Sean
 * supplied the animation CSS for 12 subjects (the `scp-anim-*` classes, now in
 * christmas.module.css, second version); the drawings are ours, in the same finish as the set
 * before it (gradients, bevels, highlights, cast shadows; no SVG filters, they
 * are costly on animated elements). Every icon is a 120 x 120 viewBox. The
 * animations pivot on each element's own box (transform-box: fill-box), so an
 * animated element never carries a transform attribute (CSS would replace it).
 * Gradient, clip and mask ids come from useId so two copies on one page never
 * share one. The previous winter set is in git at 2b0715ea.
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

/** Radial gradient; pass `user` to place it in the element's own coordinates. */
function Rad({ id, list, cx = 0.5, cy = 0.5, r = 0.5, fx, fy, user }: { id: string; list: readonly Stop[]; cx?: number; cy?: number; r?: number; fx?: number; fy?: number; user?: boolean }) {
  return (
    <radialGradient id={id} cx={cx} cy={cy} r={r} fx={fx} fy={fy} gradientUnits={user ? "userSpaceOnUse" : undefined}>
      {stops(list)}
    </radialGradient>
  )
}

/** Polished gold, lit from the left (use across a shape, x2=1 y2=0). */
const GOLD: readonly Stop[] = [[0, "#7c4f08"], [0.2, "#e9b949"], [0.4, "#fff3c4"], [0.66, "#dda22c"], [1, "#6e4506"]]
const GOLD_SATIN: readonly Stop[] = [[0, "#fff1c1"], [0.45, "#f2b632"], [1, "#9a5f08"]]
const SATIN_RED: readonly Stop[] = [[0, "#ff7479"], [0.45, "#d81b33"], [1, "#8a0a1e"]]
const SATIN_GREEN: readonly Stop[] = [[0, "#6fdc98"], [0.45, "#1f8a4c"], [1, "#0b4724"]]
const SHADOW: readonly Stop[] = [[0, "#2a1a0a", 0.3], [1, "#2a1a0a", 0]]
const GLOW: readonly Stop[] = [[0, "#ffd75e", 0.6], [0.5, "#ffd75e", 0.2], [1, "#ffd75e", 0]]

const anim = (name: string) => s[`scp-anim-${name}`]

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

function Berry({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r="3.3" fill="#9a0c20" />
      <circle cx={x - 0.6} cy={y - 0.6} r="2.5" fill="#dc2a3f" />
      <circle cx={x - 1.2} cy={y - 1.3} r="0.9" fill="#fff" opacity="0.85" />
    </g>
  )
}

/** Points of a five-point star (flat, for small emblems). */
const star5 = (cx: number, cy: number, R: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = ((-90 + i * 36) * Math.PI) / 180
    const d = i % 2 ? R * 0.42 : R
    return `${f(cx + d * Math.cos(a))},${f(cy + d * Math.sin(a))}`
  }).join(" ")

/** Santa hat drawn around (74, 26); place it with `transform`. */
function SantaHat({ transform, fill }: { transform: string; fill: string }) {
  return (
    <g transform={transform}>
      <path d="M55 35C58 22 66 10 80 8C88 7 94 12 96 18C90 16 86 18 84 22C84 26 85 31 85 35Z" fill={fill} />
      <path d="M84 22C84 26 85 31 85 35H79C80 30 81 25 84 22Z" fill="#7a0a1c" opacity="0.45" />
      <path d="M51 34Q70 30 89 34Q91 38 89 42Q70 38 51 42Q49 38 51 34Z" fill="#fff" />
      <path d="M50.5 38.5Q70 35 89.6 38.5Q89.5 40.5 89 42Q70 38 51 42Q50.4 40.3 50.5 38.5Z" fill="#dbe5ee" />
      <circle cx="97" cy="19" r="5.5" fill="#fff" />
      <circle cx="98.2" cy="20.4" r="3.6" fill="#dbe5ee" />
      <circle cx="96" cy="17.8" r="2.4" fill="#fff" />
    </g>
  )
}

/** A round porthole for the landscape pieces: gold rim, scene clipped inside. */
function Porthole({ clip, ring, children }: { clip: string; ring: string; children: ReactNode }) {
  return (
    <>
      <circle cx="61.5" cy="63" r="50" fill="#2a1a0a" opacity="0.16" />
      <g clipPath={clip}>{children}</g>
      <circle cx="60" cy="60" r="48.5" stroke={ring} strokeWidth="4" />
      <circle cx="60" cy="60" r="50.6" stroke="#6e4506" strokeOpacity="0.5" strokeWidth="0.8" />
      <path d="M24 30A46 46 0 0 1 52 14" stroke="#fff6d2" strokeOpacity="0.8" strokeWidth="1.4" strokeLinecap="round" />
    </>
  )
}

const GUM = { light: "#a9cdbf", dark: "#64948a", vein: "#e9f4ef" }
const GUM_BLUE = { light: "#9cc3c4", dark: "#58888b", vein: "#e6f2f2" }
const GREEN_LEAF = { light: "#3d9d5b", dark: "#17633a", vein: "#8fdcaa" }

/**
 * A leaf from its base at (x, y) pointing at `angle` degrees, lighter on its
 * upper half. `flip` mirrors it (for leaves pointing left), keeping the light
 * half on top.
 */
function Leaf({ x, y, angle, len, w, tone = GUM, flip = false }: { x: number; y: number; angle: number; len: number; w: number; tone?: typeof GUM; flip?: boolean }) {
  const L = len
  return (
    <g transform={`translate(${x} ${y})${flip ? " scale(-1 1)" : ""} rotate(${angle})`}>
      <path d={`M0 0C${f(L * 0.3)} ${f(-w)} ${f(L * 0.7)} ${f(-w * 0.8)} ${L} 0Z`} fill={tone.light} />
      <path d={`M0 0L${L} 0C${f(L * 0.7)} ${f(w * 0.55)} ${f(L * 0.3)} ${f(w * 0.8)} 0 0Z`} fill={tone.dark} />
      <path d={`M0 0Q${f(L * 0.5)} ${f(-w * 0.12)} ${f(L * 0.96)} 0`} stroke={tone.vein} strokeWidth="0.8" opacity="0.7" />
    </g>
  )
}

/** Satin bow centred on its knot. */
function SatinBow({ x, y, scale = 1, fill, knot }: { x: number; y: number; scale?: number; fill: string; knot: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-2 2L-10 20L-5 17.5L-3 22L2 4Z" fill={fill} />
      <path d="M2 2L10 19L5 17L3.5 21.5L-2 4Z" fill={fill} />
      <path d="M0 0C-9 -11 -20 -8 -17 0C-15 6 -6 4 0 0Z" fill={fill} />
      <path d="M0 0C9 -11 20 -8 17 0C15 6 6 4 0 0Z" fill={fill} />
      <path d="M-2 -1C-7 -6.5 -13.5 -6.5 -14.5 -3M2 -1C7 -6.5 13.5 -6.5 14.5 -3" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.1" strokeLinecap="round" />
      <ellipse cx="0" cy="0.5" rx="4" ry="3.6" fill={knot} />
    </g>
  )
}

/* ------------------------------------------------------------------------ */

const PETAL = "M0 0C-15 -5 -25 -21 -21 -35C-18 -45 -7 -48 0 -41C7 -48 18 -45 21 -35C25 -21 15 -5 0 0Z"
const ANTHERS = [
  [69, 44],
  [72, 41.5],
  [66.5, 41],
  [74.5, 38],
  [70, 37.5],
  [76.5, 34.5],
  [72.5, 34],
  [77.5, 31],
] as const
const STIGMA = [-90, -18, 54, 126, 198].map((a) => [f(81 + 3.4 * Math.cos((a * Math.PI) / 180)), f(28 + 3.4 * Math.sin((a * Math.PI) / 180))])

/** Red hibiscus on its leaves; the blossom breathes, the leaves sway. */
export function Hibiscus(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Rad id={id("petal")} user cx={0} cy={0} r={46} list={[[0, "#5e0414"], [0.16, "#9e0b26"], [0.36, "#d81b3a"], [0.75, "#ff4d63"], [1, "#ff8796"]]} />
        <Rad id={id("eye")} list={[[0, "#3d020c", 0.85], [1, "#3d020c", 0]]} />
        <Lin id={id("column")} x2={1} y2={0} list={[[0, "#ffd0d6"], [0.5, "#ff8a9a"], [1, "#c8142d"]]} />
      </defs>
      <g className={anim("hibiscus-leaves")}>
        <Leaf x={36} y={82} angle={28} len={36} w={14} tone={GREEN_LEAF} flip />
        <Leaf x={84} y={74} angle={-6} len={34} w={13} tone={GREEN_LEAF} />
        <Leaf x={70} y={90} angle={66} len={28} w={11} tone={GREEN_LEAF} />
      </g>
      <g className={anim("hibiscus-blossom")}>
        {[0, 72, 144, 216, 288].map((a) => (
          <g key={a} transform={`translate(58 62) rotate(${a + 8})`}>
            <path d={PETAL} fill={url("petal")} stroke="#a3102a" strokeOpacity="0.55" strokeWidth="0.8" />
            <path d="M0 -6L-8 -34M0 -6V-38M0 -6L8 -34M0 -6L-14 -28M0 -6L14 -28" stroke="#8e0b1f" strokeOpacity="0.28" strokeWidth="0.8" />
            <path d="M-17 -38C-12 -44 -5 -44 0 -39" stroke="#ffc2ca" strokeOpacity="0.6" strokeWidth="1.2" strokeLinecap="round" />
          </g>
        ))}
        <circle cx="58" cy="62" r="13" fill={url("eye")} />
        <circle cx="58" cy="62" r="3.5" fill="#7a0618" />
        <path d="M58 62C64 52 70 42 80 30" stroke={url("column")} strokeWidth="3.2" strokeLinecap="round" />
        {ANTHERS.map(([x, y]) => (
          <g key={`${x}${y}`}>
            <circle cx={x} cy={y} r="1.75" fill="#e0a100" />
            <circle cx={x - 0.35} cy={y - 0.35} r="1.2" fill="#ffd84a" />
          </g>
        ))}
        {STIGMA.map(([x, y]) => (
          <circle key={`${x}${y}`} cx={x} cy={y} r="1.8" fill="#e8283f" stroke="#7a0618" strokeWidth="0.5" />
        ))}
      </g>
      <Sparkle x={101} y={22} r={6} />
    </svg>
  )
}

/** Glossy green bauble with a gold band and star; it swings, the star glints. */
export function Bauble(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Rad id={id("ball")} fx={0.34} fy={0.3} list={[[0, "#8ff0b4"], [0.22, "#2fb865"], [0.7, "#137a3d"], [1, "#063a1b"]]} />
        <Lin id={id("gold")} x2={1} y2={0} list={GOLD} />
      </defs>
      <g className={anim("bauble-hanger")}>
        <path d="M60 0V21" stroke="#c99a3c" strokeWidth="1.6" />
        <circle cx="60" cy="24" r="3.6" stroke="#c99a3c" strokeWidth="2" />
        <circle cx="60" cy="72" r="34" fill={url("ball")} />
        <path d="M26.6 66C40 74.5 80 74.5 93.4 66L93.6 77C80 85.5 40 85.5 26.4 77Z" fill={url("gold")} />
        <path d="M30 56C42 62.5 78 62.5 90 56M31 88C43 94.5 77 94.5 89 88" stroke="#f4c24d" strokeWidth="1.3" opacity="0.85" />
        <path d="M50.5 28.5Q60 25.5 69.5 28.5V38Q60 40.5 50.5 38Z" fill={url("gold")} />
        <path d="M54 28V38.6M57.2 27.3V39.3M60.4 27V39.5M63.6 27.3V39.3M66.8 28V38.6" stroke="#8a5a0b" strokeWidth="0.8" opacity="0.6" />
        <ellipse cx="45" cy="55" rx="8" ry="14" transform="rotate(40 45 55)" fill="#fff" fillOpacity="0.26" />
        <ellipse cx="42.5" cy="51" rx="2.6" ry="4.8" transform="rotate(40 42.5 51)" fill="#fff" fillOpacity="0.9" />
        <path d="M86 88A30 30 0 0 1 68 101" stroke="#9af0bf" strokeOpacity="0.5" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M28.5 71.5C41 79.5 79 79.5 91.5 71.5" stroke="#fff6d8" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="0 5.5" />
        <Sparkle x={80} y={50} r={4.5} fill="#fff6d2" />
        <circle cx="60" cy="73.5" r="13.5" fill="#0b4d26" />
        <circle cx="60" cy="73.5" r="13.5" stroke={url("gold")} strokeWidth="1.6" />
        <g className={anim("bauble-star")}>
          <BevelStar cx={60} cy={74.5} R={11} r={4.7} />
        </g>
      </g>
    </svg>
  )
}

/** Red gift box, gold ribbon and a gum bough under the bow; the box hovers, the bough sways. */
export function Parcel(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Lin id={id("front")} list={[[0, "#ea2c42"], [1, "#9e0f22"]]} />
        <Lin id={id("lid")} list={[[0, "#e01f37"], [1, "#8a0b1f"]]} />
        <Lin id={id("top")} x2={1} y2={1} list={[[0, "#ff7380"], [1, "#d81b33"]]} />
        <Lin id={id("gold")} x2={1} y2={0} list={GOLD} />
        <Lin id={id("goldSatin")} list={GOLD_SATIN} />
        <Rad id={id("shadow")} list={SHADOW} />
      </defs>
      <ellipse cx="62" cy="108" rx="42" ry="5" fill={url("shadow")} />
      <g className={anim("parcel-box")}>
        <rect x="28" y="60" width="48" height="44" fill={url("front")} />
        <path d="M76 60L92 52V96L76 104Z" fill="#7d0a1c" />
        <path d="M36 68h.01M44 74h.01M36 92h.01M66 68h.01M70 94h.01M62 86h.01M40 82h.01" stroke="#fff" strokeOpacity="0.28" strokeWidth="3" strokeLinecap="round" />
        <rect x="49" y="60" width="6" height="44" fill={url("gold")} />
        <rect x="28" y="78" width="48" height="6" fill={url("gold")} />
        <path d="M76 78L92 70V76L76 84Z" fill="#b8800f" />
        <path d="M25 50H79V62H25Z" fill={url("lid")} />
        <path d="M79 50L95 42V54L79 62Z" fill="#6d0718" />
        <path d="M25 50L41 42H95L79 50Z" fill={url("top")} />
        <path d="M49 50H55V62H49Z" fill={url("gold")} />
        <path d="M49 50L65 42H71L55 50Z" fill="#f6cf6a" />
        <path d="M31.4 46.8H85.4L88.6 45.2H34.6Z" fill="#e0a82e" />
        <path d="M79 54.5L95 46.5V49.5L79 57.5Z" fill="#b8800f" />
        <path d="M25.5 50.6H78.5" stroke="#ff9aa4" strokeOpacity="0.7" strokeWidth="1" />
        <g className={anim("parcel-bough")}>
          <path d="M58 44C70 36 84 24 104 10" stroke="#7d4226" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M59 43C71 35 84 23.5 103 10" stroke="#c97a52" strokeWidth="0.8" strokeLinecap="round" opacity="0.6" />
          <Leaf x={68} y={38} angle={-80} len={26} w={7.5} tone={GUM_BLUE} />
          <Leaf x={74} y={33} angle={14} len={28} w={7.5} />
          <Leaf x={84} y={25} angle={-72} len={22} w={7} />
          <Leaf x={91} y={19} angle={18} len={22} w={6.5} tone={GUM_BLUE} />
          <Leaf x={103} y={10} angle={-28} len={14} w={5} />
          <Berry x={78} y={36} />
          <Berry x={83} y={33.5} />
        </g>
        <SatinBow x={60} y={43} scale={1.15} fill={url("goldSatin")} knot="#b8800f" />
      </g>
    </svg>
  )
}

/** Curling barrel wave on a summer sea; it swells, the foam lines slide. */
export function Wave(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Lin id={id("body")} x2={0.6} y2={1} list={[[0, "#56dbe6"], [0.45, "#1d93bd"], [1, "#0b4f80"]]} />
        <Lin id={id("tube")} x2={1} y2={1} list={[[0, "#c6f4f0"], [1, "#3cb7c9"]]} />
        <Lin id={id("sea")} list={[[0, "#1f9cc4"], [1, "#0c5687"]]} />
      </defs>
      <g className={anim("barrel-wave")}>
        <path d="M62 108V72C68 60 78 56 86 58C96 62 104 64 108 62C112 74 116 90 118 104V108Z" fill={url("tube")} />
        <path d="M108 63C112 75 115.5 90 117.5 103" stroke="#fff" strokeOpacity="0.7" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M4 108C20 100 30 78 40 60C52 38 74 24 96 28C112 31 118 50 108 62C100 70 86 66 84 56C76 52 66 64 64 80C63 92 68 102 76 108Z" fill={url("body")} />
        <path d="M38 64C50 42 72 30 94 32C108 35 113 50 105 59" stroke="#fff" strokeOpacity="0.85" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M84 56C84 48 92 44 98 48C103 52 100 60 94 59" stroke="#fff" strokeOpacity="0.9" strokeWidth="3" strokeLinecap="round" />
        <path d="M24 92C30 80 38 68 46 58" stroke="#8ee6ef" strokeOpacity="0.5" strokeWidth="2" strokeLinecap="round" />
        <path d="M98 22h.01M106 26h.01M88 20h.01M113 36h.01M80 24h.01" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        <g className={anim("barrel-crest")}>
          <path d="M16 102C26 96 34 94 44 96M30 88C38 82 44 80 52 82M44 74C50 68 54 66 60 68M76 98C84 92 94 92 104 96" stroke="#fff" strokeOpacity="0.6" strokeWidth="2" strokeLinecap="round" />
        </g>
      </g>
      <path d="M2 104Q20 98 40 104T80 104T118 102V116H2Z" fill={url("sea")} />
      <path d="M2 104Q20 98 40 104T80 104T118 102" stroke="#fff" strokeOpacity="0.75" strokeWidth="2" strokeLinecap="round" />
      <Sparkle x={22} y={30} r={6} />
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

/** Gold starburst in a halo of confetti; the star swings, the halo breathes. */
export function Starburst(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Rad id={id("glow")} list={GLOW} />
      </defs>
      <g className={anim("burst-halo")}>
        {PIECES.map(({ x, y, rot, kind, colour: [c, light] }, i) => (
          <g key={i} transform={`translate(${x} ${y}) rotate(${rot})`}>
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
        ))}
      </g>
      <g className={anim("burst-star")}>
        <circle cx="60" cy="60" r="34" fill={url("glow")} />
        <path d={RAYS} stroke="#f2b632" strokeWidth="2.2" strokeLinecap="round" />
        <BevelStar cx={60} cy={62} R={22} r={9.4} />
      </g>
    </svg>
  )
}

const SUN_RAYS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * 30 * Math.PI) / 180
  const [half, end] = i % 2 ? [0.11, 46] : [0.14, 54]
  const p = (r: number, da: number) => `${f(60 + r * Math.cos(a + da))},${f(60 + r * Math.sin(a + da))}`
  return `${p(31, -half)} ${p(end, 0)} ${p(31, half)}`
})

/** Summer sun in a Santa hat; the rays pulse, the disc bobs. */
export function Sun(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Rad id={id("glow")} list={[[0, "#ffcf4a", 0.55], [0.6, "#ffcf4a", 0.18], [1, "#ffcf4a", 0]]} />
        <Rad id={id("ray")} user cx={60} cy={60} r={56} list={[[0.5, "#ffd23f"], [1, "#ff8a1c"]]} />
        <Rad id={id("disc")} fx={0.38} fy={0.34} list={[[0, "#fff6c8"], [0.45, "#ffd23f"], [0.85, "#ffa41c"], [1, "#f27f0c"]]} />
        <Lin id={id("hat")} x2={1} y2={0} list={[[0, "#ff5a64"], [0.5, "#d81b33"], [1, "#8a0b1f"]]} />
      </defs>
      <circle cx="60" cy="60" r="56" fill={url("glow")} />
      <g className={anim("sun-rays")}>
        {SUN_RAYS.map((pts) => (
          <polygon key={pts} points={pts} fill={url("ray")} stroke="#f28a12" strokeOpacity="0.5" strokeWidth="0.6" strokeLinejoin="round" />
        ))}
      </g>
      <g className={anim("sun-core")}>
        <circle cx="60" cy="60" r="27" fill={url("disc")} stroke="#e8780c" strokeOpacity="0.6" strokeWidth="1" />
        <path d="M40 50A22 22 0 0 1 52 39" stroke="#fff" strokeOpacity="0.6" strokeWidth="3" strokeLinecap="round" />
        <SantaHat transform="rotate(18 70 38)" fill={url("hat")} />
      </g>
    </svg>
  )
}

/** One Norfolk Island pine: a bare trunk and flat, drooping branch tiers. */
type PineSpec = { x: number; top: number; base: number; wMax: number; tiers: number }
function pineTiers({ x, top, base, wMax, tiers }: PineSpec) {
  return Array.from({ length: tiers }, (_, i) => {
    const k = i / (tiers - 1)
    return { x, y: f(top + 8 + k * (base - top - 20)), w: f(5 + (wMax - 5) * k), t: f(3 + 2.6 * k) }
  })
}
const tierPath = ({ x, y, w, t }: { x: number; y: number; w: number; t: number }) =>
  `M${f(x - w)} ${f(y + t * 0.7)}C${f(x - w * 0.6)} ${f(y - t * 0.3)} ${f(x - w * 0.25)} ${f(y - t)} ${x} ${f(y - t)}C${f(x + w * 0.25)} ${f(y - t)} ${f(x + w * 0.6)} ${f(y - t * 0.3)} ${f(x + w)} ${f(y + t * 0.7)}C${f(x + w * 0.6)} ${f(y + t * 0.35)} ${f(x + w * 0.3)} ${f(y + t * 0.55)} ${x} ${f(y + t * 0.35)}C${f(x - w * 0.3)} ${f(y + t * 0.55)} ${f(x - w * 0.6)} ${f(y + t * 0.35)} ${f(x - w)} ${f(y + t * 0.7)}Z`
const tierLight = ({ x, y, w, t }: { x: number; y: number; w: number; t: number }) =>
  `M${f(x - w * 0.88)} ${f(y + t * 0.35)}C${f(x - w * 0.55)} ${f(y - t * 0.45)} ${f(x - w * 0.22)} ${f(y - t * 0.78)} ${x} ${f(y - t * 0.78)}`
const PINES = {
  left: { x: 25, top: 40, base: 100, wMax: 17, tiers: 5 },
  right: { x: 96, top: 46, base: 100, wMax: 16, tiers: 5 },
  front: { x: 60, top: 14, base: 104, wMax: 34, tiers: 7 },
} satisfies Record<string, PineSpec>
const BAUBLE_COLOURS = ["#e8283f", "#f5b82e", "#e8283f", "#59c3ff", "#f5b82e", "#e8283f"]

/** Norfolk pines on a headland, the front one dressed for Christmas; the grove sways, stars twinkle. */
export function Pines(props: Props) {
  const { id, url } = useIds()
  const tree = (p: PineSpec, fill: string, light: string, dressed: boolean) => {
    const tiers = pineTiers(p)
    return (
      <g>
        <path d={`M${p.x - 1.8} ${p.base}L${p.x - 0.6} ${p.top + 8}H${p.x + 0.6}L${p.x + 1.8} ${p.base}Z`} fill="#6b3f22" />
        {tiers.map((t) => (
          <g key={t.y}>
            <path d={tierPath(t)} fill={fill} />
            <path d={tierLight(t)} stroke={light} strokeOpacity="0.75" strokeWidth="1.3" strokeLinecap="round" />
            {dressed && t.w > 8
              ? [-1, 1].map((side, j) => {
                  const c = BAUBLE_COLOURS[(Math.round(t.y) + j) % BAUBLE_COLOURS.length]
                  const bx = f(t.x + side * t.w * 0.86)
                  const by = f(t.y + t.t * 0.7 + 2.2)
                  return (
                    <g key={side}>
                      <circle cx={bx} cy={by} r="2.4" fill={c} />
                      <circle cx={bx - 0.7} cy={by - 0.8} r="0.8" fill="#fff" opacity="0.85" />
                    </g>
                  )
                })
              : null}
          </g>
        ))}
      </g>
    )
  }
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Lin id={id("front")} x2={1} y2={0} list={[[0, "#4fb36d"], [0.5, "#23824a"], [1, "#0f4d2a"]]} />
        <Lin id={id("back")} x2={1} y2={0} list={[[0, "#86c9a2"], [0.5, "#4f9b78"], [1, "#2c6a52"]]} />
        <Lin id={id("grass")} list={[[0, "#9bd46f"], [1, "#4f9a3a"]]} />
        <Lin id={id("sand")} list={[[0, "#ffe3ad"], [1, "#e0ad62"]]} />
        <Rad id={id("shadow")} list={SHADOW} />
      </defs>
      <ellipse cx="60" cy="113" rx="50" ry="4" fill={url("shadow")} />
      <g className={anim("pines-grove")}>
        {tree(PINES.left, url("back"), "#c9ecd6", false)}
        {tree(PINES.right, url("back"), "#c9ecd6", false)}
        {tree(PINES.front, url("front"), "#a6e6b9", true)}
        <BevelStar cx={60} cy={12} R={8} r={3.4} />
      </g>
      <path d="M6 104C18 96 38 92 60 93C84 94 104 98 114 104C116 108 112 112 106 112H14C8 112 4 108 6 104Z" fill={url("grass")} />
      <path d="M10 106C30 102 70 101 112 107C112 110 109 112 106 112H14C11 112 9 109 10 106Z" fill={url("sand")} />
      <path d="M20 100C19 96 17 94 15 93M22 100C23 96 25 94 27 93M92 100C91 96 89 94 87 93M94 100C95 96 97 95 99 94" stroke="#3f8a33" strokeWidth="1.3" strokeLinecap="round" />
      <g className={anim("pines-twinkle")}>
        <Sparkle x={14} y={28} r={5} />
        <Sparkle x={104} y={26} r={6} />
        <Sparkle x={88} y={10} r={3.5} fill="#fff1c1" />
        <Sparkle x={34} y={14} r={3} fill="#fff1c1" />
      </g>
    </svg>
  )
}

const MERROW = Array.from({ length: 90 }, (_, i) => {
  const a = (i * 4 * Math.PI) / 180
  return `M${f(60 + 44.5 * Math.cos(a))} ${f(60 + 44.5 * Math.sin(a))}L${f(60 + 49.6 * Math.cos(a + 0.035))} ${f(60 + 49.6 * Math.sin(a + 0.035))}`
}).join("")
const zig = (y: number, h: number) => `M0 ${y}` + Array.from({ length: 16 }, (_, i) => `L${(i + 1) * 8} ${i % 2 ? y : y - h}`).join("")
const DOTS = Array.from({ length: 15 }, (_, i) => `M${4 + i * 8} 75h.01`).join("")

/** Embroidered Christmas patch: knit chevrons and a gum sprig; the chevrons shift, the sprig sways. */
export function Patch(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Rad id={id("border")} fx={0.35} fy={0.3} list={[[0, "#ff5a6a"], [0.6, "#c8142d"], [1, "#7d0a1c"]]} />
        <Rad id={id("twill")} fx={0.38} fy={0.32} list={[[0, "#3aa866"], [0.7, "#1b6f3e"], [1, "#0f4d2a"]]} />
        <pattern id={id("stitch")} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
          <path d="M0 0V3" stroke="#fff" strokeOpacity="0.1" strokeWidth="1.1" />
        </pattern>
        <clipPath id={id("inner")}>
          <circle cx="60" cy="60" r="44.5" />
        </clipPath>
      </defs>
      <circle cx="61.5" cy="63" r="50" fill="#2a1a0a" opacity="0.18" />
      <circle cx="60" cy="60" r="50" fill={url("border")} />
      <path d={MERROW} stroke="#ff9aa4" strokeOpacity="0.45" strokeWidth="1.1" />
      <g clipPath={url("inner")}>
        <circle cx="60" cy="60" r="45" fill={url("twill")} />
        <g className={anim("patch-chevrons")}>
          <rect x="-4" y="70" width="128" height="26" fill="#fff6e8" />
          <path d={DOTS} stroke="#e0a82e" strokeWidth="2.6" strokeLinecap="round" />
          <path d={zig(84, 6)} stroke="#d81b33" strokeWidth="3.6" strokeLinejoin="round" />
          <path d={zig(92, 5)} stroke="#1f8a4c" strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M-4 70.8H124M-4 95.2H124" stroke="#d81b33" strokeWidth="1.6" />
        </g>
        <g className={anim("patch-foliage")}>
          <path d="M60 71C60 60 59.4 48 60 36" stroke="#2d6b3a" strokeWidth="2.2" strokeLinecap="round" />
          <Leaf x={60} y={64} angle={-38} len={24} w={8} />
          <Leaf x={60} y={64} angle={-38} len={24} w={8} tone={GUM_BLUE} flip />
          <Leaf x={60} y={52} angle={-52} len={19} w={7} tone={GUM_BLUE} />
          <Leaf x={60} y={52} angle={-52} len={19} w={7} flip />
          <Berry x={60} y={34} />
          <Berry x={55.5} y={37.5} />
          <Berry x={64.5} y={37.5} />
        </g>
        <Sparkle x={33} y={42} r={4.5} />
        <Sparkle x={87} y={42} r={4.5} />
        <circle cx="60" cy="60" r="45" fill={url("stitch")} />
      </g>
      <circle cx="60" cy="60" r="41.5" stroke="#fff6e8" strokeOpacity="0.7" strokeWidth="1" strokeDasharray="2.6 2" />
      <path d="M22 34A46 46 0 0 1 50 13" stroke="#fff" strokeOpacity="0.4" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

/** An open wavy line across the scene at height y (for water bands). */
const waveLine = (y: number, amp: number) => `M-12 ${y}Q-7.5 ${y - amp} -3 ${y}` + Array.from({ length: 15 }, (_, i) => `T${-3 + (i + 1) * 9} ${y}`).join("")
const SHORE = "M-12 92C4 90 18 94 32 91C48 88 64 94 80 91C96 88 112 94 132 90"

/** Christmas at the beach: the tide laps at a Santa hat on the sand; the water undulates, foam bubbles. */
export function Tide(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Lin id={id("sky")} list={[[0, "#8fd4fb"], [1, "#e6f7ff"]]} />
        <Lin id={id("deep")} list={[[0, "#1a77ad"], [1, "#0c4f80"]]} />
        <Lin id={id("mid")} list={[[0, "#2fb3d0"], [1, "#1784ad"]]} />
        <Lin id={id("sand")} list={[[0, "#ffe3ad"], [1, "#dba95f"]]} />
        <Lin id={id("hat")} x2={1} y2={0} list={[[0, "#ff5a64"], [0.5, "#d81b33"], [1, "#8a0b1f"]]} />
        <Lin id={id("ring")} x2={1} y2={1} list={GOLD} />
        <clipPath id={id("window")}>
          <circle cx="60" cy="60" r="48" />
        </clipPath>
      </defs>
      <Porthole clip={url("window")} ring={url("ring")}>
        <rect x="0" y="0" width="120" height="120" fill={url("sky")} />
        <path d="M30 30q3 -3 6 0q3 -3 6 0M48 22q2 -2 4 0q2 -2 4 0" stroke="#3b5566" strokeWidth="1.3" strokeLinecap="round" />
        <g className={anim("tide-ribbon")}>
          <path d={`${waveLine(54, 2)}V100H-12Z`} fill={url("deep")} />
          <path d={`${waveLine(66, 3)}V100H-12Z`} fill={url("mid")} />
          <path d={waveLine(66, 3)} stroke="#fff" strokeOpacity="0.75" strokeWidth="1.8" />
          <path d="M24 60h8M70 58h10M90 62h6" stroke="#fff" strokeOpacity="0.5" strokeWidth="1.4" strokeLinecap="round" />
        </g>
        <path d="M-2 84C20 80 40 82 60 81C80 80 100 83 122 80V122H-2Z" fill={url("sand")} />
        <g className={anim("tide-ribbon")}>
          <path d={`${waveLine(78, 2.5)}L132 90C112 94 96 88 80 91C64 94 48 88 32 91C18 94 4 90 -12 92Z`} fill="#6fd6e0" opacity="0.85" />
          <path d={SHORE} stroke="#fff" strokeOpacity="0.95" strokeWidth="2.6" strokeLinecap="round" />
        </g>
        <g className={anim("tide-foam")}>
          {[[14, 87, 1.6], [24, 89.5, 1.2], [46, 86, 1.8], [58, 90, 1.1], [72, 87, 1.5], [90, 89, 1.9], [104, 87, 1.2], [30, 63, 1.3], [78, 62, 1.6], [96, 64, 1.1]].map(([x, y, r]) => (
            <circle key={`${x}${y}`} cx={x} cy={y} r={r} fill="#fff" />
          ))}
        </g>
        <g transform="translate(40 99) rotate(15)">
          <polygon points="0,-7 2,-2.2 6.7,-2.2 3,1 4.2,5.7 0,3 -4.2,5.7 -3,1 -6.7,-2.2 -2,-2.2" fill="#ff8a4c" stroke="#ff8a4c" strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M0 -3.5h.01M2.6 -0.6h.01M-2.6 -0.6h.01M1.6 2.6h.01M-1.6 2.6h.01" stroke="#ffd0a8" strokeWidth="1.3" strokeLinecap="round" />
        </g>
        <ellipse cx="72" cy="103" rx="15" ry="2.4" fill="#a8732f" opacity="0.35" />
        <SantaHat transform="translate(72 95) rotate(-14) scale(0.48) translate(-74 -26)" fill={url("hat")} />
      </Porthole>
    </svg>
  )
}

const EUC = [
  [28, 110],
  [38, 84],
  [56, 52],
  [94, 16],
] as const
const bez = (t: number, i: 0 | 1) => (1 - t) ** 3 * EUC[0][i] + 3 * (1 - t) ** 2 * t * EUC[1][i] + 3 * (1 - t) * t * t * EUC[2][i] + t ** 3 * EUC[3][i]
const at = (t: number) => ({ x: f(bez(t, 0)), y: f(bez(t, 1)) })
const GUM_LEAVES = [0.2, 0.34, 0.44, 0.62, 0.84, 0.94].map((t, i) => ({ ...at(t), left: i % 2 === 0, angle: i % 2 ? 30 : 22, len: 36 - i * 2, tone: i % 3 === 1 ? GUM_BLUE : GUM }))
/** Two umbels of three, hanging as gum nuts grow: outer nuts drawn first. */
const NUTS = [0.52, 0.78].flatMap((t) => [32, -32, 0].map((angle, i) => ({ ...at(t), angle, tone: i === 1 ? "nutGreen" : "nut" })))

/** One gum nut: a woody urn on a short stalk from (0,0) along +y, its
 * four-valved mouth tipped toward the viewer. */
function GumNut({ x, y, angle, fill, scale = 1.5 }: { x: number; y: number; angle: number; fill: string; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}>
      <path d="M0 0V5" stroke="#6b4a2a" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M-2.2 4.4C-7.4 6 -8.8 11.4 -8 15.4C-7.6 17.6 -6.9 18.6 -6.8 19.4H6.8C6.9 18.6 7.6 17.6 8 15.4C8.8 11.4 7.4 6 2.2 4.4Z" fill={fill} />
      <path d="M-5.4 7.4C-7 10.4 -7.2 13.6 -6.4 16.2" stroke="#f0d3a0" strokeOpacity="0.6" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M4.6 6.6C6.4 9.6 6.8 13.4 6 16.8" stroke="#2b1a0a" strokeOpacity="0.3" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="0" cy="19.4" rx="7.2" ry="4" fill="#7a5530" />
      <ellipse cx="0" cy="19.6" rx="5" ry="2.7" fill="#2a1a0b" />
      <path d="M0 17.2L0.9 19.6L0 22L-0.9 19.6ZM-4 19.6L0 18.8L4 19.6L0 20.4Z" fill="#e0bb85" />
    </g>
  )
}

/** A gum sprig hung with gum nuts and a red bow; the sprig sways from its base, the nuts bob. */
export function GumNuts(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Lin id={id("nut")} x2={1} y2={0} list={[[0, "#d2ae72"], [0.45, "#a47c45"], [1, "#664726"]]} />
        <Lin id={id("nutGreen")} x2={1} y2={0} list={[[0, "#bcc77e"], [0.45, "#8f9c55"], [1, "#55602d"]]} />
        <Lin id={id("bow")} list={SATIN_RED} />
      </defs>
      <g className={anim("gumnut-stem")}>
        {GUM_LEAVES.map((l) => (
          <Leaf key={l.x} x={l.x} y={l.y} angle={l.angle} len={l.len} w={8.5} tone={l.tone} flip={l.left} />
        ))}
        <Leaf x={92} y={18} angle={-30} len={22} w={7} />
        <path d="M28 110C38 84 56 52 94 16" stroke="#7d4226" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M27.4 108C37 84 55 52 92.5 17" stroke="#c97a52" strokeWidth="1" strokeLinecap="round" opacity="0.6" />
        <g className={anim("gumnut-cups")}>
          {NUTS.map((n) => (
            <GumNut key={`${n.x}${n.angle}`} x={n.x} y={n.y} angle={n.angle} fill={url(n.tone)} scale={1.1} />
          ))}
        </g>
        <SatinBow x={31} y={101} scale={0.95} fill={url("bow")} knot="#a50f25" />
      </g>
    </svg>
  )
}

const WAX =
  "M" +
  Array.from({ length: 96 }, (_, i) => {
    const a = (i / 96) * Math.PI * 2
    const r = 38 + 2.4 * Math.sin(a * 7 + 0.6) + 1.5 * Math.sin(a * 3 + 2)
    return `${f(60 + r * Math.cos(a))} ${f(54 + r * Math.sin(a))}`
  }).join("L") +
  "Z"
/** The Southern Cross, stamped into the wax. */
const CRUX = [
  [60, 38, 5.2],
  [58.5, 70, 5.8],
  [45, 52, 4.8],
  [73.5, 47.5, 4],
  [66, 60.5, 2.8],
] as const
const SEAL_TICKS = [-180, -157.5, -135, -112.5, -90, -67.5, -45, -22.5, 0, 22.5, 157.5]
  .map((d) => {
    const a = (d * Math.PI) / 180
    return `M${f(60 + 46 * Math.cos(a))} ${f(54 + 46 * Math.sin(a))}L${f(60 + 53 * Math.cos(a))} ${f(54 + 53 * Math.sin(a))}`
  })
  .join("")

/** Red wax seal stamped with the Southern Cross, on green ribbon tails; it stamps, the ticks flash. */
export function Seal(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Rad id={id("wax")} fx={0.34} fy={0.3} list={[[0, "#ff7b86"], [0.35, "#dc2338"], [0.8, "#9e0f22"], [1, "#6d0718"]]} />
        <Lin id={id("ribbon")} x2={1} y2={0} list={SATIN_GREEN} />
      </defs>
      <path d={SEAL_TICKS} stroke="#f2b632" strokeWidth="3" strokeLinecap="round" className={anim("seal-rays")} />
      <g className={anim("seal-badge")}>
        <path d="M55 66L37 112L45.5 106L50 114L67 72Z" fill={url("ribbon")} />
        <path d="M65 66L83 112L74.5 106L70 114L53 72Z" fill={url("ribbon")} />
        <path d="M55 66L43 97M65 66L77 97" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.4" />
        <path d={WAX} fill="#3a0610" opacity="0.25" transform="translate(2 3)" />
        <path d={WAX} fill={url("wax")} />
        <circle cx="60" cy="54" r="30" stroke="#f04a5c" strokeOpacity="0.7" strokeWidth="1.6" />
        <circle cx="60" cy="54" r="27" fill="#b3142b" />
        <path d="M37 50A23.5 23.5 0 0 1 64 30.8" stroke="#6d0718" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round" />
        <path d="M83 58A23.5 23.5 0 0 1 56 77.2" stroke="#ff8a95" strokeOpacity="0.6" strokeWidth="2" strokeLinecap="round" />
        {CRUX.map(([x, y, R]) => (
          <g key={`${x}${y}`}>
            <polygon points={star5(x + 0.8, y + 1, R)} fill="#6d0718" opacity="0.6" />
            <polygon points={star5(x, y, R)} fill="#ff6f7d" />
          </g>
        ))}
        <ellipse cx="38" cy="32" rx="7" ry="3.4" transform="rotate(-35 38 32)" fill="#fff" fillOpacity="0.35" />
      </g>
    </svg>
  )
}

const COMPASS = Array.from({ length: 16 }, (_, i) => {
  const a = ((-90 + i * 22.5) * Math.PI) / 180
  const r = i % 4 === 0 ? (i === 8 ? 25 : 19) : i % 2 === 0 ? 10 : 4.6
  return `${f(60 + r * Math.cos(a))},${f(33 + r * Math.sin(a))}`
}).join(" ")
const NIGHT_STARS = [[28, 34, 1.2], [40, 22, 0.9], [84, 20, 1.3], [94, 38, 0.9], [22, 50, 0.8], [74, 14, 0.8], [100, 52, 1]] as const

/** The Christmas star over the outback at dusk; the strata drift, the star glints. */
export function Horizon(props: Props) {
  const { id, url } = useIds()
  return (
    <svg viewBox="0 0 120 120" fill="none" {...props}>
      <defs>
        <Lin id={id("sky")} list={[[0, "#1b2a6b"], [0.42, "#5a4a9e"], [0.66, "#e0786a"], [0.82, "#ffb466"]]} />
        <Rad id={id("glow")} list={[[0, "#fff3c4", 0.7], [0.5, "#ffd75e", 0.25], [1, "#ffd75e", 0]]} />
        <Rad id={id("star")} list={[[0, "#ffffff"], [0.4, "#fff3c4"], [1, "#f2b632"]]} />
        <Lin id={id("mesa")} x2={1} y2={0} list={[[0, "#f39a5a"], [0.55, "#d0602b"], [1, "#8f3416"]]} />
        <Lin id={id("plain")} list={[[0, "#de6a32"], [1, "#8f3416"]]} />
        <Lin id={id("ring")} x2={1} y2={1} list={GOLD} />
        <clipPath id={id("window")}>
          <circle cx="60" cy="60" r="48" />
        </clipPath>
      </defs>
      <Porthole clip={url("window")} ring={url("ring")}>
        <rect x="0" y="0" width="120" height="120" fill={url("sky")} />
        {NIGHT_STARS.map(([x, y, r]) => (
          <circle key={`${x}${y}`} cx={x} cy={y} r={r} fill="#fff" opacity="0.85" />
        ))}
        <g className={anim("horizon-strata")}>
          <path d="M-12 72C6 68 18 70 30 66C44 62 54 68 66 66C80 64 92 68 104 64C114 61 124 64 132 63V92H-12Z" fill="#6b4f8f" />
          <path d="M-12 76C10 73 30 75 50 73C70 71 96 74 132 71V92H-12Z" fill="#8a5a8a" opacity="0.6" />
          <path d="M18 88L27 74C28 72 30 71 32 71H66C68 71 70 72 71 74L78 84L84 82L90 88Z" fill={url("mesa")} />
          <path d="M23 80.5H75M20 85H80M26 76.5H71" stroke="#7a2a10" strokeOpacity="0.4" strokeWidth="1" />
          <path d="M28 72.6C30 71.4 31 71 33 71H66" stroke="#ffd0a0" strokeOpacity="0.85" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M86 88L93 78C94 77 95 76.5 96 76.5H104C105 76.5 106 77 107 78L113 88Z" fill="#a8401c" />
          <path d="M-12 86C20 84 40 87 60 86C84 85 104 87 132 85V122H-12Z" fill={url("plain")} />
          <path d="M-12 95C14 93 40 96 64 94C88 92 108 95 132 93M-12 104C20 102 44 105 70 103C94 101 112 104 132 102" stroke="#f08a4b" strokeOpacity="0.45" strokeWidth="1.4" />
          <path d="M16 99c1-3 2-5 4-6M19 99c0-3 1-5 0-7M22 99c0-2-1-4-3-5M92 97c1-3 2-5 4-6M95 97c0-3 1-5 0-7M98 97c0-2-1-4-3-5M54 108c1-3 2-4 4-5M57 108c0-3 1-4 0-6" stroke="#c9b24a" strokeWidth="1.2" strokeLinecap="round" />
        </g>
        <g className={anim("compass-star")}>
          <circle cx="60" cy="34" r="20" fill={url("glow")} />
          <polygon points={COMPASS} fill={url("star")} stroke="#d99a1e" strokeWidth="0.6" strokeLinejoin="round" />
          <path d="M60 17V53M45 33H75" stroke="#fff" strokeOpacity="0.7" strokeWidth="0.8" strokeLinecap="round" />
        </g>
      </Porthole>
    </svg>
  )
}
