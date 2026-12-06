/**
 * @jest-environment node
 */
import { renderToStaticMarkup } from "react-dom/server"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { InkDefs } from "../ink"
import { Baubles, Bauble, Flake, Gingerbread, HoHoHo, Lights, Present, Roo, Santa, Sleigh, Snowman, Star, Stocking, Tree, Village } from "./art"
import ChristmasHeroArt from "./hero-art"

// CSS modules aren't transformed by the jest config; echo class names back.
jest.mock("./christmas.module.css", () => ({
  __esModule: true,
  default: new Proxy({}, { get: (_t, k) => String(k) }),
}))

const ART = { Santa, Roo, Snowman, Tree, Present, Gingerbread, Star, HoHoHo, Bauble, Baubles, Stocking, Sleigh, Lights, Village, Flake }
/** Characters with a face: blinking eyes, an ink layer and a paint layer. */
const FACES = ["Santa", "Roo", "Tree", "Present", "Gingerbread", "Bauble", "Baubles", "Stocking", "Village"]

describe("christmas art", () => {
  const html = Object.fromEntries(Object.entries(ART).map(([name, C]) => [name, renderToStaticMarkup(<C />)]))

  it.each(Object.keys(ART))("%s renders a well-formed svg", (name) => {
    expect(html[name].startsWith("<svg")).toBe(true)
    expect(html[name]).not.toMatch(/NaN|undefined|Infinity/)
  })

  it("every character blinks and has an ink + grained paint layer", () => {
    for (const name of FACES) {
      expect(html[name]).toContain('class="blink"')
      expect(html[name]).toContain('class="paint"')
      expect(html[name]).toContain('class="ink"')
      expect(html[name]).toContain('filter="url(#hw-wobble)"')
      expect(html[name]).toContain('filter="url(#hw-grain)"')
    }
  })

  it("shades with screentone and hatch from the shared defs", () => {
    for (const name of ["Santa", "Roo", "Tree", "Present", "Gingerbread"]) {
      expect(html[name]).toContain('fill="url(#hw-tone)"')
      expect(html[name]).toContain('fill="url(#hw-hatch)"')
    }
  })

  it("Santa sits in the village chimney, clipped above the pot", () => {
    expect(html.Village).toContain('clip-path="url(#xm-chimney-clip)"')
    expect(html.Village).toContain('class="pop"')
    expect(html.Village).toContain('id="xm-santa-beard"')
  })

  it("the lights twinkle on two frames and the gingerbread wears the SC print", () => {
    expect(html.Lights.match(/class="fA"/g)).toHaveLength(1)
    expect(html.Lights.match(/class="fB"/g)).toHaveLength(1)
    expect(html.Gingerbread).toContain('fill="#ff2e63"')
  })

  // CHRISTMAS_PREVIEW_OUT=/path/preview.html npx jest themes/christmas/art
  // writes a standalone page of all the art (module CSS inlined, so the
  // stepped animations run) for eyeballing in a browser.
  it("optionally writes a preview page", () => {
    const out = process.env.CHRISTMAS_PREVIEW_OUT
    if (!out) return
    const css = readFileSync(require.resolve("./christmas.module.css"), "utf8")
    const wide: Record<string, number> = { Village: 640, Lights: 448, Sleigh: 300, HoHoHo: 320, Flake: 60 }
    const dark = new Set(["Lights", "Flake"])
    const tile = (name: string) =>
      `<figure class="idle" style="margin:0;padding:24px;background:${dark.has(name) ? "#14452f" : "#eee"};display:flex;flex-direction:column;align-items:center;justify-content:end;gap:12px">
         <div style="width:${wide[name] ?? 240}px">${html[name]}</div>
         <figcaption style="font:600 15px system-ui;color:${dark.has(name) ? "#fff" : "#1a1a2e"}">${name}</figcaption>
       </figure>`
    // A mock of the home page's header row + hero with the real art, classes
    // and themes.css, to check the composition without running the site.
    const root = join(__dirname, "../../../..")
    const themes = readFileSync(join(root, "src/styles/themes.css"), "utf8")
    const flakes = [58, 63, 70, 76, 81, 88, 94, 98]
      .map((l, i) => `<svg class="flake" style="left:${(l - 55) / 0.45}%;top:${40 + ((i * 97) % 380)}px;width:${8 + (i % 3) * 2}px" viewBox="-10 -10 20 20">${renderToStaticMarkup(<Flake />).replace(/^<svg[^>]*>|<\/svg>$/g, "")}</svg>`)
      .join("")
    const mock = `
      <header data-theme-region="header" style="position:relative;height:80px;background:rgb(var(--header-bg));overflow:hidden">
        ${renderToStaticMarkup(<Lights className="lights" />)}
        <a class="theme-logo-link" style="position:absolute;left:48px;top:20px;display:inline-flex"><img src="file://${root}/public/branding/sc-prints-logo-transparent.png" style="height:40px;filter:invert(1)"></a>
      </header>
      <section style="position:relative;overflow:hidden;height:600px">
        <img src="file://${root}/public/images/home/hero-rack.jpg" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">
        <div style="position:absolute;inset:0;background:linear-gradient(to right,#fff 0%,#fff 28%,rgb(255 255 255/.55) 45%,transparent 62%)"></div>
        ${renderToStaticMarkup(<ChristmasHeroArt />).replace('<div class="night"></div>', `<div class="night"></div><div class="snow">${flakes}</div>`)}
        <div class="sleigh" style="transform:translate3d(760px,70px,0) scale(-0.9,0.9)">${html.Sleigh}</div>
        <div style="position:relative;padding:112px 0 0 64px;max-width:760px;font-family:system-ui">
          <p style="display:inline-flex;border-radius:999px;background:rgb(var(--header-bg));color:rgb(var(--seasonal-glow));padding:6px 14px;font:600 14px system-ui">Christmas gear? Order by 11 December for delivery before Christmas.</p>
          <h1 style="font:800 56px/1.05 system-ui;margin:18px 0">Custom printed gear for Sydney teams, clubs and brands.</h1>
          <span style="position:relative;display:inline-flex"><a style="display:inline-flex;background:rgb(var(--brand));color:#fff;padding:14px 24px;border-radius:8px;font:600 14px system-ui">Shop the range →</a>${renderToStaticMarkup(<Present className="cta" />)}</span>
        </div>
      </section>`
    writeFileSync(
      out,
      `<!doctype html><html data-theme="christmas"><meta charset="utf-8"><title>Christmas mascots</title>
       <style>:root{--brand:255 46 99;--header-bg:0 0 0;--seasonal-glow:255 255 255}${themes}${css}
         body{margin:0;background:#fff;font-family:system-ui}
         .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:2px}
         .grid svg{width:100%;height:auto;overflow:visible}
       </style>
       ${renderToStaticMarkup(<InkDefs />)}
       ${mock}
       <div class="grid">${Object.keys(ART).map(tile).join("")}</div>`
    )
    expect(true).toBe(true)
  })
})
