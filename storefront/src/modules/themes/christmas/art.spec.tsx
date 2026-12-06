/**
 * @jest-environment node
 */
import { renderToStaticMarkup } from "react-dom/server"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { Flake, Lights } from "./art"
import { Bell, Bow, CandyCane, Confetti, GiftTag, GingerbreadCookie, MiniTree, ParcelStamp, Snowglobe, StarBadge, SwayBauble, WaxSeal } from "./icons"
import ChristmasHeroArt from "./hero-art"

// CSS modules aren't transformed by the jest config; echo class names back.
jest.mock("./christmas.module.css", () => ({
  __esModule: true,
  default: new Proxy({}, { get: (_t, k) => String(k) }),
}))

const ART = { GiftTag, MiniTree, CandyCane, Bell, ParcelStamp, StarBadge, SwayBauble, GingerbreadCookie, Snowglobe, Bow, WaxSeal, Confetti, Lights, Flake }

describe("christmas art", () => {
  // Each render gets its own id prefix, as one React tree would, so pieces
  // pasted into one preview page never resolve each other's clips.
  let n = 0
  const render = (el: React.ReactElement) => renderToStaticMarkup(el, { identifierPrefix: `p${n++}` })
  const html = Object.fromEntries(Object.entries(ART).map(([name, C]) => [name, render(<C />)]))

  it.each(Object.keys(ART))("%s renders a well-formed svg", (name) => {
    expect(html[name].startsWith("<svg")).toBe(true)
    expect(html[name]).not.toMatch(/NaN|undefined|Infinity/)
  })

  it("no texture filters or the old ink kit", () => {
    for (const name of Object.keys(ART)) {
      expect(html[name]).not.toContain("filter=")
      expect(html[name]).not.toContain("hw-")
    }
  })

  it("every clip and mask a piece uses is defined in that piece", () => {
    for (const name of Object.keys(ART)) {
      const used = [...html[name].matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1])
      for (const ref of used) expect(html[name]).toContain(`id="${ref}"`)
    }
  })

  it("two copies on one page never share an id", () => {
    const page = renderToStaticMarkup(
      <>
        <CandyCane />
        <SwayBauble />
        <CandyCane />
      </>
    )
    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it("the lights twinkle on two frames", () => {
    expect(html.Lights.match(/class="fA"/g)).toHaveLength(1)
    expect(html.Lights.match(/class="fB"/g)).toHaveLength(1)
  })

  it("the hero has no flying sleigh", () => {
    expect(renderToStaticMarkup(<ChristmasHeroArt />)).not.toContain("sleigh")
  })

  // CHRISTMAS_PREVIEW_OUT=/path/preview.html npx jest themes/christmas/art
  // writes a standalone page of all the art (module CSS inlined, so the
  // animations run) plus a mock of the home header + hero, for eyeballing.
  it("optionally writes a preview page", () => {
    const out = process.env.CHRISTMAS_PREVIEW_OUT
    if (!out) return
    const css = readFileSync(require.resolve("./christmas.module.css"), "utf8")
    const wide: Record<string, number> = { Lights: 448, Flake: 60 }
    const dark = new Set(["Lights", "Flake"])
    const tile = (name: string) =>
      `<figure class="idle" style="margin:0;padding:24px;background:${dark.has(name) ? "#14452f" : "#fff"};display:flex;flex-direction:column;align-items:center;justify-content:end;gap:12px">
         <div style="width:${wide[name] ?? 240}px">${html[name]}</div>
         <figcaption style="font:600 15px system-ui;color:${dark.has(name) ? "#fff" : "#1a1a2e"}">${name}</figcaption>
       </figure>`
    const root = join(__dirname, "../../../..")
    const themes = readFileSync(join(root, "src/styles/themes.css"), "utf8")
    const flakes = [58, 63, 70, 76, 81, 88, 94, 98]
      .map((l, i) => `<svg class="flake" style="left:${(l - 55) / 0.45}%;top:${40 + ((i * 97) % 380)}px;width:${8 + (i % 3) * 2}px" viewBox="-10 -10 20 20">${html.Flake.replace(/^<svg[^>]*>|<\/svg>$/g, "")}</svg>`)
      .join("")
    const mock = `
      <header data-theme-region="header" style="position:relative;height:80px;background:rgb(var(--header-bg));overflow:hidden">
        ${render(<Lights className="lights" />)}
        <a class="theme-logo-link" style="position:absolute;left:48px;top:20px;display:inline-flex"><img src="file://${root}/public/branding/sc-prints-logo-transparent.png" style="height:40px;filter:invert(1)"></a>
      </header>
      <section style="position:relative;overflow:hidden;height:600px">
        <img src="file://${root}/public/images/home/hero-rack.jpg" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">
        <div style="position:absolute;inset:0;background:linear-gradient(to right,#fff 0%,#fff 28%,rgb(255 255 255/.55) 45%,transparent 62%)"></div>
        ${render(<ChristmasHeroArt />).replace('<div class="night"></div>', `<div class="night"></div><div class="snow">${flakes}</div>`)}
        <div style="position:relative;padding:112px 0 0 64px;max-width:760px;font-family:system-ui">
          <p style="display:inline-flex;border-radius:999px;background:rgb(var(--header-bg));color:rgb(var(--seasonal-glow));padding:6px 14px;font:600 14px system-ui">Christmas gear? Order by 11 December for delivery before Christmas.</p>
          <h1 style="font:800 56px/1.05 system-ui;margin:18px 0">Custom printed gear for Sydney teams, clubs and brands.</h1>
          <span style="position:relative;display:inline-flex"><a style="display:inline-flex;background:rgb(var(--brand));color:#fff;padding:14px 24px;border-radius:8px;font:600 14px system-ui">Shop the range →</a>${render(<GiftTag className="cta" />)}</span>
        </div>
      </section>`
    writeFileSync(
      out,
      `<!doctype html><html data-theme="christmas"><meta charset="utf-8"><title>Christmas decorations</title>
       <style>:root{--brand:255 46 99;--header-bg:0 0 0;--seasonal-glow:255 255 255}${themes}${css}
         body{margin:0;background:#fff;font-family:system-ui}
         .grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px;background:#e5e5e5}
         .grid figure>div{max-width:100%}
         .grid svg{width:100%;height:auto;overflow:visible}
       </style>
       ${mock}
       <div class="grid">${Object.keys(ART).map(tile).join("")}</div>`
    )
    expect(true).toBe(true)
  })
})
