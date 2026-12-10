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
  // under 100% a near-grey stays grey: the error-carried colour drifts per channel, and a grey wall
  // (188,186,187) came out (255,255,231) and (255,238,255) at 80% before the mix used the original pixel
  for (const name of Object.keys(L.KERNELS)) {
    const g = img(300, 200, () => [188, 186, 187]);
    L.diffuse(g, 300, 200, L.KERNELS[name], BW, 0.8, rand);
    let worst = 0; for (let i = 0; i < g.length; i += 4) worst = Math.max(worst, Math.abs(g[i] - g[i + 1]), Math.abs(g[i + 1] - g[i + 2]), Math.abs(g[i] - g[i + 2]));
    assert(worst <= 2, `${name}: grey tinted by ${worst}`);
  }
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

// 9. The added effects (Dec 2026): each runs, keeps alpha, changes the picture and draws the same twice.
const run = (k, d, w, h, o = {}) => L.EFFECTS[k](d, w, h, { str: 0.8, p: 6, pal: BW, rand: L.rng(L.seedOf(k)), ...o });
const busy = (w, h) => img(w, h, (x, y) => [(x * 37 + y * 11) % 256, (x * 5 + y * 29) % 256, ((x ^ y) * 9) % 256]);
const greyRamp = (w, h) => img(w, h, (x) => { const v = (x * 255) / (w - 1); return [v, v, v]; });
const only = (d, vals) => { for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) if (!vals.includes(d[i + c])) return false; return true; };
for (const k of Object.keys(L.EFFECTS)) {
  const a = busy(96, 64), before = Uint8ClampedArray.from(a), b = busy(96, 64);
  run(k, a, 96, 64); run(k, b, 96, 64);
  let diff = 0;
  for (let i = 0; i < a.length; i += 4) { if (k !== "ss_distress" && !L.OWN_ALPHA.has(k)) assert.strictEqual(a[i + 3], 255, `${k}: alpha changed`); // distressed: worn-away parts are see-through on purpose (check 19); whole objects cut themselves out (check 25)
    diff += Math.abs(a[i] - before[i]) + Math.abs(a[i + 1] - before[i + 1]) + Math.abs(a[i + 2] - before[i + 2]); }
  assert(diff > 0, `${k} changed nothing`);
  assert.deepStrictEqual(a, b, `${k}: not the same twice`);
}

// 10. Riemersma and Ostromoukhov: palette colours only, every pixel visited (an odd size, so the Hilbert
//     curve runs off the picture), and the grey ramp keeps its overall tone.
assert.strictEqual(L.OSTRO.length, 128, "Ostromoukhov table rows");
assert.deepStrictEqual([L.OSTRO[0], L.OSTRO[64], L.OSTRO[127]], [[13, 0, 5], [11, 10, 0], [4, 1, 1]], "Ostromoukhov table (paper, Appendix I)");
for (const k of ["ed_riemersma", "ed_ostromoukhov"]) {
  const flat = img(37, 23, () => [100, 100, 100]); run(k, flat, 37, 23, { str: 1 });
  assert(only(flat, [0, 255]), `${k}: missed a pixel or left a non-palette colour`);
  const d = greyRamp(256, 64); let before = 0, after = 0;
  for (let i = 0; i < d.length; i += 4) before += d[i];
  run(k, d, 256, 64, { str: 1 });
  for (let i = 0; i < d.length; i += 4) after += d[i];
  assert(Math.abs(after / before - 1) < 0.04, `${k} changed the overall tone: ${(after / before).toFixed(3)}`);
}

// 11. JPEG crusher: quality 100 is close to the original; quality 1 leaves flat 8 x 8 blocks.
{
  const w = 64, h = 64, src = img(w, h, (x, y) => [x * 4, y * 4, 128]);
  const hi = Uint8ClampedArray.from(src); L.jpegCrush(hi, w, h, 100);
  let e = 0; for (let i = 0; i < src.length; i += 4) e += Math.abs(hi[i] - src[i]) + Math.abs(hi[i + 1] - src[i + 1]) + Math.abs(hi[i + 2] - src[i + 2]);
  assert(e / (w * h * 3) < 3, `JPEG at quality 100 is off by ${(e / (w * h * 3)).toFixed(2)} levels`);
  const lo = Uint8ClampedArray.from(src); L.jpegCrush(lo, w, h, 1);
  for (let by = 0; by < h; by += 8) for (let bx = 0; bx < w; bx += 8) {
    const ls = []; for (let y = by; y < by + 8; y++) for (let x = bx; x < bx + 8; x++) { const i = (y * w + x) * 4; ls.push(L.lumOf(lo[i], lo[i + 1], lo[i + 2])); }
    assert(Math.max(...ls) - Math.min(...ls) < 12, "JPEG at quality 1 should give flat blocks");
  }
}

