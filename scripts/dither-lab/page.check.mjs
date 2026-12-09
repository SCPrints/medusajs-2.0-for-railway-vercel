// Browser check of the Dither Lab page: every ? opens its help, every effect runs, and every save button gives the right file.
// Run: node scripts/dither-lab/page.check.mjs [photo.jpg] [folder to keep the saved files]
// Uses the storefront's Playwright (cd storefront && pnpm install, once).
import { chromium } from "../../storefront/node_modules/@playwright/test/index.mjs";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const [photo, keep] = process.argv.slice(2);
const out = keep || fs.mkdtempSync(path.join(os.tmpdir(), "dither-lab-"));
fs.mkdirSync(out, { recursive: true });

const pngInfo = (buf) => { const i = buf.indexOf("pHYs"); return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), ppm: i < 0 ? 0 : buf.readUInt32BE(i + 4) }; };
const ok = (msg) => console.log("  ok  " + msg);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => { errors.push("unexpected alert: " + d.message()); d.dismiss(); });

async function save(button, name) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click(`button:has-text("${button}")`)]);
  const file = path.join(out, name || dl.suggestedFilename());
  await dl.saveAs(file);
  return { name: dl.suggestedFilename(), buf: fs.readFileSync(file), file };
}
const set = (id, value, ev = "input") => page.evaluate(([id, value, ev]) => { const e = document.getElementById(id); e.value = value; e.dispatchEvent(new Event(ev)); renderNow(); }, [id, value, ev]);

// A test picture when none is given: colour across, dark to light down, a few shapes.
async function testPicture() {
  const p = await browser.newPage();
  const url = await p.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 1600, height: 1200 }), x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 1600, 0);
    ["#f00", "#ff0", "#0f0", "#0ff", "#00f", "#f0f", "#f00"].forEach((col, i) => g.addColorStop(i / 6, col));
    x.fillStyle = g; x.fillRect(0, 0, 1600, 1200);
    const v = x.createLinearGradient(0, 0, 0, 1200); v.addColorStop(0, "rgba(255,255,255,.9)"); v.addColorStop(0.5, "rgba(128,128,128,0)"); v.addColorStop(1, "rgba(0,0,0,.95)");
    x.fillStyle = v; x.fillRect(0, 0, 1600, 1200);
    x.fillStyle = "#222"; x.beginPath(); x.arc(500, 600, 220, 0, 7); x.fill();
    x.fillStyle = "#eee"; x.font = "bold 220px sans-serif"; x.fillText("SC", 900, 700);
    return c.toDataURL("image/png");
  });
  await p.close();
  return { name: "test.png", mimeType: "image/png", buffer: Buffer.from(url.split(",")[1], "base64") };
}

console.log("Dither Lab page check" + (photo ? ` with ${path.basename(photo)}` : " with a test picture"));
await page.goto("file://" + path.join(here, "index.html"));
assert.strictEqual(await page.title(), "SC Dither Lab");
const text = await page.textContent("body");
for (const name of ["Script Slayer", "Shape Shifter", "Epsilon", "RetroFX"]) assert(!text.includes(name), `"${name}" still on the page`);
ok("loads, no Studio AAA names");

await page.setInputFiles("#fileInput", photo || (await testPicture()));
await page.waitForFunction(() => sourceImg && gridCanvas.width > 16, null, { timeout: 15000 });

