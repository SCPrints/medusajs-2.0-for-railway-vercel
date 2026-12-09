/**
 * Docker build check: sharp draws each Studio font as itself, not the fallback.
 * Customer text reaches the render service as live SVG text naming its font;
 * a font fontconfig can't find is silently drawn in DejaVu Sans (order #171).
 *
 * Run from a folder whose node_modules has sharp:
 *   node check-studio-fonts.cjs <fonts dir>
 */
const { readdirSync } = require("node:fs")
const sharp = require(require.resolve("sharp", { paths: [process.cwd()] }))

const dir = process.argv[2]
const svg = (family, weight) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="80"><rect width="400" height="80" fill="#fff"/>` +
      `<text x="10" y="56" font-family="${family}" font-weight="${weight}" font-size="40">Titch Aa 123</text></svg>`
  )
const draw = (family, weight) => sharp(svg(family, weight)).raw().toBuffer()

;(async () => {
  const files = readdirSync(dir).filter((f) => f.endsWith(".ttf"))
  if (!files.length) throw new Error(`No fonts in ${dir}`)
  for (const file of files) {
    // PlayfairDisplay-Bold.ttf -> "Playfair Display", 700
    const [stem, style] = file.replace(/\.ttf$/, "").split("-")
    const family = stem.replace(/([a-z])([A-Z])/g, "$1 $2")
    const weight = style === "Bold" ? 700 : 400
    const [real, fallback] = await Promise.all([draw(family, weight), draw("No Such Font", weight)])
    if (real.equals(fallback)) throw new Error(`"${family}" ${weight} draws as the fallback font (${file})`)
    console.log(`font ok: ${family} ${weight}`)
  }
})().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