// 12. Delaunay, with points placed as low-poly places them (corners, 7 along each side, the rest inside):
//     no point inside any triangle's circle, the triangles tile the picture exactly, and there are exactly
//     2n - 2 - (points on the border) of them. Too far-off a starting triangle once broke this by rounding:
//     hundreds of thousands of overlapping triangles, and low-poly took minutes.
const lowPolyPts = (w, h, count, seed) => {
  const R = L.rng(seed), pts = [[0, 0], [w, 0], [0, h], [w, h]];
  for (let k = 1; k < 8; k++) pts.push([Math.round((w * k) / 8), 0], [Math.round((w * k) / 8), h], [0, Math.round((h * k) / 8)], [w, Math.round((h * k) / 8)]);
  const seen = new Set(pts.map(([x, y]) => y * (w + 1) + x));
  while (pts.length < count) { const x = 1 + ((R() * (w - 1)) | 0), y = 1 + ((R() * (h - 1)) | 0); if (!seen.has(y * (w + 1) + x)) { seen.add(y * (w + 1) + x); pts.push([x, y]); } }
  return pts;
};
assert.strictEqual(L.delaunay(lowPolyPts(959, 639, 2844, 7)).length, 2 * 2844 - 2 - 32, "Delaunay triangle count at picture size");
{
  const pts = lowPolyPts(99, 59, 300, 3), tris = L.delaunay(pts); let area = 0;
  assert.strictEqual(tris.length, 2 * 300 - 2 - 32, "Delaunay triangle count");
  for (const [a, b, c] of tris) {
    const [ax, ay] = pts[a], [bx, by] = pts[b], [cx, cy] = pts[c], D = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / D;
    const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / D, r2 = (ax - ux) ** 2 + (ay - uy) ** 2;
    for (const [px, py] of pts) assert((px - ux) ** 2 + (py - uy) ** 2 >= r2 * (1 - 1e-6), "a point sits inside a Delaunay circle");
    area += Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
  }
  assert(Math.abs(area - 99 * 59) < 1e-6, `triangles cover ${area}, not ${99 * 59}`);
}