// 0. Help: a ? on every section and every slider row, each opens its words and, where it has them, pictures
// that differ; afterwards every setting and the picture are exactly as they were.
{
  const missing = await page.evaluate(() => [...document.querySelectorAll(".section-title, .sidebar .row")]
    .filter((e) => !e.querySelector(".qm") && !e.closest(".row")?.querySelector(".qm")).map((e) => e.textContent.trim()));
  assert.deepStrictEqual(missing, [], "sections / rows with no ?");
  const noInfo = await page.$$eval("#effectPicker option", (os) => os.map((o) => o.value).filter((t) => !(FX_INFO[t] && FX_INFO[t].length === 3)));
  assert.deepStrictEqual(noInfo, [], "effects with no help");
  const state = () => page.evaluate(() => {
    const d = gridCtx.getImageData(0, 0, gridCanvas.width, gridCanvas.height).data; let h = 0;
    for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) | 0;
    return JSON.stringify([saveState().vals.map(([e, v]) => [e.id, v]), stack, h]);
  });
  const open = async (k) => {
    const b = page.locator(`.qm[data-help="${k}"]`).first();
    if (await b.isVisible()) await b.click(); else await page.evaluate((k) => openHelp(k), k); // rows hidden by the screen mode
    await page.waitForFunction(() => !document.querySelector("#helpEx .wait"), null, { timeout: 60000 });
    const r = await page.evaluate((k) => {
      const rows = [...document.querySelectorAll("#helpEx .ex")].map((row) => new Set([...row.querySelectorAll("canvas")].map((c) => c.toDataURL())).size);
      return { title: document.getElementById("helpTitle").textContent, words: document.getElementById("helpText").textContent.length, pics: !!helpFor(k).ex, rows };
    }, k);
    await page.click("#helpClose");
    assert(r.title && r.words > 15, `${k}: no help words`);
    if (r.pics) assert(r.rows.length && r.rows.every((n) => n > 1), `${k}: pictures missing or all the same ${JSON.stringify(r.rows)}`);
    return r;
  };
  const before = await state(), keys = await page.$$eval(".qm", (bs) => [...new Set(bs.map((b) => b.dataset.help))]);
  let pics = 0;
  for (const k of keys) pics += (await open(k)).pics;
  for (const mode of ["mono", "cmyk"]) { // the dot settings with a screen on
    await set("screenMode", mode, "change");
    for (const k of ["screen", "dpi", "lpi", "shape", ...(mode === "mono" ? ["angle"] : [])]) await open(k);
  }
  await set("screenMode", "none", "change");
  assert.deepStrictEqual(errors, [], "errors in help");
  assert.strictEqual(await state(), before, "settings or picture changed by the help pictures");
  ok(`${keys.length} ? buttons open their help (${pics} with pictures of your picture), every setting put back`);
}

// 1. Every effect runs, alone, without an error.
const effects = await page.$$eval("#effectPicker option", (os) => os.map((o) => o.value));
assert.strictEqual(effects.length, 117, "effect count");
assert.deepStrictEqual(await page.$$eval(".fxCount", (es) => es.map((e) => +e.textContent)), [117, 117], "the headings' effect count");
const slow = [];
for (const type of effects) {
  const ms = await page.evaluate((type) => { stack = [{ id: 1, type, enabled: true, strength: 80, param: 6 }]; const t = performance.now(); renderNow(); return performance.now() - t; }, type);
  if (ms > 1500) slow.push(`${type} ${Math.round(ms)} ms`);
}
assert.deepStrictEqual(errors, [], "errors while running effects");
ok(`all ${effects.length} effects run` + (slow.length ? ` (slow: ${slow.join(", ")})` : ""));

// 2. Error diffusion at the default 80%: no rainbow smear, on every palette that is meant to be two-tone.
const smear = await page.evaluate(() => {
  const res = {};
  for (const pal of ["rgb", "bw"]) {
    document.getElementById("paletteSelect").value = pal;
    for (const o of document.querySelectorAll('#effectPicker option[value^="ed_"]')) {
      stack = [{ id: 1, type: o.value, enabled: true, strength: 80, param: 6 }]; renderNow();
      const d = gridCtx.getImageData(0, 0, gridCanvas.width, gridCanvas.height).data; let s = 0;
      for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mx > 200 && mn < 55) s++; }
      res[pal + " " + o.value] = s / (d.length / 4);
    }
  }
  return res;
});
const worst = Object.entries(smear).sort((a, b) => b[1] - a[1])[0];
assert(worst[1] < 0.01, `rainbow smear ${worst[0]}: ${(worst[1] * 100).toFixed(1)}%`);
ok(`error diffusion: worst smear ${(worst[1] * 100).toFixed(2)}% (${worst[0]})`);

// From here on: Floyd-Steinberg, black & white, 100%, a 1200 px grid, 28 cm at 300 dpi.
await page.evaluate(() => { document.getElementById("paletteSelect").value = "bw"; stack = [{ id: 1, type: "ed_floyd", enabled: true, strength: 100, param: 6 }]; });
await set("resSlider", 1200);
const grid = await page.evaluate(() => [gridCanvas.width, gridCanvas.height]);
const W = 3307, H = Math.round((W * grid[1]) / grid[0]);

