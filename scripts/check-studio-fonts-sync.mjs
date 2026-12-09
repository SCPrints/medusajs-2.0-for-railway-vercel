#!/usr/bin/env node
/**
 * Every font a customer can pick for text in the Studio must have its file in
 * backend/fonts/studio, or the server draws the print file and proof in a
 * fallback font (order #171: Pacifico came out as plain DejaVu Sans).
 * Reads the Studio's font picker and its Google Fonts link.
 *
 * Usage: node scripts/check-studio-fonts-sync.mjs (exits non-zero on a gap)
 */

import { existsSync, readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const fontsDir = resolve(repoRoot, "backend/fonts/studio")
const picker = readFileSync(resolve(repoRoot, "storefront/src/modules/customizer/components/input-panel.tsx"), "utf8")
const sheet = readFileSync(resolve(repoRoot, "storefront/src/modules/customizer/lib/studio-fonts.ts"), "utf8")

// Installed on the server image already (fonts-urw-base35 stands in for them).
const SYSTEM = new Set(["Arial", "Helvetica", "Times New Roman"])
const fileFor = (family, weight) => `${family.replace(/\s+/g, "")}-${weight === 700 ? "Bold" : "Regular"}.ttf`

const needed = new Map() // file -> why
const pickerBlock = picker.match(/TEXT_FONT_OPTIONS[\s\S]*?\n\]/)?.[0] ?? ""
const pickerFamilies = [...pickerBlock.matchAll(/family:\s*"([^"]+)"/g)].map((m) => m[1])
if (!pickerFamilies.length) {
  console.error("Couldn't read TEXT_FONT_OPTIONS from input-panel.tsx: update this check.")
  process.exit(1)
}
for (const family of pickerFamilies) {
  if (!SYSTEM.has(family)) needed.set(fileFor(family, 400), `"${family}" is in the Studio font picker`)
}
for (const m of sheet.matchAll(/family=([A-Za-z0-9+]+)(?::wght@([\d;]+))?/g)) {
  const family = m[1].replace(/\+/g, " ")
  for (const w of (m[2] ?? "400").split(";").map(Number)) {
    if (w === 400 || w === 700) needed.set(fileFor(family, w), `"${family}" ${w} is loaded by studio-fonts.ts`)
  }
}

const missing = [...needed].filter(([file]) => !existsSync(resolve(fontsDir, file)))
if (missing.length) {
  console.error("Studio fonts missing from backend/fonts/studio (download the TTF from Google Fonts):")
  for (const [file, why] of missing) console.error(`  ${file}: ${why}`)
  process.exit(1)
}
console.log(`Studio fonts in sync: ${needed.size} files for ${pickerFamilies.length} picker fonts.`)
