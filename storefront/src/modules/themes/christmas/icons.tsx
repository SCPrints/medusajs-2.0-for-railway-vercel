import { useId, type SVGProps } from "react"

import s from "./christmas.module.css"

/*
 * The Christmas icon set Sean supplied on 6 Dec 2026 (12 small animated
 * SVGs), as components. Artwork is as supplied; only the attributes are in
 * JSX form, the animation hooks are module classes (see christmas.module.css)
 * and the candy cane's clip id comes from useId so two canes never share it.
 */

type Props = SVGProps<SVGSVGElement>

/** Hanging gift tag; its ribbon tail flutters. */
export function GiftTag(props: Props) {
  return (
    <svg viewBox="0 0 56 54" fill="none" {...props}>
      <g className={s.tagHang}>
        <path d="M24 3C24 7 21 9 21 12M24 3C24 7 27 9 27 12" stroke="#d97706" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M16 14L24 9L32 14V41C32 42.7 30.7 44 29 44H19C17.3 44 16 42.7 16 41V14Z" fill="#fef3c7" stroke="#d97706" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="24" cy="15" r="2.2" fill="#dc2626" />
        <line x1="19.5" y1="24" x2="28.5" y2="24" stroke="#dc2626" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="19.5" y1="29.5" x2="26.5" y2="29.5" stroke="#16a34a" strokeWidth="1.8" strokeLinecap="round" />
        <g className={s.tagTail}>
          <path d="M32 18C38 18 42 21 46 19L44 23.5L46.5 27.5C42 29 37 26.5 32 25.5V18Z" fill="#dc2626" />
        </g>
      </g>
    </svg>
  )
}

/** Mini evergreen; its ornaments twinkle in turn. */
export function MiniTree(props: Props) {
  return (
    <svg viewBox="0 0 50 54" fill="none" {...props}>
      <rect x="21.5" y="42" width="7" height="7" rx="1.5" fill="#92400e" />
      <path d="M25 11L13 25H37L25 11Z" fill="#16a34a" />
      <path d="M25 20L10 35H40L25 20Z" fill="#15803d" />
      <path d="M25 28L8 43H42L25 28Z" fill="#166534" />
      <path d="M25 4L26.6 8.6L31.5 8.8L27.6 11.7L29 16.4L25 13.6L21 16.4L22.4 11.7L18.5 8.8L23.4 8.6L25 4Z" fill="#fbbf24" />
      <circle className={s.treeDotA} cx="21" cy="24" r="2.3" fill="#ef4444" />
      <circle className={s.treeDotB} cx="29.5" cy="27" r="2.3" fill="#fde047" />
      <circle className={s.treeDotB} cx="17.5" cy="37" r="2.4" fill="#f87171" />
      <circle className={s.treeDotA} cx="32" cy="38" r="2.4" fill="#fef08a" />
    </svg>
  )
}

const CANE = "M21 44V16C21 10.5 25.5 6 31 6C36.5 6 41 10.5 41 16H34C34 14.3 32.7 13 31 13C29.3 13 28 14.3 28 16V44H21Z"

/** Candy cane: a gentle tilt and a gleam sliding across the stripes. */
export function CandyCane(props: Props) {
  const clip = `cane${useId().replace(/[^a-zA-Z0-9]/g, "")}`
  return (
    <svg viewBox="0 0 48 54" fill="none" {...props}>
      <defs>
        <clipPath id={clip}>
          <path d={CANE} />
        </clipPath>
      </defs>
      <g className={s.caneSway}>
        <g clipPath={`url(#${clip})`}>
          <rect x="18" y="4" width="26" height="42" fill="#ffffff" />
          <path d="M18 14L42 6M18 22L42 14M18 30L42 22M18 38L42 30M18 46L42 38" stroke="#dc2626" strokeWidth="4.2" />
          <rect className={s.caneShine} x="18" y="4" width="7" height="44" fill="#ffffff" fillOpacity="0.65" />
        </g>
        <path d={CANE} stroke="#e2e8f0" strokeWidth="1.2" />
      </g>
    </svg>
  )
}

/** Bell swinging on its loop; the clapper lags and chime ticks flash. */
export function Bell(props: Props) {
  return (
    <svg viewBox="0 0 56 52" fill="none" {...props}>
      <path className={s.chimeMark} d="M10 14C7.5 17.5 7.5 22.5 10 26" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />
      <path className={s.chimeMark} d="M46 14C48.5 17.5 48.5 22.5 46 26" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />
      <g className={s.bellBody}>
        <circle cx="28" cy="8" r="2.6" stroke="#d97706" strokeWidth="1.8" />
        <circle className={s.bellClapper} cx="28" cy="39" r="3.4" fill="#b45309" />
        <path d="M17 34C17 22 20.5 13 28 13C35.5 13 39 22 39 34L42 36.5H14L17 34Z" fill="#fbbf24" stroke="#d97706" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M22.5 18.5C21.2 22.5 20.8 27 20.8 31" stroke="#fef3c7" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    </svg>
  )
}