// 3. No screen: PNG at print size with hard pixel edges; SVG traces exactly the dark pixels.
{
  const png = await save("Save PNG");
  assert.deepStrictEqual(pngInfo(png.buf), { w: W, h: H, ppm: 11811 }, "PNG size / print size chunk");
  assert.strictEqual(png.name, "dither-lab-28cm-300dpi.png");
  ok(`PNG ${W} x ${H} px, opens at 28 cm (300 dpi)`);
  const svg = await save("Save SVG");
  const s = svg.buf.toString();
  assert(s.includes(`width="28cm"`) && s.includes(`viewBox="0 0 ${grid[0]} ${grid[1]}"`), "SVG size");
  const diff = await page.evaluate(async (s) => {
    const img = new Image(); img.src = URL.createObjectURL(new Blob([s], { type: "image/svg+xml" })); await img.decode();
    const w = gridCanvas.width, h = gridCanvas.height, c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
    const a = x.getImageData(0, 0, w, h).data, b = gridCtx.getImageData(0, 0, w, h).data; let n = 0;
    for (let i = 0; i < a.length; i += 4) if ((a[i] < 128) !== (0.299 * b[i] + 0.587 * b[i + 1] + 0.114 * b[i + 2] < 128)) n++;
    return n / (w * h);
  }, s);
  assert(diff < 0.001, `SVG differs from the picture on ${(diff * 100).toFixed(2)}%`);
  ok(`SVG traces the real result (${(diff * 100).toFixed(3)}% differ, ${(svg.buf.length / 1e6).toFixed(1)} MB)`);
}

// 4. One-colour halftone: the dots carry the tone, PNG and SVG hold the same dots.
await page.evaluate(() => { stack = []; });
await set("screenMode", "mono", "change");
{
  const ms = await page.evaluate(() => { const t = performance.now(); renderNow(); return performance.now() - t; });
  const r = await page.evaluate(() => {
    const p = printCanvas.getContext("2d").getImageData(0, 0, printCanvas.width, printCanvas.height).data, g = gridCtx.getImageData(0, 0, gridCanvas.width, gridCanvas.height).data;
    let ink = 0, grey = 0, tone = 0;
    for (let i = 0; i < p.length; i += 4) { if (p[i] === 0) ink++; else if (p[i] !== 255) grey++; }
    for (let i = 0; i < g.length; i += 4) tone += 1 - (0.299 * g[i] + 0.587 * g[i + 1] + 0.114 * g[i + 2]) / 255;
    return { w: printCanvas.width, h: printCanvas.height, ink: ink / (p.length / 4), grey, tone: tone / (g.length / 4), shown: getComputedStyle(document.getElementById("screenRows")).display };
  });
  assert.deepStrictEqual([r.w, r.h, r.grey], [W, H, 0], "halftone size, pure black and white");
  assert(Math.abs(r.ink - r.tone) < 0.03, `ink ${r.ink.toFixed(3)} vs tone ${r.tone.toFixed(3)}`);
  ok(`mono halftone ${W} x ${H}, ink ${(r.ink * 100).toFixed(1)}% for a ${(r.tone * 100).toFixed(1)}% picture, ${Math.round(ms)} ms`);
  const png = await save("Save PNG");
  assert.deepStrictEqual(pngInfo(png.buf), { w: W, h: H, ppm: 11811 });
  const svg = (await save("Save SVG")).buf.toString();
  assert(svg.includes("rotate(22.5)") && (svg.match(/<circle/g) || []).length > 5000, "SVG dots");
  const diff = await page.evaluate(async (s) => {
    const img = new Image(); img.src = URL.createObjectURL(new Blob([s], { type: "image/svg+xml" })); await img.decode();
    const w = printCanvas.width, h = printCanvas.height, c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
    const a = x.getImageData(0, 0, w, h).data, b = printCanvas.getContext("2d").getImageData(0, 0, w, h).data; let n = 0;
    for (let i = 0; i < a.length; i += 4) if ((a[i] < 128) !== (b[i] < 128)) n++;
    return n / (w * h);
  }, svg);
  // about 1.2% differ: single pixels on dot edges where the renderer's anti-aliasing rounds the other way
  assert(diff < 0.02, `SVG and PNG dots differ on ${(diff * 100).toFixed(2)}%`);
  ok(`SVG has the same dots as the PNG (${(diff * 100).toFixed(2)}% edge pixels differ)`);
  await set("shape", "line", "change");
  const line = await page.evaluate(() => { const p = printCanvas.getContext("2d").getImageData(0, 0, printCanvas.width, printCanvas.height).data; let ink = 0; for (let i = 0; i < p.length; i += 4) if (p[i] === 0) ink++; return ink / (p.length / 4); });
  assert(Math.abs(line - r.tone) < 0.03, "line screen tone");
  assert((await save("Save SVG")).buf.toString().includes("<rect"), "line SVG");
  ok(`line screen ink ${(line * 100).toFixed(1)}%`);
  await set("shape", "round", "change");
}