// 13. Characters: blocks, edges and text.
assert.deepStrictEqual([0, 15, 5, 10, 3, 12, 9].map((b) => L.blockChar(b, false)), [" ", "█", "▌", "▐", "▀", "▄", "▚"]);
assert.deepStrictEqual([0, 63, 21, 42].map((b) => L.blockChar(b, true)), [" ", "█", "▌", "▐"]);
assert.strictEqual(L.blockChar(1, true).codePointAt(0), 0x1fb00); assert.strictEqual(L.blockChar(62, true).codePointAt(0), 0x1fb3b);
assert.strictEqual(new Set(Array.from({ length: 64 }, (_, b) => L.blockChar(b, true))).size, 64, "sextants must all differ");
assert.deepStrictEqual([[1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => L.edgeChar(x, y)), ["|", "_", "-", "/", "\\", "/"]);
{
  const edge = img(40, 40, (x) => (x < 15 ? [0, 0, 0] : [255, 255, 255])); // 4 characters across: the edge splits the 2nd one
  const first = (m) => L.textArt(edge, 40, 40, m, " .:-=+*#%@", 4).split("\n")[0];
  assert.strictEqual(first("quad"), " ▐██", "quadrants: blank, split down the middle, full");
  assert.strictEqual(first("sext"), " ▐██", "sextants: blank, split down the middle, full");
  assert.strictEqual(first("edge")[1], "|", "an upright edge gets |");
}

// 14. Effect specifics.
{
  const zx = busy(64, 48); run("hw_zx", zx, 64, 48);
  const ZXV = [0, 215, 255];
  for (let by = 0; by < 48; by += 8) for (let bx = 0; bx < 64; bx += 8) {
    const cols = new Set();
    for (let y = by; y < by + 8; y++) for (let x = bx; x < bx + 8; x++) { const i = (y * 64 + x) * 4; assert(ZXV.includes(zx[i]) && ZXV.includes(zx[i + 1]) && ZXV.includes(zx[i + 2])); cols.add(zx[i] * 65536 + zx[i + 1] * 256 + zx[i + 2]); }
    assert(cols.size <= 2, "ZX Spectrum: more than 2 colours in an 8 x 8 block");
  }
  for (const [k, cols] of [["ss_quad", 2], ["ss_sext", 3]]) { // a character is 6 x 12 at Scale 3, with at most 2 colours
    const b = busy(60, 48); run(k, b, 60, 48, { p: 3, pal: null });
    for (let cy = 0; cy < 48; cy += 12) for (let cx = 0; cx < 60; cx += 6) {
      const seen = new Set();
      for (let y = cy; y < cy + 12; y++) for (let x = cx; x < cx + 6; x++) { const i = (y * 60 + x) * 4; seen.add(b[i] * 65536 + b[i + 1] * 256 + b[i + 2]); }
      assert(seen.size <= 2, `${k}: ${seen.size} colours in one character`);
    }
  }
  { // LCD: a grey ramp lights all 4 shades (sampled at the middle of each pixel square)
    const d = greyRamp(240, 60); run("hw_lcd", d, 240, 60, { p: 6, str: 0 });
    const shades = new Set(); for (let y = 3; y < 60; y += 6) for (let x = 3; x < 240; x += 6) shades.add(Math.round(d[(y * 240 + x) * 4 + 1] / 45)); // steps of 45: the backing has a slight sheen
    assert.strictEqual(shades.size, 4, `LCD shows ${shades.size} shades, not 4`);
  }
  const white = () => img(32, 32, () => [255, 255, 255]);
  const riso = white(); run("pr_riso", riso, 32, 32); assert.deepStrictEqual([...riso.subarray(0, 3)], [246, 242, 232], "risograph: no ink on white");
  const prism = white(); run("op_prism", prism, 32, 32); assert(only(prism, [255]), "prism: white must stay white");
  const dark = img(32, 32, () => [10, 10, 10]); run("op_halation", dark, 32, 32); assert(only(dark, [10]), "halation: no glow without highlights");
  for (const k of ["pt_xdog", "pat_truchet", "pat_truchet_diag", "pt_reaction"]) { const d = busy(64, 48); run(k, d, 64, 48); assert(only(d, [0, 255]), `${k}: not black and white`); }
  const step = img(40, 20, (x) => (x < 20 ? [0, 0, 0] : [255, 255, 255])); run("pt_kuwahara", step, 40, 20);
  assert(only(step, [0, 255]), "Kuwahara blurred a hard edge");
  // reaction-diffusion carries the tone: more ink on dark than on light
  const ink = (v) => { const d = img(96, 64, () => [v, v, v]); run("pt_reaction", d, 96, 64); let k = 0; for (let i = 0; i < d.length; i += 4) k += d[i] === 0; return k / (96 * 64); };
  assert(ink(40) > ink(215) + 0.3, "reaction-diffusion: dark and light got the same ink");
}

// 15. The effects added 9 Dec 2026.
{
  const flat = (w, h, v) => img(w, h, () => (Array.isArray(v) ? v : [v, v, v]));
  const same = (a, b) => a.every((v, i) => v === b[i]);
  const px = (d, w, x, y) => [...d.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)];
  const inkOf = (d) => { let k = 0; for (let i = 0; i < d.length; i += 4) k += 255 - L.lumOf(d[i], d[i + 1], d[i + 2]); return k / (d.length / 4) / 255; };
  // Teletext: 8 colours only, at most one colour plus black per character, the left column black, and a
  // colour change along a row costs exactly one black character.
  {
    const w = 400, h = 250, d = img(w, h, (x) => (x < 200 ? [255, 0, 0] : [0, 255, 0])); run("hw_teletext", d, w, h, { str: 1 });
    const TT = [0, 255];
    for (let r = 0; r < 25; r++) {
      const kinds = [];
      for (let c = 0; c < 40; c++) {
        const seen = new Set();
        for (let y = r * 10; y < r * 10 + 10; y++) for (let x = c * 10; x < c * 10 + 10; x++) { const q = px(d, w, x, y); assert(q.every((v) => TT.includes(v)), "teletext: not one of the 8 colours"); seen.add(q.join()); }
        assert(seen.size <= 2 && (seen.size < 2 || seen.has("0,0,0")), `teletext: character ${c} of row ${r} has ${[...seen]}`);
        kinds.push([...seen].find((k) => k !== "0,0,0") || "black");
      }
      assert.strictEqual(kinds[0], "black", "teletext: the left column must be black");
      assert.strictEqual(kinds.filter((k) => k === "black").length, 2, `teletext row ${r}: ${kinds.join(" ")}`);
      assert(kinds.includes("255,0,0") && kinds.includes("0,255,0"), "teletext: lost a colour");
    }
  }
  // Game Boy Camera: the 4 greens only, a 128 x 112 window of 2 x 2 squares at 320 x 288, ringed by the darkest green.
  {
    const w = 320, h = 288, d = busy(w, h), GBC = ["15,56,15", "48,98,48", "139,172,15", "155,188,15"]; run("hw_gbcam", d, w, h);
    for (let i = 0; i < d.length; i += 4) assert(GBC.includes(`${d[i]},${d[i + 1]},${d[i + 2]}`), "Game Boy: not one of the 4 greens");
    for (const [x, y] of [[31, 100], [288, 100], [100, 31], [100, 256]]) assert.strictEqual(px(d, w, x, y).join(), GBC[0], `Game Boy: no dark line at ${x}, ${y}`);
    for (let vy = 0; vy < 112; vy += 7) for (let vx = 0; vx < 128; vx += 5) { const x = 32 + vx * 2, y = 32 + vy * 2, a = px(d, w, x, y).join(); assert([[1, 0], [0, 1], [1, 1]].every(([i, j]) => px(d, w, x + i, y + j).join() === a), "Game Boy: a screen pixel isn't one flat 2 x 2 square"); }
  }
  // Quadtree: a flat area stays one block of its exact colour.
  {
    const w = 128, h = 64, d = img(w, h, (x, y) => (x < 64 ? [(x * 37 + y * 11) % 256, (x * 5 + y * 29) % 256, ((x ^ y) * 9) % 256] : [128, 90, 40])); run("pt_quadtree", d, w, h);
    for (let y = 1; y < h; y++) for (let x = 65; x < w; x++) assert.strictEqual(px(d, w, x, y).join(), "128,90,40", "quadtree: the flat half was split or changed");
  }
  // Cellular automata: a blinker turns upright in one generation of Life; a solid block dies in Life and stays in Day & Night.
  {
    const d = img(9, 9, (x, y) => (y === 4 && x >= 3 && x <= 5 ? [0, 0, 0] : [255, 255, 255])); run("pt_life", d, 9, 9, { p: 2, str: 0 });
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) assert.strictEqual(d[(y * 9 + x) * 4], x === 4 && y >= 3 && y <= 5 ? 0 : 255, `Life: blinker wrong at ${x}, ${y}`);
    const b1 = flat(30, 20, 0); run("pt_life", b1, 30, 20); assert(only(b1, [255]), "Life: a solid block should die of overcrowding");
    const b2 = flat(30, 20, 0); run("pt_daynight", b2, 30, 20); assert(only(b2, [0]), "Day & Night: a solid block should stay");
    const b3 = flat(30, 20, 255); run("pt_daynight", b3, 30, 20); assert(only(b3, [255]), "Day & Night: white should stay white");
  }
  // Anaglyph: inside a bright (near) area, a faint stripe sits further right in the red (left eye) view than in
  // the cyan one, by about Intensity x width / 100; on a dark (far) area, the other way round.
  for (const [bg, sign] of [[255, 1], [20, -1]]) {
    const w = 400, h = 20, d = img(w, h, (x) => (x === 200 ? [bg - 15 * sign, bg - 15 * sign, bg - 15 * sign] : [bg, bg, bg])); run("pm_anaglyph", d, w, h, { p: 1, str: 1 });
    const at = (c) => { let best = 0; for (let x = 1; x < w; x++) if (Math.abs(d[(10 * w + x) * 4 + c] - bg) > Math.abs(d[(10 * w + best) * 4 + c] - bg)) best = x; return best; };
    assert(Math.abs(at(0) - at(1) - sign * 4) <= 1, `anaglyph on ${bg}: red at ${at(0)}, cyan at ${at(1)}`);
  }
  // Nothing bright, nothing to streak; nothing to see, nothing to trace or light.
  const dk = flat(64, 48, 40), dk0 = Uint8ClampedArray.from(dk); run("op_diffract6", dk, 64, 48); assert(same(dk, dk0), "diffraction: streaks without highlights");
  const df = flat(64, 48, 128); run("op_darkfield", df, 64, 48); assert(only(df, [2, 3, 6]), "darkfield: a flat picture should be black");
  const sc = flat(64, 48, 0); run("hw_scope", sc, 64, 48); for (let i = 0; i < sc.length; i += 4) assert(sc[i + 1] <= 38, "oscilloscope: a beam on a black picture");
  for (const k of ["pt_flowfield", "pt_tsp"]) { const wt = flat(96, 64, 255); run(k, wt, 96, 64); assert(inkOf(wt) < 0.03, `${k}: ink on white`); }
  // Darker in, more ink out.
  for (const k of ["pt_flowfield", "pt_tsp", "pt_stringart", "pm_xerox", "pm_lino"]) {
    const a = flat(160, 120, 60), b = flat(160, 120, 200); run(k, a, 160, 120); run(k, b, 160, 120);
    assert(inkOf(a) > inkOf(b) + 0.1, `${k}: dark ${inkOf(a).toFixed(2)} vs light ${inkOf(b).toFixed(2)}`);
  }
  const lino = busy(96, 64); run("pm_lino", lino, 96, 64); assert(new Set(Array.from({ length: lino.length / 4 }, (_, i) => lino[i * 4])).size === 2, "lino-cut: not just ink and paper");
  const sa = busy(160, 120); run("pt_stringart", sa, 160, 120); assert.deepStrictEqual(px(sa, 160, 0, 0), [245, 241, 232], "string art: thread outside the circle");
  const st = flat(64, 48, 255); run("ss_stitch", st, 64, 48, { pal: null }); for (let i = 0; i < st.length; i += 4) assert(st[i] <= 234, "cross-stitch: stitches on white");
  // At 0% these leave the picture exactly as it was.
  for (const k of ["pm_fluted", "op_heathaze"]) { const a = busy(96, 64), a0 = Uint8ClampedArray.from(a); run(k, a, 96, 64, { str: 0 }); assert(same(a, a0), `${k} at 0% changed the picture`); }
  // Tilt-shift: the top is blurred, the sharp band is not.
  { const w = 96, h = 64, d = busy(w, h); run("op_tiltshift", d, w, h); const rough = (y) => { let s = 0; for (let x = 0; x < w - 1; x++) s += Math.abs(d[(y * w + x) * 4 + 1] - d[(y * w + x + 1) * 4 + 1]); return s; };
    assert(rough(2) < rough(Math.round(h * 0.58)) * 0.5, "tilt-shift: the top isn't blurrier than the sharp band"); }
}

