"use client"

// One lazy entry for every Christmas decoration, so art.tsx lands in ONE
// shared chunk (same reasoning as halloween/decor.tsx). The extended cast
// (<ChristmasMascot>) is lazy-loaded from ./mascot only where a page places one.
export { default as ChristmasHeroArt } from "./hero-art"
export { default as ChristmasSiteDecor } from "./site-decor"
export { default as ChristmasCtaMascot } from "./cta-mascot"