/** Festive postage stamp that peeks up and settles. */
export function ParcelStamp(props: Props) {
  return (
    <svg viewBox="0 0 54 48" fill="none" {...props}>
      <g className={s.stampBadge}>
        <rect x="8" y="6" width="38" height="36" rx="4" fill="#fef3c7" stroke="#d97706" strokeWidth="1.8" strokeDasharray="3 2" />
        <rect x="13" y="11" width="28" height="26" rx="2" fill="#dc2626" />
        <path d="M27 15L21 24H33L27 15Z" fill="#22c55e" />
        <path d="M27 21L19.5 31H34.5L27 21Z" fill="#16a34a" />
        <rect x="25.2" y="31" width="3.6" height="3.5" fill="#fde68a" />
      </g>
    </svg>
  )
}

/** Twinkling star with two sparkles. */
export function StarBadge(props: Props) {
  return (
    <svg viewBox="0 0 44 44" fill="none" {...props}>
      <g className={s.starMain}>
        <path d="M20 5L23.6 16.4L35 20L23.6 23.6L20 35L16.4 23.6L5 20L16.4 16.4L20 5Z" fill="#f59e0b" stroke="#d97706" strokeWidth="1.2" strokeLinejoin="round" />
        <circle cx="20" cy="20" r="2.2" fill="#fef3c7" />
      </g>
      <path className={s.sparkleDot} d="M34 8L35.3 11.7L39 13L35.3 14.3L34 18L32.7 14.3L29 13L32.7 11.7L34 8Z" fill="#ef4444" />
      <circle className={`${s.sparkleDot} ${s.sparkleDelay}`} cx="10" cy="33" r="2.6" fill="#16a34a" />
    </svg>
  )
}

/** Red bauble swaying on its string. */
export function SwayBauble(props: Props) {
  return (
    <svg viewBox="0 0 52 68" fill="none" {...props}>
      <g className={s.baublePivot}>
        <line x1="26" y1="0" x2="26" y2="11" stroke="#d97706" strokeWidth="2" strokeLinecap="round" />
        <rect x="21" y="10" width="10" height="6" rx="2" fill="#f59e0b" />
        <circle cx="26" cy="39" r="21" fill="#dc2626" />
        <path d="M6.8 33C12.5 36.5 39.5 36.5 45.2 33" stroke="#fde68a" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M8.5 45C14.5 42 37.5 42 43.5 45" stroke="#fcd34d" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="3 3" />
        <ellipse cx="18.5" cy="28" rx="4" ry="7.5" transform="rotate(-22 18.5 28)" fill="#ffffff" fillOpacity="0.32" />
      </g>
    </svg>
  )
}

/** Gingerbread cookie bobbing gently. */
export function GingerbreadCookie(props: Props) {
  return (
    <svg viewBox="0 0 50 54" fill="none" {...props}>
      <g className={s.gingerBob}>
        <path
          d="M25 7C29 7 32 10 32 14C32 16 31.2 17.6 30 18.7L38.5 21.5C40.6 22.2 41.7 24.5 41 26.6C40.3 28.6 38.1 29.7 36 29L32 27.6V33L36.8 41.2C37.9 43.1 37.3 45.5 35.4 46.6C33.5 47.7 31.1 47.1 30 45.2L25 36.8L20 45.2C18.9 47.1 16.5 47.7 14.6 46.6C12.7 45.5 12.1 43.1 13.2 41.2L18 33V27.6L14 29C11.9 29.7 9.7 28.6 9 26.6C8.3 24.5 9.4 22.2 11.5 21.5L20 18.7C18.8 17.6 18 16 18 14C18 10 21 7 25 7Z"
          fill="#b45309"
        />
        <circle cx="22.3" cy="13.5" r="1.3" fill="#fffbeb" />
        <circle cx="27.7" cy="13.5" r="1.3" fill="#fffbeb" />
        <path d="M22.5 16.8C23.8 18 26.2 18 27.5 16.8" stroke="#fffbeb" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="25" cy="23.5" r="1.6" fill="#ef4444" />
        <circle cx="25" cy="28.5" r="1.6" fill="#22c55e" />
        <path d="M11.5 24.5L13.5 25.2M38.5 24.5L36.5 25.2" stroke="#fffbeb" strokeWidth="1.4" strokeLinecap="round" />
      </g>
    </svg>
  )
}

