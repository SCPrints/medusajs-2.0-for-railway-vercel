// Stress check of the Dither Lab page, the parts page.check.mjs does not reach: every effect at the ends of its
// sliders, on awkward pictures (flat white, flat black, see-through, a sliver, tiny) and at the biggest grid; every
// palette; the stack buttons; the samples; brightness and contrast; the ASCII text; a file the browser can't open.
// Run: node scripts/dither-lab/stress.check.mjs [photo.jpg] [folder for the contact sheets]   (about 5 minutes)
import { chromium } from "../../storefront/node_modules/@playwright/test/index.mjs";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const [photo, keep] = process.argv.slice(2);
const out = keep || fs.mkdtempSync(path.join(os.tmpdir(), "dither-lab-stress-"));
fs.mkdirSync(out, { recursive: true });
const ok = (msg) => console.log("  ok  " + msg);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
let alerts = [];
page.on("dialog", (d) => { alerts.push(d.message()); d.dismiss(); });

await page.goto("file://" + path.join(here, "index.html"));
await page.setInputFiles("#fileInput", photo || path.join(here, "../../storefront/public/images/home/hero-rack.jpg"));
await page.waitForFunction(() => sourceImg === srcCanvas && srcCanvas.width > 100, null, { timeout: 15000 });

// The page helpers: put a picture in as the source; run one effect and describe the result.
await page.evaluate(() => {
  const keepPhoto = document.createElement("canvas");
  keepPhoto.width = srcCanvas.width; keepPhoto.height = srcCanvas.height; keepPhoto.getContext("2d").drawImage(srcCanvas, 0, 0);
  window.T = {
    use(kind) {
      const shapes = { photo: [keepPhoto.width, keepPhoto.height], big: [4000, Math.round(4000 * keepPhoto.height / keepPhoto.width)],
        white: [400, 300], black: [400, 300], clear: [400, 300], sliver: [3, 700], wide: [1600, 5], tiny: [16, 16] };
      const [w, h] = shapes[kind];
      srcCanvas.width = w; srcCanvas.height = h; srcCtx.clearRect(0, 0, w, h);
      if (kind === "white" || kind === "black") { srcCtx.fillStyle = kind === "white" ? "#fff" : "#000"; srcCtx.fillRect(0, 0, w, h); }
      else if (kind === "clear") { srcCtx.fillStyle = "#123"; srcCtx.font = "bold 150px sans-serif"; srcCtx.fillText("SC", 60, 200); } // a logo on nothing
      else srcCtx.drawImage(keepPhoto, 0, 0, w, h);
      sourceImg = srcCanvas;
      document.getElementById("resSlider").value = kind === "big" ? 4000 : 480;
    },
    run(type, strength, param) {
      stack = [{ id: 1, type, enabled: true, strength, param }];
      const t = performance.now();
      try { renderNow(); } catch (e) { return { err: String(e && e.stack || e).split("\n").slice(0, 2).join(" ") }; }
      const ms = performance.now() - t, w = gridCanvas.width, h = gridCanvas.height, d = gridCtx.getImageData(0, 0, w, h).data;
      let lost = 0, flat = true;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 255) lost++;
        if (d[i] !== d[0] || d[i + 1] !== d[1] || d[i + 2] !== d[2]) flat = false;
      }
      return { ms, w, h, lost, flat };
    },
  };
});
const effects = await page.$$eval("#effectPicker option", (os) => os.map((o) => o.value));
const timed = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: still running after ${ms / 1000} s`)), ms))]);
const problems = [];

// 1. Every effect at the four corners of its sliders and the default, on the photo, and on the awkward pictures.
{
  const corners = [[1, 1], [100, 1], [1, 24], [100, 24], [80, 6]];
  const runs = [["photo", corners], ...["white", "black", "clear", "sliver", "wide", "tiny"].map((k) => [k, [[80, 6], [100, 24]]])];
  const blank = [], own = new Set(await page.evaluate(() => [...DitherLab.OWN_ALPHA]));
  let n = 0;
  for (const [kind, sets] of runs) {
    await page.evaluate((k) => T.use(k), kind);
    for (const type of effects) for (const [s, p] of sets) {
      const r = await timed(page.evaluate(([t, s, p]) => T.run(t, s, p), [type, s, p]), 60000, `${type} ${s}%/${p} on ${kind}`);
      n++;
      if (r.err) problems.push(`${type} ${s}%/${p} on ${kind}: ${r.err}`);
      else {
        // the distressed print wears see-through holes in the ink on purpose; stickers, patches and pins cut themselves out
        if (r.lost && kind !== "clear" && type !== "ss_distress" && !own.has(type)) problems.push(`${type} ${s}%/${p} on ${kind}: ${r.lost} pixels went see-through`);
        if (r.ms > 5000) problems.push(`${type} ${s}%/${p} on ${kind}: ${Math.round(r.ms)} ms`);
        if (kind === "photo" && r.flat) blank.push(`${type} ${s}%/${p}`);
      }
    }
  }
  console.log(`  ..  ${n} runs; a photo that came out one flat colour: ${blank.length ? blank.join(", ") : "none"}`);
  ok("every effect at its slider ends, on white, black, see-through, a 3 px sliver, a 5 px strip and 16 x 16");
}

// 2. The biggest grid (4000 px wide): how long each effect takes there.
{
  await page.evaluate(() => T.use("big"));
  const times = [];
  for (const type of effects) {
    const r = await timed(page.evaluate((t) => T.run(t, 80, 6), type), 120000, `${type} at 4000 px`);
    if (r.err) problems.push(`${type} at 4000 px: ${r.err}`); else times.push([type, r.ms, r.w, r.h]);
  }
  times.sort((a, b) => b[1] - a[1]);
  console.log(`  ..  4000 px grid (${times[0][2]} x ${times[0][3]}), slowest: ${times.slice(0, 8).map(([t, ms]) => `${t} ${(ms / 1000).toFixed(1)} s`).join(", ")}`);
  fs.writeFileSync(path.join(out, "times-4000px.txt"), times.map(([t, ms]) => `${(ms / 1000).toFixed(2)} s  ${t}`).join("\n") + "\n");
  ok(`every effect runs on a 4000 px grid (all times in times-4000px.txt)`);
  await page.evaluate(() => T.use("photo"));
}

// 3. Palettes: each one, with the effects that use a palette; at 100% error diffusion gives only palette colours.
{
  const res = await page.evaluate(() => {
    const out = [], usesPal = [...document.querySelectorAll("#effectPicker option")].map((o) => o.value).filter((t) => /^(ed_|ord_|ss_)/.test(t));
    for (const o of document.querySelectorAll("#paletteSelect option")) {
      document.getElementById("paletteSelect").value = o.value;
      const pal = PALETTES[o.value] || PALETTES.bw, keys = new Set(pal.map((c) => c.join()));
      for (const t of usesPal) {
        const r = T.run(t, 100, 6);
        if (r.err) { out.push(`${o.value} ${t}: ${r.err}`); continue; }
        if (t === "ed_floyd") {
          const d = gridCtx.getImageData(0, 0, gridCanvas.width, gridCanvas.height).data;
          for (let i = 0; i < d.length; i += 4) if (!keys.has(`${d[i]},${d[i + 1]},${d[i + 2]}`)) { out.push(`${o.value} ed_floyd: ${d[i]},${d[i + 1]},${d[i + 2]} is not in the palette`); break; }
        }
      }
    }
    document.getElementById("paletteSelect").value = "rgb";
    return out;
  });
  problems.push(...res);
  ok(`every palette with every dither, ordered and character effect`);
}

// 4. The stack, through its buttons: add, move, turn off, Intensity slider, remove, clear.
{
  const pic = () => page.evaluate(() => { const d = gridCtx.getImageData(0, 0, gridCanvas.width, gridCanvas.height).data; let h = 0; for (let i = 0; i < d.length; i += 13) h = (h * 31 + d[i]) | 0; return h; });
  const types = () => page.evaluate(() => stack.map((f) => f.type + (f.enabled ? "" : " off")));
  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.click('button:has-text("Clear")'); await settle();
  const none = await pic();
  for (const t of ["pm_xerox", "gl_vhs"]) { await page.selectOption("#effectPicker", t); await page.click('button:has-text("+ Add to Stack")'); }
  await settle();
  assert.deepStrictEqual(await types(), ["pm_xerox", "gl_vhs"], "add");
  assert.strictEqual(await page.locator(".stack-item").count(), 2, "two stack rows");
  await page.locator(".stack-item").nth(1).locator('button:has-text("↑")').click(); await settle();
  assert.deepStrictEqual(await types(), ["gl_vhs", "pm_xerox"], "move up");
  await page.locator(".stack-item").nth(0).locator('button:has-text("↑")').click();
  await page.locator(".stack-item").nth(1).locator('button:has-text("↓")').click(); await settle();
  assert.deepStrictEqual(await types(), ["gl_vhs", "pm_xerox"], "moving past the ends does nothing");
  const both = await pic();
  await page.locator(".stack-item").nth(0).locator('input[type="checkbox"]').uncheck(); await settle();
  assert.deepStrictEqual(await types(), ["gl_vhs off", "pm_xerox"], "turn off");
  assert.notStrictEqual(await pic(), both, "turning an effect off changes the picture");
  const slider = page.locator(".stack-item").nth(1).locator('input[type="range"]').first();
  await slider.fill("30"); await settle();
  assert.strictEqual(await page.evaluate(() => stack[1].strength), 30, "Intensity slider");
  assert.strictEqual((await page.locator(".stack-item").nth(1).locator(".row").first().textContent()).trim().endsWith("30%"), true, "Intensity label");
  await page.locator(".stack-item").nth(0).locator('button:has-text("✕")').click(); await settle();
  assert.deepStrictEqual(await types(), ["pm_xerox"], "remove");
  await page.click('button:has-text("Clear")'); await settle();
  assert.deepStrictEqual(await types(), [], "clear");
  assert.strictEqual(await pic(), none, "cleared stack gives the plain picture back");
  ok("stack: add, move, ends, off, Intensity slider, remove, clear");
}

// 5. Brightness and contrast at their ends; the three samples.
{
  const r = await page.evaluate(() => {
    const mean = () => { // [average, spread] of the grey
      const d = gridCtx.getImageData(0, 0, gridCanvas.width, gridCanvas.height).data, n = d.length / 4; let s = 0, q = 0;
      for (let i = 0; i < d.length; i += 4) { const g = (d[i] + d[i + 1] + d[i + 2]) / 3; s += g; q += g * g; }
      return [Math.round(s / n), Math.round(Math.sqrt(q / n - (s / n) ** 2))];
    };
    stack = []; const res = {};
    for (const [id, v] of [["briSlider", -100], ["briSlider", 100], ["conSlider", -100], ["conSlider", 100]]) {
      document.getElementById(id).value = v; renderNow(); res[`${id} ${v}`] = mean(); document.getElementById(id).value = 0;
    }
    renderNow(); res.plain = mean();
    return res;
  });
  assert(r["briSlider -100"][0] < r.plain[0] && r["briSlider 100"][0] > r.plain[0], "brightness " + JSON.stringify(r));
  assert(r["conSlider -100"][1] < r.plain[1] && r["conSlider 100"][1] > r.plain[1], "contrast " + JSON.stringify(r));
  for (const s of ["sphere", "landscape", "portrait"]) {
    await page.selectOption("#sampleSelect", s);
    const wh = await page.evaluate(() => [srcCanvas.width, srcCanvas.height]);
    assert.deepStrictEqual(wh, [640, 480], "sample " + s);
  }
  ok(`brightness ${r["briSlider -100"][0]} / ${r.plain[0]} / ${r["briSlider 100"][0]} average, contrast ${r["conSlider -100"][1]} / ${r.plain[1]} / ${r["conSlider 100"][1]} spread; the 3 samples load`);
}

// 6. ASCII text: every character set gives text, and the download holds it.
{
  await page.click('button:has-text("ASCII .TXT")');
  const sets = await page.$$eval("#asciiCharset option", (os) => os.map((o) => o.value));
  for (const v of sets) {
    await page.selectOption("#asciiCharset", v);
    const t = await page.textContent("#asciiText");
    const lines = t.split("\n").filter(Boolean);
    assert(lines.length > 10 && lines[0].length > 20 && t.trim().length, `ASCII ${v}: ${lines.length} lines`);
  }
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('button:has-text("Download .TXT")')]);
  const file = path.join(out, dl.suggestedFilename()); await dl.saveAs(file);
  assert.strictEqual(fs.readFileSync(file, "utf8"), await page.textContent("#asciiText"), "downloaded text");
  await page.click('#asciiPreview button:has-text("Close")');
  ok(`ASCII: ${sets.length} character sets, download matches`);
}

// 7. A logo on a see-through background: every effect keeps the logo's outline, the effects see white paper
//    (a sonar echo on the logo), the screens and the traced result put no ink where it is see-through, the saved
//    PNG keeps it, and the view shows a checkerboard there. Before: see-through read as black, the films came out
//    solid black there and the drawn effects filled it black.
{
  await page.evaluate(() => { T.use("clear"); document.getElementById("screenMode").value = "none"; });
  const r = await page.evaluate(() => {
    const out = { outline: [] };
    const want = (() => { // the source's see-through at grid size, drawn the way renderNow draws it
      renderNow();
      const c = Object.assign(document.createElement("canvas"), { width: gridCanvas.width, height: gridCanvas.height }), x = c.getContext("2d");
      x.imageSmoothingQuality = "high"; x.drawImage(sourceImg, 0, 0, c.width, c.height);
      return x.getImageData(0, 0, c.width, c.height).data;
    })();
    for (const o of document.querySelectorAll("#effectPicker option")) {
      if (DitherLab.OWN_ALPHA.has(o.value)) continue; // a garment, patch or sheet round the logo: its outside is meant to show
      T.run(o.value, 80, 6);
      const d = gridCtx.getImageData(0, 0, gridCanvas.width, gridCanvas.height).data;
      // never ink where the logo is see-through; only the distressed print may wear holes inside it
      for (let i = 3; i < d.length; i += 4) if (d[i] > want[i] || (d[i] < want[i] && o.value !== "ss_distress")) { out.outline.push(o.value); break; }
    }
    T.run("hw_sonar", 80, 6); // fills the whole picture with water, so it would put ink everywhere
    const w = gridCanvas.width, h = gridCanvas.height, a = gridCtx.getImageData(0, 0, w, h).data, p = gridOnPaper();
    let red = 0, logo = 0, cornerInk = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (a[i + 3] === 255) { logo++; if (a[i] > 90 && a[i] > 2 * a[i + 1] && a[i] > 2 * a[i + 2]) red++; }
      if (x < w * 0.12 && y < h * 0.12 && p[i] + p[i + 1] + p[i + 2] < 3 * 250) cornerInk++;
    }
    out.red = red / logo; out.cornerInk = cornerInk;
    out.svgCorner = DitherLab.tracePath(p, w, h).split("M").slice(1).filter((r) => { const [x, y] = r.split(/[ h]/).map(Number); return x < w * 0.12 && y < h * 0.12; }).length;
    for (const mode of ["mono", "cmyk"]) {
      document.getElementById("screenMode").value = mode; renderNow();
      const c = printCanvas, q = c.getContext("2d").getImageData(0, 0, Math.round(c.width * 0.12), Math.round(c.height * 0.12)).data;
      let ink = 0; for (let i = 0; i < q.length; i += 4) if (q[i] + q[i + 1] + q[i + 2] < 3 * 250) ink++;
      out[mode] = ink;
    }
    document.getElementById("screenMode").value = "none"; renderNow();
    out.view = getComputedStyle(outCanvas).backgroundImage;
    return out;
  });
  assert.deepStrictEqual(r.outline, [], "effects that lose the logo's see-through outline");
  assert(r.red > 0.02, `sonar sees no paper round the logo (${(r.red * 100).toFixed(1)}% red)`);
  assert.deepStrictEqual([r.cornerInk, r.svgCorner, r.mono, r.cmyk], [0, 0, 0, 0], "ink where the picture is see-through: result, SVG, mono film, CMYK films");
  assert(/conic-gradient/.test(r.view), "checkerboard behind the view: " + r.view);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('button:has-text("Save PNG")')]);
  const file = path.join(out, "see-through.png"); await dl.saveAs(file);
  const corner = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }), x = c.getContext("2d"); x.drawImage(img, 0, 0);
    const q = x.getImageData(0, 0, Math.round(img.width * 0.12), Math.round(img.height * 0.12)).data; let opaque = 0;
    for (let i = 3; i < q.length; i += 4) if (q[i]) opaque++;
    return opaque;
  }, fs.readFileSync(file).toString("base64"));
  assert.strictEqual(corner, 0, "saved PNG: the see-through corner is not see-through");
  ok(`see-through logo: all ${effects.length} effects keep its outline, sonar echoes on it (${(r.red * 100).toFixed(0)}% red), no ink there in the result, SVG or films, saved PNG keeps it, checkerboard on screen`);
  await page.evaluate(() => { stack = []; T.use("photo"); renderNow(); });
}

// 8. A file the browser can't open (a HEIC from an iPhone, a PDF): says so, keeps the picture.
{
  const before = await page.evaluate(() => [srcCanvas.width, srcCanvas.height]);
  alerts = [];
  await page.setInputFiles("#fileInput", { name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: Buffer.from("not a picture the browser can read") });
  await page.waitForTimeout(800);
  assert.deepStrictEqual(await page.evaluate(() => [srcCanvas.width, srcCanvas.height]), before, "picture kept");
  if (!alerts.length) problems.push("a file the browser can't open: nothing happens, no message");
  else ok(`a file it can't open says: "${alerts[0]}"`);
}

assert.deepStrictEqual(errors, [], "page errors");
await browser.close();
if (problems.length) { console.log(`\n${problems.length} problems:\n  ` + problems.join("\n  ")); process.exit(1); }
console.log(`Dither Lab stress: all checks passed. Files in ${out}`);