// 16. Fish-finder sonar: a shape echoes red on top over navy water, whether it is dark on light or light on
// dark; the seabed is red along the bottom; a flat picture at 0% shows nothing but water above the seabed.
{
  const px = (d, w, x, y) => [...d.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)];
  for (const [ink, paper] of [[20, 245], [245, 20]]) {
    const w = 200, h = 160, d = img(w, h, (x, y) => (x >= 60 && x < 140 && y >= 30 && y < 80 ? [ink, ink, ink] : [paper, paper, paper])); run("hw_sonar", d, w, h);
    const top = px(d, w, 100, 34), water = px(d, w, 10, 10), bed = px(d, w, 100, h - 3);
    assert(top[0] > 90 && top[0] > 2 * top[1] && top[0] > 2 * top[2], `sonar (${ink} on ${paper}): the shape's top should echo red to maroon, got ${top}`);
    assert(water[2] > water[0] && water[0] < 40, `sonar (${ink} on ${paper}): the water should be navy, got ${water}`);
    assert(bed[0] > 90 && bed[2] < 60, `sonar (${ink} on ${paper}): no seabed, got ${bed}`);
  }
  const w = 120, h = 90, d = img(w, h, () => [128, 128, 128]); run("hw_sonar", d, w, h, { str: 0 });
  for (let y = 0; y < h * 0.7; y++) for (let x = 0; x < w; x++) assert(px(d, w, x, y)[0] < 40, `sonar: an echo in empty water at ${x}, ${y}`);
}

