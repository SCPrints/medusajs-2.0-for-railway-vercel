// Self-check for dither-lab.js. Run: node scripts/dither-lab/dither-lab.check.js
const assert = require("assert");
const L = require("./dither-lab.js");

const img = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = f(x, y), i = (y * w + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; } return d; };
const BW = [[0, 0, 0], [255, 255, 255]];
let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// 1. Error diffusion on saturated colours with a black & white palette at 80% Intensity: no rainbow smear.
//    Before the clamp, 41-63% of a colour photo came out as fully saturated streaks.
{
  const w = 120, h = 80, hue = (x) => { const t = (x / w) * 6, k = (n) => Math.max(0, Math.min(1, Math.abs(((t + n) % 6) - 3) - 1)) * 255; return [k(0), k(4), k(2)]; };
  for (const name of Object.keys(L.KERNELS)) {
    const d = img(w, h, (x) => hue(x));
    L.diffuse(d, w, h, L.KERNELS[name], BW, 0.8, rand);
    let sat = 0;
    for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mx > 200 && mn < 55) sat++; }
    assert(sat / (w * h) < 0.01, `${name}: ${((100 * sat) / (w * h)).toFixed(1)}% smeared pixels`);
    const k = L.KERNELS[name]; // Atkinson passes on only 6/8 of the error, by design
    assert.strictEqual(k.k.reduce((s, e) => s + e[2], 0), name === "ed_atkinson" ? 6 : k.div, `${name}: weights don't add up`);
  }
  // full Intensity keeps the tone: a grey ramp averages out the same
  const d = img(200, 50, (x) => [x * 255 / 199, x * 255 / 199, x * 255 / 199]);
  let before = 0, after = 0; for (let i = 0; i < d.length; i += 4) before += d[i];
  L.diffuse(d, 200, 50, L.KERNELS.ed_floyd, BW, 1, rand);
  for (let i = 0; i < d.length; i += 4) { after += d[i]; assert(d[i] === 0 || d[i] === 255, "100% must give palette colours only"); }
  assert(Math.abs(after / before - 1) < 0.02, "Floyd-Steinberg changed the overall tone: " + (after / before).toFixed(3));
}

// 2. Print size.
assert.strictEqual(L.printPx(28, 300), 3307);
assert.strictEqual(L.printPx(2.54, 600), 600);

// 3. Halftone: ink coverage matches the tone, for round dots and lines, at an angle.
const flat = (t, n) => new Float32Array(n).fill(t);
for (const shape of ["round", "line"]) for (const t of [0.05, 0.25, 0.5, 0.75, 0.95]) {
  const W = 400, H = 300, s = L.screen(flat(t, 40 * 30), 40, 30, W, H, { ppi: 300, lpi: 35, angle: 22.5, shape });
  const m = L.screenMask(s); let ink = 0;
  for (let y = 20; y < H - 20; y++) for (let x = 20; x < W - 20; x++) ink += m[y * W + x];
  const cov = ink / ((W - 40) * (H - 40));
  assert(Math.abs(cov - t) < 0.025, `${shape} dots at ${t * 100}% cover ${(cov * 100).toFixed(1)}%`);
}
assert.strictEqual(L.screenMask(L.screen(flat(0, 100), 10, 10, 50, 50, { ppi: 300, lpi: 35, angle: 45, shape: "round" })).reduce((a, b) => a + b, 0), 0, "no tone must print no ink");

// 4. The screen really is turned: dots repeat one cell along the screen angle, not along the page.
{
  // a 40 px cell (600 dpi, 15 lpi), so a whole-pixel shift can tell the angle to within a degree
  const W = 480, H = 480, s = L.screen(flat(0.3, 36 * 36), 36, 36, W, H, { ppi: 600, lpi: 15, angle: 22.5, shape: "round" }), m = L.screenMask(s);
  const score = (a) => { const dx = Math.round(s.c * Math.cos(a * Math.PI / 180)), dy = Math.round(s.c * Math.sin(a * Math.PI / 180)); let same = 0, n = 0;
    for (let y = 0; y < H - 60; y++) for (let x = 0; x < W - 60; x++) { n++; if (m[y * W + x] === m[(y + dy) * W + x + dx]) same++; } return same / n; };
  let best = 0, bestA = -1;
  for (let a = 0; a < 90; a += 0.5) { const sc = score(a); if (sc > best) { best = sc; bestA = a; } }
  assert(Math.abs(bestA - 22.5) < 1.5 && best > 0.97, `screen angle measured ${bestA}° (${(best * 100).toFixed(1)}% repeat)`);
}