// 5. CMYK: four films at their own angles, pure black on white, and the preview shows colour.
await set("screenMode", "cmyk", "change");
{
  const ms = await page.evaluate(() => { const t = performance.now(); renderNow(); return performance.now() - t; });
  const ui = await page.evaluate(() => ({ films: !document.getElementById("sepBtn").hidden, angle: document.getElementById("angle").hidden }));
  assert.deepStrictEqual(ui, { films: true, angle: true }, "CMYK controls");
  const films = [];
  const [first] = await Promise.all([page.waitForEvent("download"), page.click('button:has-text("Save 4 films")')]);
  films.push(first);
  for (let i = 0; i < 3; i++) films.push(await page.waitForEvent("download"));
  const names = films.map((f) => f.suggestedFilename());
  assert.deepStrictEqual(names, ["cyan", "magenta", "yellow", "black"].map((k) => `dither-lab-28cm-300dpi-cmyk-${k}.png`));
  for (const f of films) {
    const file = path.join(out, f.suggestedFilename()); await f.saveAs(file);
    assert.deepStrictEqual(pngInfo(fs.readFileSync(file)), { w: W, h: H, ppm: 11811 }, f.suggestedFilename());
  }
  const svg = (await save("Save SVG")).buf.toString();
  for (const a of [15, 75, 0, 45]) assert(svg.includes(`rotate(${a})`), "SVG angle " + a);
  assert.strictEqual((svg.match(/<g id="(cyan|magenta|yellow|black)"/g) || []).length, 4, "four SVG layers");
  ok(`CMYK: 4 films ${W} x ${H} at 15/75/0/45°, SVG with 4 layers, ${Math.round(ms)} ms`);
}

// 6. The 100% view: a click shows that spot at one print pixel per screen pixel.
{
  await page.evaluate(() => { document.getElementById("zoom100").checked = false; show(); });
  const box = await page.locator("#outCanvas").boundingBox();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.6);
  const v = await page.evaluate(() => {
    const [sx, sy, vw, vh] = JSON.parse(outCanvas.dataset.view), a = outCtx.getImageData(0, 0, vw, vh).data, b = printCanvas.getContext("2d").getImageData(sx, sy, vw, vh).data;
    let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
    return { on: document.getElementById("zoom100").checked, sx, sy, vw, vh, cssW: outCanvas.getBoundingClientRect().width, dpr: devicePixelRatio, diff: n };
  });
  assert(v.on && v.diff === 0 && Math.abs(v.cssW * v.dpr - v.vw) < 1, "100% view " + JSON.stringify(v));
  assert(Math.abs(v.sx + v.vw / 2 - 0.3 * W) < v.vw / 2 + 2, "100% view centred on the click");
  ok(`100% view: ${v.vw} x ${v.vh} print px from (${v.sx}, ${v.sy}), pixel for pixel`);
  await page.screenshot({ path: path.join(out, "view-100.png") });
  await page.evaluate(() => { document.getElementById("zoom100").checked = false; show(); });
  await page.screenshot({ path: path.join(out, "view-whole.png") });
}

// 7. Too big to make: a plain message, no crash.
{
  await set("dpi", "600", "change");
  await set("printCm", "200");
  const info = await page.textContent("#sizeInfo");
  assert(/too big/.test(info), "too-big message: " + info);
  page.removeAllListeners("dialog");
  let said = ""; // an alert holds the click until it is closed, so close it as it opens
  page.once("dialog", (d) => { said = d.message(); d.dismiss(); });
  await page.click('button:has-text("Save PNG")');
  assert(/too big/.test(said), "alert: " + said);
  ok("200 cm at 600 dpi: says too big instead of crashing");
}

assert.deepStrictEqual(errors, [], "page errors");
await browser.close();
console.log(`Dither Lab page: all checks passed. Files in ${out}`);