// 17. Woven tapestry: with no relief, only thread colours; a colour between two threads comes out as both,
//     about half each (the flecks); with no palette, at most 8 threads; the grooves run diagonally, one thread
//     further along each row; a line one thread wide survives (the colour changes at every cross thread).
{
  const w = 120, h = 90, RB = [[200, 30, 30], [30, 30, 200]], keys = (d) => { const s = new Set(); for (let i = 0; i < d.length; i += 4) s.add(`${d[i]},${d[i + 1]},${d[i + 2]}`); return s; };
  let d = img(w, h, () => [115, 30, 115]); run("ss_weave", d, w, h, { str: 0, pal: RB });
  const ks = keys(d); let red = 0; for (let i = 0; i < d.length; i += 4) red += d[i] === 200;
  assert.deepStrictEqual([...ks].sort(), ["200,30,30", "30,30,200"], "weave: thread colours only, both mixed in");
  assert(Math.abs(red / (w * h) - 0.5) < 0.1, `weave: half-way colour gives ${((100 * red) / (w * h)).toFixed(0)}% red`);
  d = busy(w, h); run("ss_weave", d, w, h, { str: 0, pal: undefined });
  assert(keys(d).size <= 8, `weave: ${keys(d).size} thread colours with no palette`);
  d = img(w, h, () => [150, 150, 150]); run("ss_weave", d, w, h, { str: 1, pal: [[150, 150, 150]] }); // p 6: threads 3 px, a twill period 12 px
  const groove = (y) => { let best = 0; for (let x = 0; x < 12; x++) if (d[(y * w + x) * 4] < d[(y * w + best) * 4]) best = x; return best; };
  for (let row = 0; row < 5; row++) assert.strictEqual((groove(row * 3 + 1) - groove(0 * 3 + 1) + 120) % 12, (row * 3) % 12, `weave: groove of row ${row} not one thread further along`);
  d = img(w, h, (x) => (x >= 30 && x < 33 ? [0, 0, 0] : [255, 255, 255])); run("ss_weave", d, w, h, { str: 0, pal: BW });
  for (let y = 0; y < h; y++) assert.strictEqual(d[(y * w + 31) * 4], 0, `weave: one-thread line lost at row ${y}`);
}