// 5. The SVG holds the same dots as the PNG: drawing the SVG circles again gives the mask.
{
  const W = 160, H = 120, tone = new Float32Array(16 * 12).map((_, i) => (i % 16) / 15);
  const s = L.screen(tone, 16, 12, W, H, { ppi: 300, lpi: 45, angle: 15, shape: "round" }), m = L.screenMask(s);
  const svg = L.screenSvg(s, "#000", "black"), cs = Math.cos(15 * Math.PI / 180), sn = Math.sin(15 * Math.PI / 180);
  const dots = [...svg.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="([\d.]+)"/g)].map((q) => q.slice(1).map(Number));
  assert(dots.length > 50, "SVG has too few dots: " + dots.length);
  let diff = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) * cs + (y + 0.5) * sn, v = -(x + 0.5) * sn + (y + 0.5) * cs; // pixel centres, as a renderer draws
    const inSvg = dots.some(([cx, cy, r]) => (u - cx) ** 2 + (v - cy) ** 2 < r * r) ? 1 : 0;
    if (inSvg !== m[y * W + x]) diff++;
  }
  assert(diff / (W * H) < 0.003, `SVG and PNG dots differ on ${diff} px`); // only rounding to 0.01 px
}

// 6. CMYK: grey prints with black only; the four inks multiply back to the colour.
{
  const p = L.plates(new Uint8ClampedArray([128, 128, 128, 255, 255, 0, 0, 255, 255, 255, 255, 255, 30, 140, 200, 255]), 4, "cmyk");
  assert(p.cyan[0] < 1e-6 && p.magenta[0] < 1e-6 && p.yellow[0] < 1e-6 && Math.abs(p.black[0] - 127 / 255) < 1e-3, "grey should be black ink only");
  assert(p.cyan[1] < 1e-6 && p.magenta[1] > 0.999 && p.yellow[1] > 0.999 && p.black[1] < 1e-6, "red should be magenta + yellow");
  assert(p.cyan[2] + p.magenta[2] + p.yellow[2] + p.black[2] < 1e-6, "white needs no ink");
  const back = [(1 - p.cyan[3]) * (1 - p.black[3]), (1 - p.magenta[3]) * (1 - p.black[3]), (1 - p.yellow[3]) * (1 - p.black[3])].map((v) => v * 255);
  [30, 140, 200].forEach((v, i) => assert(Math.abs(back[i] - v) < 0.5, "CMYK doesn't multiply back to the colour"));
  assert.deepStrictEqual(L.CMYK_ANGLES, { cyan: 15, magenta: 75, yellow: 0, black: 45 });
}

// 7. Pixel result as vectors: the traced rectangles cover exactly the dark pixels.
{
  const w = 37, h = 23, d = img(w, h, () => (rand() < 0.45 ? [10, 10, 10] : [240, 240, 240]));
  for (let x = 3; x < 20; x++) for (let y = 5; y < 15; y++) d.set([0, 0, 0], (y * w + x) * 4); // a solid block to merge
  const path = L.tracePath(d, w, h), got = new Uint8Array(w * h);
  for (const [, x, y, rw, rh] of path.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)h-\d+z/g))
    for (let yy = +y; yy < +y + +rh; yy++) for (let xx = +x; xx < +x + +rw; xx++) { assert(!got[yy * w + xx], "rectangles overlap"); got[yy * w + xx] = 1; }
  for (let i = 0; i < w * h; i++) assert.strictEqual(got[i], d[i * 4] < 128 ? 1 : 0, "pixel " + i + " traced wrong");
  assert(path.split("M").length - 1 < 0.6 * [...got].filter(Boolean).length, "rows were not merged");
  assert(/width="28cm" height="17\.405cm" viewBox="0 0 37 23"/.test(L.svgDoc(w, h, 28, "")), "SVG print size");
}

// 8. PNG print size chunk: 300 dpi = 11811 pixels per metre.
{
  const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  const out = L.withPrintSize(png, 300), v = new DataView(out.buffer);
  assert.strictEqual(String.fromCharCode(...out.subarray(37, 41)), "pHYs");
  assert.strictEqual(v.getUint32(41), 11811);
  assert.strictEqual(out.length, png.length + 21);
}

console.log("dither-lab: all checks passed");