/** Snowglobe rocking on its base, snow specks drifting. */
export function Snowglobe(props: Props) {
  return (
    <svg viewBox="0 0 54 54" fill="none" {...props}>
      <g className={s.globeRock}>
        <circle cx="27" cy="24" r="17" fill="#e0f2fe" fillOpacity="0.75" stroke="#38bdf8" strokeWidth="1.6" />
        <path d="M21 23L16 32H26L21 23Z" fill="#16a34a" />
        <path d="M32 21L26.5 32H37.5L32 21Z" fill="#15803d" />
        <path d="M12.5 32.5C17.5 30.5 36.5 30.5 41.5 32.5C38.5 37.5 33.2 40.5 27 40.5C20.8 40.5 15.5 37.5 12.5 32.5Z" fill="#ffffff" />
        <circle className={s.globeDot} cx="19" cy="15" r="1.6" fill="#ffffff" />
        <circle className={s.globeDot} cx="29" cy="13" r="1.4" fill="#ffffff" />
        <circle className={s.globeDot} cx="35" cy="18" r="1.5" fill="#ffffff" />
        <path d="M15.5 16.5C17.2 13.8 20 11.8 23.2 11.2" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
        <rect x="16" y="40" width="22" height="7" rx="3" fill="#b91c1c" />
        <rect x="14" y="45.5" width="26" height="3.5" rx="1.75" fill="#d97706" />
      </g>
    </svg>
  )
}

/** Ribbon bow whose loops gently flex. */
export function Bow(props: Props) {
  return (
    <svg viewBox="0 0 56 48" fill="none" {...props}>
      <path d="M25 27L18 41L22.5 39L24.5 43L28 28Z" fill="#b91c1c" />
      <path d="M31 27L38 41L33.5 39L31.5 43L28 28Z" fill="#dc2626" />
      <g className={s.bowLeft}>
        <path d="M26 23C19 12 8 13 9 21C10 27.5 19.5 26.5 26 24.5Z" fill="#ef4444" />
      </g>
      <g className={s.bowRight}>
        <path d="M30 23C37 12 48 13 47 21C46 27.5 36.5 26.5 30 24.5Z" fill="#dc2626" />
      </g>
      <rect x="24.5" y="20.5" width="7" height="7.5" rx="2.2" fill="#f59e0b" />
    </svg>
  )
}

/** Crimson wax seal with a star, pressed now and then. */
export function WaxSeal(props: Props) {
  return (
    <svg viewBox="0 0 52 52" fill="none" {...props}>
      <g className={s.sealStamp}>
        <path
          d="M26 7C31 7 35 9.5 38.5 12.5C42.5 16 45 20.5 44.5 26C44 31.5 41 36.5 36.5 39.5C32.5 42.2 28.5 44.5 24 44C18.5 43.4 13.5 40.5 10.5 36C7.5 31.5 7 25.5 9 20.5C11 15.5 15.5 11.5 20.5 8.5C22.2 7.5 24.1 7 26 7Z"
          fill="#b91c1c"
        />
        <circle cx="26" cy="25.5" r="12.5" stroke="#fca5a5" strokeOpacity="0.45" strokeWidth="1.4" strokeDasharray="2.5 2" />
        <path d="M26 16.5L28.5 22.2L34.7 22.8L30 26.9L31.4 33L26 29.8L20.6 33L22 26.9L17.3 22.8L23.5 22.2L26 16.5Z" fill="#fde68a" />
      </g>
    </svg>
  )
}

/** Starburst with a slowly turning ring of confetti. */
export function Confetti(props: Props) {
  return (
    <svg viewBox="0 0 54 54" fill="none" {...props}>
      <g className={s.confettiRing}>
        <circle className={s.confettiPip} cx="27" cy="6" r="2.4" fill="#ef4444" />
        <circle className={s.confettiPip} cx="45" cy="18" r="2.2" fill="#22c55e" />
        <circle className={s.confettiPip} cx="42" cy="41" r="2.4" fill="#f59e0b" />
        <circle className={s.confettiPip} cx="27" cy="48" r="2.2" fill="#38bdf8" />
        <circle className={s.confettiPip} cx="11" cy="40" r="2.4" fill="#ef4444" />
        <circle className={s.confettiPip} cx="9" cy="18" r="2.2" fill="#22c55e" />
      </g>
      <g className={s.burstStar}>
        <path d="M27 13L30.4 23.6L41 27L30.4 30.4L27 41L23.6 30.4L13 27L23.6 23.6L27 13Z" fill="#fbbf24" stroke="#d97706" strokeWidth="1.2" strokeLinejoin="round" />
        <circle cx="27" cy="27" r="2.5" fill="#fef3c7" />
      </g>
    </svg>
  )
}
