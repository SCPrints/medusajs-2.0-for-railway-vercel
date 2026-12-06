"use client"

import dynamic from "next/dynamic"

import { useActiveTheme, useIdle } from "@lib/themes/client"
import type { ChristmasMascotName } from "@modules/themes/christmas/mascot"
import type { MascotName } from "@modules/themes/halloween/mascot"

// Each theme's decorations are a separate chunk, fetched only when that theme
// is active and the browser is idle. Classic visitors download none of it.
// A theme's pieces all come from one module so its artwork is bundled once.
const HalloweenSiteDecor = dynamic(
  () => import("@modules/themes/halloween/decor").then((m) => m.HalloweenSiteDecor),
  { ssr: false }
)
const HalloweenHeroArt = dynamic(
  () => import("@modules/themes/halloween/decor").then((m) => m.HalloweenHeroArt),
  { ssr: false }
)
const HalloweenCtaMascot = dynamic(
  () => import("@modules/themes/halloween/decor").then((m) => m.HalloweenCtaMascot),
  { ssr: false }
)
const ChristmasSiteDecor = dynamic(
  () => import("@modules/themes/christmas/decor").then((m) => m.ChristmasSiteDecor),
  { ssr: false }
)
const ChristmasHeroArt = dynamic(
  () => import("@modules/themes/christmas/decor").then((m) => m.ChristmasHeroArt),
  { ssr: false }
)
const ChristmasCtaMascot = dynamic(
  () => import("@modules/themes/christmas/decor").then((m) => m.ChristmasCtaMascot),
  { ssr: false }
)

/** Header-corner decoration. Rendered inside the shop header only — never checkout. */
export function SeasonalHeaderDecor() {
  const theme = useActiveTheme()
  const idle = useIdle()
  if (!idle) return null
  if (theme === "halloween") return <HalloweenSiteDecor />
  if (theme === "christmas") return <ChristmasSiteDecor />
  return null
}

// The extended casts are their own chunks, fetched only on pages that place one.
const HalloweenMascot = dynamic(
  () => import("@modules/themes/halloween/mascot").then((m) => m.HalloweenMascot),
  { ssr: false }
)
const ChristmasMascot = dynamic(
  () => import("@modules/themes/christmas/mascot").then((m) => m.ChristmasMascot),
  { ssr: false }
)

/** Which mascot a placement shows in each theme; a theme left out shows nothing there. */
export type SeasonalCast = { halloween?: MascotName; christmas?: ChristmasMascotName }

/**
 * Theme-gated drop-in mascot: renders nothing for classic visitors (and
 * downloads nothing), otherwise the active theme's mascot from its registry:
 * `<SeasonalMascot halloween="skeleton" christmas="roo" size={150} />`.
 */
export function SeasonalMascot({
  halloween,
  christmas,
  ...rest
}: SeasonalCast & { size?: number; animate?: boolean; className?: string }) {
  const theme = useActiveTheme()
  const idle = useIdle()
  if (!idle) return null
  if (theme === "halloween" && halloween) return <HalloweenMascot name={halloween} {...rest} />
  if (theme === "christmas" && christmas) return <ChristmasMascot name={christmas} {...rest} />
  return null
}

/**
 * A mascot parked in a page header's margin: absolutely positioned inside a
 * `relative` parent, out of the way of text (hidden below `tablet` by
 * default — pass `show` to change the breakpoint class), never clickable.
 */
export function SeasonalMarginMascot({
  className = "right-4 top-4",
  show = "hidden tablet:block",
  ...rest
}: SeasonalCast & { size?: number; className?: string; show?: string }) {
  return <SeasonalMascot {...rest} className={`pointer-events-none absolute ${show} ${className}`} />
}

/** Mascot leaning on the hero CTA. Must sit inside a `relative` wrapper around the button. */
export function SeasonalCtaMascot() {
  const theme = useActiveTheme()
  const idle = useIdle()
  if (!idle) return null
  if (theme === "halloween") return <HalloweenCtaMascot />
  if (theme === "christmas") return <ChristmasCtaMascot />
  return null
}

/** Home hero overlay. Must sit inside a `relative overflow-hidden` parent. */
export function SeasonalHeroArt() {
  const theme = useActiveTheme()
  const idle = useIdle()
  if (!idle) return null
  if (theme === "halloween") return <HalloweenHeroArt />
  if (theme === "christmas") return <ChristmasHeroArt />
  return null
}