// 18. Lithophane: lit from behind, a lighter picture glows brighter (thinner plate) and the colour runs from deep
//     amber to warm white; unlit (Intensity 0) it is a near-white relief with no amber; a flat picture is fine.
{
  const w = 120, h = 40, lum = (p) => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
  const px = (d, x, y) => [...d.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)];
  let d = img(w, h, (x) => [Math.round((x / (w - 1)) * 255), Math.round((x / (w - 1)) * 255), Math.round((x / (w - 1)) * 255)]);
  run("pm_litho", d, w, h, { str: 1, p: 1, pal: undefined });
  for (let x = 10; x < w; x += 10) assert(lum(px(d, x, 20)) >= lum(px(d, x - 10, 20)) - 1, `litho: glow not rising at x ${x}`);
  const dark = px(d, 2, 20), light = px(d, w - 3, 20);
  assert(dark[0] > dark[1] && dark[1] > dark[2] && lum(dark) < 70, `litho: thick plate should be deep amber, got ${dark}`);
  assert(lum(light) > 235, `litho: thin plate should glow near white, got ${light}`);
  d = img(w, h, (x) => (x < w / 2 ? [0, 0, 0] : [255, 255, 255])); run("pm_litho", d, w, h, { str: 0, p: 6, pal: undefined });
  for (const x of [10, 100]) { const c = px(d, x, 20); assert(lum(c) > 200 && c[0] - c[2] < 20, `litho unlit: not a white relief at x ${x}: ${c}`); }
  d = img(w, h, () => [128, 128, 128]); run("pm_litho", d, w, h, { str: 0.8, p: 6, pal: undefined });
  for (let i = 0; i < d.length; i++) assert(Number.isFinite(d[i]), "litho: flat picture gave NaN");
}

// 19. The picture's main colours: a small but different colour keeps its own (green dots on a red and yellow badge
//     came out blue, red and yellow one orange, when started from evenly spaced tones).
{
  const w = 200, h = 100, d = img(w, h, (x, y) => (Math.hypot(x - 20, y - 20) < 6 ? [30, 140, 70] : x < 70 ? [200, 30, 45] : x < 120 ? [245, 180, 20] : [255, 255, 255]));
  const pal = L.mainColours(d, 4), near = (c) => Math.min(...pal.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
  for (const c of [[30, 140, 70], [200, 30, 45], [245, 180, 20], [255, 255, 255]]) assert(near(c) < 20, `main colours lost ${c}: got ${JSON.stringify(pal)}`);
}

// 20. Distressed print: worn holes are see-through (white underneath), more of them at a higher Intensity; the ink
//     left is the picture a little faded, never darker.
{
  const w = 120, h = 90, holes = (str) => { const d = img(w, h, () => [200, 30, 30]); run("ss_distress", d, w, h, { str, pal: undefined }); let n = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] === 0) { n++; assert.deepStrictEqual([d[i], d[i + 1], d[i + 2]], [255, 255, 255], "distress: a hole is not white"); } else { assert.strictEqual(d[i + 3], 255, "distress: half see-through"); assert(d[i] >= 200 && d[i] <= 215 && d[i + 1] >= 30 && d[i + 1] <= 80, `distress: ink not lightly faded: ${d[i]},${d[i + 1]}`); } }
    return n / (w * h); };
  const lo = holes(0.2), hi = holes(1);
  assert(lo > 0.02 && hi > lo + 0.15 && hi < 0.7, `distress: worn ${(100 * lo).toFixed(0)}% at 20%, ${(100 * hi).toFixed(0)}% at 100%`);
}

// 21. Index separations: only spot colours, 3 at the lowest Intensity, up to 8 at the highest, or the palette's;
//     square dots (Scale 6: 2 x 2 px), each one colour.
{
  const w = 120, h = 90, cols = (d) => { const s = new Set(); for (let i = 0; i < d.length; i += 4) s.add(`${d[i]},${d[i + 1]},${d[i + 2]}`); return s; };
  let d = busy(w, h); run("ss_index", d, w, h, { str: 0, pal: undefined }); assert(cols(d).size <= 3, `index: ${cols(d).size} colours at 1%`);
  d = busy(w, h); run("ss_index", d, w, h, { str: 1, pal: undefined }); assert(cols(d).size > 3 && cols(d).size <= 8, `index: ${cols(d).size} colours at 100%`);
  d = busy(w, h); run("ss_index", d, w, h, { str: 1, pal: BW }); assert(only(d, [0, 255]), "index: not the palette's colours");
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4, j = i + 4, k = i + w * 4; assert(d[i] === d[j] && d[i] === d[k], `index: dot at ${x}, ${y} not one colour`); }
}

// 22. Embroidery: a narrow shape is satin, stitched across (a tall bar gets level stitches); a wide area is tatami
//     fill in straight rows at its colour's angle (45 degrees for the first); the thread keeps its colour.
{
  const w = 120, h = 120, step = (d, x, y, dx, dy) => Math.abs(d[(y * w + x) * 4] - d[((y + dy) * w + x + dx) * 4]);
  let d = img(w, h, (x) => (x >= 54 && x < 66 ? [40, 60, 200] : [250, 250, 250])); run("ss_satin", d, w, h, { str: 1, pal: undefined });
  let along = 0, across = 0; for (let y = 20; y < 100; y++) for (let x = 56; x < 63; x++) { along += step(d, x, y, 1, 0); across += step(d, x, y, 0, 1); }
  assert(along * 1.5 < across, `satin: stitches not across the bar (${along} along, ${across} across)`);
  for (let y = 20; y < 100; y++) { const i = (y * w + 60) * 4; assert(d[i + 2] > d[i] + 40, `satin: blue thread lost its colour at row ${y}`); }
  d = img(w, h, () => [150, 150, 150]); run("ss_satin", d, w, h, { str: 1, pal: [[150, 150, 150]] });
  let diag = 0, anti = 0; for (let y = 10; y < 100; y++) for (let x = 10; x < 100; x++) { diag += step(d, x, y, 1, 1); anti += step(d, x + 1, y, -1, 1); }
  assert(diag * 1.5 < anti, `satin: no 45 degree stitches on a plain area (${diag} vs ${anti})`);
}

// 23. Knitted jumper: one yarn colour per stitch from the palette; near 1% a flat stitch chart, at 100% the same V
//     stitch in every stitch (Scale 6: 8 x 6 px), its gaps darker than its legs.
{
  const w = 96, h = 72, Y = [[200, 40, 40], [240, 240, 230]];
  let d = img(w, h, (x) => (x < 48 ? [200, 40, 40] : [240, 240, 230])); run("ss_knit", d, w, h, { str: 0, pal: Y });
  assert(only(d, [200, 40, 240, 230]), "knit: flat chart not in the yarn colours");
  d = img(w, h, () => [240, 240, 230]); run("ss_knit", d, w, h, { str: 1, pal: Y });
  const col = (x) => { let s = 0; for (let y = 0; y < h; y++) s += d[(y * w + x) * 4]; return s / h; };
  for (let x = 0; x < w - 8; x++) assert(Math.abs(col(x) - col(x + 8)) < 6, `knit: stitch at column ${x} differs from the next`);
  const prof = Array.from({ length: 8 }, (_, x) => col(x));
  assert(Math.min(...prof) < Math.max(...prof) * 0.75, `knit: no V shape across a stitch: ${prof.map(Math.round)}`);
}

// 24. Puff print: inked parts stand up lit from the top left (that edge brighter than the bottom right one) with a
//     shadow on the garment to the bottom right; white far from the ink stays white.
{
  const w = 80, h = 80, lum = (x, y) => { const i = (y * w + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
  const d = img(w, h, (x, y) => (x >= 25 && x < 55 && y >= 25 && y < 55 ? [30, 60, 150] : [255, 255, 255])); run("ss_puff", d, w, h, { str: 1, pal: undefined });
  assert(lum(27, 40) > lum(52, 40) + 15 && lum(40, 27) > lum(40, 52) + 15, `puff: not lit from the top left (${lum(27, 40)} vs ${lum(52, 40)})`);
  assert(lum(57, 57) < lum(23, 23) - 15, `puff: no shadow to the bottom right (${lum(57, 57)} vs ${lum(23, 23)})`);
  assert(lum(5, 5) > 250, "puff: the garment far from the ink is not white");
}

// 25. The 58 shop effects (Dec 2026). Stickers, patches, pins and stamps cut themselves out: see-through in the
//     corners round a logo, solid in its middle, and only effects listed in OWN_ALPHA may do that.
{
  const w = 96, h = 72, logo = () => img(w, h, (x, y) => (Math.hypot(x - 48, y - 36) < 22 ? [200, 30, 30] : [255, 255, 255]));
  for (const k of ["mk_sticker", "ss_patch", "ss_pvc", "ss_pin", "mk_leather"]) {
    const d = logo(); run(k, d, w, h, { pal: undefined });
    assert(L.OWN_ALPHA.has(k), `${k}: makes its own see-through but is not in OWN_ALPHA`);
    assert(d[3] < 30 && d[(h * w - 1) * 4 + 3] < 30, `${k}: a corner is not see-through (${d[3]})`);
    assert.strictEqual(d[(36 * w + 48) * 4 + 3], 255, `${k}: the middle is not solid`);
  }
  // the line art is one ink (black on white with the black & white palette), with more ink on a darker picture
  for (const k of ["pt_spiral", "pt_wavy", "pat_heart", "pat_star", "pt_words", "pt_dots"]) {
    const ink = (v) => { const d = img(w, h, (x, y) => (Math.hypot(x - 48, y - 36) < 20 ? [v, v, v] : [255, 255, 255])); run(k, d, w, h); let s = 0;
      for (let i = 0; i < d.length; i += 4) { assert(d[i] === d[i + 1] && d[i] === d[i + 2], `${k}: not one ink`); s += 255 - d[i]; } return s; };
    if (k !== "pt_dots") assert(ink(20) > ink(160) * 1.15, `${k}: a darker picture does not take more ink`);
    else ink(20);
  }
  // the word portrait writes the typed word: another word draws differently, and a word with no drawable letters falls back to SC PRINTS
  const word = (text) => { const d = greyRamp(w, h); run("pt_words", d, w, h, { text }); return d; };
  assert.notDeepStrictEqual(word("HELLO"), word("SC PRINTS"), "word portrait: the typed word is ignored");
  assert.deepStrictEqual(word("@@@"), word(undefined), "word portrait: no fallback for a word it cannot draw");
  assert.deepStrictEqual(word("sc prints"), word("SC PRINTS"), "word portrait: small letters are not drawn as capitals");
  // paint by numbers: the key along the bottom shows every palette colour
  const P = [[200, 40, 40], [40, 160, 60], [40, 60, 200]], d = img(160, 120, (x) => P[Math.min(2, (x / 54) | 0)]); run("ss_pbn", d, 160, 120, { pal: P });
  for (const c of P) { let hit = false; for (let k = 160 * 100; k < 160 * 120 && !hit; k++) hit = d[k * 4] === c[0] && d[k * 4 + 1] === c[1] && d[k * 4 + 2] === c[2]; assert(hit, `paint by numbers: ${c} missing from the key`); }
}

// 26. RGB light dots (182): black stays dark; white becomes separate red, green and blue dots (each colour leads
//     somewhere); a red picture lights only red dots.
{
  const w = 90, h = 90, mean = (d, c) => { let t = 0; for (let i = c; i < d.length; i += 4) t += d[i]; return t / (w * h); };
  let d = img(w, h, () => [0, 0, 0]); run("pat_rgb", d, w, h, { str: 1 });
  assert(Math.max(mean(d, 0), mean(d, 1), mean(d, 2)) < 3, "RGB light dots: black is not dark");
  d = img(w, h, () => [255, 255, 255]); run("pat_rgb", d, w, h, { str: 1 });
  for (let c = 0; c < 3; c++) { let lead = 0; for (let i = 0; i < d.length; i += 4) if (d[i + c] > 1.6 * d[i + (c + 1) % 3] && d[i + c] > 1.6 * d[i + (c + 2) % 3] && d[i + c] > 150) lead++;
    assert(lead > w * h * 0.05, `RGB light dots: no ${["red", "green", "blue"][c]} dots on white (${lead})`); }
  d = img(w, h, () => [220, 0, 0]); run("pat_rgb", d, w, h, { str: 1 });
  assert(mean(d, 0) > 3 * mean(d, 1) && mean(d, 0) > 3 * mean(d, 2), `RGB light dots: a red picture lights other colours (${mean(d, 0) | 0}, ${mean(d, 1) | 0}, ${mean(d, 2) | 0})`);
}

console.log("dither-lab: all checks passed");
