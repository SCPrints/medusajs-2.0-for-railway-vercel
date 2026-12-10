// SC Dither Lab: pure pixel maths, no DOM. Used by index.html (window.DitherLab) and the
// Node self-check (dither-lab.check.js). Images are RGBA bytes (Uint8ClampedArray), row by row.
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DitherLab = api;
})(this, function () {
  "use strict";

  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const lumOf = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

  function closestColor(r, g, b, pal) {
    if (!pal) return [r, g, b];
    let best = pal[0], minD = Infinity;
    for (let i = 0; i < pal.length; i++) {
      const dr = r - pal[i][0], dg = g - pal[i][1], db = b - pal[i][2], d = dr * dr + dg * dg + db * db;
      if (d < minD) { minD = d; best = pal[i]; }
    }
    return best;
  }

  // ---- Error diffusion. [dx, dy, weight] / div.
  const KERNELS = {
    ed_floyd: { div: 16, k: [[1,0,7],[-1,1,3],[0,1,5],[1,1,1]] },
    ed_atkinson: { div: 8, k: [[1,0,1],[2,0,1],[-1,1,1],[0,1,1],[1,1,1],[0,2,1]] },
    ed_jjn: { div: 48, k: [[1,0,7],[2,0,5],[-2,1,3],[-1,1,5],[0,1,7],[1,1,5],[2,1,3],[-2,2,1],[-1,2,3],[0,2,5],[1,2,3],[2,2,1]] },
    ed_stucki: { div: 42, k: [[1,0,8],[2,0,4],[-2,1,2],[-1,1,4],[0,1,8],[1,1,4],[2,1,2],[-2,2,1],[-1,2,2],[0,2,4],[1,2,2],[2,2,1]] },
    ed_burkes: { div: 32, k: [[1,0,8],[2,0,4],[-2,1,2],[-1,1,4],[0,1,8],[1,1,4],[2,1,2]] },
    ed_sierra: { div: 32, k: [[1,0,5],[2,0,3],[-2,1,2],[-1,1,4],[0,1,5],[1,1,4],[2,1,2],[-1,2,2],[0,2,3],[1,2,2]] },
    ed_sierra2: { div: 16, k: [[1,0,4],[2,0,3],[-2,1,1],[-1,1,2],[0,1,3],[1,1,2],[2,1,1]] },
    ed_sierralite: { div: 4, k: [[1,0,2],[-1,1,1],[0,1,1]] },
    ed_falsefloyd: { div: 8, k: [[1,0,3],[0,1,3],[1,1,2]] },
    ed_shiaufan1: { div: 8, k: [[1,0,4],[-2,1,1],[-1,1,1],[0,1,2]] },
    ed_shiaufan2: { div: 16, k: [[1,0,8],[-3,1,1],[-2,1,1],[-1,1,2],[0,1,4]] },
    ed_fan: { div: 16, k: [[1,0,7],[-2,1,1],[-1,1,3],[0,1,5]] },
    ed_stevenson: { div: 200, k: [[2,0,32],[-3,1,12],[-1,1,26],[1,1,30],[3,1,16],[-2,2,12],[0,2,26],[2,2,12],[-3,3,5],[-1,3,12],[1,3,12],[3,3,5]] },
    ed_serpentine: { div: 16, serp: true, k: [[1,0,7],[-1,1,3],[0,1,5],[1,1,1]] },
    ed_random_ed: { div: 16, rand: true, k: [[1,0,7],[-1,1,3],[0,1,5],[1,1,1]] },
  };

  // d = RGBA bytes, changed in place. str 0..1 = Intensity. random = () => 0..1 (Stochastic only).
  // The value carried into each pixel is clamped to 0-255 before it is matched to the palette. Without
  // that, a colour the palette can't make (red against black & white) piles up error with no limit, and
  // the pile leaked out as rainbow smears whenever Intensity was under 100%.
  function diffuse(d, w, h, kern, pal, str, random) {
    const buf = new Float32Array(d);
    for (let y = 0; y < h; y++) {
      const rev = kern.serp && (y & 1);
      for (let xi = 0; xi < w; xi++) {
        const x = rev ? w - 1 - xi : xi, idx = (y * w + x) * 4;
        const or = clamp(buf[idx]), og = clamp(buf[idx + 1]), ob = clamp(buf[idx + 2]);
        const [nr, ng, nb] = closestColor(or, og, ob, pal);
        // Under 100% the dot is mixed with the original pixel (d, not yet written), never the error-carried
        // value: that drifts per channel, and a plain grey wall came out yellow and pink at 80%.
        d[idx] += (nr - d[idx]) * str; d[idx + 1] += (ng - d[idx + 1]) * str; d[idx + 2] += (nb - d[idx + 2]) * str;
        const er = or - nr, eg = og - ng, eb = ob - nb, jitter = kern.rand ? 0.6 + random() * 0.8 : 1;
        for (let j = 0; j < kern.k.length; j++) {
          const nx = x + (rev ? -kern.k[j][0] : kern.k[j][0]), ny = y + kern.k[j][1];
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            const ni = (ny * w + nx) * 4, wt = (kern.k[j][2] / kern.div) * jitter;
            buf[ni] += er * wt; buf[ni + 1] += eg * wt; buf[ni + 2] += eb * wt;
          }
        }
      }
    }
  }

  // ---- Print size.
  const printPx = (cm, dpi) => Math.max(1, Math.round((cm / 2.54) * dpi));

  // ---- Ink per plate, 0 = none .. 1 = solid, one value per pixel.
  // mono: one black plate from the darkness. cmyk: K = 1 - brightest channel, C/M/Y = what is left
  // (C = (1 - R - K) / (1 - K)), so a grey prints as black only and the four plates multiply back to the picture.
  const INKS = { cyan: [0, 174, 239], magenta: [236, 0, 140], yellow: [255, 242, 0], black: [35, 31, 32] };
  const CMYK_ANGLES = { cyan: 15, magenta: 75, yellow: 0, black: 45 };

  function plates(d, n, mode) {
    if (mode === "mono") {
      const k = new Float32Array(n);
      for (let i = 0; i < n; i++) k[i] = 1 - lumOf(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) / 255;
      return { black: k };
    }
    const out = { cyan: new Float32Array(n), magenta: new Float32Array(n), yellow: new Float32Array(n), black: new Float32Array(n) };
    for (let i = 0; i < n; i++) {
      const r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255, k = 1 - Math.max(r, g, b);
      out.black[i] = k;
      if (k < 1) { out.cyan[i] = (1 - r - k) / (1 - k); out.magenta[i] = (1 - g - k) / (1 - k); out.yellow[i] = (1 - b - k) / (1 - k); }
    }
    return out;
  }

  // ---- Halftone screen. Dots sit on a square grid of cells (cell = ppi / lpi output px) turned by the angle.
  // Round dots: the radius that gives the wanted ink coverage, counting the overlap once neighbouring dots
  // touch (past ~78%). Worked out once by sampling one cell: tone (1024 steps) -> radius in cell widths.
  const R_LUT = (() => {
    const N = 256, S = 96, rMax = Math.SQRT1_2, cov = new Float32Array(N + 1);
    for (let k = 0; k <= N; k++) {
      const r2 = (k / N * rMax) ** 2;
      let inside = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const px = (sx + 0.5) / S - 0.5, py = (sy + 0.5) / S - 0.5;
        const qx = px < 0 ? px + 1 : px - 1, qy = py < 0 ? py + 1 : py - 1; // nearest neighbouring centres
        if (px * px + py * py < r2 || qx * qx + py * py < r2 || px * px + qy * qy < r2 || qx * qx + qy * qy < r2) inside++;
      }
      cov[k] = inside / (S * S);
    }
    const M = 1024, lut = new Float32Array(M + 1);
    let k = 0;
    for (let t = 0; t <= M; t++) {
      const want = t / M;
      while (k < N && cov[k] < want) k++;
      const lo = k ? cov[k - 1] : 0, f = k && cov[k] > lo ? (want - lo) / (cov[k] - lo) : 0;
      lut[t] = ((k ? k - 1 : 0) + (k ? f : 0)) / N * rMax;
    }
    lut[M] = rMax + 1e-3; // solid
    return lut;
  })();
  const radiusFor = (t) => R_LUT[Math.round(Math.min(1, Math.max(0, t)) * 1024)];

  // tone: Float32Array 0..1 at gw x gh (the effect result). Output is W x H px (print size).
  // Returns the cell lattice: per cell the dot size (round: radius, line: thickness, both in px).
  function screen(tone, gw, gh, W, H, o) {
    const c = o.ppi / o.lpi, th = (o.angle * Math.PI) / 180, cs = Math.cos(th), sn = Math.sin(th);
    let umin = Infinity, umax = -Infinity, vmin = Infinity, vmax = -Infinity;
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) {
      const u = x * cs + y * sn, v = -x * sn + y * cs;
      umin = Math.min(umin, u); umax = Math.max(umax, u); vmin = Math.min(vmin, v); vmax = Math.max(vmax, v);
    }
    const i0 = Math.floor(umin / c) - 1, j0 = Math.floor(vmin / c) - 1;
    const ni = Math.ceil(umax / c) - i0 + 2, nj = Math.ceil(vmax / c) - j0 + 2, size = new Float32Array(ni * nj);
    const sx = gw / W, sy = gh / H, line = o.shape === "line";
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
      const u = (i + i0 + 0.5) * c, v = (j + j0 + 0.5) * c;
      const x = (u * cs - v * sn) * sx - 0.5, y = (u * sn + v * cs) * sy - 0.5; // cell centre in tone pixels
      if (x < -0.5 || y < -0.5 || x > gw - 0.5 || y > gh - 0.5) continue; // off the picture: no ink
      const x0 = Math.max(0, Math.min(gw - 1, Math.floor(x))), y0 = Math.max(0, Math.min(gh - 1, Math.floor(y)));
      const x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), fx = Math.max(0, x - x0), fy = Math.max(0, y - y0);
      const t = (tone[y0 * gw + x0] * (1 - fx) + tone[y0 * gw + x1] * fx) * (1 - fy) + (tone[y1 * gw + x0] * (1 - fx) + tone[y1 * gw + x1] * fx) * fy;
      size[j * ni + i] = line ? Math.min(1, Math.max(0, t)) * c : radiusFor(t) * c;
    }
    return { c, angle: o.angle, cs, sn, i0, j0, ni, nj, size, line, W, H };
  }

  // Ink mask (1 = ink) for the whole W x H output.
  function screenMask(s) {
    const { c, cs, sn, i0, j0, ni, nj, size, line, W, H } = s, m = new Uint8Array(W * H);
    const at = (i, j) => (i < 0 || j < 0 || i >= ni || j >= nj ? 0 : size[j * ni + i]);
    for (let y = 0; y < H; y++) {
      // test each pixel's centre, as an SVG renderer does, so the PNG and the SVG hold the same dots
      let u = 0.5 * cs + (y + 0.5) * sn, v = -0.5 * sn + (y + 0.5) * cs;
      for (let x = 0; x < W; x++, u += cs, v -= sn) {
        const gu = u / c, gv = v / c, ci = Math.floor(gu), cj = Math.floor(gv), i = ci - i0, j = cj - j0;
        if (line) { if (Math.abs(gv - cj - 0.5) * c < at(i, j) / 2) m[y * W + x] = 1; continue; }
        const fu = gu - ci - 0.5, fv = gv - cj - 0.5, di = fu < 0 ? -1 : 1, dj = fv < 0 ? -1 : 1;
        const du = fu * c, dv = fv * c, du2 = (fu - di) * c, dv2 = (fv - dj) * c;
        let r = at(i, j);
        if (du * du + dv * dv < r * r) { m[y * W + x] = 1; continue; }
        r = at(i + di, j); if (du2 * du2 + dv * dv < r * r) { m[y * W + x] = 1; continue; }
        r = at(i, j + dj); if (du * du + dv2 * dv2 < r * r) { m[y * W + x] = 1; continue; }
        r = at(i + di, j + dj); if (du2 * du2 + dv2 * dv2 < r * r) m[y * W + x] = 1;
      }
    }
    return m;
  }

  // The same dots as SVG shapes, in output px, inside a group turned by the screen angle.
  function screenSvg(s, fill, id, attrs = "") {
    const { c, i0, j0, ni, nj, size, line, angle } = s, parts = [];
    const f = (n) => +n.toFixed(2);
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
      const z = size[j * ni + i];
      if (z <= 0.05) continue;
      const u = (i + i0 + 0.5) * c, v = (j + j0 + 0.5) * c;
      parts.push(line ? `<rect x="${f(u - c / 2)}" y="${f(v - z / 2)}" width="${f(c)}" height="${f(z)}"/>`
        : `<circle cx="${f(u)}" cy="${f(v)}" r="${f(z)}"/>`);
    }
    return `<g id="${id}" fill="${fill}" clip-path="url(#page)"${attrs}><g transform="rotate(${angle})">${parts.join("")}</g></g>`;
  }

  // ---- Pixel result as vectors: every dark pixel (darker than mid grey) as part of one black shape.
  // Rows of dark pixels become rectangles; identical rectangles in the rows below are merged into one.
  function tracePath(d, w, h) {
    let open = new Map(), out = [];
    const close = (r) => out.push(`M${r.x0} ${r.y}h${r.x1 - r.x0}v${r.h}h${r.x0 - r.x1}z`);
    for (let y = 0; y < h; y++) {
      const next = new Map();
      for (let x = 0; x < w; ) {
        if (lumOf(d[(y * w + x) * 4], d[(y * w + x) * 4 + 1], d[(y * w + x) * 4 + 2]) >= 128) { x++; continue; }
        const x0 = x;
        while (x < w && lumOf(d[(y * w + x) * 4], d[(y * w + x) * 4 + 1], d[(y * w + x) * 4 + 2]) < 128) x++;
        const key = x0 * 65536 + x, r = open.get(key);
        if (r) { r.h++; open.delete(key); next.set(key, r); } else next.set(key, { x0, x1: x, y, h: 1 });
      }
      for (const r of open.values()) close(r);
      open = next;
    }
    for (const r of open.values()) close(r);
    return out.join("");
  }

  function svgDoc(W, H, widthCm, body) {
    const hCm = (widthCm * H) / W;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${+widthCm.toFixed(3)}cm" height="${+hCm.toFixed(3)}cm" viewBox="0 0 ${W} ${H}">` +
      `<defs><clipPath id="page"><rect width="${W}" height="${H}"/></clipPath></defs>${body}</svg>`;
  }

  // ---- PNG bytes with the print resolution stored in them (a pHYs chunk after the header), so print
  // software opens the file at its real size. Copied from scripts/edge-cleaner/edge-clean.js (withPrintSize).
  function withPrintSize(png, ppi) {
    var ppm = Math.round(ppi / 0.0254), c = new Uint8Array(21), v = new DataView(c.buffer), crc = 0xffffffff, i, k;
    v.setUint32(0, 9); c.set([112, 72, 89, 115], 4); v.setUint32(8, ppm); v.setUint32(12, ppm); c[16] = 1;
    for (i = 4; i < 17; i++) { crc ^= c[i]; for (k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1; }
    v.setUint32(17, (crc ^ 0xffffffff) >>> 0);
    var src = new DataView(png.buffer, png.byteOffset, png.byteLength), cut = null;
    for (var o = 33; o + 12 <= png.length; o += 12 + src.getUint32(o)) {
      var type = String.fromCharCode(png[o + 4], png[o + 5], png[o + 6], png[o + 7]);
      if (type === "pHYs") cut = [o, o + 12 + src.getUint32(o)];
      if (type === "IDAT" || cut) break;
    }
    var rest = cut ? png.length - (cut[1] - cut[0]) : png.length, out = new Uint8Array(rest + 21);
    out.set(png.subarray(0, 33)); out.set(c, 33);
    if (cut) { out.set(png.subarray(33, cut[0]), 54); out.set(png.subarray(cut[1]), 54 + cut[0] - 33); }
    else out.set(png.subarray(33), 54);
    return out;
  }

  // ======== More effects (added Dec 2026). Each is fn(d, w, h, o) and changes the RGBA bytes d in place.
  // o = { str: Intensity 0..1, p: Scale 1..24, pal: palette ([[r,g,b], ...] or null), rand: () => 0..1 }.
  // The page passes a seeded rand (rng), so an effect draws the same every time.

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const seedOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lumArr = (d, n) => { const L = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = lumOf(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); return L; };
  const ramp = (stops, t) => { // colour at t (0..1) along [[t, [r,g,b]], ...]
    let k = 1; while (k < stops.length - 1 && stops[k][0] < t) k++;
    const [t0, a] = stops[k - 1], [t1, b] = stops[k], f = c01((t - t0) / (t1 - t0 || 1));
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  };
  // Bilinear sample of channel c at (x, y), edges clamped.
  function sample(src, w, h, x, y, c) {
    x = x < 0 ? 0 : x > w - 1 ? w - 1 : x; y = y < 0 ? 0 : y > h - 1 ? h - 1 : y;
    const x0 = x | 0, y0 = y | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
    const a = src[(y0 * w + x0) * 4 + c], b = src[(y0 * w + x1) * 4 + c], e = src[(y1 * w + x0) * 4 + c], f = src[(y1 * w + x1) * 4 + c];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (e * (1 - fx) + f * fx) * fy;
  }

  // Blur of one channel (Float32Array, w x h), edges clamped, separate x and y amounts. Exact Gaussian up to
  // sigma 4; past that, three box blurs (the same shape, and fast at any size).
  function blur1(src, dst, w, h, sigma, horiz) {
    const len = horiz ? w : h, lines = horiz ? h : w, step = horiz ? 1 : w;
    const at = (base, i) => src[base + (i < 0 ? 0 : i >= len ? len - 1 : i) * step];
    if (sigma <= 4) {
      const r = Math.ceil(sigma * 3), k = new Float32Array(2 * r + 1); let s = 0;
      for (let i = -r; i <= r; i++) s += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
      for (let l = 0; l < lines; l++) {
        const base = horiz ? l * w : l;
        for (let i = 0; i < len; i++) { let a = 0; for (let j = -r; j <= r; j++) a += at(base, i + j) * k[j + r]; dst[base + i * step] = a / s; }
      }
      return;
    }
    const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2)), inv = 1 / (2 * r + 1);
    let a = src, b = new Float32Array(src.length);
    for (let pass = 0; pass < 3; pass++) {
      const out = pass === 2 ? dst : b;
      for (let l = 0; l < lines; l++) {
        const base = horiz ? l * w : l; let acc = 0;
        for (let i = -r; i <= r; i++) acc += a[base + (i < 0 ? 0 : i >= len ? len - 1 : i) * step];
        for (let i = 0; i < len; i++) {
          out[base + i * step] = acc * inv;
          acc += a[base + Math.min(len - 1, i + r + 1) * step] - a[base + Math.max(0, i - r) * step];
        }
      }
      a = out; b = pass === 0 ? new Float32Array(src.length) : b;
    }
  }
  function gaussBlur(f, w, h, sx, sy = sx) {
    const tmp = new Float32Array(f.length), out = new Float32Array(f.length);
    if (sx < 0.3) tmp.set(f); else blur1(f, tmp, w, h, sx, true);
    if (sy < 0.3) out.set(tmp); else blur1(tmp, out, w, h, sy, false);
    return out;
  }
  // Smooth random field, mean 0 and spread (standard deviation) 1. sx, sy: blob size in px.
  function noiseField(w, h, sx, sy, rand) {
    const n = w * h, f = new Float32Array(n);
    for (let i = 0; i < n; i++) f[i] = rand() - 0.5;
    const g = gaussBlur(f, w, h, sx, sy); let m = 0, v = 0;
    for (let i = 0; i < n; i++) m += g[i];
    m /= n; for (let i = 0; i < n; i++) v += (g[i] - m) ** 2;
    const k = 1 / Math.sqrt(v / n || 1); for (let i = 0; i < n; i++) g[i] = (g[i] - m) * k;
    return g;
  }
  const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  // ---- Riemersma dither (1998): the error is carried along a Hilbert curve, which visits every pixel
  // without running in rows, so there are no directional streaks. The last 16 errors are remembered,
  // the newest counting fully and the oldest 1/16.
  function edRiemersma(d, w, h, o) {
    const Q = 16, wt = new Float32Array(Q), er = new Float32Array(Q), eg = new Float32Array(Q), eb = new Float32Array(Q);
    for (let j = 0; j < Q; j++) wt[j] = Math.pow(1 / 16, j / (Q - 1)); // wt[j]: the error j steps old
    let N = 1; while (N < w || N < h) N *= 2;
    let head = 0;
    for (let t = 0, total = N * N; t < total; t++) {
      let x = 0, y = 0, q = t; // Hilbert index t -> (x, y)
      for (let s = 1; s < N; s *= 2) {
        const rx = 1 & (q >> 1), ry = 1 & (q ^ rx);
        if (!ry) { if (rx) { x = s - 1 - x; y = s - 1 - y; } const tt = x; x = y; y = tt; }
        x += s * rx; y += s * ry; q >>= 2;
      }
      if (x >= w || y >= h) continue;
      const i = (y * w + x) * 4; let sr = 0, sg = 0, sb = 0;
      for (let j = 0; j < Q; j++) { const k = (head - j + Q) % Q; sr += er[k] * wt[j]; sg += eg[k] * wt[j]; sb += eb[k] * wt[j]; }
      const c = closestColor(clamp(d[i] + sr * o.str), clamp(d[i + 1] + sg * o.str), clamp(d[i + 2] + sb * o.str), o.pal);
      head = (head + 1) % Q; er[head] = d[i] - c[0]; eg[head] = d[i + 1] - c[1]; eb[head] = d[i + 2] - c[2];
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
    }
  }

  // ---- Ostromoukhov dither (SIGGRAPH 2001): serpentine rows, the error goes to three neighbours, with
  // weights that depend on the pixel's tone. Table from the paper's Appendix I: [right, down-left, down]
  // for levels 0..127; level i and 255 - i use the same row.
  const OSTRO = [[13,0,5],[13,0,5],[21,0,10],[7,0,4],[8,0,5],[47,3,28],[23,3,13],[15,3,8],[22,6,11],[43,15,20],[7,3,3],[501,224,211],[249,116,103],[165,80,67],[123,62,49],[489,256,191],[81,44,31],[483,272,181],[60,35,22],[53,32,19],[237,148,83],[471,304,161],[3,2,1],[481,314,185],[354,226,155],[1389,866,685],[227,138,125],[267,158,163],[327,188,220],[61,34,45],[627,338,505],[1227,638,1075],[20,10,19],[1937,1000,1767],[977,520,855],[657,360,551],[71,40,57],[2005,1160,1539],[337,200,247],[2039,1240,1425],[257,160,171],[691,440,437],[1045,680,627],[301,200,171],[177,120,95],[2141,1480,1083],[1079,760,513],[725,520,323],[137,100,57],[2209,1640,855],[53,40,19],[2243,1720,741],[565,440,171],[759,600,209],[1147,920,285],[2311,1880,513],[97,80,19],[335,280,57],[1181,1000,171],[793,680,95],[599,520,57],[2413,2120,171],[405,360,19],[2447,2200,57],[11,10,0],[158,151,3],[178,179,7],[1030,1091,63],[248,277,21],[318,375,35],[458,571,63],[878,1159,147],[5,7,1],[172,181,37],[97,76,22],[72,41,17],[119,47,29],[4,1,1],[4,1,1],[4,1,1],[4,1,1],[4,1,1],[4,1,1],[4,1,1],[4,1,1],[4,1,1],[65,18,17],[95,29,26],[185,62,53],[30,11,9],[35,14,11],[85,37,28],[55,26,19],[80,41,29],[155,86,59],[5,3,2],[5,3,2],[5,3,2],[5,3,2],[5,3,2],[5,3,2],[5,3,2],[5,3,2],[5,3,2],[5,3,2],[5,3,2],[5,3,2],[5,3,2],[305,176,119],[155,86,59],[105,56,39],[80,41,29],[65,32,23],[55,26,19],[335,152,113],[85,37,28],[115,48,37],[35,14,11],[355,136,109],[30,11,9],[365,128,107],[185,62,53],[25,8,7],[95,29,26],[385,112,103],[65,18,17],[395,104,101],[4,1,1]];
  function edOstromoukhov(d, w, h, o) {
    const buf = new Float32Array(d);
    const add = (x, y, er, eg, eb, k) => { if (k && x >= 0 && x < w && y < h) { const j = (y * w + x) * 4; buf[j] += er * k; buf[j + 1] += eg * k; buf[j + 2] += eb * k; } };
    for (let y = 0; y < h; y++) {
      const dir = y & 1 ? -1 : 1;
      for (let xi = 0; xi < w; xi++) {
        const x = dir < 0 ? w - 1 - xi : xi, i = (y * w + x) * 4;
        const lvl = Math.round(lumOf(d[i], d[i + 1], d[i + 2])), row = OSTRO[lvl < 128 ? lvl : 255 - lvl];
        const r = clamp(buf[i]), g = clamp(buf[i + 1]), b = clamp(buf[i + 2]), c = closestColor(r, g, b, o.pal);
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
        const m = o.str / (row[0] + row[1] + row[2]), er = (r - c[0]) * m, eg = (g - c[1]) * m, eb = (b - c[2]) * m;
        add(x + dir, y, er, eg, eb, row[0]); add(x - dir, y + 1, er, eg, eb, row[1]); add(x, y + 1, er, eg, eb, row[2]);
      }
    }
  }

  // ---- Risograph: the picture split into two spot inks, fluorescent pink and teal, that multiply on cream
  // paper, with ink grain and the teal plate printed slightly out of line. Two inks can't make every colour:
  // that limited, fluorescent look is the point.
  const RISO = [[255, 72, 176], [0, 131, 138]], RISO_PAPER = [246, 242, 232];
  const RISO_ABS = [0, 1, 2].map((c) => RISO.map((ink) => -Math.log(Math.max(0.03, ink[c] / 255)))); // [channel][ink]
  const RISO_INV = (() => { // least squares: absorbance per channel -> amount of each ink, (MᵀM)⁻¹Mᵀ
    const M = RISO_ABS, t = (i, j) => M[0][i] * M[0][j] + M[1][i] * M[1][j] + M[2][i] * M[2][j];
    const a = t(0, 0), b = t(0, 1), d = t(1, 1), det = a * d - b * b, inv = [[d / det, -b / det], [-b / det, a / det]];
    return [0, 1].map((k) => [0, 1, 2].map((c) => inv[k][0] * M[c][0] + inv[k][1] * M[c][1]));
  })();
  function prRiso(d, w, h, o) {
    const n = w * h, amt = [0, 1].map(() => new Float32Array(n));
    for (let i = 0; i < n; i++) {
      const A = [0, 1, 2].map((c) => Math.max(0, -Math.log(Math.max(0.03, d[i * 4 + c] / RISO_PAPER[c]))));
      for (let k = 0; k < 2; k++) amt[k][i] = c01(RISO_INV[k][0] * A[0] + RISO_INV[k][1] * A[1] + RISO_INV[k][2] * A[2]);
    }
    const s = o.str, off = [[0, 0], [Math.round(o.p * 0.5), Math.round(o.p * 0.3)]];
    const ink = amt.map((a) => {
      const clump = noiseField(w, h, 2, 2, o.rand), fine = noiseField(w, h, 0.6, 0.6, o.rand), out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = c01(a[i] * (1 + (clump[i] * 0.22 + fine[i] * 0.16) * s) - (fine[i] > 2 ? 0.6 * s : 0));
      return out;
    });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, tot = [0, 0, 0];
      for (let k = 0; k < 2; k++) {
        const sx = x - off[k][0], sy = y - off[k][1];
        if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
        const a = ink[k][sy * w + sx];
        for (let c = 0; c < 3; c++) tot[c] += a * RISO_ABS[c][k];
      }
      for (let c = 0; c < 3; c++) d[i + c] = RISO_PAPER[c] * Math.exp(-tot[c]);
    }
  }

  // ---- Guilloché: wavy lines like banknote engraving, thicker where darker, with a second set crossing
  // them in the darker parts. The tone also bends the waves and changes their rhythm.
  function prGuilloche(d, w, h, o) {
    const s = Math.max(3, o.p), amp = s * 1.1, L = s * 14, ink = [20, 40, 46], paper = [246, 243, 230], n = w * h;
    const dark = lumArr(d, n).map((v) => 1 - v / 255), shape = gaussBlur(dark, w, h, s * 2), weight = gaussBlur(dark, w, h, 1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, g = shape[k];
      const wave = amp * Math.sin((2 * Math.PI * x) / L + g * 2.5), bend = g * s * 1.5;
      const u = (y + wave + bend) / s, v = (y - wave * 0.7 - bend) / s + 0.5;
      const hw = (0.04 + 0.4 * weight[k]) * o.str, hw2 = c01((weight[k] - 0.35) / 0.65) * 0.35 * o.str;
      const on = Math.abs(u - Math.round(u)) < hw || Math.abs(v - Math.round(v)) < hw2;
      const c = on ? ink : paper; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
    }
  }

  // ---- Cyanotype: tones mapped to Prussian blue, highlights blown out to the paper, with paper fibres.
  const CYANO = [[0, [9, 26, 66]], [0.4, [26, 72, 128]], [0.75, [118, 163, 199]], [1, [244, 241, 230]]];
  function prCyanotype(d, w, h, o) {
    const n = w * h, fib = noiseField(w, h, Math.max(1, o.p), 0.6, o.rand), fib2 = noiseField(w, h, 0.6, Math.max(1, o.p * 0.7), o.rand);
    const blot = noiseField(w, h, Math.max(4, w / 30), Math.max(4, w / 30), o.rand);
    for (let i = 0; i < n; i++) {
      const j = i * 4, t = c01((lumOf(d[j], d[j + 1], d[j + 2]) / 255 - 0.06) / 0.82);
      const c = ramp(CYANO, c01(t + ((fib[i] + fib2[i]) * 0.05 + blot[i] * 0.06) * o.str));
      d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2];
    }
  }

  // ---- ZX Spectrum: every 8 x 8 block may hold only two colours from the Spectrum's 8, both normal or
  // both bright. The two that best span the block are kept; Intensity dithers between them.
  const ZX = [215, 255].map((v) => [[0, 0, 0], [0, 0, v], [v, 0, 0], [v, 0, v], [0, v, 0], [0, v, v], [v, v, 0], [v, v, v]]);
  function hwZx(d, w, h, o) {
    const sm = [];
    for (let cy = 0; cy < h; cy += 8) for (let cx = 0; cx < w; cx += 8) {
      sm.length = 0; // the block as 2 x 2 averages: enough to choose the pair, 4x faster
      for (let y = cy; y < Math.min(h, cy + 8); y += 2) for (let x = cx; x < Math.min(w, cx + 8); x += 2) {
        let r = 0, g = 0, b = 0, k = 0;
        for (let yy = y; yy < Math.min(h, y + 2); yy++) for (let xx = x; xx < Math.min(w, x + 2); xx++) { const i = (yy * w + xx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; k++; }
        sm.push(r / k, g / k, b / k);
      }
      let best = Infinity, P = null, Q = null;
      for (const pal of ZX) for (let a = 0; a < 8; a++) for (let b = a; b < 8; b++) {
        const p = pal[a], q = pal[b], vx = q[0] - p[0], vy = q[1] - p[1], vz = q[2] - p[2], l2 = vx * vx + vy * vy + vz * vz;
        let e = 0;
        for (let k = 0; k < sm.length && e < best; k += 3) { // distance to the line between the two colours
          const ux = sm[k] - p[0], uy = sm[k + 1] - p[1], uz = sm[k + 2] - p[2], t = l2 ? c01((ux * vx + uy * vy + uz * vz) / l2) : 0;
          e += (ux - vx * t) ** 2 + (uy - vy * t) ** 2 + (uz - vz * t) ** 2;
        }
        if (e < best) { best = e; P = p; Q = q; }
      }
      const vx = Q[0] - P[0], vy = Q[1] - P[1], vz = Q[2] - P[2], l2 = vx * vx + vy * vy + vz * vz;
      for (let y = cy; y < Math.min(h, cy + 8); y++) for (let x = cx; x < Math.min(w, cx + 8); x++) {
        const i = (y * w + x) * 4, t = l2 ? ((d[i] - P[0]) * vx + (d[i + 1] - P[1]) * vy + (d[i + 2] - P[2]) * vz) / l2 : 0;
        const c = t > 0.5 + ((BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5) * o.str ? Q : P;
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
      }
    }
  }

  // ---- NTSC composite: colour carried at low resolution (smeared sideways), rainbow dot crawl on sharp
  // upright edges and ringing after them, made in YIQ like a real TV signal.
  function hwNtsc(d, w, h, o) {
    const n = w * h, Y = new Float32Array(n), I = new Float32Array(n), Q = new Float32Array(n), s = o.str;
    for (let k = 0; k < n; k++) {
      const r = d[k * 4], g = d[k * 4 + 1], b = d[k * 4 + 2];
      Y[k] = 0.299 * r + 0.587 * g + 0.114 * b; I[k] = 0.596 * r - 0.274 * g - 0.322 * b; Q[k] = 0.211 * r - 0.523 * g + 0.312 * b;
    }
    const sig = Math.max(0.8, o.p * 1.2), Ib = gaussBlur(I, w, h, sig, 0), Qb = gaussBlur(Q, w, h, sig, 0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, at = (dx) => Y[y * w + Math.min(w - 1, Math.max(0, x + dx))];
      const gx = Math.abs(at(1) - at(-1)), ph = ((x + (y & 1) * 2) * Math.PI) / 2; // 4 px subcarrier, flipped each line
      const ci = Ib[k] + Math.cos(ph) * gx * 1.6 * s, cq = Qb[k] + Math.sin(ph) * gx * 1.6 * s;
      const yy = Y[k] + s * (0.45 * (2 * Y[k] - at(-2) - at(2)) / 2 + 0.2 * (at(-3) - at(-5))) + Math.cos(ph) * Math.hypot(Ib[k], Qb[k]) * 0.4 * s;
      const i = k * 4;
      d[i] = yy + 0.956 * ci + 0.621 * cq; d[i + 1] = yy - 0.272 * ci - 0.647 * cq; d[i + 2] = yy - 1.106 * ci + 1.703 * cq;
    }
  }

  // ---- Dot-matrix LCD (Game Boy, Tamagotchi): square pixels in 4 shades with gaps between them, each
  // casting a faint shadow on the olive backing, and a ghost of the pixel to the left. The tones are
  // stretched to the picture's own range and dithered between the 4 shades, like the Game Boy Camera.
  function hwLcd(d, w, h, o) {
    const cell = Math.max(3, o.p), gap = Math.max(1, Math.round(cell / 6)), cw = Math.ceil(w / cell), ch = Math.ceil(h / cell), s = o.str;
    const back = [176, 186, 142], dark = [38, 52, 36], lvl = new Float32Array(cw * ch);
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
      let sum = 0, k = 0;
      for (let y = cy * cell; y < Math.min(h, (cy + 1) * cell); y++) for (let x = cx * cell; x < Math.min(w, (cx + 1) * cell); x++) { const i = (y * w + x) * 4; sum += lumOf(d[i], d[i + 1], d[i + 2]); k++; }
      lvl[cy * cw + cx] = sum / k;
    }
    const sorted = Float32Array.from(lvl).sort(), lo = sorted[Math.floor(lvl.length * 0.02)], hi = sorted[Math.floor(lvl.length * 0.98)];
    for (let k = 0; k < lvl.length; k++) {
      const t = (BAYER4[(((k / cw) | 0) & 3) * 4 + ((k % cw) & 3)] + 0.5) / 16;
      lvl[k] = Math.min(3, Math.floor((1 - c01((lvl[k] - lo) / (hi - lo || 1))) * 3 + t)) / 3;
    }
    const ghost = Float32Array.from(lvl);
    for (let k = 0; k < lvl.length; k++) if (k % cw) ghost[k] = Math.max(lvl[k], lvl[k - 1] * 0.3 * s);
    const inSquare = (x, y) => x >= 0 && y >= 0 && x % cell >= gap && y % cell >= gap ? ghost[((y / cell) | 0) * cw + ((x / cell) | 0)] : -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, sheen = 1 + 0.05 * (1 - (x + y) / (w + h)); // reflective backing, lighter to the top left
      let c = back.map((v) => v * sheen);
      const own = inSquare(x, y);
      if (own >= 0) c = c.map((v, j) => v + (dark[j] - v) * own);
      else { const sh = inSquare(x - 1, y - 1); if (sh > 0) c = c.map((v) => v * (1 - sh * 0.35 * s)); }
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
    }
  }

  // ---- Thermal receipt printer: hard black and white (Atkinson), with burnt and dead columns from the
  // print head, faded bands and rows slipping sideways as the paper feeds.
  function hwThermal(d, w, h, o) {
    const s = o.str, R = o.rand, g = new Uint8ClampedArray(d.length); let shift = 0;
    for (let y = 0; y < h; y++) {
      if (R() < 0.05 * s) shift = Math.round((R() - 0.5) * 4); else if (R() < 0.15) shift = 0;
      for (let x = 0; x < w; x++) {
        const j = (y * w + Math.min(w - 1, Math.max(0, x - shift))) * 4, i = (y * w + x) * 4;
        g[i] = g[i + 1] = g[i + 2] = c01((lumOf(d[j], d[j + 1], d[j + 2]) / 255 - 0.5) * 1.7 + 0.5) * 255; g[i + 3] = 255;
      }
    }
    diffuse(g, w, h, KERNELS.ed_atkinson, [[0, 0, 0], [255, 255, 255]], 1, R);
    const col = new Float32Array(w), dead = new Uint8Array(w), fade = new Float32Array(h);
    for (let k = Math.round((w / 60) * s); k > 0; k--) { const x0 = (R() * w) | 0, a = 0.2 + R() * 0.5; for (let x = x0; x < Math.min(w, x0 + 1 + ((R() * 3) | 0)); x++) col[x] = a; }
    for (let k = Math.round((w / 300) * s); k > 0; k--) dead[(R() * w) | 0] = 1;
    for (let k = Math.round(1 + 3 * s); k > 0; k--) {
      const y0 = R() * h, bh = h * (0.02 + R() * 0.07), a = (0.3 + R() * 0.5) * s;
      for (let y = Math.max(0, (y0 - bh) | 0); y < Math.min(h, y0 + bh); y++) fade[y] = Math.max(fade[y], a * (1 - Math.abs(y - y0) / bh));
    }
    const paper = [248, 246, 240], ink = [34, 32, 40];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, black = g[i] < 128 && !dead[x];
      for (let c = 0; c < 3; c++) {
        const p = paper[c] * (1 - col[x] * 0.18), k = ink[c] * (1 - col[x] * 0.5);
        d[i + c] = black ? k + (p - k) * fade[y] : p;
      }
    }
  }

  // ---- JPEG crusher: a real low-quality JPEG round trip. YCbCr, colour at half size, 8 x 8 DCT with the
  // standard tables scaled to the quality, rounded, then decoded again: blocks, ringing, colour mosquitoes.
  const JQ_Y = [16,11,10,16,24,40,51,61,12,12,14,19,26,58,60,55,14,13,16,24,40,57,69,56,14,17,22,29,51,87,80,62,18,22,37,56,68,109,103,77,24,35,55,64,81,104,113,92,49,64,78,87,103,121,120,101,72,92,95,98,112,100,103,99];
  const JQ_C = [17,18,24,47,99,99,99,99,18,21,26,66,99,99,99,99,24,26,56,99,99,99,99,99,47,66,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99];
  const DCT = (() => { const c = new Float32Array(64); for (let u = 0; u < 8; u++) for (let x = 0; x < 8; x++) c[u * 8 + x] = (u ? 0.5 : Math.SQRT1_2 / 2) * Math.cos(((2 * x + 1) * u * Math.PI) / 16); return c; })();
  function jpegPlane(f, w, h, qt) { // 8 x 8 DCT, quantise, inverse, in place on a Float32 plane (values -128..127)
    const blk = new Float32Array(64), tmp = new Float32Array(64), co = new Float32Array(64);
    for (let by = 0; by < h; by += 8) for (let bx = 0; bx < w; bx += 8) {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) blk[y * 8 + x] = f[Math.min(h - 1, by + y) * w + Math.min(w - 1, bx + x)];
      for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let a = 0; for (let x = 0; x < 8; x++) a += DCT[u * 8 + x] * blk[y * 8 + x]; tmp[y * 8 + u] = a; }
      for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let a = 0; for (let y = 0; y < 8; y++) a += DCT[v * 8 + y] * tmp[y * 8 + u]; co[v * 8 + u] = Math.round(a / qt[v * 8 + u]) * qt[v * 8 + u]; }
      for (let v = 0; v < 8; v++) for (let x = 0; x < 8; x++) { let a = 0; for (let u = 0; u < 8; u++) a += DCT[u * 8 + x] * co[v * 8 + u]; tmp[v * 8 + x] = a; }
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        if (by + y >= h || bx + x >= w) continue;
        let a = 0; for (let v = 0; v < 8; v++) a += DCT[v * 8 + y] * tmp[v * 8 + x];
        f[(by + y) * w + bx + x] = a;
      }
    }
  }
  function jpegCrush(d, w, h, quality) {
    const q = Math.max(1, Math.min(100, Math.round(quality))), sc = q < 50 ? 5000 / q : 200 - 2 * q;
    const tab = (base) => base.map((v) => Math.max(1, Math.min(255, Math.floor((v * sc + 50) / 100))));
    const n = w * h, Y = new Float32Array(n), cw = Math.ceil(w / 2), ch = Math.ceil(h / 2), Cb = new Float32Array(cw * ch), Cr = new Float32Array(cw * ch);
    for (let k = 0; k < n; k++) Y[k] = lumOf(d[k * 4], d[k * 4 + 1], d[k * 4 + 2]) - 128;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { // colour at half size, each value the average of 2 x 2 pixels
      let b = 0, r = 0, k = 0;
      for (let yy = y * 2; yy < Math.min(h, y * 2 + 2); yy++) for (let xx = x * 2; xx < Math.min(w, x * 2 + 2); xx++) {
        const i = (yy * w + xx) * 4, l = lumOf(d[i], d[i + 1], d[i + 2]); b += (d[i + 2] - l) * 0.564; r += (d[i] - l) * 0.713; k++;
      }
      Cb[y * cw + x] = b / k; Cr[y * cw + x] = r / k;
    }
    jpegPlane(Y, w, h, tab(JQ_Y)); jpegPlane(Cb, cw, ch, tab(JQ_C)); jpegPlane(Cr, cw, ch, tab(JQ_C));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, c = (y >> 1) * cw + (x >> 1), l = Y[k] + 128, i = k * 4;
      d[i] = l + 1.402 * Cr[c]; d[i + 1] = l - 0.344136 * Cb[c] - 0.714136 * Cr[c]; d[i + 2] = l + 1.772 * Cb[c];
    }
  }

  // ---- Liquid chrome: the tone blurred into a height map, so flat shapes and letters swell like pillows;
  // the slope of that surface then picks a value from a steep, many-banded reflection, coloured as polished
  // steel. Scale: how far the swelling reaches (a wider, softer bevel).
  const CHROME = [[0, [8, 12, 24]], [0.35, [70, 80, 104]], [0.6, [150, 160, 182]], [0.85, [226, 232, 244]], [1, [255, 255, 255]]];
  function opChrome(d, w, h, o) {
    const n = w * h, sg = 2 + o.p * 0.8, H = gaussBlur(lumArr(d, n).map((v) => v / 255), w, h, sg), k2 = sg * 2.5;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, gx = (H[y * w + Math.min(w - 1, x + 1)] - H[y * w + Math.max(0, x - 1)]) * k2, gy = (H[Math.min(h - 1, y + 1) * w + x] - H[Math.max(0, y - 1) * w + x]) * k2;
      const nz = 1 / Math.sqrt(1 + gx * gx + gy * gy), nx = -gx * nz, ny = -gy * nz; // surface normal
      let v = 0.5 + 0.5 * Math.cos(2 * Math.PI * (1.6 * ny + 0.6 * nx + 0.9 * H[k]));
      v = v * v * (3 - 2 * v); v = v * v * (3 - 2 * v); // twice smoothstep: steep, hard reflections
      const c = ramp(CHROME, v), i = k * 4;
      for (let j = 0; j < 3; j++) d[i + j] = d[i + j] + (c[j] - d[i + j]) * o.str;
    }
  }

  // ---- 35 mm halation: only the brightest parts, blurred, added back as a red-orange glow (light bouncing
  // off the back of the film).
  function opHalation(d, w, h, o) {
    const n = w * h, m = new Float32Array(n);
    for (let k = 0; k < n; k++) m[k] = c01((lumOf(d[k * 4], d[k * 4 + 1], d[k * 4 + 2]) / 255 - 0.68) / 0.3);
    const b = gaussBlur(m, w, h, Math.max(1, o.p * 2.5)), glow = [255, 46, 12];
    for (let k = 0; k < n; k++) {
      const a = c01(b[k] * 3 * o.str), i = k * 4;
      for (let c = 0; c < 3; c++) d[i + c] = 255 - (255 - d[i + c]) * (1 - (glow[c] / 255) * a); // screen
    }
  }

  // ---- Prism dispersion: the picture split into a spectrum of colours, each scaled a little from the
  // middle, so edges fan out into rainbows. White stays white: the colour weights add up to 1.
  function opPrism(d, w, h, o) {
    const steps = Math.max(3, o.p), cx = (w - 1) / 2, cy = (h - 1) / 2, src = new Uint8ClampedArray(d), spread = o.str * 0.012;
    const col = [], sum = [0, 0, 0];
    for (let k = 0; k < steps; k++) {
      const hue = (k / (steps - 1)) * 0.75, f = (n) => { const t = (n + hue * 6) % 6; return 1 - c01(Math.min(t, 4 - t, 1)); }; // HSV, red .. violet
      const c = [f(5), f(3), f(1)]; col.push(c); for (let j = 0; j < 3; j++) sum[j] += c[j];
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, acc = [0, 0, 0];
      for (let k = 0; k < steps; k++) {
        const s = 1 + spread * (k / (steps - 1) - 0.5) * 2, sx = cx + (x - cx) / s, sy = cy + (y - cy) / s;
        for (let j = 0; j < 3; j++) if (col[k][j]) acc[j] += sample(src, w, h, sx, sy, j) * col[k][j];
      }
      for (let j = 0; j < 3; j++) d[i + j] = acc[j] / sum[j];
    }
  }

  // ---- Aerochrome infrared: greens go crimson and magenta, warm tones go gold, blue skies go near black.
  function opAerochrome(d, w, h, o) {
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], mn = Math.min(r, g, b);
      const nr = 1.4 * g - 1.2 * b + 0.7 * r, ng = 0.9 * r - 0.5 * b + 0.3 * mn, nb = 0.8 * g - 0.6 * b + 0.3 * r;
      d[i] = r + (clamp(nr) - r) * o.str; d[i + 1] = g + (clamp(ng) - g) * o.str; d[i + 2] = b + (clamp(nb) - b) * o.str;
    }
  }

  // ---- CRT with a shadow mask: a curved screen, staggered red, green and blue phosphor dots (delta
  // trios), dark lines between the rows of dots, and a dark rounded bezel.
  function opCrtMask(d, w, h, o) {
    const src = new Uint8ClampedArray(d), cell = Math.max(3, o.p), sub = cell / 3, s = o.str, k = 0.12;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, nx = (x / (w - 1)) * 2 - 1, ny = (y / (h - 1)) * 2 - 1, r2 = nx * nx + ny * ny;
      const ux = nx * (1 + k * r2), uy = ny * (1 + k * r2);
      const ex = Math.max(0, Math.abs(ux) - 0.86) / 0.14, ey = Math.max(0, Math.abs(uy) - 0.86) / 0.14; // rounded bezel corners
      const edge = Math.hypot(ex, ey);
      if (Math.abs(ux) > 1 || Math.abs(uy) > 1 || edge >= 1) { d[i] = d[i + 1] = d[i + 2] = 0; continue; }
      const sx = ((ux + 1) / 2) * (w - 1), sy = ((uy + 1) / 2) * (h - 1), row = Math.floor(y / cell);
      const ph = Math.floor((x + (row & 1 ? cell / 2 : 0)) / sub) % 3, between = y % cell === 0 ? 1 - s * 0.5 : 1;
      const vig = (1 - edge ** 4) * (1 - 0.25 * r2);
      for (let c = 0; c < 3; c++) d[i + c] = sample(src, w, h, sx, sy, c) * (c === ph ? 1 : 1 - s * 0.75) * (1 + s * 0.7) * between * vig;
    }
  }

  // ---- Edge-aware characters: the brightness slope over a cell picks a line character that follows the
  // edge. gx, gy: brighter to the right / below. Returns '|', '/', '-', '_' or '\'.
  function edgeChar(gx, gy) {
    let a = Math.atan2(gy, gx); if (a < 0) a += Math.PI; // the slope's direction, 0..180 degrees
    const deg = (a * 180) / Math.PI;
    if (deg < 22.5 || deg >= 157.5) return '|';
    if (deg < 67.5) return '/';
    if (deg < 112.5) return gy > 0 ? '_' : '-';
    return '\\';
  }
  // Brightness slope and mean over a cell of L (Float32, 0..255): right half minus left, bottom minus top.
  function cellSlope(L, w, h, x0, y0, cw, ch) {
    let l = 0, r = 0, t = 0, b = 0, sum = 0, n = 0;
    const x1 = Math.min(w, x0 + cw), y1 = Math.min(h, y0 + ch), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const v = L[y * w + x]; sum += v; n++;
      if (x + 0.5 < mx) l += v; else r += v;
      if (y + 0.5 < my) t += v; else b += v;
    }
    const half = Math.max(1, n / 2);
    return [(r - l) / half, (b - t) / half, sum / Math.max(1, n)];
  }

  // ---- Block characters. Quadrants (2 x 2) and sextants (2 x 3, Unicode 13 "legacy computing" set).
  // bits: one per part, left to right then top to bottom (bit 0 = top left).
  const QUADS = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█';
  function blockChar(bits, sext) {
    if (!sext) return QUADS[bits & 15];
    if (bits === 0) return ' ';
    if (bits === 63) return '█';
    if (bits === 21) return '▌';
    if (bits === 42) return '▐';
    return String.fromCodePoint(0x1fb00 + bits - 1 - (bits > 21 ? 1 : 0) - (bits > 42 ? 1 : 0));
  }
  // Block shading in colour: each cell split into 2 x 2 or 2 x 3 parts, each part painted either the cell's
  // light colour or its dark colour (the averages of the parts above and below the cell's mean), like
  // two-colour ANSI art. A cell is shaped like a terminal character, twice as tall as wide, so quadrant
  // parts are tall and sextant parts squat. Scale is half the character's width.
  function blockShade(d, w, h, o, rows) {
    const s = Math.max(1, o.p), cwd = s * 2, cht = s * 4, parts = [];
    for (let cy = 0; cy < h; cy += cht) for (let cx = 0; cx < w; cx += cwd) {
      parts.length = 0; let mean = 0;
      for (let py = 0; py < rows; py++) for (let px = 0; px < 2; px++) {
        const x0 = cx + px * s, x1 = Math.min(w, x0 + s), y0 = cy + Math.round((py * cht) / rows), y1 = Math.min(h, cy + Math.round(((py + 1) * cht) / rows));
        let r = 0, g = 0, b = 0, k = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; k++; }
        if (!k) continue;
        const c = [r / k, g / k, b / k, lumOf(r / k, g / k, b / k), x0, x1, y0, y1]; parts.push(c); mean += c[3];
      }
      mean /= parts.length || 1;
      const avg = (on) => { const a = [0, 0, 0]; let k = 0; for (const c of parts) if ((c[3] > mean) === on) { a[0] += c[0]; a[1] += c[1]; a[2] += c[2]; k++; } return k ? closestColor(a[0] / k, a[1] / k, a[2] / k, o.pal) : null; };
      const fg = avg(true), bg = avg(false) || fg;
      for (const c of parts) {
        const col = c[3] > mean && fg ? fg : bg;
        for (let y = c[6]; y < c[7]; y++) for (let x = c[4]; x < c[5]; x++) { const i = (y * w + x) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; }
      }
    }
  }

  // ---- The picture as lines of text, about `cols` characters across (characters are twice as tall as
  // wide). mode: 'ramp' (one character per cell from `chars`, darkest first), 'edge' (line characters
  // along edges, `chars` elsewhere), 'quad' or 'sext' (block characters, lit where lighter than half).
  function textArt(d, w, h, mode, chars, cols = 100) {
    const sx = Math.max(2, Math.floor(w / cols)), sy = sx * 2, L = lumArr(d, w * h);
    const pick = (v) => chars[Math.min(chars.length - 1, Math.floor((v / 255) * chars.length))];
    let txt = '';
    for (let y = 0; y < h; y += sy) {
      for (let x = 0; x < w; x += sx) {
        if (mode === 'ramp') txt += pick(L[y * w + x]);
        else if (mode === 'edge') { const [gx, gy, m] = cellSlope(L, w, h, x, y, sx, sy); txt += Math.hypot(gx, gy) > 40 ? edgeChar(gx, gy) : pick(m); }
        else {
          const rows = mode === 'sext' ? 3 : 2; let bits = 0;
          for (let py = 0; py < rows; py++) for (let px = 0; px < 2; px++) {
            const [, , m] = cellSlope(L, w, h, x + Math.floor((px * sx) / 2), y + Math.floor((py * sy) / rows), Math.max(1, Math.ceil(sx / 2)), Math.max(1, Math.ceil(sy / rows)));
            if (m > 127.5) bits |= 1 << (py * 2 + px);
          }
          txt += blockChar(bits, rows === 3);
        }
      }
      txt += '\n';
    }
    return txt;
  }

  // ---- XDoG (extended difference of Gaussians, Winnemöller 2012): two blurs of the tone subtracted
  // and sharpened, then cut to black and white ink. Scale: the blur size (bigger = bolder, fewer lines).
  function ptXdog(d, w, h, o) {
    const n = w * h, L = lumArr(d, n).map((v) => v / 255), sg = 0.6 + o.p * 0.2;
    const g1 = gaussBlur(L, w, h, sg), g2 = gaussBlur(L, w, h, sg * 1.6), tau = 24, eps = 0.03 + 0.2 * o.str * o.str;
    for (let k = 0; k < n; k++) { const v = (1 + tau) * g1[k] - tau * g2[k] >= eps ? 255 : 0, i = k * 4; d[i] = d[i + 1] = d[i + 2] = v; }
  }

  // ---- Kuwahara: each pixel takes the average colour of whichever of its four corner squares is the
  // most even, which flattens texture into paint strokes but keeps edges sharp. Sums tables make every
  // square cost the same, whatever its size.
  function ptKuwahara(d, w, h, o) {
    const r = Math.max(1, o.p), W1 = w + 1, sz = W1 * (h + 1);
    const SR = new Float64Array(sz), SG = new Float64Array(sz), SB = new Float64Array(sz), SL = new Float64Array(sz), S2 = new Float64Array(sz);
    for (let y = 0; y < h; y++) {
      let ar = 0, ag = 0, ab = 0, al = 0, a2 = 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, l = lumOf(d[i], d[i + 1], d[i + 2]), k = (y + 1) * W1 + x + 1, u = y * W1 + x + 1;
        ar += d[i]; ag += d[i + 1]; ab += d[i + 2]; al += l; a2 += l * l;
        SR[k] = SR[u] + ar; SG[k] = SG[u] + ag; SB[k] = SB[u] + ab; SL[k] = SL[u] + al; S2[k] = S2[u] + a2;
      }
    }
    const box = (T, x0, y0, x1, y1) => T[y1 * W1 + x1] - T[y0 * W1 + x1] - T[y1 * W1 + x0] + T[y0 * W1 + x0];
    const out = new Uint8ClampedArray(d.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let best = Infinity, br = 0, bg = 0, bb = 0;
      for (let q = 0; q < 4; q++) {
        const x0 = q & 1 ? x : Math.max(0, x - r), x1 = q & 1 ? Math.min(w, x + r + 1) : x + 1;
        const y0 = q & 2 ? y : Math.max(0, y - r), y1 = q & 2 ? Math.min(h, y + r + 1) : y + 1, n = (x1 - x0) * (y1 - y0);
        const m = box(SL, x0, y0, x1, y1) / n, v = box(S2, x0, y0, x1, y1) / n - m * m;
        if (v < best) { best = v; br = box(SR, x0, y0, x1, y1) / n; bg = box(SG, x0, y0, x1, y1) / n; bb = box(SB, x0, y0, x1, y1) / n; }
      }
      const i = (y * w + x) * 4; out[i] = br; out[i + 1] = bg; out[i + 2] = bb;
    }
    for (let i = 0; i < d.length; i += 4) { d[i] = out[i]; d[i + 1] = out[i + 1]; d[i + 2] = out[i + 2]; }
  }

  // ---- Delaunay triangulation (Bowyer-Watson). pts: [[x, y], ...]. Returns triangles as [a, b, c] indexes.
  function delaunay(pts) {
    const n = pts.length; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const dm = Math.max(x1 - x0, y1 - y0, 1), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const P = pts.concat([[mx - 100 * dm, my - dm], [mx, my + 100 * dm], [mx + 100 * dm, my - dm]]); // far off (but not so far that rounding breaks it); callers put points along the border so the hull is covered
    const tri = (a, b, c) => {
      const [ax, ay] = P[a], [bx, by] = P[b], [cx, cy] = P[c], D = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
      if (Math.abs(D) < 1e-12) return { a, b, c, x: 0, y: 0, r2: Infinity };
      const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
      const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / D, uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / D;
      return { a, b, c, x: ux, y: uy, r2: (ax - ux) ** 2 + (ay - uy) ** 2 };
    };
    let tris = [tri(n, n + 1, n + 2)];
    for (let i = 0; i < n; i++) {
      const [px, py] = P[i], keep = [], edges = new Map();
      for (const t of tris) {
        if ((px - t.x) ** 2 + (py - t.y) ** 2 < t.r2) {
          for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) { const key = u < v ? u * 65536 + v : v * 65536 + u; edges.set(key, edges.has(key) ? null : [u, v]); }
        } else keep.push(t);
      }
      for (const e of edges.values()) if (e) keep.push(tri(e[0], e[1], i));
      tris = keep;
    }
    return tris.filter((t) => t.a < n && t.b < n && t.c < n).map((t) => [t.a, t.b, t.c]);
  }
  // ---- Low-poly: points scattered with a lean towards edges (Intensity), joined into triangles, each
  // filled with the average colour under it. Scale: bigger = fewer, larger triangles.
  function ptLowPoly(d, w, h, o) {
    const n = w * h, L = lumArr(d, n), R = o.rand, want = Math.min(4000, Math.max(30, Math.round(n / (o.p * o.p * 6)))), seen = new Set();
    const pts = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]];
    for (let k = 1; k < 8; k++) pts.push([Math.round(((w - 1) * k) / 8), 0], [Math.round(((w - 1) * k) / 8), h - 1], [0, Math.round(((h - 1) * k) / 8)], [w - 1, Math.round(((h - 1) * k) / 8)]);
    for (const [x, y] of pts) seen.add(y * w + x);
    for (let tries = 0; pts.length < want && tries < want * 60; tries++) {
      const x = 1 + ((R() * (w - 2)) | 0), y = 1 + ((R() * (h - 2)) | 0), k = y * w + x;
      if (seen.has(k)) continue;
      const g = Math.abs(L[k + 1] - L[k - 1]) + Math.abs(L[k + w] - L[k - w]);
      if (R() < (1 - o.str) * 0.25 + o.str * Math.min(1, g / 60)) { pts.push([x, y]); seen.add(k); }
    }
    const tris = delaunay(pts), owner = new Int32Array(n).fill(-1);
    tris.forEach(([a, b, c], t) => {
      const [ax, ay] = pts[a], [bx, by] = pts[b], [cx, cy] = pts[c], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (!area) return;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(h - 1, Math.ceil(Math.max(ay, by, cy))); y++)
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))); x++) {
          const e0 = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area, e1 = ((cx - bx) * (y - by) - (cy - by) * (x - bx)) / area, e2 = ((ax - cx) * (y - cy) - (ay - cy) * (x - cx)) / area;
          if (e0 >= -1e-9 && e1 >= -1e-9 && e2 >= -1e-9) owner[y * w + x] = t;
        }
    });
    const sum = new Float64Array(tris.length * 4);
    for (let k = 0; k < n; k++) { const t = owner[k]; if (t < 0) continue; sum[t * 4] += d[k * 4]; sum[t * 4 + 1] += d[k * 4 + 1]; sum[t * 4 + 2] += d[k * 4 + 2]; sum[t * 4 + 3]++; }
    for (let k = 0; k < n; k++) { const t = owner[k]; if (t < 0) continue; const c = sum[t * 4 + 3]; d[k * 4] = sum[t * 4] / c; d[k * 4 + 1] = sum[t * 4 + 1] / c; d[k * 4 + 2] = sum[t * 4 + 2] / c; }
  }

  // ---- Truchet tiles: square tiles of two quarter circles (or one diagonal), turned one of two ways.
  // Which way is set by the tile's brightness through an ordered dither, so mid-tones become a maze;
  // darker tiles get thicker lines. Black ink on white.
  function patTruchet(d, w, h, o, diag) {
    const c = Math.max(4, o.p * 2), cw = Math.ceil(w / c), lum = new Float32Array(cw * Math.ceil(h / c)), r = c / 2;
    for (let ty = 0; ty * c < h; ty++) for (let tx = 0; tx < cw; tx++) {
      let s = 0, k = 0;
      for (let y = ty * c; y < Math.min(h, (ty + 1) * c); y++) for (let x = tx * c; x < Math.min(w, (tx + 1) * c); x++) { const i = (y * w + x) * 4; s += lumOf(d[i], d[i + 1], d[i + 2]); k++; }
      lum[ty * cw + tx] = s / k / 255;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const tx = (x / c) | 0, ty = (y / c) | 0, l = lum[ty * cw + tx], flip = l > (BAYER4[(ty & 3) * 4 + (tx & 3)] + 0.5) / 16;
      const half = (1 - l) * c * 0.22 * o.str + 0.6, lx = x - tx * c + 0.5, ly = y - ty * c + 0.5;
      let dist;
      if (diag) dist = (flip ? Math.abs(lx - ly) : Math.abs(lx + ly - c)) / Math.SQRT2;
      else if (flip) dist = Math.min(Math.abs(Math.hypot(lx, ly) - r), Math.abs(Math.hypot(lx - c, ly - c) - r));
      else dist = Math.min(Math.abs(Math.hypot(lx - c, ly) - r), Math.abs(Math.hypot(lx, ly - c) - r));
      const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = dist < half ? 0 : 255;
    }
  }

  // ---- Reaction-diffusion (Gray-Scott, fingerprint / maze settings): grown once per picture size and Scale, then
  // its stripes drawn thicker where the picture is darker. Intensity: how strongly the tone sets the width.
  const RD_CACHE = new Map();
  function grayScott(cw, ch, rand) {
    const key = cw + 'x' + ch; if (RD_CACHE.has(key)) return RD_CACHE.get(key);
    const n = cw * ch, f = 0.037, kill = 0.06, D = 0.35; // D under 1: thinner stripes, so fewer cells for the same count
    let U = new Float32Array(n).fill(1), V = new Float32Array(n), U2 = new Float32Array(n), V2 = new Float32Array(n);
    for (let s = 0; s < n / 60; s++) { // 3 x 3 seeds: single-cell seeds die out
      const x0 = (rand() * cw) | 0, y0 = (rand() * ch) | 0;
      for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { const k = ((y0 + y) % ch) * cw + ((x0 + x) % cw); U[k] = 0.5; V[k] = 0.25; }
    }
    const xm = new Int32Array(cw), xp = new Int32Array(cw);
    for (let x = 0; x < cw; x++) { xm[x] = (x + cw - 1) % cw; xp[x] = (x + 1) % cw; }
    for (let it = 0; it < 1200; it++) {
      for (let y = 0; y < ch; y++) {
        const r = y * cw, rm = ((y + ch - 1) % ch) * cw, rp = ((y + 1) % ch) * cw;
        for (let x = 0; x < cw; x++) {
          const k = r + x, a = xm[x], b = xp[x], u = U[k], v = V[k];
          const lu = 0.2 * (U[r + a] + U[r + b] + U[rm + x] + U[rp + x]) + 0.05 * (U[rm + a] + U[rm + b] + U[rp + a] + U[rp + b]) - u;
          const lv = 0.2 * (V[r + a] + V[r + b] + V[rm + x] + V[rp + x]) + 0.05 * (V[rm + a] + V[rm + b] + V[rp + a] + V[rp + b]) - v;
          const uvv = u * v * v;
          U2[k] = u + D * lu - uvv + f * (1 - u); V2[k] = v + D * 0.5 * lv + uvv - (f + kill) * v;
        }
      }
      [U, U2] = [U2, U]; [V, V2] = [V2, V];
    }
    // Ranked 0..1 (each value becomes the share of cells below it), so a threshold t inks exactly 1 - t of
    // the area: the stripes then carry the tone like a halftone screen. Blurred first so the ranks are smooth.
    V = gaussBlur(V, cw, ch, 1.5);
    const order = Array.from(V.keys()).sort((a, b) => V[a] - V[b]), R = new Float32Array(n);
    order.forEach((k, r) => { R[k] = r / (n - 1); });
    V = R;
    if (RD_CACHE.size > 8) RD_CACHE.clear();
    RD_CACHE.set(key, V); return V;
  }
  function ptReaction(d, w, h, o) {
    // At most 2 x a square of cells: a tall sliver asked for 268 x 11725 and took 36 s. Normal pictures are unchanged.
    const n = Math.round(340 - o.p * 12), k = Math.min(1, Math.sqrt((2 * w) / h));
    const cw = Math.max(8, Math.round(n * k)), ch = Math.max(8, Math.round((n * k * h) / w)), V = grayScott(cw, ch, rng(4242));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const fx = (x / w) * cw - 0.5, fy = (y / h) * ch - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
      const at = (xx, yy) => V[((yy + ch) % ch) * cw + ((xx + cw) % cw)];
      const v = (at(x0, y0) * (1 - ax) + at(x0 + 1, y0) * ax) * (1 - ay) + (at(x0, y0 + 1) * (1 - ax) + at(x0 + 1, y0 + 1) * ax) * ay;
      const i = (y * w + x) * 4, l = lumOf(d[i], d[i + 1], d[i + 2]) / 255;
      d[i] = d[i + 1] = d[i + 2] = v > 0.5 + (l - 0.5) * o.str ? 0 : 255;
    }
  }

  // ---- VHS head-switching: the bottom 5-10% of the frame torn sideways into noise, plus white dropouts.
  function glHeadSwitch(d, w, h, o) {
    const src = new Uint8ClampedArray(d), R = o.rand, bh = Math.max(2, Math.round(h * (0.05 + 0.05 * o.str))), y0 = h - bh;
    for (let y = y0; y < h; y++) {
      const t = (y - y0) / bh, sh = Math.round(t * t * w * 0.12 + (R() - 0.5) * 10 * o.str);
      for (let x = 0; x < w; x++) {
        const j = (y * w + Math.min(w - 1, Math.max(0, x - sh))) * 4, i = (y * w + x) * 4, l = lumOf(src[j], src[j + 1], src[j + 2]), nz = (R() - 0.5) * 90 * o.str;
        for (let c = 0; c < 3; c++) d[i + c] = src[j + c] * 0.4 + l * 0.6 + nz + (y === y0 ? 60 : 0);
      }
    }
    for (let k = 0; k < o.p; k++) {
      const y = (R() * h) | 0, x0 = (R() * w) | 0, len = 6 + R() * w * 0.25;
      for (let x = x0; x < Math.min(w, x0 + len); x++) { const i = (y * w + x) * 4, a = 1 - (x - x0) / len; for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (255 - d[i + c]) * a; }
    }
  }

  // ---- Tiny planet / tunnel: the picture wrapped round the middle, its width going round the circle.
  // Planet: the bottom edge at the centre (the ground becomes a little world). Tunnel: the top edge.
  // The last 12% of the way round fades into a mirror of the left edge, so the two edges meet without a seam.
  function glPolar(d, w, h, o, tunnel) {
    const src = new Uint8ClampedArray(d), cx = (w - 1) / 2, cy = (h - 1) / 2, R = (Math.min(w, h) / 2) * (0.5 + o.str), band = 0.12;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = Math.hypot(x - cx, y - cy) / R, a = Math.atan2(y - cy, x - cx) / (2 * Math.PI) + 0.25, u = ((a % 1) + 1) % 1;
      const sy = (tunnel ? Math.min(1, r) : 1 - Math.min(1, r)) * (h - 1), i = (y * w + x) * 4, m = c01((u - 1 + band) / band);
      for (let c = 0; c < 3; c++) d[i + c] = sample(src, w, h, u * (w - 1), sy, c) * (1 - m) + (m ? m * sample(src, w, h, (1 - u) * (w - 1), sy, c) : 0);
    }
  }

  // ---- Slit-scan smear: going down each column, a pixel brighter than the threshold is held and smeared
  // downwards (Scale sets how far). Radial: the same, outwards from the middle along rays.
  function glSlitScan(d, w, h, o, radial) {
    const th = 255 * (1 - o.str * 0.5), len = o.p * 8, src = new Uint8ClampedArray(d);
    const walk = (px) => { // px(step) -> pixel index or -1; smears along that path
      let hold = 0, hi = 0;
      for (let s = 0; ; s++) {
        const i = px(s); if (i < 0) break;
        if (hold > 0) { d[i] = src[hi]; d[i + 1] = src[hi + 1]; d[i + 2] = src[hi + 2]; hold--; }
        else if (lumOf(src[i], src[i + 1], src[i + 2]) > th) { hi = i; hold = len; }
      }
    };
    if (!radial) { for (let x = 0; x < w; x++) walk((s) => (s < h ? (s * w + x) * 4 : -1)); return; }
    const cx = w / 2, cy = h / 2, rays = Math.ceil(2 * (w + h) * 1.5);
    for (let k = 0; k < rays; k++) {
      const a = (k / rays) * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
      // from 4 px out: started at the centre, one bright pixel smears into a disc
      walk((s) => { const x = Math.round(cx + dx * (s + 4)), y = Math.round(cy + dy * (s + 4)); return x < 0 || y < 0 || x >= w || y >= h ? -1 : (y * w + x) * 4; });
    }
  }

  // ======== More effects (added 9 Dec 2026): physical media, retro hardware, optics, generative geometry.

  // Ink coverage (Float32Array 0..1, w x h). disc: a round dab, keeping the darker of old and new.
  function disc(cov, w, h, x, y, r) {
    const x0 = Math.max(0, Math.floor(x - r - 1)), x1 = Math.min(w - 1, Math.ceil(x + r + 1)), y0 = Math.max(0, Math.floor(y - r - 1)), y1 = Math.min(h - 1, Math.ceil(y + r + 1));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const a = c01(r + 0.5 - Math.hypot(xx - x, yy - y)), k = yy * w + xx;
      if (a > cov[k]) cov[k] = a;
    }
  }
  function strokeSeg(cov, w, h, x0, y0, x1, y1, r) {
    const m = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.6));
    for (let t = 0; t <= m; t++) disc(cov, w, h, x0 + ((x1 - x0) * t) / m, y0 + ((y1 - y0) * t) / m, r);
  }
  // A 1 px anti-aliased line (Xiaolin Wu), added on, so crossing threads build up.
  function wuLine(acc, w, h, x0, y0, x1, y1) {
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    if (steep) { [x0, y0] = [y0, x0]; [x1, y1] = [y1, x1]; }
    if (x0 > x1) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; }
    const g = x1 === x0 ? 0 : (y1 - y0) / (x1 - x0), put = (a, b, v) => { const px = steep ? b : a, py = steep ? a : b; if (px >= 0 && py >= 0 && px < w && py < h) acc[py * w + px] += v; };
    for (let x = Math.round(x0); x <= Math.round(x1); x++) { const y = y0 + g * (x - x0), yi = Math.floor(y), f = y - yi; put(x, yi, 1 - f); put(x, yi + 1, f); }
  }
  const samp1 = (f, w, h, x, y) => { // bilinear sample of a one-channel plane, edges clamped
    x = x < 0 ? 0 : x > w - 1 ? w - 1 : x; y = y < 0 ? 0 : y > h - 1 ? h - 1 : y;
    const x0 = x | 0, y0 = y | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
    return (f[y0 * w + x0] * (1 - fx) + f[y0 * w + x1] * fx) * (1 - fy) + (f[y1 * w + x0] * (1 - fx) + f[y1 * w + x1] * fx) * fy;
  };
  const tone01 = (d, w, h, sigma) => { const n = w * h, L = lumArr(d, n); for (let k = 0; k < n; k++) L[k] /= 255; return sigma > 0 ? gaussBlur(L, w, h, sigma) : L; };
  const slopes = (S, w, h) => { // central differences
    const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; gx[k] = (S[y * w + Math.min(w - 1, x + 1)] - S[y * w + Math.max(0, x - 1)]) / 2; gy[k] = (S[Math.min(h - 1, y + 1) * w + x] - S[Math.max(0, y - 1) * w + x]) / 2; }
    return [gx, gy];
  };
  // Structure tensor smoothed over sigma: per pixel the doubled angle of the strongest slope, and its strength.
  const tensor = (gx, gy, w, h, sigma) => {
    const n = w * h, xx = new Float32Array(n), yy = new Float32Array(n), xy = new Float32Array(n);
    for (let k = 0; k < n; k++) { xx[k] = gx[k] * gx[k]; yy[k] = gy[k] * gy[k]; xy[k] = gx[k] * gy[k]; }
    return [gaussBlur(xx, w, h, sigma), gaussBlur(yy, w, h, sigma), gaussBlur(xy, w, h, sigma)];
  };
  const quantile = (f, q) => { const s = Float32Array.from(f).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.floor(s.length * q)))]; };

  // ---- Photocopy / zine: the sheet fed in slightly crooked, the tones crushed by a hard S-curve to near
  // black and white, grey toner haloes round the dark areas, toner dust, a drum streak, and bare specks
  // where the toner did not take in the solid blacks.
  function pmXerox(d, w, h, o) {
    const n = w * h, s = o.str, R = o.rand, ink = new Float32Array(n), ang = (0.004 + 0.01 * s) * (R() < 0.5 ? -1 : 1);
    const cs = Math.cos(ang), sn = Math.sin(ang), cx = w / 2, cy = h / 2, gain = 7 + 16 * s, sig = (t) => 1 / (1 + Math.exp(-(t - 0.52) * gain)), s0 = sig(0), s1 = sig(1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = cx + (x - cx) * cs - (y - cy) * sn, sy = cy + (x - cx) * sn + (y - cy) * cs;
      const t = sx < -0.5 || sy < -0.5 || sx > w - 0.5 || sy > h - 0.5 ? 1 : lumOf(sample(d, w, h, sx, sy, 0), sample(d, w, h, sx, sy, 1), sample(d, w, h, sx, sy, 2)) / 255; // past the edge: the white lid
      ink[y * w + x] = 1 - (sig(t) - s0) / (s1 - s0);
    }
    const halo = gaussBlur(ink, w, h, 1 + o.p * 0.5), grain = noiseField(w, h, 0.7, 0.7, R), dust = new Float32Array(n), streak = new Float32Array(w);
    for (let k = 0; k < 2; k++) { const x0 = (R() * w) | 0, a = 0.06 + R() * 0.1 * s; for (let x = x0; x < Math.min(w, x0 + 1 + ((R() * 2) | 0)); x++) streak[x] = a; }
    for (let k = Math.round(n * 0.0015 * s); k > 0; k--) disc(dust, w, h, R() * w, R() * h, 0.2 + R() * R() * 1.6);
    for (let k = 0; k < n; k++) {
      let v = c01(Math.max(ink[k], halo[k] * (0.25 + 0.3 * s), dust[k]) + streak[k % w] + grain[k] * 0.03 * s);
      if (v > 0.85 && R() < 0.012 * s) v = 0.3;
      const i = k * 4; d[i] = 242 - 220 * v; d[i + 1] = 240 - 218 * v; d[i + 2] = 234 - 208 * v; // paper to toner
    }
  }

  // ---- Lino-cut: the tone flattened into 5 bands with hand-rough edges. The darkest prints solid ink and
  // the lightest is carved clean away; the bands between are carved with long gouge cuts that follow the
  // contours (and wander where the picture is flat), tapering at each end, wider in the lighter bands.
  function pmLino(d, w, h, o) {
    const n = w * h, sp = Math.max(3, o.p * 1.2), R = o.rand, S = tone01(d, w, h, 1 + sp * 0.25), rough = noiseField(w, h, 1.2, 1.2, R), band = new Uint8Array(n), cut = new Float32Array(n);
    for (let k = 0; k < n; k++) band[k] = Math.min(4, Math.floor(c01(S[k] + rough[k] * 0.02) * 5));
    const hw = [0, 0.13, 0.24, 0.36].map((f) => f * sp * (0.6 + 0.6 * o.str));
    for (const pts of streamlines(S, w, h, sp, R)) for (let a = 0; a < pts.length; ) { // each line cut as a run of gouges
      const b = Math.min(pts.length, a + Math.round(sp * (2 + R() * 5)));
      for (let j = a; j < b; j++) {
        const p = pts[j], bd = band[Math.min(h - 1, Math.round(p[1])) * w + Math.min(w - 1, Math.round(p[0]))];
        if (bd > 0 && bd < 4) disc(cut, w, h, p[0], p[1], hw[bd] * Math.sin((Math.PI * (j - a + 0.5)) / (b - a)) ** 0.6);
      }
      a = b + Math.round(sp * (0.3 + R() * 0.6));
    }
    for (let k = 0; k < n; k++) { const i = k * 4, white = band[k] === 4 || (band[k] > 0 && cut[k] > 0.5); d[i] = white ? 240 : 24; d[i + 1] = white ? 232 : 20; d[i + 2] = white ? 214 : 18; }
  }

  // ---- Cross-stitch: each square of the grid an X of two threads in the square's average colour (snapped to
  // the palette, if one is picked), over the cloth's weave. Each thread is rounded, with a sheen and a twist,
  // the top one crossing over the bottom one, and casts a small shadow. Squares near white stay bare cloth.
  function ssStitch(d, w, h, o) {
    const c = Math.max(4, Math.round(o.p * 1.5)), cw = Math.ceil(w / c), ch = Math.ceil(h / c), s = o.str, col = [], hw = 0.21, sh = 0.09;
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
      let r = 0, g = 0, b = 0, k = 0;
      for (let y = cy * c; y < Math.min(h, (cy + 1) * c); y++) for (let x = cx * c; x < Math.min(w, (cx + 1) * c); x++) { const i = (y * w + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; k++; }
      r /= k; g /= k; b /= k;
      col.push(lumOf(r, g, b) > 236 ? null : o.pal ? closestColor(r, g, b, o.pal) : [r, g, b]);
    }
    // each thread pinched where it goes into the hole at a corner, so every X stands apart from its neighbours
    const tw = (t) => hw * (0.45 + 0.55 * Math.sin(Math.PI * c01(t))), wT = (u, v) => tw((u - v + 1) / 2), wB = (u, v) => tw((u + v) / 2);
    const onThread = (u, v) => Math.abs(u + v - 1) / Math.SQRT2 < wT(u, v) || Math.abs(u - v) / Math.SQRT2 < wB(u, v);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const cx = (x / c) | 0, cy = (y / c) | 0, u = (x - cx * c + 0.5) / c, v = (y - cy * c + 0.5) / c, i = (y * w + x) * 4, m = col[cy * cw + cx];
      const aT = (u + v - 1) / Math.SQRT2, aB = (u - v) / Math.SQRT2, top = Math.abs(aT) < wT(u, v); // signed distance across each thread
      if (m && (top || Math.abs(aB) < wB(u, v))) {
        const across = top ? aT / wT(u, v) : aB / wB(u, v), along = top ? u - v : u + v, round = Math.sqrt(1 - across * across);
        const twist = 0.08 * Math.sin(2 * Math.PI * (along * 2.4 + across * 0.6)), sheen = Math.max(0, round - 0.75) * 4 * (top ? 1 : 0.6);
        const f = 1 + s * (0.65 * round - 0.5 + twist - (top ? 0 : 0.1));
        for (let j = 0; j < 3; j++) d[i + j] = m[j] * f + 70 * s * sheen;
        continue;
      }
      const cu = Math.min(u, 1 - u), cv = Math.min(v, 1 - v); // cloth: holes at the corners, a weave, the shadow
      let f = Math.hypot(cu, cv) < 0.11 ? 0.7 : 0.95 + 0.05 * ((((x / 2) | 0) + ((y / 2) | 0)) & 1);
      if (m && onThread(u - sh, v - sh)) f *= 1 - 0.4 * s;
      d[i] = 234 * f; d[i + 1] = 228 * f; d[i + 2] = 212 * f;
    }
  }

  // Average colour of each sw x sh block of the picture: [blocks as RGBA, columns, rows].
  function cellMeans(d, w, h, sw, sh = sw) {
    const cw = Math.ceil(w / sw), ch = Math.ceil(h / sh), cell = new Uint8ClampedArray(cw * ch * 4);
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
      let r = 0, g = 0, b = 0, k = 0;
      for (let y = cy * sh; y < Math.min(h, cy * sh + sh); y++) for (let x = cx * sw; x < Math.min(w, cx * sw + sw); x++) { const i = (y * w + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; k++; }
      const q = (cy * cw + cx) * 4; cell[q] = r / k; cell[q + 1] = g / k; cell[q + 2] = b / k; cell[q + 3] = 255;
    }
    return [cell, cw, ch];
  }

  // ---- Woven tapestry (jacquard): the picture woven in a few thread colours as a 3/1 twill: each thread
  // lies over three cross threads, then dips under one, and every row starts one later, which makes the diagonal
  // ribs. Like a jacquard loom, the colour can change at every cross thread: each cell takes its colour by
  // dithering the picture with the thread colours, so an in-between colour comes out as two threads mixed (gold
  // flecks in brown), and a thread dips where its colour changes. Threads: the palette if one is picked,
  // otherwise the picture's own 8 main colours. Intensity: how raised (rounding, grooves, sheen).
  function ssWeave(d, w, h, o) {
    const c = Math.max(2, Math.round(1 + o.p * 0.4)), P = 4 * c, s = o.str, [cell, cw, ch] = cellMeans(d, w, h, c), jit = new Float32Array(cw * ch);
    for (let k = 0; k < jit.length; k++) jit[k] = 1 + s * 0.08 * (o.rand() - 0.5);
    diffuse(cell, cw, ch, KERNELS.ed_floyd, o.pal || mainColours(cell, 8), 1, o.rand);
    const same = (a, b) => cell[a] === cell[b] && cell[a + 1] === cell[b + 1] && cell[a + 2] === cell[b + 2];
    // the look of one twill period (a float three cells long, then the groove where it dips), the same everywhere
    const F = new Float32Array(P * c), S = new Float32Array(P * c);
    for (let vy = 0; vy < c; vy++) for (let ux = 0; ux < P; ux++) {
      const u = (ux + 0.5) / P, v = (vy + 0.5) / c, round = Math.sin(Math.PI * v), j = vy * P + ux;
      if (u < 0.75) {
        const t = u / 0.75, lit = round * Math.pow(Math.sin(Math.PI * t), 0.35);
        F[j] = 1 + s * (0.5 * (lit - 0.55) + 0.06 * Math.sin(2 * Math.PI * (t * 5 + v * 1.2)));
        S[j] = 250 * s * Math.max(0, lit - 0.84);
      } else F[j] = 1 - s * 0.35;
    }
    for (let y = 0; y < h; y++) {
      const cy = (y / c) | 0, vy = y - cy * c, sh = (ch - cy) * c; // each row starts one cell later
      for (let x = 0; x < w; x++) {
        const cx = (x / c) | 0, k = cy * cw + cx, q = k * 4, ux = x - cx * c, j = vy * P + ((x + sh) % P), i = (y * w + x) * 4;
        let f = F[j] * jit[k];
        // where the colour changes along the row the thread dips under, like the end of a float
        if (ux < c / 3 && cx && !same(q, q - 4)) f *= 1 - s * 0.3 * (1 - (ux + 0.5) / (c / 3));
        else if (ux >= c - c / 3 && cx < cw - 1 && !same(q, q + 4)) f *= 1 - s * 0.3 * (1 - (c - ux - 0.5) / (c / 3));
        for (let e = 0; e < 3; e++) d[i + e] = cell[q + e] * f + S[j];
      }
    }
  }

  // The picture's n main colours: k-means on a sample of up to 4000 pixels, started from its common colours that
  // are most different from those already picked, weighted by area: a small but different colour (green dots on a
  // red logo) keeps its own, and a big area of a close colour (cream next to white) beats the blends along edges.
  // Started from evenly spaced tones instead, red and yellow came out one orange and the green dots blue.
  function mainColours(px, n) {
    const m = px.length / 4, step = Math.max(1, Math.floor(m / 4000)), pts = [], bins = new Map();
    for (let k = 0; k < m; k += step) {
      const p = [px[k * 4], px[k * 4 + 1], px[k * 4 + 2]], key = ((p[0] >> 4) << 8) | ((p[1] >> 4) << 4) | (p[2] >> 4), b = bins.get(key) || [0, 0, 0, 0];
      b[0] += p[0]; b[1] += p[1]; b[2] += p[2]; b[3]++; bins.set(key, b); pts.push(p);
    }
    let cand = [...bins.values()].filter((b) => b[3] >= Math.max(2, pts.length * 0.003)); // common colours only: not stray pixels
    if (!cand.length) cand = [...bins.values()];
    cand = cand.map((b) => [b[0] / b[3], b[1] / b[3], b[2] / b[3], b[3]]).sort((a, b) => b[3] - a[3]);
    const dist = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    let cen = [cand[0].slice(0, 3)];
    while (cen.length < n) { let best = cand[0], bd = -1; for (const c of cand) { let e = Infinity; for (const q of cen) e = Math.min(e, dist(c, q)); e *= c[3]; if (e > bd) { bd = e; best = c; } } cen.push(best.slice(0, 3)); }
    for (let it = 0; it < 10; it++) {
      const acc = cen.map(() => [0, 0, 0, 0]);
      for (const p of pts) {
        let b = 0, bd = Infinity;
        for (let j = 0; j < n; j++) { const q = cen[j], dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (dd < bd) { bd = dd; b = j; } }
        acc[b][0] += p[0]; acc[b][1] += p[1]; acc[b][2] += p[2]; acc[b][3]++;
      }
      cen = cen.map((q, j) => (acc[j][3] ? acc[j].slice(0, 3).map((v) => v / acc[j][3]) : q));
    }
    return cen.map((q) => q.map(Math.round));
  }

  // ---- Lithophane: the picture as a thin translucent plate (porcelain or 3D-printed plastic), thicker where the
  // picture is darker, 0.6 to 3 mm. Lit from behind, the light gets through thin parts warm white and fades in
  // thick parts to deep amber (Beer-Lambert), softened as it spreads inside the plate (Scale: how far). Intensity:
  // how much light is behind it; low shows the plate unlit, a white carved relief lit from the top left.
  const LITHO = [[0, [26, 12, 5]], [0.2, [86, 40, 14]], [0.45, [178, 108, 48]], [0.7, [238, 196, 138]], [0.88, [252, 236, 205]], [1, [255, 251, 240]]];
  function pmLitho(d, w, h, o) {
    const n = w * h, L = tone01(d, w, h, 0.7), T = new Float32Array(n), g = new Float32Array(n), s = o.str;
    const lo = quantile(L, 0.01), hi = quantile(L, 0.99), span = hi - lo > 0.05 ? hi - lo : 1; // the lightest parts are the thinnest plate
    for (let k = 0; k < n; k++) { T[k] = 0.6 + 2.4 * (1 - c01((L[k] - (span === 1 ? 0 : lo)) / span)); g[k] = Math.exp(-1.3 * (T[k] - 0.6)); }
    const G = gaussBlur(g, w, h, 0.4 + o.p * 0.2), [gx, gy] = slopes(gaussBlur(T, w, h, 1), w, h);
    const back = Math.min(1, 1.25 * s), room = (1 - s) * (1 - s);
    for (let k = 0; k < n; k++) {
      const i = k * 4, shade = Math.max(-1, Math.min(1, (gx[k] + gy[k]) * 0.8)), lit = ramp(LITHO, G[k]);
      const white = [236, 233, 226];
      for (let c = 0; c < 3; c++) d[i + c] = lit[c] * (1 + 0.08 * shade) * back + white[c] * (1 + 0.35 * shade) * room;
    }
  }

  // ---- Distressed / vintage print: the ink worn away like a tee washed fifty times: worn patches, the ink film
  // cracked into plates, fine speckle, and what is left a little faded. The worn-away parts are see-through, so a
  // transfer shows the garment there and the films put no ink there. Intensity: how worn. Scale: texture size.
  function ssDistress(d, w, h, o) {
    const n = w * h, s = o.str, R = o.rand, sc = 0.6 + o.p * 0.25;
    const big = noiseField(w, h, 10 * sc, 10 * sc, R), mid = noiseField(w, h, 2.2 * sc, 2.2 * sc, R), fine = noiseField(w, h, 0.6, 0.6, R), wear = new Float32Array(n);
    for (let k = 0; k < n; k++) wear[k] = 0.6 * big[k] + 0.3 * mid[k] + 0.25 * fine[k];
    const step = Math.max(1, Math.floor(n / 40000)), smp = []; for (let k = 0; k < n; k += step) smp.push(wear[k]);
    smp.sort((a, b) => a - b); const thr = smp[Math.min(smp.length - 1, Math.floor(smp.length * (0.97 - 0.3 * s)))];
    // cracks: the borders of jittered cells, where the ink film split
    const cs = Math.max(5, Math.round(7 * sc)), gw = Math.ceil(w / cs) + 1, gh = Math.ceil(h / cs) + 1, SX = new Float32Array(gw * gh), SY = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { SX[j * gw + i] = (i + R()) * cs; SY[j * gw + i] = (j + R()) * cs; }
    const crackW = 0.35 + 0.9 * s, crackIn = 0.2 - 0.9 * s;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, gx = (x / cs) | 0, gy = (y / cs) | 0; let f1 = 1e9, f2 = 1e9;
      for (let j = Math.max(0, gy - 1); j <= Math.min(gh - 1, gy + 1); j++) for (let q = j * gw + Math.max(0, gx - 1); q <= j * gw + Math.min(gw - 1, gx + 1); q++) {
        const e = Math.hypot(x + 0.5 - SX[q], y + 0.5 - SY[q]); if (e < f1) { f2 = f1; f1 = e; } else if (e < f2) f2 = e;
      }
      if (wear[k] > thr || (f2 - f1 < crackW && mid[k] > crackIn)) { d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = 0; }
      else for (let c = 0; c < 3; c++) d[i + c] += (255 - d[i + c]) * s * (0.1 + 0.03 * fine[k]);
    }
  }

  // ---- Index separations (screen printing): how a screen printer puts a photo on a tee: a few spot colours (the
  // picture's own main colours, or the palette if one is picked) printed as square dots side by side, never on top
  // of each other, so each colour has its own screen. Intensity: how many colours (3 to 8). Scale: dot size.
  function ssIndex(d, w, h, o) {
    const c = Math.max(1, Math.round(o.p / 3)), [cell, cw, ch] = cellMeans(d, w, h, c);
    diffuse(cell, cw, ch, KERNELS.ed_floyd, o.pal || mainColours(cell, 3 + Math.round(5 * o.str)), 1, o.rand);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = (((y / c) | 0) * cw + ((x / c) | 0)) * 4, i = (y * w + x) * 4; d[i] = cell[q]; d[i + 1] = cell[q + 1]; d[i + 2] = cell[q + 2]; }
  }

  // ---- Embroidery: the picture stitched in a few thread colours (its own 8 main colours, or the palette if one is
  // picked), laid out the way a design is digitised: narrow shapes (rings, letters, strokes) in satin, straight
  // parallel threads from edge to edge, rounded so they shine along the middle; wide areas in tatami fill, straight
  // rows of short stitches with the needle points staggered row to row, one angle per colour. Every shape has a
  // raised, shaded edge, and each stitch direction catches the light differently. Intensity: how raised and glossy.
  // Scale: thread size (and so the widest satin). The first version smeared noise along a bending direction: it
  // came out wavy and furry, with swirly satin across big areas.
  function ssSatin(d, w, h, o) {
    const n = w * h, s = o.str, pal = o.pal || mainColours(d, 8), id = new Uint8Array(n);
    const ch3 = [0, 1, 2].map((c) => { const f = new Float32Array(n); for (let k = 0; k < n; k++) f[k] = d[k * 4 + c]; return gaussBlur(f, w, h, 1.2); });
    for (let k = 0; k < n; k++) { let best = 0, bd = Infinity; for (let j = 0; j < pal.length; j++) { const e = (ch3[0][k] - pal[j][0]) ** 2 + (ch3[1][k] - pal[j][1]) ** 2 + (ch3[2][k] - pal[j][2]) ** 2; if (e < bd) { bd = e; best = j; } } id[k] = best; }
    // D: distance to the shape's edge (where the thread colour changes); M: the shape's half-width near here
    const D = new Float32Array(n), R2 = Math.SQRT2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x, me = id[k]; D[k] = (x > 0 && id[k - 1] !== me) || (x < w - 1 && id[k + 1] !== me) || (y > 0 && id[k - w] !== me) || (y < h - 1 && id[k + w] !== me) ? 0.5 : 1e6; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; let v = D[k]; if (x > 0) v = Math.min(v, D[k - 1] + 1); if (y > 0) { v = Math.min(v, D[k - w] + 1); if (x > 0) v = Math.min(v, D[k - w - 1] + R2); if (x < w - 1) v = Math.min(v, D[k - w + 1] + R2); } D[k] = v; }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const k = y * w + x; let v = D[k]; if (x < w - 1) v = Math.min(v, D[k + 1] + 1); if (y < h - 1) { v = Math.min(v, D[k + w] + 1); if (x < w - 1) v = Math.min(v, D[k + w + 1] + R2); if (x > 0) v = Math.min(v, D[k + w - 1] + R2); } D[k] = v; }
    const th = 1.4 + o.p * 0.2, half = Math.round(8 * th), Mh = new Float32Array(n), M = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x, me = id[k]; let m = 0; for (let q = y * w + Math.max(0, x - half - 2); q <= y * w + Math.min(w - 1, x + half + 2); q++) if (id[q] === me && D[q] > m) m = D[q]; Mh[k] = m; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x, me = id[k]; let m = 0; for (let yy = Math.max(0, y - half - 2); yy <= Math.min(h - 1, y + half + 2); yy++) { const q = yy * w + x; if (id[q] === me && Mh[q] > m) m = Mh[q]; } M[k] = m; }
    // stitch direction: satin across the shape (the way its edge faces); fill at one angle per colour
    const Dc = new Float32Array(n); for (let k = 0; k < n; k++) Dc[k] = Math.min(D[k], 2 * half);
    const [gx, gy] = slopes(gaussBlur(Dc, w, h, 1), w, h), xx = new Float32Array(n), yy = new Float32Array(n), xy = new Float32Array(n);
    for (let k = 0; k < n; k++) { xx[k] = gx[k] * gx[k]; yy[k] = gy[k] * gy[k]; xy[k] = gx[k] * gy[k]; }
    const bxx = gaussBlur(xx, w, h, 1.5), byy = gaussBlur(yy, w, h, 1.5), bxy = gaussBlur(xy, w, h, 1.5), TX = new Float32Array(n), TY = new Float32Array(n), sat = new Uint8Array(n);
    // one stitch type per shape, as it is digitised: satin when the whole shape is narrow enough, else fill (deciding
    // point by point put strips of satin in a fill wherever it ran narrow, under each letter on a banner)
    const comp = new Int32Array(n).fill(-1), stack = new Int32Array(n), wide = [];
    for (let k0 = 0; k0 < n; k0++) {
      if (comp[k0] >= 0) continue;
      const c = wide.length, me = id[k0]; let top = 0, m = 0; stack[top++] = k0; comp[k0] = c;
      while (top) {
        const q = stack[--top], x = q % w; if (D[q] > m) m = D[q];
        if (x > 0 && comp[q - 1] < 0 && id[q - 1] === me) { comp[q - 1] = c; stack[top++] = q - 1; }
        if (x < w - 1 && comp[q + 1] < 0 && id[q + 1] === me) { comp[q + 1] = c; stack[top++] = q + 1; }
        if (q >= w && comp[q - w] < 0 && id[q - w] === me) { comp[q - w] = c; stack[top++] = q - w; }
        if (q < n - w && comp[q + w] < 0 && id[q + w] === me) { comp[q + w] = c; stack[top++] = q + w; }
      }
      wide.push(!o.puff && m > half);
    }
    const ANG = pal.map((_, j) => Math.PI / 4 + j * 1.13);
    for (let k = 0; k < n; k++) {
      sat[k] = wide[comp[k]] ? 0 : 1; const a = sat[k] ? 0.5 * Math.atan2(2 * bxy[k], bxx[k] - byy[k]) : ANG[id[k]];
      TX[k] = Math.cos(a); TY[k] = Math.sin(a);
    }
    // satin threads: fine noise drawn along the stitch, each stitch running to its shape's edge
    const N = new Float32Array(n), S = new Float32Array(n), L = 2 * half + 2;
    for (let k = 0; k < n; k++) N[k] = o.rand() - 0.5;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x; if (!sat[k]) continue;
      const me = id[k]; let sum = N[k], cnt = 1;
      for (let dir = 1; dir >= -1; dir -= 2) {
        let px = x + 0.5, py = y + 0.5, tx = TX[k] * dir, ty = TY[k] * dir;
        for (let t = 0; t < L; t++) {
          px += tx; py += ty; if (px < 0 || py < 0 || px >= w || py >= h) break;
          const q = (py | 0) * w + (px | 0); if (id[q] !== me) break;
          sum += N[q]; cnt++; if (sat[q]) { let nx = TX[q], ny = TY[q]; if (nx * tx + ny * ty < 0) { nx = -nx; ny = -ny; } tx = nx; ty = ny; }
        }
      }
      S[k] = (sum / Math.sqrt(cnt)) * 3.4; // about -1..1
    }
    const Ls = 5 * th, r = Math.max(1, Math.round(th * 0.6));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, me = id[k], col = pal[me], sheen = (1 - 2 * TX[k] * TY[k]) / 2; // stitches across the light (from the top left) shine most
      let raw, spec;
      if (sat[k]) { // satin: a rounded column of threads, brightest along the middle
        const round = Math.sin((Math.PI / 2) * Math.min(1, D[k] / Math.max(1, M[k])));
        raw = o.puff ? 0.4 + 0.75 * round + 0.08 * S[k] : 0.66 + 0.4 * round + 0.1 * S[k]; spec = sheen * round * c01(0.6 + S[k]) * (o.puff ? 0.8 : 0.5);
      } else { // tatami: rows of round threads, a dip where the needle goes in, the points staggered row to row
        raw = 0; spec = 0;
        for (let sy = 0.25; sy < 1; sy += 0.5) for (let sx = 0.25; sx < 1; sx += 0.5) {
          const X = x + sx, Y = y + sy, u = X * TX[k] + Y * TY[k], v = (-X * TY[k] + Y * TX[k]) / th, row = Math.floor(v), cyl = Math.sin(Math.PI * (v - row));
          const f = u / Ls + row * 0.31, e = Math.min(f - Math.floor(f), Math.ceil(f) - f) * Ls, dip = 1 - 0.4 * Math.exp(-e * e * 1.5);
          raw += (0.6 + 0.48 * cyl) * dip / 4; spec += sheen * cyl ** 6 * dip * 0.4 / 4;
        }
      }
      const up = id[Math.max(0, y - r) * w + Math.max(0, x - r)] !== me, dn = id[Math.min(h - 1, y + r) * w + Math.min(w - 1, x + r)] !== me;
      const f = (1 + s * (raw - 0.95)) * (D[k] < 1 ? 1 - 0.35 * s : 1) * (up ? 1 + 0.1 * s : 1) * (dn ? 1 - 0.3 * s : 1), gl = 255 * s * spec;
      for (let c = 0; c < 3; c++) d[i + c] = col[c] * f + gl;
    }
  }

  // ---- Knitted jumper: the picture knitted in a few yarn colours (its own 6 main colours, or the palette if one is
  // picked), one colour per stitch, like a Christmas jumper; each stitch a V of two plump yarn legs with the yarn's
  // twist and dark gaps between. Intensity: how deep the stitches look. Scale: stitch size.
  function ssKnit(d, w, h, o) {
    const s = o.str, sw = Math.max(4, Math.round(3 + o.p * 0.75)), sh = Math.max(3, Math.round(sw * 0.8)), [cell, cw, ch] = cellMeans(d, w, h, sw, sh);
    diffuse(cell, cw, ch, KERNELS.ed_floyd, o.pal || mainColours(cell, 6), 1, o.rand);
    const K = new Float32Array(sw * sh), len = Math.hypot(0.4 * sw, sh), A = 0.55 * len, B = 0.2 * sw;
    for (let vy = 0; vy < sh; vy++) for (let ux = 0; ux < sw; ux++) {
      let raw = 0.22;
      for (const side of [-1, 1]) { // the left leg leans down to the right, the right leg down to the left
        const ax = (-side * 0.4 * sw) / len, ay = sh / len, dx = ux + 0.5 - sw * (0.5 + side * 0.2), dy = vy + 0.5 - sh * 0.45;
        const al = dx * ax + dy * ay, ac = -dx * ay + dy * ax, r2 = (al / A) ** 2 + (ac / B) ** 2;
        if (r2 < 1) raw = Math.max(raw, 0.5 + 0.55 * Math.pow(1 - r2, 0.35) + 0.07 * Math.sin(2 * Math.PI * ((al / len) * 3 + (ac / B) * 0.6)) - side * 0.035);
      }
      K[vy * sw + ux] = 1 + s * (raw - 0.95);
    }
    for (let y = 0; y < h; y++) {
      const cy = (y / sh) | 0, vy = y - cy * sh;
      for (let x = 0; x < w; x++) {
        const cx = (x / sw) | 0, q = (cy * cw + cx) * 4, i = (y * w + x) * 4, f = K[vy * sw + x - cx * sw] + s * 0.08 * (o.rand() - 0.5);
        d[i] = cell[q] * f; d[i + 1] = cell[q + 1] * f; d[i + 2] = cell[q + 2] * f;
      }
    }
  }

  // ---- Puff print: ink that rises as it cures, soft and rubbery: every part with ink stands up from the garment
  // with rounded edges, lit from the top left, with a soft shadow, a fine foam texture and the slightly pale, matte
  // colour of puff ink. White parts (the garment) stay flat. Ink colours: the picture's own, or the palette if one
  // is picked. Intensity: how raised. Scale: how rounded the edges.
  function ssPuff(d, w, h, o) {
    const n = w * h, s = o.str, L = tone01(d, w, h, 0), a = new Float32Array(n);
    for (let k = 0; k < n; k++) a[k] = c01((0.94 - L[k]) / 0.2);
    if (o.pal) for (let k = 0, i = 0; k < n; k++, i += 4) if (a[k] > 0) { const c = closestColor(d[i], d[i + 1], d[i + 2], o.pal); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; }
    const rad = 0.8 + o.p * 0.35, Hb = gaussBlur(a, w, h, rad), foam = noiseField(w, h, 0.6, 0.6, o.rand), H = new Float32Array(n);
    for (let k = 0; k < n; k++) H[k] = 1 - (1 - Hb[k]) ** 2 + 0.035 * foam[k] * a[k];
    const [gx, gy] = slopes(H, w, h), lift = 3 + 5 * rad, off = Math.max(1, Math.round(rad));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, nx = -gx[k] * lift, ny = -gy[k] * lift, lit = (-0.5 * nx - 0.6 * ny + 0.62) / Math.hypot(nx, ny, 1) / 0.62;
      const shadow = c01((H[Math.max(0, y - off) * w + Math.max(0, x - off)] - H[k]) * 1.5), f = (1 + a[k] * s * 0.9 * (lit - 1)) * (1 - 0.35 * s * shadow);
      for (let c = 0; c < 3; c++) d[i + c] = (d[i + c] + (255 - d[i + c]) * 0.1 * s * a[k]) * f;
    }
  }

  // ---- Fluted (reeded) glass: upright ribs, each a half-round lens that shows a mirrored, squeezed strip of
  // what is behind it, darker at each rib's sides, with a highlight down one side.
  function pmFluted(d, w, h, o) {
    const src = new Uint8ClampedArray(d), sw = Math.max(4, o.p * 2.5), s = o.str;
    for (let x = 0; x < w; x++) {
      const k = Math.floor(x / sw), ck = (k + 0.5) * sw, t = ((x - k * sw + 0.5) / sw) * 2 - 1;
      const sx = ck + (sw / 2) * (t * (1 - 2.4 * s) + 0.5 * s * t * t * t) - 0.5, shade = 1 - s * 0.3 * (1 - Math.sqrt(1 - t * t)), hi = 70 * s * Math.exp(-(((t + 0.45) / 0.13) ** 2));
      for (let y = 0; y < h; y++) { const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) d[i + c] = sample(src, w, h, sx, y, c) * shade + hi; }
    }
  }

  // ---- Red / cyan anaglyph: brightness taken as depth (bright = near, mid grey = on the page). Each row is
  // drawn twice, every pixel pushed sideways by its own depth: right for the left eye's view (red), left
  // for the right eye's (cyan), so near things cross and stand out of the page with 3D glasses. Where views
  // overlap the nearer pixel wins; stretched parts are filled in between. Half-colour: red is the left view in grey.
  function pmAnaglyph(d, w, h, o) {
    const src = new Uint8ClampedArray(d), depth = tone01(d, w, h, Math.max(1, o.p)), maxS = (o.str * w) / 50, col = new Float32Array(w * 3), zb = new Float32Array(w);
    for (let y = 0; y < h; y++) for (const eye of [1, -1]) {
      zb.fill(-1);
      let t0 = 0, z0 = 0;
      for (let x = 0; x < w; x++) {
        const k = y * w + x, z = depth[k], t1 = x + (eye * (z - 0.5) * maxS) / 2, kp = x ? k - 1 : k;
        if (!x) { t0 = t1 - 1; z0 = z; }
        for (let t = Math.max(0, Math.ceil(Math.min(t0, t1))); t <= Math.min(w - 1, Math.floor(Math.max(t0, t1))); t++) {
          let f = t1 === t0 ? 1 : (t - t0) / (t1 - t0);
          if (Math.abs(t1 - t0) > 1.5) f = z < z0 ? 1 : 0; // a gap opened behind a near edge: fill it with the farther side, not a smear
          const zz = z0 + (z - z0) * f;
          if (zz >= zb[t]) { zb[t] = zz; for (let c = 0; c < 3; c++) col[t * 3 + c] = src[kp * 4 + c] + (src[k * 4 + c] - src[kp * 4 + c]) * f; }
        }
        t0 = t1; z0 = z;
      }
      for (let t = 0, last = -1; t < w; t++) if (zb[t] >= 0) last = t; else if (last >= 0) col.copyWithin(t * 3, last * 3, last * 3 + 3); // gaps at the edge: repeat
      for (let t = w - 1, next = -1; t >= 0; t--) if (zb[t] >= 0) next = t; else if (next >= 0 && t < next) { let l = t; while (l >= 0 && zb[l] < 0) l--; if (l < 0) col.copyWithin(t * 3, next * 3, next * 3 + 3); }
      for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (eye === 1) d[i] = lumOf(col[x * 3], col[x * 3 + 1], col[x * 3 + 2]); else { d[i + 1] = col[x * 3 + 1]; d[i + 2] = col[x * 3 + 2]; } }
    }
  }

  // ---- Game Boy Camera (1998): a 128 x 112 picture in the 4 greens, with the sensor's blown-out contrast and
  // edge sharpening and a 2 x 2 Bayer dither, in the middle of a 160 x 144 screen inside a border frame.
  const GB = [[15, 56, 15], [48, 98, 48], [139, 172, 15], [155, 188, 15]], BAYER2 = [0, 2, 3, 1];
  const m8 = (a) => ((a % 8) + 8) % 8;
  function gbFrame(style, vx, vy) { // 0 darkest .. 3 lightest; the frame fills whatever is round the picture
    const ox = vx < 0 ? -vx : vx > 127 ? vx - 127 : 0, oy = vy < 0 ? -vy : vy > 111 ? vy - 111 : 0, dist = Math.max(ox, oy);
    if (dist === 1) return 0; // a dark line round the picture
    if (style === 2) return oy >= 4 && oy <= 9 && m8(vx) >= 2 && m8(vx) <= 5 ? 3 : dist === 2 ? 1 : 0; // film strip with sprocket holes
    if (dist === 2) return 3;
    if (style === 0) return m8(vx) % 4 === 0 && m8(vy) % 4 === 0 ? 1 : 3; // plain, dotted
    if (style === 1) return (Math.floor(vx / 4) + Math.floor(vy / 4)) & 1 ? 1 : 2; // checks
    return m8(vx + vy) < 4 ? 1 : 2; // stripes
  }
  function hwGbcam(d, w, h, o) {
    const ps = Math.min(w / 160, h / 144), x0 = (w - 128 * ps) / 2, y0 = (h - 112 * ps) / 2, sc = Math.max(128 / w, 112 / h), m = Math.max(1, Math.ceil(1 / sc / 2));
    const T = new Float32Array(128 * 112), s = o.str, out = new Uint8Array(128 * 112);
    for (let vy = 0; vy < 112; vy++) for (let vx = 0; vx < 128; vx++) { // the picture cropped to fill the window
      let sum = 0;
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
        const sx = w / 2 + (vx - 64 + (i + 0.5) / m) / sc - 0.5, sy = h / 2 + (vy - 56 + (j + 0.5) / m) / sc - 0.5;
        sum += lumOf(sample(d, w, h, sx, sy, 0), sample(d, w, h, sx, sy, 1), sample(d, w, h, sx, sy, 2));
      }
      T[vy * 128 + vx] = sum / (m * m * 255);
    }
    const lo = quantile(T, 0.03), hi = quantile(T, 0.97), B = gaussBlur(T, 128, 112, 1), st = (v) => c01((v - lo) / (hi - lo || 1));
    for (let k = 0; k < T.length; k++) {
      let t = st(T[k]); t += (t - st(B[k])) * 1.5 * s; // edge sharpening
      t = c01((t - 0.5) * (1 + 1.6 * s) + 0.5); // blown-out contrast
      out[k] = Math.min(3, Math.floor(t * 3 + (BAYER2[((k >> 7) & 1) * 2 + (k & 1)] + 0.5) / 4));
    }
    const style = (Math.max(1, Math.round(o.p)) - 1) % 4;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const vx = Math.floor((x - x0) / ps), vy = Math.floor((y - y0) / ps), i = (y * w + x) * 4;
      const c = GB[vx >= 0 && vy >= 0 && vx < 128 && vy < 112 ? out[vy * 128 + vx] : gbFrame(style, vx, vy)];
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
    }
  }

  // ---- Teletext (Ceefax, 1974): the screen as 40 x 25 characters, each split into 2 x 3 blocks, in 8 hard
  // colours. A block is lit in its row's current colour or left black, and a colour change takes up a whole
  // character as a black blank (the control code), so colour changes leave black gaps.
  // Mid-tones are dithered in blocks. Each row's colour changes are planned (dynamic programming) to give the closest picture under that rule.
  const TT = [[0, 0, 0], [255, 0, 0], [0, 255, 0], [255, 255, 0], [0, 0, 255], [255, 0, 255], [0, 255, 255], [255, 255, 255]];
  function hwTeletext(d, w, h, o) {
    const cols = 40, rows = 25, cwd = w / cols, cht = h / rows, sub = new Float32Array(cols * rows * 18);
    const edgeX = (c, i) => Math.min(w, Math.max(0, Math.round(c * cwd + (i * cwd) / 2))), edgeY = (r, j) => Math.min(h, Math.max(0, Math.round(r * cht + (j * cht) / 3)));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) {
      let sr = 0, sg = 0, sb = 0, k = 0;
      for (let y = edgeY(r, j); y < Math.max(edgeY(r, j) + 1, edgeY(r, j + 1)); y++) for (let x = edgeX(c, i); x < Math.max(edgeX(c, i) + 1, edgeX(c, i + 1)); x++) {
        const q = (Math.min(h - 1, y) * w + Math.min(w - 1, x)) * 4; sr += d[q]; sg += d[q + 1]; sb += d[q + 2]; k++;
      }
      const q = ((r * cols + c) * 6 + j * 2 + i) * 3; sub[q] = sr / k; sub[q + 1] = sg / k; sub[q + 2] = sb / k;
    }
    const d2 = (q, f) => (sub[q] - TT[f][0]) ** 2 + (sub[q + 1] - TT[f][1]) ** 2 + (sub[q + 2] - TT[f][2]) ** 2;
    const cost = (cell, f) => { let e = 0; for (let b = 0; b < 6; b++) { const q = (cell * 6 + b) * 3; e += Math.min(d2(q, 0), d2(q, f)); } return e; };
    const pen = (1 - o.str) * 4e5, colour = new Int8Array(cols * rows); // the colour each character is drawn in; 0 = a blank control code
    for (let r = 0; r < rows; r++) {
      let best = new Float64Array(8).fill(cost(r * cols, 0)); best[0] = Infinity; // character 0 is always a control code (graphics on)
      const back = [];
      for (let c = 1; c < cols; c++) {
        const cell = r * cols + c, blank = cost(cell, 0) + pen, nb = new Float64Array(8).fill(Infinity), from = new Int8Array(8), ctl = new Uint8Array(8);
        let mg = 1; for (let f = 2; f < 8; f++) if (best[f] < best[mg]) mg = f;
        for (let f = 1; f < 8; f++) {
          const keep = best[f] + cost(cell, f), swap = best[mg] + blank;
          if (keep <= swap) { nb[f] = keep; from[f] = f; } else { nb[f] = swap; from[f] = mg; ctl[f] = 1; }
        }
        back.push([from, ctl]); best = nb;
      }
      let f = 1; for (let g = 2; g < 8; g++) if (best[g] < best[f]) f = g;
      for (let c = cols - 1; c >= 1; c--) { const [from, ctl] = back[c - 1]; colour[r * cols + c] = ctl[f] ? 0 : f; f = from[f]; }
      colour[r * cols] = 0;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = Math.min(rows - 1, Math.floor(y / cht)), c = Math.min(cols - 1, Math.floor(x / cwd)), f = colour[r * cols + c], i = (y * w + x) * 4;
      let lit = 0;
      if (f) { // a block is lit when it holds more of colour f than a 4 x 4 Bayer threshold, so mid-tones become patterns
        const j = Math.min(2, Math.floor(((y - r * cht) / cht) * 3)), b = Math.min(1, Math.floor(((x - c * cwd) / cwd) * 2)), q = ((r * cols + c) * 6 + j * 2 + b) * 3, by = r * 3 + j, bx = c * 2 + b;
        const t = (sub[q] * TT[f][0] + sub[q + 1] * TT[f][1] + sub[q + 2] * TT[f][2]) / (TT[f][0] ** 2 + TT[f][1] ** 2 + TT[f][2] ** 2);
        if (t > (BAYER4[(by & 3) * 4 + (bx & 3)] + 0.5) / 16) lit = f;
      }
      d[i] = TT[lit][0]; d[i + 1] = TT[lit][1]; d[i + 2] = TT[lit][2];
    }
  }

  // ---- Vector oscilloscope: the picture's edges, thinned to single lines, drawn as a glowing green beam on a
  // dark screen with a graticule. The beam dwells at corners (Harris corner points), so they burn brighter,
  // and the phosphor's afterglow leaves a fading trail beside each line.
  function phosphor(d, i, I, base) { // green phosphor, going white-hot past full
    const hot = Math.max(0, I - 1);
    d[i] = base[0] + 60 * Math.min(1, I) + 190 * hot; d[i + 1] = base[1] + 255 * Math.min(1, I); d[i + 2] = base[2] + 110 * Math.min(1, I) + 150 * hot;
  }
  function hwScope(d, w, h, o) {
    const n = w * h, S = tone01(d, w, h, 1.4), [gx, gy] = slopes(S, w, h), mag = new Float32Array(n), line = new Float32Array(n);
    for (let k = 0; k < n; k++) mag[k] = Math.hypot(gx[k], gy[k]);
    const T = Math.max(1e-3, quantile(mag, 1 - (0.05 + 0.2 * o.str)));
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { // keep only the ridge of each edge
      const k = y * w + x; if (mag[k] < T) continue;
      const a = Math.atan2(gy[k], gx[k]), dk = Math.round(Math.sin(a)) * w + Math.round(Math.cos(a));
      if (mag[k] >= mag[k + dk] && mag[k] >= mag[k - dk]) line[k] = 1;
    }
    const [Jxx, Jyy, Jxy] = tensor(gx, gy, w, h, 1.5), hot = new Float32Array(n), trail = new Float32Array(n); let Rmax = 1e-12;
    for (let k = 0; k < n; k++) { const tr = Jxx[k] + Jyy[k], R = Jxx[k] * Jyy[k] - Jxy[k] * Jxy[k] - 0.05 * tr * tr; hot[k] = R; if (line[k] && R > Rmax) Rmax = R; }
    for (let k = 0; k < n; k++) hot[k] = line[k] * c01(hot[k] / (0.25 * Rmax));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let j = 1; j <= 5; j++) { const xx = x - j * 2; if (xx >= 0) v += line[y * w + xx] * 0.5 ** j; } trail[y * w + x] = v; }
    const core = gaussBlur(line, w, h, 0.6), glow = gaussBlur(line, w, h, 1.5 + o.p * 0.4), hg = gaussBlur(hot, w, h, 1.2), hw = gaussBlur(hot, w, h, 3.5), tr = gaussBlur(trail, w, h, 0.8);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, dvx = (x * 10) % w < 10, dvy = (y * 8) % h < 8, tick = (Math.abs(x - w / 2) < 3 && (y * 40) % h < 40) || (Math.abs(y - h / 2) < 3 && (x * 50) % w < 50);
      const g = dvx || dvy || tick ? 26 : 0; // the graticule, 10 x 8 divisions
      phosphor(d, k * 4, core[k] * 1.6 + glow[k] * 1.4 + tr[k] * 0.7 + hg[k] * 3 + hw[k] * 2, [5, 12 + g, 8 + g * 0.5]);
    }
  }

  // ---- Radar / sonar sweep: the picture as echo blips on a round screen. Blips sit on range rings, bigger
  // where the picture is brighter, and fade behind the sweeping arm; range rings, bearing lines and a glow.
  function hwRadar(d, w, h, o) {
    const n = w * h, S = tone01(d, w, h, 1.5), cx = (w - 1) / 2, cy = (h - 1) / 2, Rr = Math.min(w, h) * 0.47, sp = Math.max(4, o.p * 1.5), arm = -Math.PI * 0.3;
    const lo = quantile(S, 0.02), hi = quantile(S, 0.98), cut = 0.7 - 0.6 * o.str, E = new Float32Array(n), age = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
      age[k] = ((((arm - th) / (2 * Math.PI)) % 1) + 1) % 1; // 0 just swept .. 1 about to be swept again
      const ring = Math.round(r / sp); if (ring < 1 || r > Rr) continue;
      const ri = ring * sp, nc = Math.max(6, Math.round((2 * Math.PI * ri) / sp)), tj = (Math.round((th / (2 * Math.PI)) * nc) / nc) * 2 * Math.PI;
      const bx = cx + ri * Math.cos(tj), by = cy + ri * Math.sin(tj), echo = c01((c01((samp1(S, w, h, bx, by) - lo) / (hi - lo || 1)) - cut) / (1 - cut));
      if (echo > 0) E[k] = c01(sp * 0.5 * Math.sqrt(echo) + 0.5 - Math.hypot(x - bx, y - by)) * (0.4 + 0.6 * echo) * (0.12 + 0.88 * Math.exp(-age[k] * 3));
    }
    const G = gaussBlur(E, w, h, sp * 0.6);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy), i = k * 4;
      if (r > Rr + 2) { const v = 14 - 6 * Math.min(1, (r - Rr) / Rr); d[i] = v; d[i + 1] = v + 2; d[i + 2] = v + 1; continue; } // the bezel
      const th = Math.atan2(dy, dx), b = ((th % (Math.PI / 6)) + Math.PI / 6) % (Math.PI / 6), bear = Math.min(b, Math.PI / 6 - b) * r < 0.6;
      const ringLine = Math.abs(((r + Rr / 8) % (Rr / 4)) - Rr / 8) < 0.6, rim = Math.abs(r - Rr) < 1.5;
      const armLine = (age[k] < 0.05 || age[k] > 0.995) && Math.abs(Math.sin(th - arm)) * r < 1 ? 1 : 0;
      phosphor(d, i, E[k] * 1.4 + G[k] * 1.6 + 0.4 * Math.exp(-age[k] * 16) + armLine + (ringLine || bear ? 0.16 : 0) + (rim ? 0.6 : 0), [4, 10, 7]);
    }
  }

  // ---- Fish-finder sonar: the picture as echoes on a fish finder's screen. Whatever stands out from the
  // background echoes back: darker things on a light picture, lighter things on a dark one (the background
  // is the middle brightness of the picture's border). As on a real sounder, each column is one ping going
  // down: the top surface of a shape echoes hardest and the echo fades deeper inside it, so solid shapes go
  // red on top through yellow and cyan to blue. Coloured from deep-water navy to maroon at the strongest, with
  // a soft glow, grainy ragged edges, specks in the water and a seabed along the bottom. Intensity is the gain.
  const SONAR = [[0, [6, 10, 48]], [0.14, [10, 26, 120]], [0.27, [18, 64, 220]], [0.4, [40, 200, 235]], [0.52, [170, 235, 90]],
    [0.62, [250, 232, 40]], [0.74, [245, 130, 24]], [0.86, [205, 34, 22]], [1, [105, 10, 16]]];
  function hwSonar(d, w, h, o) {
    const n = w * h, R = o.rand, sz = Math.max(1, o.p * 0.3), L = tone01(d, w, h, 0), rim = [];
    for (let x = 0; x < w; x++) rim.push(L[x], L[(h - 1) * w + x]);
    for (let y = 0; y < h; y++) rim.push(L[y * w], L[y * w + w - 1]);
    const bg = quantile(rim, 0.5), sgn = bg > 0.5 ? -1 : 1, D = new Float32Array(n);
    for (let k = 0; k < n; k++) D[k] = sgn * (L[k] - bg);
    const hi = Math.max(0.15, quantile(D, 0.99)); // a nearly flat picture stays nearly empty water
    for (let k = 0; k < n; k++) D[k] = c01((D[k] / hi - 0.06) / 0.94);
    // the pings: a step up in hardness is a surface and echoes hard; everything passed through soaks up the sound
    // (the surface echo rings on for a few pixels, which makes the thick red band on top of a shape)
    // (and a target echoes weaker near its edges, which gives the yellow rim inside a shape around its red core)
    const Ds = gaussBlur(D, w, h, 1.2), Bw = gaussBlur(D, w, h, 6 + sz * 3), pen = h * (0.05 + 0.1 * o.str), ring = Math.exp(-1 / (5 + sz * 2)), E = new Float32Array(n);
    for (let x = 0; x < w; x++) for (let y = 0, acc = 0, rd = 0; y < h; y++) {
      const k = y * w + x; rd = rd * ring + 0.3 * (y ? Math.max(0, Ds[k] - Ds[k - w]) : 0);
      E[k] = (0.35 + 0.65 * Math.exp(-acc / pen)) * (0.3 + 0.7 * Bw[k]) * D[k] * (0.75 + rd * 4); acc += D[k]; // never fully soaked up: detail inside still shows
    }
    const hb = h * 0.075, line = noiseField(w, 1, Math.max(2, w * 0.04), 0, R); // the seabed, with a gently rolling top
    for (let x = 0; x < w; x++) { const top = Math.floor(h - hb * (1.2 + 0.35 * line[x])); for (let y = Math.max(0, top); y < h; y++) E[y * w + x] = 0.85 + 0.15 * ((y - top) / hb); }
    const B = gaussBlur(E, w, h, 1.5 + sz * 1.5), g = 0.6 + 0.95 * o.str;
    for (let k = 0; k < n; k++) { const e = (0.55 * E[k] + 0.6 * B[k]) * g; E[k] = e < 0.85 ? e : 0.85 + (e - 0.85) * 0.35; } // soft top: cores keep some grain
    for (let s = n * 0.0004 * o.str; s > 0; s--) { // specks in the water: plankton, bait
      const x = (R() * (w - 1)) | 0, k = ((R() * (h - hb * 1.7)) | 0) * w + x;
      E[k] = Math.max(E[k], 0.3 + 0.25 * R()); E[k + 1] = Math.max(E[k + 1], 0.22);
    }
    const grain = noiseField(w, h, sz * 1.5, sz * 0.5, R), jx = noiseField(w, h, sz * 0.5, sz * 0.5, R), jy = noiseField(w, h, sz * 0.5, sz * 0.5, R);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, e = samp1(E, w, h, x + jx[k] * sz * 1.8, y + jy[k] * sz); // jittered: ragged, spiky edges
      const c = ramp(SONAR, c01(e + (0.02 + 0.08 * Math.min(1, e * 3)) * (0.9 * grain[k] + 0.6 * (R() - 0.5))));
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
    }
  }

  // ---- E-ink ghosting: the picture in the 16 greys of an e-reader (lightly dithered) on its grey-white
  // panel, with a faint, soft, inverted ghost of an earlier page, shifted, left by a screen that did not
  // fully refresh.
  function hwEink(d, w, h, o) {
    const n = w * h, L = tone01(d, w, h, 0), G = gaussBlur(L, w, h, 1.5), ox = Math.round(o.p * 2.5), oy = Math.round(o.p * 1.5), a = 0.08 + 0.45 * o.str, tex = noiseField(w, h, 0.8, 0.8, o.rand);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, q = Math.min(15, Math.floor(L[k] * 15 + (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16)) / 15;
      const gx = x - ox, gy = y - oy, ghost = gx >= 0 && gy >= 0 ? 0.5 - G[gy * w + gx] : 0; // inverted, centred on mid grey
      const v = c01(q + ghost * a);
      d[i] = 40 + 176 * v + tex[k] * 2; d[i + 1] = 40 + 174 * v + tex[k] * 2; d[i + 2] = 44 + 162 * v + tex[k] * 2;
    }
  }

  // ---- Thin-film interference (oil slick, soap film, holographic foil): the tone and its slope taken as the
  // thickness of a film of oil; each wavelength is reflected as strongly as its two reflections, off the
  // film's top and bottom, line up. Thin film is dark, then come gold, magenta, blue and green bands, and
  // thick film goes pastel, as oil on a wet road does.
  const specRGB = (l) => { const g = (m, s) => Math.exp(-(((l - m) / s) ** 2) / 2); return [g(600, 40) + 0.3 * g(440, 20), g(545, 45), 1.1 * g(452, 28)]; };
  const FILM = (() => {
    const ls = [], tot = [0, 0, 0];
    for (let l = 400; l <= 700; l += 15) { const c = specRGB(l); ls.push([l, c]); for (let j = 0; j < 3; j++) tot[j] += c[j]; }
    return ls.map(([l, c]) => [l, c.map((v, j) => v / tot[j])]);
  })();
  function opOilslick(d, w, h, o) {
    const n = w * h, S = tone01(d, w, h, 2 + o.p * 0.25), [gx, gy] = slopes(S, w, h), maxT = 300 + o.p * 60, lut = new Float32Array((Math.ceil(maxT) + 2) * 3);
    for (let t = 0; t * 3 < lut.length; t++) { // colour by film thickness, 1 nm steps (oil n = 1.45)
      let r = 0, g = 0, b = 0;
      for (const [l, c] of FILM) { const f = Math.sin((2 * Math.PI * 1.45 * t) / l) ** 2; r += c[0] * f; g += c[1] * f; b += c[2] * f; }
      const m = (r + g + b) / 3; lut[t * 3] = m + (r - m) * 1.7; lut[t * 3 + 1] = m + (g - m) * 1.7; lut[t * 3 + 2] = m + (b - m) * 1.7;
    }
    for (let k = 0; k < n; k++) {
      const t = Math.round(maxT * c01(0.06 + 0.8 * S[k] + Math.hypot(gx[k], gy[k]) * 5)) * 3, lit = (0.3 + 0.9 * S[k]) * 1.5 * 255, i = k * 4;
      for (let j = 0; j < 3; j++) d[i + j] = d[i + j] + (clamp(lut[t + j] * lit) - d[i + j]) * o.str;
    }
  }

  // ---- Diffraction grating / star filter: each small bright highlight split into rainbow streaks along 6 arms (60° apart)
  // or 4 (90°). Along each streak the colours run violet to red, then repeat fainter (the second order).
  function opDiffract(d, w, h, o, arms) {
    const n = w * h, L = tone01(d, w, h, 0), B = gaussBlur(L, w, h, 5), len = 16 + o.p * 8, em = [], acc = [new Float32Array(n), new Float32Array(n), new Float32Array(n)], lut = [];
    for (let cy = 0; cy < h; cy += 9) for (let cx = 0; cx < w; cx += 9) { // emitters: the brightest pixel of each 9 x 9 square; small bright spots count most
      let k = cy * w + cx, best = -1;
      for (let y = cy; y < Math.min(h, cy + 9); y++) for (let x = cx; x < Math.min(w, cx + 9); x++) { const v = L[y * w + x] + o.rand() * 0.004; if (v > best) { best = v; k = y * w + x; } } // the jitter breaks ties, so flat white doesn't streak in a grid
      const v = c01((L[k] - 0.72) / 0.28) ** 2 * (0.35 + 0.65 * c01((L[k] - B[k]) / 0.1));
      if (v > 0.01) em.push([v, k % w, (k / w) | 0]);
    }
    em.sort((a, b) => b[0] - a[0]); em.length = Math.min(em.length, 800); // the brightest, so a white sky doesn't take seconds
    for (let t = 0; t <= 64; t++) { const f = t / 64, ord = f * 2.2, a = (ord < 1 ? 1 : 0.45) * (1 - f) ** 1.4; lut.push(specRGB(400 + 300 * (ord % 1)).map((v) => v * a)); }
    for (const [v, ex, ey] of em) for (let a = 0; a < arms; a++) {
      const ang = (a / arms) * 2 * Math.PI, ux = Math.cos(ang), uy = Math.sin(ang);
      for (let t = 2; t < len; t++) {
        const x = Math.round(ex + ux * t), y = Math.round(ey + uy * t); if (x < 0 || y < 0 || x >= w || y >= h) break;
        const c = lut[Math.round((t / len) * 64)], k = y * w + x; acc[0][k] += c[0] * v; acc[1][k] += c[1] * v; acc[2][k] += c[2] * v;
      }
    }
    const g = o.str * 0.9 * 255;
    for (let j = 0; j < 3; j++) { const b = gaussBlur(acc[j], w, h, 0.7); for (let k = 0; k < n; k++) d[k * 4 + j] = 255 - (255 - d[k * 4 + j]) * (1 - c01((b[k] * g) / 255)); } // screen: streaks show over the darks, not as a grid over white
  }

  // ---- Tilt-shift miniature: a sharp band across the picture, a little below the middle, blurring more and
  // more above and below it, with stronger colour and contrast, so real scenes look like toy models.
  function opTiltShift(d, w, h, o) {
    const n = w * h, maxS = 1 + o.p * 0.6, ch = [0, 1, 2].map((c) => { const f = new Float32Array(n); for (let k = 0; k < n; k++) f[k] = d[k * 4 + c]; return f; });
    const lv = [ch, ...[0.34, 0.67, 1].map((f) => ch.map((p) => gaussBlur(p, w, h, maxS * f)))], yc = h * 0.58, band = h * (0.2 - 0.14 * o.str), feather = h * 0.28;
    for (let y = 0; y < h; y++) {
      const b = c01((Math.abs(y - yc) - band) / feather) * 3, l0 = Math.min(2, Math.floor(b)), f = b - l0;
      for (let x = 0; x < w; x++) {
        const k = y * w + x, i = k * 4, c = [0, 1, 2].map((j) => lv[l0][j][k] * (1 - f) + lv[l0 + 1][j][k] * f), m = lumOf(c[0], c[1], c[2]);
        for (let j = 0; j < 3; j++) d[i + j] = (m + (c[j] - m) * 1.45 - 128) * 1.1 + 128;
      }
    }
  }

  // ---- Heat haze (schlieren): pixels pushed up and down, and a little sideways, by a flat, rippling noise
  // field, stronger towards the bottom where the ground is hottest, with faint light and dark shimmer where
  // the air bends the light most.
  function opHeatHaze(d, w, h, o) {
    const n = w * h, src = new Uint8ClampedArray(d), sz = Math.max(1.5, o.p * 0.6), A = o.str * (0.8 + sz * 0.55), a = noiseField(w, h, sz * 4, sz * 0.7, o.rand), b = noiseField(w, h, sz * 3, sz * 0.8, o.rand);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, ramp = 0.15 + 0.85 * (y / (h - 1)) ** 1.5, sx = x + b[k] * A * 0.3 * ramp, sy = y + a[k] * A * ramp;
      const shim = 1 + 0.05 * o.str * ramp * (a[Math.min(n - 1, k + w)] - a[Math.max(0, k - w)]) * sz;
      for (let c = 0; c < 3; c++) d[i + c] = sample(src, w, h, sx, sy, c) * shim;
    }
  }

  // ---- Darkfield microscope (Rheinberg lighting): flat areas go black and only fine edges light up, gold on
  // edges facing one way and cyan on the other, as if lit from the side through coloured filters.
  function opDarkfield(d, w, h, o) {
    const n = w * h, sg = 0.6 + o.p * 0.3, L = tone01(d, w, h, 0), A = gaussBlur(L, w, h, sg), B = gaussBlur(L, w, h, sg * 3), [gx, gy] = slopes(B, w, h), rim = new Float32Array(n);
    for (let k = 0; k < n; k++) rim[k] = Math.abs(A[k] - B[k]);
    const top = Math.max(0.02, quantile(rim, 0.995));
    for (let k = 0; k < n; k++) rim[k] = c01(rim[k] / top) ** 0.8 * (0.4 + 0.9 * o.str);
    const glow = gaussBlur(rim, w, h, sg * 2);
    for (let k = 0; k < n; k++) {
      const m = 0.5 + 0.5 * Math.cos(Math.atan2(gy[k], gx[k]) + Math.PI / 4), v = rim[k] * 1.1 + glow[k] * 0.6, i = k * 4;
      d[i] = 2 + v * (70 + 185 * m); d[i + 1] = 3 + v * (220 - 30 * m); d[i + 2] = 6 + v * (255 - 185 * m); // cyan .. gold
    }
  }

  // ---- Flow-field engraving: evenly spaced ink lines that follow the picture's contours (read with a
  // structure tensor so they don't flip), drifting with smooth noise where the picture is flat; thick in the
  // darks, hairline in the lights, gone in white. A line stops before it crowds another (Jobard & Lefer 1997).
  // Evenly spaced streamlines along the contours of tone S (0..1). Returns the lines, each [[x, y], ...] 1 px apart.
  function streamlines(S, w, h, sep, R) {
    const n = w * h, [gx, gy] = slopes(S, w, h), [Jxx, Jyy, Jxy] = tensor(gx, gy, w, h, sep * 1.2);
    const nz = noiseField(w, h, sep * 8, sep * 8, R), ux = new Float32Array(n), uy = new Float32Array(n); let Emax = 1e-12;
    for (let k = 0; k < n; k++) Emax = Math.max(Emax, Jxx[k] + Jyy[k]);
    for (let k = 0; k < n; k++) {
      const E = Jxx[k] + Jyy[k] + 1e-12, e = c01(E / (Emax * 0.03)), tx = ((Jxx[k] - Jyy[k]) / E) * e + Math.cos(nz[k] * 2.4) * (1 - e), ty = ((2 * Jxy[k]) / E) * e + Math.sin(nz[k] * 2.4) * (1 - e);
      const a = 0.5 * Math.atan2(ty, tx) + Math.PI / 2; ux[k] = Math.cos(a); uy[k] = Math.sin(a);
    }
    const cell = sep / 2, gw = Math.ceil(w / cell) + 1, gh = Math.ceil(h / cell) + 1, grid = Array.from({ length: gw * gh }, () => []);
    const crowded = (x, y, r) => {
      const ci = Math.floor(x / cell), cj = Math.floor(y / cell), rr = Math.ceil(r / cell);
      for (let j = Math.max(0, cj - rr); j <= Math.min(gh - 1, cj + rr); j++) for (let i = Math.max(0, ci - rr); i <= Math.min(gw - 1, ci + rr); i++)
        for (const p of grid[j * gw + i]) if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < r * r) return true;
      return false;
    };
    const dir = (x, y, px, py) => { const k = Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x))); return ux[k] * px + uy[k] * py < 0 ? [-ux[k], -uy[k]] : [ux[k], uy[k]]; };
    const trace = (x, y, px, py) => {
      const pts = [];
      for (let s = 0; s < 600; s++) {
        const [ax, ay] = dir(x, y, px, py), [bx, by] = dir(x + ax * 0.5, y + ay * 0.5, ax, ay);
        x += bx; y += by; px = bx; py = by;
        if (x < 0 || y < 0 || x > w - 1 || y > h - 1 || crowded(x, y, sep * 0.5)) break;
        pts.push([x, y]);
      }
      return pts;
    };
    const seeds = []; for (let y = sep / 2; y < h; y += sep * 0.7) for (let x = sep / 2; x < w; x += sep * 0.7) seeds.push([x, y]);
    for (let i = seeds.length - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0; [seeds[i], seeds[j]] = [seeds[j], seeds[i]]; }
    const lines = [];
    for (const [sx, sy] of seeds) {
      if (crowded(sx, sy, sep * 0.9)) continue;
      const k = Math.min(h - 1, Math.round(sy)) * w + Math.min(w - 1, Math.round(sx)), fwd = trace(sx, sy, ux[k], uy[k]), bwd = trace(sx, sy, -ux[k], -uy[k]), pts = bwd.reverse().concat([[sx, sy]], fwd);
      if (pts.length < sep * 1.5) continue;
      for (const p of pts) grid[Math.floor(p[1] / cell) * gw + Math.floor(p[0] / cell)].push(p);
      lines.push(pts);
    }
    return lines;
  }
  function ptFlowField(d, w, h, o) {
    const n = w * h, sep = Math.max(3, o.p * 1.1), S = tone01(d, w, h, 1.2), cov = new Float32Array(n);
    for (const pts of streamlines(S, w, h, sep, o.rand)) for (const p of pts) {
      const t = samp1(S, w, h, p[0], p[1]); if (t > 0.97) continue;
      disc(cov, w, h, p[0], p[1], Math.max(0.35, (1 - t) ** 1.1 * sep * 0.55 * (0.35 + 0.65 * o.str)));
    }
    for (let k = 0; k < n; k++) { const i = k * 4, v = cov[k]; d[i] = 250 - 232 * v; d[i + 1] = 248 - 230 * v; d[i + 2] = 244 - 222 * v; }
  }

  // ---- Quadtree: the picture split into squares, and each square split in four again while its colours vary
  // more than the threshold, down to the smallest size. Flat areas stay as big blocks and detail goes down to
  // small ones. Each square is its average colour, with a thin darker edge so the squares show.
  function ptQuadtree(d, w, h, o) {
    const W1 = w + 1, I = [0, 1, 2, 3].map(() => new Float64Array(W1 * (h + 1))); // running sums of r, g, b and r² + g² + b²
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2], v = [r, g, b, r * r + g * g + b * b], q = (y + 1) * W1 + x + 1;
      for (let c = 0; c < 4; c++) I[c][q] = v[c] + I[c][q - 1] + I[c][q - W1] - I[c][q - W1 - 1];
    }
    const box = (c, x0, y0, x1, y1) => I[c][y1 * W1 + x1] - I[c][y0 * W1 + x1] - I[c][y1 * W1 + x0] + I[c][y0 * W1 + x0];
    const minS = o.p / 2, T = 25 + 2500 * (1 - o.str) ** 2; let size = 1; while (size < Math.max(w, h)) size *= 2;
    const todo = [[0, 0, size]];
    while (todo.length) {
      const [x0, y0, s] = todo.pop(); if (x0 >= w || y0 >= h) continue;
      const x1 = Math.min(w, x0 + s), y1 = Math.min(h, y0 + s), N = (x1 - x0) * (y1 - y0), m = [0, 1, 2].map((c) => box(c, x0, y0, x1, y1) / N);
      const v = box(3, x0, y0, x1, y1) / N / 3 - (m[0] * m[0] + m[1] * m[1] + m[2] * m[2]) / 3; // colour variance per channel
      if (s > minS && s > 1 && v > T) { const hs = s / 2; todo.push([x0, y0, hs], [x0 + hs, y0, hs], [x0, y0 + hs, hs], [x0 + hs, y0 + hs, hs]); continue; }
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4, e = s >= 4 && (x === x0 || y === y0) ? 0.82 : 1; d[i] = m[0] * e; d[i + 1] = m[1] * e; d[i + 2] = m[2] * e; }
    }
  }

  // ---- Single-line drawing (TSP art): dots scattered thickest in the darks, then joined into one unbroken
  // line: nearest neighbour first, then untangled by 2-opt (two crossing segments swapped for two that don't).
  // Made to be drawn by a pen plotter in one go.
  function ptTsp(d, w, h, o) {
    const n = w * h, R = o.rand, cs = Math.max(1.5, o.p * 0.5), S = tone01(d, w, h, cs * 0.5), gam = 0.8 + o.str * 1.6, X = [], Y = [];
    for (let gy = 0; gy < h; gy += cs) for (let gx = 0; gx < w; gx += cs) { // one try per square of a jittered grid
      const x = gx + R() * cs, y = gy + R() * cs;
      if (x < w && y < h && R() < (1 - S[(y | 0) * w + (x | 0)]) ** gam) { X.push(x); Y.push(y); }
    }
    const N = X.length, cov = new Float32Array(n);
    if (N > 1) {
      const gc = cs * 2, gw = Math.ceil(w / gc), gh = Math.ceil(h / gc), cellOf = (i) => Math.min(gh - 1, (Y[i] / gc) | 0) * gw + Math.min(gw - 1, (X[i] / gc) | 0);
      const buckets = Array.from({ length: gw * gh }, () => []), slot = new Int32Array(N), dist = (a, b) => Math.hypot(X[a] - X[b], Y[a] - Y[b]);
      for (let i = 0; i < N; i++) { const b = buckets[cellOf(i)]; slot[i] = b.length; b.push(i); }
      const take = (i) => { const b = buckets[cellOf(i)], last = b.pop(); if (last !== i) { b[slot[i]] = last; slot[last] = slot[i]; } };
      const ring = (i, r, f) => { const ci = (X[i] / gc) | 0, cj = (Y[i] / gc) | 0; for (let j = cj - r; j <= cj + r; j++) for (let c = ci - r; c <= ci + r; c++) if ((Math.abs(j - cj) === r || Math.abs(c - ci) === r) && j >= 0 && c >= 0 && j < gh && c < gw) for (const q of buckets[j * gw + c]) f(q); };
      const tour = new Int32Array(N); take(0);
      for (let s = 1; s < N; s++) { // nearest neighbour
        const a = tour[s - 1]; let best = -1, bd = Infinity;
        for (let r = 0; r < gw + gh && (best < 0 || (r - 1) * gc < bd); r++) ring(a, r, (q) => { const dq = dist(a, q); if (dq < bd) { bd = dq; best = q; } });
        tour[s] = best; take(best);
      }
      for (let i = 0; i < N; i++) { const b = buckets[cellOf(i)]; slot[i] = b.length; b.push(i); }
      const nbr = []; for (let i = 0; i < N; i++) { const c = []; for (let r = 0; r < 2; r++) ring(i, r, (q) => q !== i && c.push(q)); c.sort((a, b) => dist(i, a) - dist(i, b)); nbr.push(c.slice(0, 8)); }
      const pos = new Int32Array(N); tour.forEach((c, i) => (pos[c] = i));
      for (let pass = 0; pass < 4; pass++) { // 2-opt on the open path, trying only near neighbours
        let improved = 0;
        for (let i = 0; i < N - 1; i++) for (const b of nbr[tour[i]]) {
          let p = i, q = pos[b]; if (p > q) [p, q] = [q, p];
          if (q === p + 1 || q + 1 >= N) continue;
          const A = tour[p], B = tour[p + 1], C = tour[q], D = tour[q + 1];
          if (dist(A, B) + dist(C, D) - dist(A, C) - dist(B, D) > 1e-6) {
            for (let l = p + 1, r = q; l < r; l++, r--) { const t = tour[l]; tour[l] = tour[r]; tour[r] = t; pos[tour[l]] = l; pos[tour[r]] = r; }
            improved++; break;
          }
        }
        if (!improved) break;
      }
      for (let s = 1; s < N; s++) strokeSeg(cov, w, h, X[tour[s - 1]], Y[tour[s - 1]], X[tour[s]], Y[tour[s]], 0.45);
    }
    for (let k = 0; k < n; k++) { const i = k * 4, v = cov[k]; d[i] = 252 - 236 * v; d[i + 1] = 251 - 235 * v; d[i + 2] = 248 - 230 * v; }
  }

  // ---- String art: pins round a circle and one thread wound from pin to pin, each time to the pin whose
  // straight line crosses the most dark still to cover (greedy, as string-art machines plan it). Threads
  // build up where they cross, so the picture appears from straight lines alone.
  function ptStringArt(d, w, h, o) {
    const cx = w / 2, cy = h / 2, rad = Math.min(w, h) * 0.47, D = Math.max(16, Math.min(200, Math.round(rad * 2))), P = 120 + Math.round(o.p) * 8, lines = Math.round(800 + 3200 * o.str);
    const sc = (2 * rad) / D, T = new Float32Array(D * D), Lb = gaussBlur(lumArr(d, w * h), w, h, Math.max(0.5, sc * 0.5)), px = new Float32Array(P), py = new Float32Array(P);
    for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) if ((i + 0.5 - D / 2) ** 2 + (j + 0.5 - D / 2) ** 2 <= (D / 2) ** 2)
      T[j * D + i] = 1 - samp1(Lb, w, h, cx + (i + 0.5 - D / 2) * sc, cy + (j + 0.5 - D / 2) * sc) / 255;
    const inC = T.filter((v) => v > 0), lo = quantile(inC, 0.02), hi = quantile(inC, 0.98); // stretch the darkness inside the circle
    for (let k = 0; k < T.length; k++) T[k] = T[k] > 0 ? (hi - lo > 0.05 ? c01((T[k] - lo) / (hi - lo)) : T[k]) ** 1.5 : 0; // a flat picture keeps its own darkness
    for (let k = 0; k < P; k++) { px[k] = D / 2 + (D / 2 - 0.5) * Math.cos((2 * Math.PI * k) / P); py[k] = D / 2 + (D / 2 - 0.5) * Math.sin((2 * Math.PI * k) / P); }
    const used = new Uint8Array(P * P), seq = [0], lw = 0.12, gap = Math.max(2, Math.round(P / 25)); let cur = 0;
    for (let step = 0; step < lines; step++) {
      let best = -1, bs = 0;
      for (let k = 0; k < P; k++) {
        const g = Math.abs(k - cur); if (Math.min(g, P - g) < gap || used[cur * P + k]) continue;
        const x0 = px[cur], y0 = py[cur], dx = px[k] - x0, dy = py[k] - y0, m = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))); let sum = 0;
        for (let t = 0; t <= m; t++) sum += T[((y0 + (dy * t) / m) | 0) * D + ((x0 + (dx * t) / m) | 0)];
        if (sum / (m + 1) > bs) { bs = sum / (m + 1); best = k; }
      }
      if (best < 0) break; // nothing dark left to cover
      const x0 = px[cur], y0 = py[cur], dx = px[best] - x0, dy = py[best] - y0, m = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
      for (let t = 0; t <= m; t++) T[((y0 + (dy * t) / m) | 0) * D + ((x0 + (dx * t) / m) | 0)] -= lw;
      used[cur * P + best] = used[best * P + cur] = 1; seq.push(best); cur = best;
    }
    const acc = new Float32Array(w * h), pins = new Float32Array(w * h), a = Math.min(0.85, lw * sc), ox = (k) => cx + (px[k] - D / 2) * sc, oy = (k) => cy + (py[k] - D / 2) * sc;
    for (let s = 1; s < seq.length; s++) wuLine(acc, w, h, ox(seq[s - 1]), oy(seq[s - 1]), ox(seq[s]), oy(seq[s]));
    for (let k = 0; k < P; k++) disc(pins, w, h, ox(k), oy(k), Math.max(0.8, Math.min(2, sc * 0.4)));
    for (let k = 0; k < w * h; k++) {
      const f = (1 - a) ** acc[k], i = k * 4, p = pins[k];
      d[i] = (24 + 221 * f) * (1 - p) + 150 * p; d[i + 1] = (22 + 219 * f) * (1 - p) + 140 * p; d[i + 2] = (30 + 202 * f) * (1 - p) + 120 * p;
    }
  }

  // ---- Cellular automata: the picture cut into black and white cells (darker than mid grey = alive), then
  // run for 1 to 5 generations, the picture's edge repeating outwards. Conway's Game of Life (born on 3
  // neighbours, survives on 2 or 3) eats solid areas into lacy outlines; Day & Night (born on 3, 6, 7 or 8,
  // survives on 3, 4, 6, 7 or 8) keeps solids and roughens and grows their edges.
  function ptAutomaton(d, w, h, o, born, live) {
    const c = Math.max(1, Math.round(o.p / 2)), gw = Math.ceil(w / c), gh = Math.ceil(h / c), gens = 1 + Math.round(o.str * 4);
    let A = new Uint8Array(gw * gh);
    for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
      let s = 0, k = 0;
      for (let y = cy * c; y < Math.min(h, (cy + 1) * c); y++) for (let x = cx * c; x < Math.min(w, (cx + 1) * c); x++) { const i = (y * w + x) * 4; s += lumOf(d[i], d[i + 1], d[i + 2]); k++; }
      A[cy * gw + cx] = s / k < 128 ? 1 : 0;
    }
    for (let g = 0; g < gens; g++) {
      const B = new Uint8Array(gw * gh);
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        let nb = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) nb += A[Math.min(gh - 1, Math.max(0, y + j)) * gw + Math.min(gw - 1, Math.max(0, x + i))];
        B[y * gw + x] = ((A[y * gw + x] ? live : born) >> nb) & 1;
      }
      A = B;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = A[((y / c) | 0) * gw + ((x / c) | 0)] ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v; }
  }

  // ==== 124-181: garment, merch, shop and fun looks (Dec 2026) ===================================================

  // Distance (chamfer, steps 1 and √2) from each pixel where m is set to the nearest pixel where it isn't; 0 there.
  function distTo(m, w, h) {
    const n = w * h, D = new Float32Array(n), R2 = Math.SQRT2;
    for (let k = 0; k < n; k++) D[k] = m[k] ? 1e9 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x; if (!D[k]) continue; let v = D[k];
      if (x > 0) v = Math.min(v, D[k - 1] + 1);
      if (y > 0) { v = Math.min(v, D[k - w] + 1); if (x > 0) v = Math.min(v, D[k - w - 1] + R2); if (x < w - 1) v = Math.min(v, D[k - w + 1] + R2); }
      D[k] = v;
    }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
      const k = y * w + x; if (!D[k]) continue; let v = D[k];
      if (x < w - 1) v = Math.min(v, D[k + 1] + 1);
      if (y < h - 1) { v = Math.min(v, D[k + w] + 1); if (x < w - 1) v = Math.min(v, D[k + w + 1] + R2); if (x > 0) v = Math.min(v, D[k + w - 1] + R2); }
      D[k] = v;
    }
    return D;
  }
  // a repeatable random number for a grid cell
  const hrand = (i, j, s) => {
    let t = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(j + 0x632be5ab, 0xc2b2ae35) ^ s;
    t = Math.imul(t ^ (t >>> 15), 0x2c1b3c6d); t = Math.imul(t ^ (t >>> 12), 0x297a2d39); return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
  const fsample = (F, w, h, x, y) => {
    x = x < 0 ? 0 : x > w - 1 ? w - 1 : x; y = y < 0 ? 0 : y > h - 1 ? h - 1 : y;
    const x0 = x | 0, y0 = y | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
    return (F[y0 * w + x0] * (1 - fx) + F[y0 * w + x1] * fx) * (1 - fy) + (F[y1 * w + x0] * (1 - fx) + F[y1 * w + x1] * fx) * fy;
  };
  function blurRGB(d, w, h, s) {
    const n = w * h, ch = [0, 1, 2].map(() => new Float32Array(n));
    for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) ch[c][k] = d[k * 4 + c];
    return s > 0.3 ? ch.map((f) => gaussBlur(f, w, h, s)) : ch;
  }
  const mix = (a, b, t) => a + (b - a) * t;
  // Bare garment or paper: see-through in the source (o.alpha), or near-white that joins the picture's edge (a logo's
  // background). White inside the design (a letter's counter, a white star) is ink.
  function bareMask(d, w, h, o) {
    const n = w * h, m = new Uint8Array(n), st = new Int32Array(n), A = o.alpha; let top = 0;
    const push = (k) => { if (m[k]) return; const i = k * 4; if ((A && A[k] < 128) || (d[i] > 232 && d[i + 1] > 232 && d[i + 2] > 232)) { m[k] = 1; st[top++] = k; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (top) { const k = st[--top], x = k % w; if (x > 0) push(k - 1); if (x < w - 1) push(k + 1); if (k >= w) push(k - w); if (k < n - w) push(k + w); }
    if (A) for (let k = 0; k < n; k++) if (A[k] < 128) m[k] = 1;
    return m;
  }
  // [bare, ink cover 0..1 soft at the edge]. Pulls the ink's own colour into its anti-aliased rim first, so a logo's
  // light edge pixels don't leave a white halo once the bare part becomes a dark garment.
  function inkCover(d, w, h, o) {
    const n = w * h, bare = bareMask(d, w, h, o), ink = new Float32Array(n);
    for (let k = 0; k < n; k++) ink[k] = bare[k] ? 0 : 1;
    const D = distTo(ink, w, h), src = new Uint8ClampedArray(d);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x; if (!ink[k] || D[k] > 2) continue;
      let r = 0, g = 0, b = 0, c = 0;
      for (let yy = Math.max(0, y - 3); yy <= Math.min(h - 1, y + 3); yy++) for (let xx = Math.max(0, x - 3); xx <= Math.min(w - 1, x + 3); xx++) {
        const q = yy * w + xx; if (D[q] > 2.5 && D[q] < 1e8) { const j = q * 4; r += src[j]; g += src[j + 1]; b += src[j + 2]; c++; }
      }
      if (c) { const i = k * 4; d[i] = r / c; d[i + 1] = g / c; d[i + 2] = b / c; }
    }
    return [bare, gaussBlur(ink, w, h, 0.6)];
  }
  // a few main colours of the ink only (not the bare garment)
  function inkColours(d, bare, count) {
    const n = bare.length; let m = 0; for (let k = 0; k < n; k++) if (!bare[k]) m++;
    if (!m) return [[0, 0, 0]];
    const step = Math.max(1, Math.floor(m / 20000)), px = new Uint8ClampedArray(Math.ceil(m / step) * 4); let j = 0, seen = 0;
    for (let k = 0; k < n; k++) if (!bare[k] && seen++ % step === 0) { px[j] = d[k * 4]; px[j + 1] = d[k * 4 + 1]; px[j + 2] = d[k * 4 + 2]; px[j + 3] = 255; j += 4; }
    return mainColours(px.subarray(0, j), count);
  }
  // Jersey knit shading at (x, y): grooves between the wales, V loops along them. About -0.14 .. +0.05.
  const knit = (x, y, P) => {
    const u = x / P, ph = u - Math.floor(u) - 0.5, rib = 0.5 + 0.5 * Math.cos(2 * Math.PI * u);
    return -0.14 * (1 - rib) + 0.05 * Math.cos(2 * Math.PI * (y / (P * 0.85) + Math.abs(ph) * 0.9)) * rib;
  };
  const TEE = [242, 242, 239], DARK_TEE = [30, 30, 33], UNDERBASE = [238, 238, 233];

  // ---- 124. Printed on a tee: the design's background becomes a white jersey tee, the ink takes the knit's texture
  // (thinner in the grooves, so the fabric shows through), with soft folds.
  function mkTee(d, w, h, o) {
    const s = o.str, P = 2 + o.p * 0.45, [, cov] = inkCover(d, w, h, o), fold = noiseField(w, h, (w + h) / 14, (w + h) / 20, o.rand);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, kn = knit(x, y, P), a = cov[k] * (1 + s * kn * 1.4), f = 1 + s * (kn + 0.035 * fold[k]);
      for (let c = 0; c < 3; c++) d[i + c] = mix(TEE[c], d[i + c], a) * f;
    }
  }
  // ---- 125. Printed on a canvas tote: natural canvas in a plain weave with slubby threads; the ink sits on the threads.
  function mkTote(d, w, h, o) {
    const s = o.str, P = 2.5 + o.p * 0.5, [, cov] = inkCover(d, w, h, o), seed = (o.rand() * 1e9) | 0, CANVAS = [228, 214, 186];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, ci = Math.floor(x / P), cj = Math.floor(y / P), over = (ci + cj) & 1;
      const t = over ? Math.sin(Math.PI * (y / P - cj)) : Math.sin(Math.PI * (x / P - ci)), slub = (hrand(over ? cj : ci, over, seed) - 0.5) * 0.12;
      const f = 1 + s * (0.26 * t - 0.2 + slub), a = cov[k] * (1 - s * 0.25 * (1 - t));
      for (let c = 0; c < 3; c++) d[i + c] = mix(CANVAS[c], d[i + c], a) * f;
    }
  }
  // ---- 126. Screen print on a dark tee: the background becomes a black tee; the colours sit on a white underbase but
  // print slightly out of register, so a sliver of underbase shows on one side and colour hits the bare shirt on the other.
  function mkDarkTee(d, w, h, o) {
    const s = o.str, P = 2 + o.p * 0.45, [, cov] = inkCover(d, w, h, o), src = new Uint8ClampedArray(d), off = 0.4 + s * (0.6 + o.p * 0.15);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, ub = cov[k], sx = x - off, sy = y - off * 0.7, cc = fsample(cov, w, h, sx, sy), f = 1 + knit(x, y, P) * (0.5 + s);
      for (let c = 0; c < 3; c++) {
        const col = sample(src, w, h, sx, sy, c), dark = DARK_TEE[c];
        d[i + c] = (dark * (1 - ub) * (1 - cc) + UNDERBASE[c] * ub * (1 - cc) + col * ub * cc + mix(dark, col, 0.4) * (1 - ub) * cc) * f;
      }
    }
  }
  // ---- 127. Discharge print: the dye bleached out of a black tee and recoloured: soft, muted, a little blotchy, and the
  // knit shows right through it.
  function mkDischarge(d, w, h, o) {
    const s = o.str, P = 2 + o.p * 0.45, [, c0] = inkCover(d, w, h, o), cov = gaussBlur(c0, w, h, 0.9), blot = noiseField(w, h, 2 + o.p * 0.4, 2 + o.p * 0.4, o.rand), fib = noiseField(w, h, 0.6, 1.8, o.rand), G = [36, 34, 38], RAW = [222, 208, 184];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, a = c01(cov[k] * (0.97 - 0.06 * s + 0.05 * s * blot[k])), f = 1 + knit(x, y, P) * 1.3 + 0.05 * fib[k];
      const l = lumOf(d[i], d[i + 1], d[i + 2]);
      for (let c = 0; c < 3; c++) d[i + c] = mix(G[c], mix(mix(l, d[i + c], 1 - 0.25 * s), RAW[c], 0.15 * s), a) * f;
    }
  }
  // ---- 128. Flock print: velvety raised ink. Velvet looks darker face-on and catches the light at its edges, with a
  // fine fuzz and a soft shadow round it.
  function ssFlock(d, w, h, o) {
    const n = w * h, s = o.str, [bare] = inkCover(d, w, h, o), ink = new Uint8Array(n);
    for (let k = 0; k < n; k++) ink[k] = bare[k] ? 0 : 1;
    const D = distTo(ink, w, h), fuzz = noiseField(w, h, 0.5, 0.5, o.rand), lump = noiseField(w, h, 2 + o.p * 0.3, 2 + o.p * 0.3, o.rand), rimW = 1.5 + o.p * 0.3, off = 1 + o.p * 0.15;
    const sh = gaussBlur(Float32Array.from(ink), w, h, 1.5 + o.p * 0.15);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4;
      if (ink[k]) {
        const rim = D[k] < 1e8 ? Math.exp(-(D[k] - 0.5) / rimW) : 0, f = 1 + s * (-0.16 + 0.34 * rim + 0.08 * fuzz[k] + 0.04 * lump[k]);
        for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * f + 18 * s * rim;
      } else { const a = 0.35 * s * fsample(sh, w, h, x - off, y - off); for (let c = 0; c < 3; c++) d[i + c] *= 1 - a; }
    }
  }
  // ---- 129. Metallic foil: each ink turns to foil of its own colour (yellows and browns gold, greys silver), with brushed
  // streaks and broad bands of shine.
  function ssFoil(d, w, h, o) {
    const s = o.str, [, cov] = inkCover(d, w, h, o), streak = noiseField(w, h, 10 + o.p * 3, 0.5, o.rand), span = (w + h) * 0.2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, a = cov[k]; if (!a) continue;
      const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
      const base = sat < 0.22 ? [196, 198, 202] : r > b * 1.3 && g > b * 1.1 && r >= g * 0.8 ? [214, 172, 62] : [(r * 215) / mx, (g * 215) / mx, (b * 215) / mx];
      const band = 0.5 + 0.5 * Math.sin(((x * 0.8 + y) / span) * 2 * Math.PI + streak[k] * 0.9), f = 1 + s * (0.45 * band - 0.32 + 0.12 * streak[k]), sp = 255 * s * 0.55 * Math.pow(band, 8);
      for (let c = 0; c < 3; c++) d[i + c] = mix(d[i + c], base[c] * f + sp, a);
    }
  }
  // ---- 130. Glow in the dark: Intensity turns the lights off. On, the ink has a pale green tint; off, the room goes dark
  // and the ink glows green, lighter inks brighter, with a soft bloom.
  function ssGlow(d, w, h, o) {
    const n = w * h, s = o.str, [, cov] = inkCover(d, w, h, o), G = new Float32Array(n);
    for (let k = 0; k < n; k++) G[k] = cov[k] * (0.55 + (0.45 * lumOf(d[k * 4], d[k * 4 + 1], d[k * 4 + 2])) / 255);
    const B = gaussBlur(G, w, h, 1.5 + o.p * 0.6), PALE = [226, 244, 214], GLOW = [110, 255, 120];
    for (let k = 0; k < n; k++) { const i = k * 4; for (let c = 0; c < 3; c++) d[i + c] = mix(mix(d[i + c], PALE[c], cov[k] * 0.2), d[i + c] * 0.06 + GLOW[c] * (G[k] * 0.85 + B[k] * 0.7), s); }
  }
  // ---- 131. Reflective print: the ink is a dull grey in daylight; Intensity fires the flash, and it shines bright silver
  // with a glittery bead texture while the rest of the picture drops darker.
  function ssReflect(d, w, h, o) {
    const s = o.str, [, cov] = inkCover(d, w, h, o), bead = noiseField(w, h, 0.5, 0.5, o.rand), cx = w / 2, cy = h / 2, R = Math.hypot(cx, cy) || 1, seed = (o.rand() * 1e9) | 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, a = cov[k], hot = 1 - Math.hypot(x - cx, y - cy) / R, spark = hrand(x, y, seed) < 0.05 ? 40 : 0;
      const v = mix(146 + 6 * bead[k], 196 + 52 * hot + 14 * bead[k] + spark, s);
      d[i] = mix(d[i] * (1 - 0.45 * s), v - 2, a); d[i + 1] = mix(d[i + 1] * (1 - 0.45 * s), v, a); d[i + 2] = mix(d[i + 2] * (1 - 0.45 * s), v + 4, a);
    }
  }
  // ---- 132. Heat-transfer vinyl: the ink flattened to a few vinyl colours with a thin bevelled edge and a glossy sheen.
  // Scale 1-2 is plain gloss vinyl; higher is glitter vinyl with bigger flakes.
  function ssHtv(d, w, h, o) {
    const s = o.str, [bare, cov] = inkCover(d, w, h, o), pal = o.pal || inkColours(d, bare, 6), H = gaussBlur(cov, w, h, 1 + o.p * 0.06), [gx, gy] = slopes(H, w, h);
    const glitter = o.p > 2, fs = 0.8 + (o.p - 3) * 0.3, seed = (o.rand() * 1e9) | 0, span = (w + h) * 0.25;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, a = cov[k]; if (!a) continue;
      const col = closestColor(d[i], d[i + 1], d[i + 2], pal), gl = Math.pow(0.5 + 0.5 * Math.sin(((x + y) / span) * 2 * Math.PI), 10) * 70 * s;
      let f = 1 + s * (gx[k] + gy[k]) * 2.2, spark = 0;
      if (glitter) { const r = hrand(Math.floor(x / fs), Math.floor(y / fs), seed); f *= 1 + s * (0.9 * r - 0.45); if (r > 0.97) spark = 160 * s; }
      for (let c = 0; c < 3; c++) d[i + c] = mix(d[i + c], col[c] * f + gl + spark, a);
    }
  }
  // ---- 133. Rhinestones: crystals on a hex grid, each the colour under it, cut with facets, a bright table and a
  // catch-light; some sparkle. Between the stones is the garment.
  function ssRhine(d, w, h, o) {
    const s = o.str, D = 4 + o.p * 1.1, R = D * 0.46, vy = D * 0.866, [bare, cov] = inkCover(d, w, h, o), [Rc, Gc, Bc] = blurRGB(d, w, h, D / 3), seed = (o.rand() * 1e9) | 0;
    let anyBare = false; for (let k = 0; k < bare.length; k++) if (bare[k]) { anyBare = true; break; }
    const gap = anyBare ? [236, 236, 233] : [32, 32, 36];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4; let best = 1e9, cx = 0, cy = 0, bi = 0, bj = 0;
      for (let j = Math.floor(y / vy) - 1; j <= Math.floor(y / vy) + 1; j++) {
        const ox = (j & 1) * D / 2, ii = Math.round((x - ox) / D), px = ii * D + ox, py = (j + 0.5) * vy, dd = Math.hypot(x - px, y - py);
        if (dd < best) { best = dd; cx = px; cy = py; bi = ii; bj = j; }
      }
      const kc = Math.min(h - 1, Math.max(0, Math.round(cy))) * w + Math.min(w - 1, Math.max(0, Math.round(cx))), on = cov[kc] > 0.5, ux = (x - cx) / R, uy = (y - cy) / R, rho = best / R;
      const sparkle = on && hrand(bi, bj, seed) < 0.15 * s ? Math.max(0, 1 - rho / 1.8) * (Math.abs(x - cx) < 0.7 || Math.abs(y - cy) < 0.7 ? 1 : 0) * 230 : 0;
      if (!on || rho > 1) { for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, (rho > 1 && on ? gap[c] * 0.8 : anyBare ? d[i + c] : gap[c]) + sparkle); continue; }
      const sec = Math.floor(((Math.atan2(uy, ux) + Math.PI) / (2 * Math.PI)) * 8) % 8, facet = rho < 0.42 ? 1.15 : rho > 0.86 ? 0.5 : 0.78 + 0.34 * (((sec * 3) % 8) / 7);
      const f = 1 + s * (facet - 1), spec = 255 * Math.exp(-((ux + 0.35) ** 2 + (uy + 0.35) ** 2) / 0.02), col = [Rc[kc], Gc[kc], Bc[kc]];
      for (let c = 0; c < 3; c++) d[i + c] = col[c] * f + spec + sparkle;
    }
  }
  // ---- 134. Sequins: overlapping shiny discs in rows, each lower row on top, each disc the colour under it, tipped at
  // its own angle so some flash bright, with a hole in the middle.
  function ssSequin(d, w, h, o) {
    const s = o.str, D = 6 + o.p * 1.4, V = D * 0.55, R = D * 0.56, [Rc, Gc, Bc] = blurRGB(d, w, h, D / 3), seed = (o.rand() * 1e9) | 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      for (let j = Math.floor((y + R) / V); j >= Math.ceil((y - R) / V) - 1; j--) {
        const ox = (j & 1) * D / 2, i0 = Math.round((x - ox) / D); let hit = false;
        for (let ii = i0 - 1; ii <= i0 + 1; ii++) {
          const cx = ii * D + ox, cy = j * V, ux = (x - cx) / R, uy = (y - cy) / R, rho = Math.hypot(ux, uy); if (rho > 1) continue;
          const kc = Math.min(h - 1, Math.max(0, Math.round(cy))) * w + Math.min(w - 1, Math.max(0, Math.round(cx))), r1 = hrand(ii, j, seed), r2 = hrand(j, ii, seed), tilt = 2 * Math.PI * r2;
          const f = 1 + s * (0.75 * r1 * r1 - 0.3 + 0.3 * (ux * Math.cos(tilt) + uy * Math.sin(tilt)) - (rho > 0.88 ? 0.3 : 0) - (rho < 0.14 ? 0.65 : 0)), sp = r1 > 0.85 ? 200 * s * Math.exp(-((ux - 0.3) ** 2 + (uy + 0.3) ** 2) / 0.05) : 0;
          d[i] = Rc[kc] * f + sp; d[i + 1] = Gc[kc] * f + sp; d[i + 2] = Bc[kc] * f + sp; hit = true; break;
        }
        if (hit) break;
      }
    }
  }
  // ---- 135. Spray-paint stencil: a few flat paint colours with hard stencil edges, overspray misting and speckling past
  // them, and paint drips running down from the bottom edges.
  function ssStencil(d, w, h, o) {
    const n = w * h, s = o.str, [Rb, Gb, Bb] = blurRGB(d, w, h, 0.8 + o.p * 0.12), pal = o.pal || mainColours(d, 4), id = new Uint8Array(n), seed = (o.rand() * 1e9) | 0;
    for (let k = 0; k < n; k++) { const c = closestColor(Rb[k], Gb[k], Bb[k], pal); id[k] = pal.indexOf(c); }
    const order = pal.map((c, j) => [lumOf(c[0], c[1], c[2]), j]).sort((a, b) => b[0] - a[0]).map((e) => e[1]), wall = pal[order[0]], tex = noiseField(w, h, 1.2, 1.2, o.rand);
    for (let k = 0; k < n; k++) { const i = k * 4, f = 1 + 0.04 * tex[k]; d[i] = wall[0] * f; d[i + 1] = wall[1] * f; d[i + 2] = wall[2] * f; }
    for (const j of order.slice(1)) {
      const M = new Float32Array(n); for (let k = 0; k < n; k++) M[k] = id[k] === j ? 1 : 0;
      const halo = gaussBlur(M, w, h, 1.5 + o.p * 0.5), drip = new Float32Array(n), col = pal[j];
      for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) {
        const k = y * w + x; if (!M[k] || M[k + w] || hrand(x, y, seed ^ j) > 0.012 * s) continue;
        const L = (4 + o.p * 2.5) * (0.3 + 1.4 * hrand(y, x, seed)), r = 0.6 + 0.5 * hrand(x + 7, y, seed);
        strokeSeg(drip, w, h, x, y, x + (hrand(x, y + 3, seed) - 0.5) * 2, y + L, r); disc(drip, w, h, x, y + L, r * 1.6);
      }
      for (let k = 0; k < n; k++) {
        const out = 1 - M[k], a = Math.max(M[k], drip[k], out * halo[k] * (0.25 * s + (hrand(k, j, seed) < halo[k] * 0.4 * s ? 1 : 0))), i = k * 4;
        if (a > 0) for (let c = 0; c < 3; c++) d[i + c] = mix(d[i + c], col[c], Math.min(1, a));
      }
    }
  }
  // ---- 136. Tie-dye under the print: the background becomes a spiral tie-dyed tee, rainbow arms with white crinkle
  // lines where the folds held the dye off; the design prints on top. Scale twists the spiral tighter.
  function mkTieDye(d, w, h, o) {
    const s = o.str, [, cov] = inkCover(d, w, h, o), cr = noiseField(w, h, 1.8, 1.8, o.rand), wob = noiseField(w, h, 12, 12, o.rand), cx = w * 0.5, cy = h * 0.5, M = Math.max(w, h), arms = 4;
    const DYE = [[0, [230, 40, 120]], [0.17, [140, 50, 200]], [0.34, [40, 90, 220]], [0.5, [20, 190, 200]], [0.67, [60, 200, 80]], [0.84, [250, 210, 30]], [1, [230, 40, 120]]];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, r = Math.hypot(x - cx, y - cy) / M, v = (Math.atan2(y - cy, x - cx) / (2 * Math.PI)) * arms + r * (1 + o.p * 0.35) + 0.08 * wob[k];
      const band = v - Math.floor(v), col = ramp(DYE, (v / arms - Math.floor(v / arms))), fb = band + 0.04 * cr[k] - Math.floor(band + 0.04 * cr[k]), e = Math.min(fb, 1 - fb), white = Math.exp(-e * e * 900);
      const g = col.map((c) => mix(255, mix(255, c, 0.35 + 0.65 * s), 1 - Math.min(1, white * 1.2))), f = 1 + knit(x, y, 2 + 0.9) * 0.8;
      for (let c = 0; c < 3; c++) d[i + c] = mix(g[c], d[i + c], cov[k]) * f;
    }
  }

  const EFFECTS = {
    ed_riemersma: edRiemersma, ed_ostromoukhov: edOstromoukhov,
    pr_riso: prRiso, pr_guilloche: prGuilloche, pr_cyanotype: prCyanotype,
    hw_zx: hwZx, hw_ntsc: hwNtsc, hw_lcd: hwLcd, hw_thermal: hwThermal,
    hw_jpeg: (d, w, h, o) => jpegCrush(d, w, h, 50 * (1 - o.str)),
    op_chrome: opChrome, op_halation: opHalation, op_prism: opPrism, op_aerochrome: opAerochrome, op_crtmask: opCrtMask,
    pt_xdog: ptXdog, pt_kuwahara: ptKuwahara, pt_lowpoly: ptLowPoly, pt_reaction: ptReaction,
    pat_truchet: (d, w, h, o) => patTruchet(d, w, h, o, false), pat_truchet_diag: (d, w, h, o) => patTruchet(d, w, h, o, true),
    ss_quad: (d, w, h, o) => blockShade(d, w, h, o, 2), ss_sext: (d, w, h, o) => blockShade(d, w, h, o, 3),
    gl_headswitch: glHeadSwitch, gl_planet: (d, w, h, o) => glPolar(d, w, h, o, false), gl_tunnel: (d, w, h, o) => glPolar(d, w, h, o, true),
    gl_slitscan: (d, w, h, o) => glSlitScan(d, w, h, o, false), gl_radial: (d, w, h, o) => glSlitScan(d, w, h, o, true),
    pm_xerox: pmXerox, pm_lino: pmLino, ss_stitch: ssStitch, ss_weave: ssWeave, pm_litho: pmLitho, ss_distress: ssDistress, ss_index: ssIndex, ss_satin: ssSatin, ss_knit: ssKnit, ss_puff: ssPuff, pm_fluted: pmFluted, pm_anaglyph: pmAnaglyph,
    hw_gbcam: hwGbcam, hw_teletext: hwTeletext, hw_scope: hwScope, hw_radar: hwRadar, hw_eink: hwEink, hw_sonar: hwSonar,
    op_oilslick: opOilslick, op_diffract6: (d, w, h, o) => opDiffract(d, w, h, o, 6), op_diffract4: (d, w, h, o) => opDiffract(d, w, h, o, 4),
    op_tiltshift: opTiltShift, op_heathaze: opHeatHaze, op_darkfield: opDarkfield,
    pt_flowfield: ptFlowField, pt_quadtree: ptQuadtree, pt_tsp: ptTsp, pt_stringart: ptStringArt,
    pt_life: (d, w, h, o) => ptAutomaton(d, w, h, o, 1 << 3, (1 << 2) | (1 << 3)), // Conway: B3/S23
    pt_daynight: (d, w, h, o) => ptAutomaton(d, w, h, o, (1 << 3) | (1 << 6) | (1 << 7) | (1 << 8), (1 << 3) | (1 << 4) | (1 << 6) | (1 << 7) | (1 << 8)), // B3678/S34678
  };

  // Signed distance to a rounded rectangle inset by m with corner radius r (negative inside).
  const rrect = (x, y, w, h, m, r) => { const qx = Math.max(m + r - x, x - (w - 1 - m - r), 0), qy = Math.max(m + r - y, y - (h - 1 - m - r), 0); return Math.hypot(qx, qy) - r; };
  // The outline of a cut-out object (sticker, patch, pin): the design grown by R and smoothed, kept off the picture's
  // edge. A picture with no bare background (a photo) becomes a rounded rectangle. Returns [outline 0..1, the design's
  // own cover inside it 0..1, bare].
  function silhouette(d, w, h, o, R) {
    const n = w * h, [bare, cov] = inkCover(d, w, h, o), S = new Float32Array(n); let ink = 0;
    for (let k = 0; k < n; k++) if (!bare[k]) ink++;
    if (ink > n * 0.9 || !ink) {
      const m = 2 + R * 0.5, r = Math.min(w, h) * 0.06 + R, inner = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; S[k] = c01(0.5 - rrect(x, y, w, h, m, r)); inner[k] = c01(0.5 - rrect(x, y, w, h, m + R, Math.max(2, r - R))); bare[k] = inner[k] < 0.5 ? 1 : 0; }
      return [S, inner, bare];
    }
    const D = distTo(bare, w, h), G = new Float32Array(n);
    for (let k = 0; k < n; k++) G[k] = c01(R + 0.5 - D[k]);
    const B = gaussBlur(G, w, h, R * 0.35 + 0.5);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; S[k] = c01((B[k] - 0.5) * 3 + 0.5) * c01(Math.min(x, y, w - 1 - x, h - 1 - y) - 1); }
    return [S, cov, bare];
  }
  // Cut the object out: see-through outside its outline, with a soft drop shadow to the bottom right.
  function cutOut(d, w, h, S, shadow, off) {
    const sh = gaussBlur(S, w, h, 1 + off * 0.8);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, a = S[k], sa = shadow * fsample(sh, w, h, x - off, y - off) * (1 - a), A = a + sa;
      if (A <= 0.002) { d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = 0; continue; }
      for (let c = 0; c < 3; c++) d[i + c] = (d[i + c] * a) / A;
      d[i + 3] = A * 255;
    }
  }
  // inward distance from an outline's edge, for borders that follow it
  const inside = (S, w, h) => { const m = new Uint8Array(S.length); for (let k = 0; k < S.length; k++) m[k] = S[k] > 0.5 ? 1 : 0; return distTo(m, w, h); };
  // Thread stripes round a border: the angle about the outline's middle stands in for the distance along it.
  function centroid(S, w, h) { let sx = 0, sy = 0, m = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = S[y * w + x]; sx += a * x; sy += a * y; m += a; } return [sx / (m || 1), sy / (m || 1), Math.sqrt(m / Math.PI) || 1]; }
  // colours of an id map's shapes: D = distance to the nearest pixel of another colour
  function idEdges(id, w, h) {
    const n = w * h, m = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x, me = id[k]; m[k] = (x > 0 && id[k - 1] !== me) || (x < w - 1 && id[k + 1] !== me) || (y > 0 && id[k - w] !== me) || (y < h - 1 && id[k + w] !== me) ? 0 : 1; }
    const D = distTo(m, w, h); for (let k = 0; k < n; k++) D[k] = m[k] ? D[k] + 0.5 : 0.5; return D;
  }
  function quantId(d, w, h, pal, sigma) {
    const n = w * h, [R, G, B] = blurRGB(d, w, h, sigma), id = new Uint8Array(n);
    for (let k = 0; k < n; k++) { let best = 0, bd = Infinity; for (let j = 0; j < pal.length; j++) { const e = (R[k] - pal[j][0]) ** 2 + (G[k] - pal[j][1]) ** 2 + (B[k] - pal[j][2]) ** 2; if (e < bd) { bd = e; best = j; } } id[k] = best; }
    return id;
  }
  const darkest = (pal) => pal.reduce((a, c) => (lumOf(c[0], c[1], c[2]) < lumOf(a[0], a[1], a[2]) ? c : a));

  // ---- 137. Embroidered patch: the design stitched (satin and fill, as 121) on a patch cut to its outline, with a
  // thick merrowed border in its darkest thread, wrapped round the edge.
  function ssPatch(d, w, h, o) {
    const s = o.str, B = 3 + o.p * 0.8, [S, , bare] = silhouette(d, w, h, o, B * 1.5), edgeCol = darkest(inkColours(d, bare, 4));
    ssSatin(d, w, h, o);
    const Din = inside(S, w, h), [cx, cy, Rm] = centroid(S, w, h), pitch = 1.3 + o.p * 0.08;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, t = Din[k] / B; if (S[k] <= 0 || t >= 1) continue;
      const cross = Math.pow(Math.sin(Math.PI * c01(t)), 0.6), ph = (Math.atan2(y - cy, x - cx) * Rm) / pitch + t * 1.2, st = 0.5 + 0.5 * Math.cos(2 * Math.PI * ph);
      const f = 0.45 + 0.55 * cross + s * 0.18 * st * cross - (t > 0.92 ? 0.25 : 0), gl = 60 * s * cross * st * cross;
      for (let c = 0; c < 3; c++) d[i + c] = edgeCol[c] * f + gl + 30 * (1 - f);
    }
    cutOut(d, w, h, S, 0.45, 1 + o.p * 0.15);
  }
  // ---- 138. 3D puff embroidery: every shape satin-stitched over foam, so it stands up rounded and casts a shadow on
  // the cap; the background is left as fabric.
  function ssPuff3d(d, w, h, o) {
    const n = w * h, [bare] = inkCover(d, w, h, o), keep = new Uint8ClampedArray(d), ink = new Float32Array(n);
    for (let k = 0; k < n; k++) ink[k] = bare[k] ? 0 : 1;
    ssSatin(d, w, h, { ...o, puff: true });
    const off = 1.5 + o.p * 0.3, sh = gaussBlur(ink, w, h, 1 + off * 0.6);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4; if (!bare[k]) continue;
      const a = 0.55 * o.str * fsample(sh, w, h, x - off, y - off); for (let c = 0; c < 3; c++) d[i + c] = keep[i + c] * (1 - a);
    }
  }
  // ---- 139. Chain-stitch embroidery: the vintage looped stitch, in rows that follow each shape's edge round and in
  // towards its middle, a chain of loops along every row. The background is left as fabric.
  function ssChain(d, w, h, o) {
    const n = w * h, s = o.str, [bare] = inkCover(d, w, h, o), pal = o.pal || inkColours(d, bare, 7), id = quantId(d, w, h, pal, 1.2), th = 1.3 + o.p * 0.25;
    for (let k = 0; k < n; k++) if (bare[k]) id[k] = 255;
    const D = idEdges(id, w, h), comp = new Int32Array(n).fill(-1), st = new Int32Array(n), C = [];
    for (let k0 = 0; k0 < n; k0++) {
      if (comp[k0] >= 0 || id[k0] === 255) continue;
      const c = C.length, me = id[k0]; let top = 0, sx = 0, sy = 0, m = 0; st[top++] = k0; comp[k0] = c;
      while (top) { const q = st[--top], x = q % w; sx += x; sy += (q / w) | 0; m++;
        for (const p of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) if (p >= 0 && p < n && comp[p] < 0 && id[p] === me) { comp[p] = c; st[top++] = p; } }
      C.push([sx / m, sy / m]);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4; if (id[k] === 255) continue;
      const v = D[k] / th, row = Math.floor(v), cyl = Math.sin(Math.PI * (v - row)), [cx, cy] = C[comp[k]], rr = Math.hypot(x - cx, y - cy);
      const ph = (Math.atan2(y - cy, x - cx) * rr) / (th * 1.7) + row * 0.37, bead = Math.cos(2 * Math.PI * ph), notch = bead < -0.82 ? 0.3 : 0;
      const f = 1 + s * (0.55 + 0.45 * cyl * (0.8 + 0.2 * bead) - notch - 0.95) - (D[k] < 1 ? 0.3 * s : 0), col = pal[id[k]];
      for (let c = 0; c < 3; c++) d[i + c] = col[c] * f + 40 * s * Math.pow(cyl, 8) * (bead > 0.3 ? 1 : 0);
    }
  }
  // ---- 140. Tackle twill / appliqué: each colour cut from twill fabric (fine diagonal weave) and zigzag-stitched round
  // its edge, like jersey numbers.
  function ssTwill(d, w, h, o) {
    const n = w * h, s = o.str, [bare] = inkCover(d, w, h, o), pal = o.pal || inkColours(d, bare, 5), id = quantId(d, w, h, pal, 1), P = 2 + o.p * 0.3, zb = 1.6 + o.p * 0.25;
    for (let k = 0; k < n; k++) if (bare[k]) id[k] = 255;
    const D = idEdges(id, w, h), [cx, cy, Rm] = centroid(Float32Array.from(id, (v) => (v === 255 ? 0 : 1)), w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, j = id[k];
      if (j === 255) { const near = D[k] < 2.5 ? 0.25 * s * (1 - D[k] / 2.5) : 0; for (let c = 0; c < 3; c++) d[i + c] *= 1 - near; continue; }
      const col = pal[j]; let f;
      if (D[k] < zb) { const ph = (Math.atan2(y - cy, x - cx) * Math.max(Rm, Math.hypot(x - cx, y - cy))) / 1.4, z = 0.5 + 0.5 * Math.cos(2 * Math.PI * (ph + D[k] * 0.6)); f = 1 + s * (0.05 + 0.2 * z - 0.18 * (1 - Math.sin((Math.PI * D[k]) / zb))); }
      else f = 1 + s * (0.07 * Math.cos((2 * Math.PI * (x + y)) / P) - 0.03 + (D[k] < zb + 1.2 ? 0.1 : 0));
      for (let c = 0; c < 3; c++) d[i + c] = col[c] * f;
    }
  }
  // ---- 141. Chenille patch: the design in fuzzy looped yarn (rounded down at each colour's edge, the edges themselves
  // fuzzy), set on a cream felt border, like varsity letters.
  function ssChenille(d, w, h, o) {
    const n = w * h, s = o.str, [bare] = inkCover(d, w, h, o), B = 2 + o.p * 0.7, pal = o.pal || inkColours(d, bare, 6), FELT = [238, 230, 210];
    const jx = noiseField(w, h, 0.8, 0.8, o.rand), jy = noiseField(w, h, 0.8, 0.8, o.rand), bump = noiseField(w, h, 0.7 + o.p * 0.05, 0.7 + o.p * 0.05, o.rand), felt = noiseField(w, h, 0.6, 0.6, o.rand);
    const ink = new Uint8Array(n); for (let k = 0; k < n; k++) ink[k] = bare[k] ? 0 : 1;
    const Db = distTo(ink, w, h), id0 = quantId(d, w, h, pal, 1), id = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // fuzzy edges: each pixel takes the yarn of a jittered neighbour
      const k = y * w + x, q = Math.min(h - 1, Math.max(0, Math.round(y + jy[k] * 1.3))) * w + Math.min(w - 1, Math.max(0, Math.round(x + jx[k] * 1.3)));
      id[k] = !ink[k] ? 255 : Db[k] <= B ? 254 : id0[q];
    }
    const D = idEdges(id, w, h);
    for (let k = 0; k < n; k++) {
      const i = k * 4, j = id[k]; if (j === 255) continue;
      if (j === 254) { const f = 1 + 0.05 * felt[k] - (D[k] < 2 && Db[k] > B - 2 ? 0.25 * s : 0); for (let c = 0; c < 3; c++) d[i + c] = FELT[c] * f; continue; }
      const f = 1 + s * (0.16 * bump[k] - 0.3 * (1 - c01(D[k] / (1.5 + o.p * 0.2)))), col = pal[j];
      for (let c = 0; c < 3; c++) d[i + c] = col[c] * f;
    }
  }
  // ---- 142. Leather patch: the picture laser-burned into tan leather (dark where the picture is dark, sunk in), on a
  // rounded patch with a burnished edge, like a cap patch.
  function mkLeather(d, w, h, o) {
    const n = w * h, s = o.str, m = 2 + Math.min(w, h) * 0.03, r = Math.min(w, h) * 0.1, T = tone01(d, w, h, 0.5), big = noiseField(w, h, 14, 14, o.rand), grain = noiseField(w, h, 0.7, 0.7, o.rand), pores = noiseField(w, h, 2.2, 2.2, o.rand);
    const burn = new Float32Array(n), S = new Float32Array(n), Ed = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x, sd = rrect(x, y, w, h, m, r); S[k] = c01(0.5 - sd); Ed[k] = -sd; burn[k] = c01((0.88 - T[k]) * 1.25) * (0.55 + 0.45 * s); }
    const [gx, gy] = slopes(gaussBlur(burn, w, h, 0.8), w, h), TAN = [178, 122, 74], BURN = [48, 28, 18], ew = 4 + o.p * 0.6;
    for (let k = 0; k < n; k++) {
      const i = k * 4, f = (1 + 0.1 * big[k] + 0.05 * grain[k] - (pores[k] > 1.6 ? 0.08 : 0)) * (0.62 + 0.38 * c01(Ed[k] / ew)), sh = 1 + s * (gx[k] + gy[k]) * 1.6;
      for (let c = 0; c < 3; c++) d[i + c] = mix(TAN[c] * f, BURN[c] * (1 + 0.15 * grain[k]), burn[k]) * sh;
    }
    cutOut(d, w, h, S, 0.4, 1.5 + o.p * 0.2);
  }
  // ---- 143. PVC rubber patch: the design's flat colours as soft raised rubber with rounded edges, on a base layer in its
  // darkest colour cut to the outline.
  function ssPvc(d, w, h, o) {
    const n = w * h, s = o.str, B = 2 + o.p * 0.6, [S, , bare] = silhouette(d, w, h, o, B), pal = o.pal || inkColours(d, bare, 6), base = darkest(pal), id = quantId(d, w, h, pal, 1), bev = 1.5 + o.p * 0.3;
    for (let k = 0; k < n; k++) if (bare[k] || id[k] === pal.indexOf(base)) id[k] = 255;
    const D = idEdges(id, w, h), Din = inside(S, w, h), H = new Float32Array(n);
    for (let k = 0; k < n; k++) H[k] = id[k] === 255 ? 0.45 * c01(Din[k] / bev) : 0.45 + 0.55 * c01(D[k] / bev);
    const [gx, gy] = slopes(gaussBlur(H, w, h, 0.8), w, h), span = (w + h) * 0.3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, col = id[k] === 255 ? base : pal[id[k]], sheen = 18 * s * Math.pow(0.5 + 0.5 * Math.sin(((x + y) / span) * 2 * Math.PI), 6);
      const f = 1 + s * (gx[k] + gy[k]) * 2.4 + s * 0.06 * (H[k] - 0.5);
      for (let c = 0; c < 3; c++) d[i + c] = col[c] * f + sheen + (id[k] === 255 ? 14 : 0);
    }
    cutOut(d, w, h, S, 0.45, 1.5 + o.p * 0.2);
  }
  // ---- 144. Enamel pin: gold metal lines raised between the colours and round the outline, glossy enamel filling
  // between them, cut to the design's outline.
  function ssPin(d, w, h, o) {
    const n = w * h, s = o.str, B = 1.5 + o.p * 0.5, [S, , bare] = silhouette(d, w, h, o, B), pal = o.pal || inkColours(d, bare, 6), id = quantId(d, w, h, pal, 1), lw = 0.6 + o.p * 0.18;
    for (let k = 0; k < n; k++) if (bare[k]) id[k] = 255;
    const D = idEdges(id, w, h), Din = inside(S, w, h), metal = new Float32Array(n);
    for (let k = 0; k < n; k++) metal[k] = id[k] === 255 || D[k] < lw ? 1 : c01(lw + 1 - D[k]);
    const Hm = gaussBlur(metal, w, h, 0.9), [gx, gy] = slopes(Hm, w, h), GOLD = [214, 176, 88], span = (w + h) * 0.18;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, mt = metal[k], gloss = 90 * s * Math.exp(-(((x * 0.6 - y) / span - 0.2 * Math.round((x * 0.6 - y) / span / 0.2)) ** 2) * 900);
      const mf = 0.8 + s * ((gx[k] + gy[k]) * 3 + 0.3 * Math.pow(Hm[k], 4)) - (Din[k] < 1.2 ? 0.2 : 0), col = id[k] === 255 ? GOLD : pal[id[k]], ef = 1 - 0.15 * s * c01(1.5 - D[k] + lw);
      for (let c = 0; c < 3; c++) d[i + c] = mix(col[c] * ef + gloss * 0.35, GOLD[c] * mf + 40 * s * Math.pow(c01(gx[k] + gy[k] + 0.6), 6), mt);
    }
    cutOut(d, w, h, S, 0.4, 1 + o.p * 0.15);
  }
  // ---- 150. Die-cut sticker: the design on white vinyl cut to its outline with a white border, a thin cut line and a
  // soft shadow; a photo becomes a rounded-corner sticker. Intensity: how strong the shadow is.
  function mkSticker(d, w, h, o) {
    const n = w * h, s = o.str, [S, inner] = silhouette(d, w, h, o, 2 + o.p * 1.1), span = (w + h) * 0.35;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, a = inner[k], line = Math.exp(-((S[k] - 0.5) ** 2) * 30) * 0.45, gl = 22 * Math.pow(0.5 + 0.5 * Math.sin(((x + y) / span) * 2 * Math.PI), 8);
      for (let c = 0; c < 3; c++) d[i + c] = mix(250, d[i + c], a) * (1 - line) + gl;
    }
    cutOut(d, w, h, S, 0.2 + 0.4 * s, 1.5 + o.p * 0.2);
  }

  // ---- A stroke font (capitals, digits, a little punctuation) on a 4 x 6 grid, for the text some effects write.
  const FONT_SRC = {
    A: '0,6 0,2 2,0 4,2 4,6|0,3.5 4,3.5', B: '0,6 0,0 3,0 4,1 4,2 3,3 0,3|3,3 4,4 4,5 3,6 0,6', C: '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5', D: '0,0 0,6 2.5,6 4,4.5 4,1.5 2.5,0 0,0',
    E: '4,0 0,0 0,6 4,6|0,3 3,3', F: '4,0 0,0 0,6|0,3 3,3', G: '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3.5 2.5,3.5', H: '0,0 0,6|4,0 4,6|0,3 4,3', I: '1,0 3,0|2,0 2,6|1,6 3,6',
    J: '1,0 4,0|3,0 3,5 2,6 1,6 0,5', K: '0,0 0,6|4,0 0,4|1.4,2.9 4,6', L: '0,0 0,6 4,6', M: '0,6 0,0 2,3 4,0 4,6', N: '0,6 0,0 4,6 4,0', O: '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0',
    P: '0,6 0,0 3,0 4,1 4,2 3,3 0,3', Q: '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0|2.5,4.5 4,6', R: '0,6 0,0 3,0 4,1 4,2 3,3 0,3|2,3 4,6', S: '4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 1,6 0,5',
    T: '0,0 4,0|2,0 2,6', U: '0,0 0,5 1,6 3,6 4,5 4,0', V: '0,0 2,6 4,0', W: '0,0 1,6 2,3 3,6 4,0', X: '0,0 4,6|4,0 0,6', Y: '0,0 2,3 4,0|2,3 2,6', Z: '0,0 4,0 0,6 4,6',
    0: '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0', 1: '1,1 2,0 2,6|1,6 3,6', 2: '0,1 1,0 3,0 4,1 4,2 0,6 4,6', 3: '0,1 1,0 3,0 4,1 4,2 3,3 2,3|3,3 4,4 4,5 3,6 1,6 0,5',
    4: '3,6 3,0 0,4 4,4', 5: '4,0 0,0 0,3 3,3 4,4 4,5 3,6 1,6 0,5', 6: '3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,4 3,3 0,3', 7: '0,0 4,0 1.5,6',
    8: '1,0 3,0 4,1 4,2 3,3 1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3|1,3 0,2 0,1 1,0', 9: '4,3 1,3 0,2 0,1 1,0 3,0 4,1 4,5 3,6 1,6',
    '-': '1,3 3,3', ':': '2,1.5 2,1.6|2,4.5 2,4.6', '.': '2,5.9 2,6', '!': '2,0 2,4|2,5.9 2,6', '?': '0,1 1,0 3,0 4,1 4,2 2,3.5 2,4|2,5.9 2,6', "'": '2,0 2,1.5',
    '&': '4,6 1,2 1,1 2,0 3,1 3,2 0,4 0,5 1,6 2,6 4,3.5', '/': '0,6 4,0', '#': '1,0 1,6|3,0 3,6|0,2 4,2|0,4 4,4',
  };
  const FONT = {}; for (const ch in FONT_SRC) FONT[ch] = FONT_SRC[ch].split('|').map((pl) => pl.split(' ').map((p) => p.split(',').map(Number)));
  const ADV = (ch) => (ch === ' ' ? 3.2 : 5.6);
  const textWidth = (str, size) => ([...str].reduce((a, ch) => a + ADV(ch), 0) - 1.6) * size / 6;
  // line segments [x0, y0, x1, y1] of text with cap height `size`, its top left at (x, y)
  function textSegs(str, x, y, size) {
    const u = size / 6, out = []; let cx = x;
    for (const ch of str.toUpperCase()) { const g = FONT[ch]; if (g) for (const pl of g) for (let q = 1; q < pl.length; q++) out.push([cx + pl[q - 1][0] * u, y + pl[q - 1][1] * u, cx + pl[q][0] * u, y + pl[q][1] * u]); cx += ADV(ch) * u; }
    return out;
  }
  function drawText(cov, w, h, str, x, y, size, r) { for (const g of textSegs(str, x, y, size)) strokeSeg(cov, w, h, g[0], g[1], g[2], g[3], r); }
  // nearest distance to a segment, kept as the minimum in Dm
  function distSeg(Dm, w, h, g, R) {
    const [x0, y0, x1, y1] = g, dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-9;
    for (let yy = Math.max(0, Math.floor(Math.min(y0, y1) - R)); yy <= Math.min(h - 1, Math.ceil(Math.max(y0, y1) + R)); yy++)
      for (let xx = Math.max(0, Math.floor(Math.min(x0, x1) - R)); xx <= Math.min(w - 1, Math.ceil(Math.max(x0, x1) + R)); xx++) {
        const t = c01(((xx - x0) * dx + (yy - y0) * dy) / L2), e = Math.hypot(xx - x0 - t * dx, yy - y0 - t * dy), k = yy * w + xx; if (e < Dm[k]) Dm[k] = e;
      }
  }
  // the darkest and lightest palette colours: ink and paper for one-colour art
  const inkPaper = (pal) => { pal = pal || [[0, 0, 0], [255, 255, 255]]; let a = pal[0], b = pal[0]; for (const c of pal) { const l = lumOf(c[0], c[1], c[2]); if (l < lumOf(a[0], a[1], a[2])) a = c; if (l > lumOf(b[0], b[1], b[2])) b = c; } return [a, b]; };
  const put = (d, k, ink, paper, a) => { const i = k * 4; d[i] = mix(paper[0], ink[0], a); d[i + 1] = mix(paper[1], ink[1], a); d[i + 2] = mix(paper[2], ink[2], a); };

  // ---- 145. Spiral line art: one continuous spiral from the middle out, thicker where the picture is darker. One ink.
  function ptSpiral(d, w, h, o) {
    const T = tone01(d, w, h, 1), S = 3 + o.p * 0.6, [ink, paper] = inkPaper(o.pal), cx = w / 2, cy = h / 2, g = 0.35 + 0.65 * o.str;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, r = Math.hypot(x - cx, y - cy), t = r / S - (Math.atan2(y - cy, x - cx) + Math.PI) / (2 * Math.PI), dist = Math.abs(t - Math.round(t)) * S;
      put(d, k, ink, paper, c01((1 - T[k]) * S * 0.5 * g + 0.25 + 0.5 - dist));
    }
  }
  // ---- 146. Wavy line art: rows of gently waving lines that swell where the picture is darker. One ink.
  function ptWavy(d, w, h, o) {
    const T = tone01(d, w, h, 1), S = 3 + o.p * 0.6, A = S * 0.35, L = S * 10, [ink, paper] = inkPaper(o.pal), g = 0.35 + 0.65 * o.str;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, wv = A * Math.sin((2 * Math.PI * x) / L) + 0.6 * A * Math.sin((2 * Math.PI * x) / (L * 2.7) + 1), v = (y - wv) / S - 0.5, dist = Math.abs(v - Math.round(v)) * S;
      put(d, k, ink, paper, c01((1 - T[k]) * S * 0.5 * g + 0.2 + 0.5 - dist));
    }
  }
  // ---- 147 / 148. Shape halftone: halftone dots shaped as hearts or stars, bigger where the picture is darker. One ink.
  const HEART = (u, v) => { const x = u * 1.15, y = -v * 1.15 + 0.3, q = x * x + y * y - 1; return q * q * q - x * x * y * y * y <= 0; };
  const STAR = (u, v) => { const a = Math.atan2(v, u) + Math.PI / 2, f = (a / (2 * Math.PI)) * 5, t = Math.abs(f - Math.floor(f) - 0.5) * 2; return Math.hypot(u, v) <= 0.42 + 0.58 * t * t; };
  function patShape(d, w, h, o, inside) {
    const C = 4 + o.p * 1.1, T = tone01(d, w, h, C / 3), [ink, paper] = inkPaper(o.pal), gain = 0.5 + 0.8 * o.str;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, cx = (Math.floor(x / C) + 0.5) * C, cy = (Math.floor(y / C) + 0.5) * C, kc = Math.min(h - 1, cy | 0) * w + Math.min(w - 1, cx | 0), sc = Math.sqrt(c01((1 - T[kc]) * gain)) * 0.66 * C;
      let a = 0; if (sc > 0.2) for (let sy = 0.25; sy < 1; sy += 0.5) for (let sx = 0.25; sx < 1; sx += 0.5) if (inside((x + sx - cx) / sc, (y + sy - cy) / sc)) a += 0.25;
      put(d, k, ink, paper, a);
    }
  }
  // ---- 149. Word portrait: the picture written in rows of a word you type (a name, a team), each letter's stroke
  // thicker where the picture is darker. One ink.
  function ptWords(d, w, h, o) {
    const n = w * h, T = tone01(d, w, h, 1), word = ((o.text || 'SC PRINTS').toUpperCase().replace(/[^A-Z0-9 \-:.!?'&/#]/g, '').trim() || 'SC PRINTS') + '  ';
    const size = 5 + o.p * 1.2, lead = size * 1.4, Wd = textWidth(word, size) + (1.6 * size) / 6, maxR = size * 0.17 * (0.5 + 0.7 * o.str), Dm = new Float32Array(n).fill(1e9), [ink, paper] = inkPaper(o.pal);
    for (let row = 0, y = (lead - size) / 2; y < h; row++, y += lead)
      for (let x = -((row * 2.3 * size) % Wd); x < w; x += Wd) for (const g of textSegs(word, x, y, size)) distSeg(Dm, w, h, g, maxR + 1.5);
    for (let k = 0; k < n; k++) put(d, k, ink, paper, c01((1 - T[k]) * maxR + 0.25 + 0.5 - Dm[k]));
  }
  // ---- 151. Print proof sheet: the design on a white sheet with crop marks at its corners, registration targets,
  // a colour bar and a proof line.
  function mkProof(d, w, h, o) {
    const n = w * h, src = new Uint8ClampedArray(d), mg = Math.round(Math.min(w, h) * (0.09 + 0.008 * o.p)) + 4, sc = Math.min((w - 2 * mg) / w, (h - 2.6 * mg) / h);
    const dw = w * sc, dh = h * sc, ox = (w - dw) / 2, oy = mg * 0.85, cov = new Float32Array(n), r = 0.5 + Math.min(w, h) / 1600;
    for (let k = 0; k < n * 4; k++) d[k] = 255;
    for (let y = Math.ceil(oy); y < Math.min(h, oy + dh); y++) for (let x = Math.ceil(ox); x < Math.min(w, ox + dw); x++) { const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) d[i + c] = sample(src, w, h, (x - ox) / sc, (y - oy) / sc, c); }
    const a = mg * 0.7, b = mg * 0.2;
    for (const [X, Y, sx, sy] of [[ox, oy, -1, -1], [ox + dw, oy, 1, -1], [ox, oy + dh, -1, 1], [ox + dw, oy + dh, 1, 1]]) { strokeSeg(cov, w, h, X + sx * b, Y, X + sx * a, Y, r); strokeSeg(cov, w, h, X, Y + sy * b, X, Y + sy * a, r); }
    for (const [X, Y] of [[w / 2, oy - mg * 0.45], [ox - mg * 0.45, oy + dh / 2], [ox + dw + mg * 0.45, oy + dh / 2]]) {
      const R = mg * 0.16; for (let q = 0; q < 32; q++) strokeSeg(cov, w, h, X + R * Math.cos((q * Math.PI) / 16), Y + R * Math.sin((q * Math.PI) / 16), X + R * Math.cos(((q + 1) * Math.PI) / 16), Y + R * Math.sin(((q + 1) * Math.PI) / 16), r);
      strokeSeg(cov, w, h, X - R * 1.5, Y, X + R * 1.5, Y, r); strokeSeg(cov, w, h, X, Y - R * 1.5, X, Y + R * 1.5, r);
    }
    const bars = [[0, 174, 239], [236, 0, 140], [255, 242, 0], [35, 31, 32], [237, 28, 36], [0, 166, 81], [46, 49, 146], [191, 191, 191], [128, 128, 128], [64, 64, 64]], bh = mg * 0.32, by = oy + dh + mg * 0.35;
    for (let q = 0; q < bars.length; q++) for (let y = Math.max(0, Math.round(by)); y < Math.min(h, Math.round(by + bh)); y++) for (let x = Math.max(0, Math.round(ox + q * bh * 1.05)); x < Math.min(w, Math.round(ox + q * bh * 1.05 + bh)); x++) { const i = (y * w + x) * 4; d[i] = bars[q][0]; d[i + 1] = bars[q][1]; d[i + 2] = bars[q][2]; }
    const ts = Math.max(5, bh * 0.5); drawText(cov, w, h, 'PROOF - CHECK AND SIGN', ox, by + bh * 1.35, ts, r * 0.9);
    for (let k = 0; k < n; k++) if (cov[k]) { const i = k * 4; for (let c = 0; c < 3; c++) d[i + c] *= 1 - cov[k]; }
  }
  // ---- 152. Exposed screen: the design as a coated screen ready to print. Emulsion where nothing prints, open yellow
  // mesh where the ink goes through (the picture's dark parts), in an aluminium frame. Intensity: how much the mesh shows.
  function mkScreen(d, w, h, o) {
    const s = o.str, T = tone01(d, w, h, 0.7), fr = Math.round(Math.min(w, h) * 0.05) + 3, M = 1.6 + o.p * 0.22, EMU = [92, 58, 156], MESH = [232, 214, 110];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, e = Math.min(x, y, w - 1 - x, h - 1 - y);
      if (e < fr) { const v = 150 + 70 * Math.sin((Math.PI * e) / fr) + (e < 1 ? -50 : 0); d[i] = v; d[i + 1] = v + 2; d[i + 2] = v + 6; continue; }
      const th = Math.max(c01((Math.cos((2 * Math.PI * x) / M) - 0.25) * 2), c01((Math.cos((2 * Math.PI * y) / M) - 0.25) * 2)), a = c01((0.5 - T[k]) * 6 + 0.5);
      for (let c = 0; c < 3; c++) d[i + c] = mix(EMU[c] * (1 - 0.12 * s * th), mix(252, MESH[c], (0.35 + 0.55 * s) * th), a);
    }
  }
  // ---- 153. DTF transfer sheet: the design printed on glossy carrier film before pressing, its ink matte and grainy
  // with the adhesive powder; clear film all round it with a sheen.
  function mkDtf(d, w, h, o) {
    const s = o.str, [, cov] = inkCover(d, w, h, o), pw = noiseField(w, h, 0.5, 0.5, o.rand), pw2 = noiseField(w, h, 1.3, 1.3, o.rand), span = (w + h) * 0.4, FILM = [226, 231, 234];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, gl = 26 * Math.pow(0.5 + 0.5 * Math.sin(((x * 0.7 + y) / span) * 2 * Math.PI), 6), f = 1 + s * (0.07 * pw[k] + 0.05 * pw2[k]), wh = s * 0.1 * c01(pw[k] - 0.3);
      for (let c = 0; c < 3; c++) d[i + c] = mix(FILM[c] + gl, mix(d[i + c] * f, 255, wh), cov[k]);
    }
  }

  // Fit the picture into a frame's window, cropped to fill it: returns a sampler (x, y, c) for points in the window.
  const coverFit = (src, w, h, X, Y, W, H) => { const sc = Math.max(W / w, H / h), ox = (w - W / sc) / 2, oy = (h - H / sc) / 2; return (x, y, c) => sample(src, w, h, (x - X) / sc + ox, (y - Y) / sc + oy, c); };
  const sat = (col, f) => { const l = lumOf(col[0], col[1], col[2]); return col.map((v) => l + (v - l) * f); };

  // ---- 154. Polaroid: the picture in an instant-print frame (wide bottom edge), with faded instant-film colours:
  // lifted blacks, warm highlights, cyan shadows, a soft vignette. Intensity: how faded.
  function mkPolaroid(d, w, h, o) {
    const s = o.str, src = new Uint8ClampedArray(d), side = Math.round(Math.min(w, h) * 0.06) + 2, bot = Math.round(Math.min(w, h) * 0.18) + side, PW = w - 2 * side, PH = h - side - bot, at = coverFit(src, w, h, side, side, PW, PH), tex = noiseField(w, h, 1, 1, o.rand);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, inX = x - side, inY = y - side;
      if (inX < 0 || inY < 0 || inX >= PW || inY >= PH) { const e = Math.min(Math.abs(inX), Math.abs(inX - PW), Math.abs(inY), Math.abs(inY - PH)), f = (1 + 0.012 * tex[k]) * (e < 2 && inX > -2 && inX < PW + 2 && inY > -2 && inY < PH + 2 ? 0.9 : 1); d[i] = 243 * f; d[i + 1] = 240 * f; d[i + 2] = 231 * f; continue; }
      let col = [at(x, y, 0), at(x, y, 1), at(x, y, 2)]; const t = lumOf(col[0], col[1], col[2]) / 255, r = Math.hypot(inX / PW - 0.5, inY / PH - 0.5) * 1.4, v = 1 - s * 0.35 * r * r;
      col = sat(col, 1 - 0.3 * s).map((c) => 30 * s + c * (1 - 0.18 * s));
      d[i] = (col[0] + s * (14 * t - 10 * (1 - t))) * v; d[i + 1] = (col[1] + s * 6) * v; d[i + 2] = (col[2] + s * (-16 * t + 14 * (1 - t))) * v;
    }
  }
  // ---- 155. Tintype: a silvery wet-plate photo, deep warm blacks, fine grain, dark chemical blotches and pour marks
  // round the edge, a few scratches.
  function mkTintype(d, w, h, o) {
    const n = w * h, s = o.str, T = tone01(d, w, h, 0.6), grain = noiseField(w, h, 0.6, 0.6, o.rand), marks = noiseField(w, h, 4 + o.p * 0.8, 4 + o.p * 0.8, o.rand), pour = noiseField(w, h, 1.5, 30, o.rand), E = Math.min(w, h) * 0.1, scr = new Float32Array(n);
    for (let q = 0; q < 6 + 10 * s; q++) { const x = o.rand() * w, y = o.rand() * h, a = o.rand() * Math.PI, L = (0.1 + 0.3 * o.rand()) * Math.min(w, h); strokeSeg(scr, w, h, x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, 0.35); }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, t = c01((T[k] - 0.5) * 1.35 + 0.5), v = 0.05 + 0.85 * t * t * (3 - 2 * t) + 0.035 * grain[k], band = c01(1 - Math.min(x, y, w - 1 - x, h - 1 - y) / E);
      const blot = c01(band * (0.7 + 0.6 * marks[k]) + band * 0.4 * c01(pour[k])) * s, f = 1 - 0.8 * blot;
      d[i] = (30 + 168 * v) * f + 60 * scr[k] * s; d[i + 1] = (27 + 175 * v) * f + 60 * scr[k] * s; d[i + 2] = (23 + 181 * v) * f + 60 * scr[k] * s;
    }
  }
  // ---- 156. Toy camera: punchy cross-processed colours (cyan shadows, yellow highlights), a heavy vignette and a warm
  // light leak bleeding in from one side.
  function mkToyCam(d, w, h, o) {
    const s = o.str, cx = w / 2, cy = h / 2, R = Math.hypot(cx, cy), leakY = noiseField(w, h, 40, 40, o.rand), side = o.rand() < 0.5;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, r = Math.hypot(x - cx, y - cy) / R, v = 1 - s * 0.75 * Math.pow(r, 2.4), lx = side ? x / w : 1 - x / w, leak = s * Math.exp(-((lx / (0.18 + 0.06 * o.p / 6)) ** 2)) * c01(0.6 + 0.5 * leakY[k]);
      let col = sat([d[i], d[i + 1], d[i + 2]], 1 + 0.35 * s); const t = lumOf(col[0], col[1], col[2]) / 255, sc = (u) => 255 * c01((u / 255 - 0.5) * (1 + 0.4 * s) + 0.5);
      col = [sc(col[0]) - s * 12 * (1 - t), sc(col[1]) + s * 6 * t, sc(col[2]) + s * (18 * (1 - t) - 26 * t)];
      d[i] = 255 - (255 - col[0] * v) * (1 - leak); d[i + 1] = 255 - (255 - col[1] * v) * (1 - 0.55 * leak); d[i + 2] = 255 - (255 - col[2] * v) * (1 - 0.15 * leak);
    }
  }
  // ---- 157. Night vision: the picture through an image-intensifier tube: green, grainy, the lights blooming, faint
  // scan lines, black round the round tube.
  function mkNightVis(d, w, h, o) {
    const n = w * h, s = o.str, T = tone01(d, w, h, 0.5), N = noiseField(w, h, 0.5, 0.5, o.rand), V = new Float32Array(n), Rt = Math.min(w, h) * 0.55 + Math.max(w, h) * 0.05 * o.p / 6;
    for (let k = 0; k < n; k++) V[k] = c01(Math.pow(T[k], 0.6) * 1.2 + 0.13 * s * N[k]);
    const B = gaussBlur(V.map((v) => c01((v - 0.75) * 4)), w, h, 3 + o.p * 0.4), NV = [[0, [0, 6, 0]], [0.45, [26, 130, 36]], [0.8, [130, 250, 110]], [1, [225, 255, 215]]];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, tube = c01((Rt - Math.hypot(x - w / 2, y - h / 2)) / (Rt * 0.08)), col = ramp(NV, c01(V[k] + 0.5 * s * B[k])), f = tube * (y & 1 ? 1 - 0.1 * s : 1);
      d[i] = col[0] * f; d[i + 1] = col[1] * f; d[i + 2] = col[2] * f;
    }
  }
  // ---- 158. Security camera: grey, blocky, crushed by compression, with a timestamp, camera number and REC light.
  function mkCctv(d, w, h, o) {
    const n = w * h, s = o.str, c = 1 + Math.round(o.p / 3), [cell, cw] = cellMeans(d, w, h, c), N = noiseField(w, h, 0.5, 0.5, o.rand);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x, i = k * 4, q = (((y / c) | 0) * cw + ((x / c) | 0)) * 4, l = lumOf(cell[q], cell[q + 1], cell[q + 2]), v = (40 + l * 0.72) * (y & 1 ? 0.94 : 1) + 10 * s * N[k]; d[i] = v; d[i + 1] = v + 3; d[i + 2] = v + 1; }
    jpegCrush(d, w, h, 40 * (1 - s) + 6);
    const ts = Math.max(6, Math.round(h * 0.045)), r = Math.max(0.5, ts / 9), out = new Float32Array(n), txt = new Float32Array(n), m = ts * 0.8;
    const lines = [['2026-12-10  23:41:07', m, m], ['CAM 01', w - m - textWidth('CAM 01', ts), m], ['REC', m + ts * 1.3, h - m - ts]];
    for (const [t, x, y] of lines) { drawText(out, w, h, t, x, y, ts, r + 1.2); drawText(txt, w, h, t, x, y, ts, r); }
    disc(txt, w, h, m + ts * 0.5, h - m - ts * 0.5, ts * 0.4);
    for (let k = 0; k < n; k++) { const i = k * 4, red = k % w < m + ts && ((k / w) | 0) > h - m - ts * 1.2 ? 1 : 0; for (let ch = 0; ch < 3; ch++) d[i + ch] = mix(d[i + ch] * (1 - 0.6 * out[k]), red ? [230, 30, 30][ch] : 245, txt[k]); }
  }
  // ---- 159. X-ray: inverted, cold blue, edges glowing.
  function mkXray(d, w, h, o) {
    const n = w * h, s = o.str, L = tone01(d, w, h, 0.8), [gx, gy] = slopes(L, w, h), V = new Float32Array(n), G = noiseField(w, h, 0.6, 0.6, o.rand);
    for (let k = 0; k < n; k++) V[k] = c01((1 - L[k]) * 0.85 + Math.hypot(gx[k], gy[k]) * 5 * s);
    const B = gaussBlur(V, w, h, 2 + o.p * 0.5), XR = [[0, [2, 6, 16]], [0.4, [18, 58, 108]], [0.75, [118, 188, 230]], [1, [236, 250, 255]]];
    for (let k = 0; k < n; k++) { const i = k * 4, col = ramp(XR, c01(V[k] * 0.85 + B[k] * 0.4 * s + 0.03 * G[k])); d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; }
  }

  // ---- 160. Layered paper cut-out: the picture as 5 stacked layers of coloured paper (lighter layers on top), each
  // casting a soft shadow on the ones below. Intensity: shadow depth. Scale: how smooth the cut edges are.
  function ssPaperCut(d, w, h, o) {
    const n = w * h, s = o.str, N = 5, Lb = gaussBlur(lumArr(d, n), w, h, 1.2 + o.p * 0.35), q = [1, 2, 3, 4].map((j) => quantile(Lb, j / N)), li = new Uint8Array(n);
    for (let k = 0; k < n; k++) { let j = 0; while (j < N - 1 && Lb[k] >= q[j]) j++; li[k] = j; }
    const sum = Array.from({ length: N }, () => [0, 0, 0, 0]); for (let k = 0; k < n; k++) { const e = sum[li[k]]; e[0] += d[k * 4]; e[1] += d[k * 4 + 1]; e[2] += d[k * 4 + 2]; e[3]++; }
    const mean = sum.map((e) => (e[3] ? [e[0] / e[3], e[1] / e[3], e[2] / e[3]] : [255, 255, 255])), P = (j) => (o.pal ? closestColor(mean[j][0], mean[j][1], mean[j][2], o.pal) : mean[j]);
    const off = 1.5 + o.p * 0.3, shade = new Float32Array(n), fib = noiseField(w, h, 0.6, 2.5, o.rand);
    for (let j = 1; j < N; j++) {
      const M = new Float32Array(n); for (let k = 0; k < n; k++) M[k] = li[k] >= j ? 1 : 0;
      const sh = gaussBlur(M, w, h, off * 0.8);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; if (li[k] < j) shade[k] = Math.max(shade[k], fsample(sh, w, h, x - off, y - off)); }
    }
    const [gx, gy] = slopes(Float32Array.from(li), w, h);
    for (let k = 0; k < n; k++) { const i = k * 4, col = P(li[k]), f = (1 - 0.55 * s * shade[k]) * (1 + 0.03 * fib[k]) + (gx[k] < 0 || gy[k] < 0 ? 0.12 * s : 0); d[i] = col[0] * f; d[i + 1] = col[1] * f; d[i + 2] = col[2] * f; }
  }
  // ---- 161. Tattoo flash: bold black outlines round flat traditional tattoo colours (red, yellow, green, blue, skin) on
  // cream flash paper. A picked palette replaces the tattoo colours.
  function ssTattoo(d, w, h, o) {
    const n = w * h, s = o.str, [bare] = inkCover(d, w, h, o), FLASH = o.pal || [[200, 36, 36], [238, 186, 38], [36, 128, 66], [34, 78, 150], [234, 196, 160], [24, 22, 22]], PAPER = [245, 235, 212];
    const pal = inkColours(d, bare, 6), map = pal.map((c) => closestColor(...sat(c, 1.6), [...FLASH, PAPER])), id = quantId(d, w, h, pal, 1.2);
    for (let k = 0; k < n; k++) if (bare[k]) id[k] = 255;
    const D = idEdges(id, w, h), lw = 0.8 + o.p * 0.3, tex = noiseField(w, h, 0.8, 0.8, o.rand);
    for (let k = 0; k < n; k++) {
      const i = k * 4, line = c01(lw + 0.5 - D[k]) * (bare[k] && D[k] > 0.6 ? 0 : 1), col = id[k] === 255 ? PAPER : map[id[k]], f = (id[k] === 255 ? 1 + 0.03 * tex[k] : 1 - 0.1 * s * c01(1 - (D[k] - lw) / 3));
      for (let c = 0; c < 3; c++) d[i + c] = mix(col[c] * f, 18, line * (0.6 + 0.4 * s));
    }
  }
  // ---- 162. Chalkboard drawing: the picture's light parts drawn in chalk on a smudged green-black board, hatched and
  // outlined, the chalk breaking up on the board's grain.
  function mkChalk(d, w, h, o) {
    const n = w * h, s = o.str, L = tone01(d, w, h, 0.8), [gx, gy] = slopes(L, w, h), smudge = noiseField(w, h, 22, 22, o.rand), grain = noiseField(w, h, 0.8, 0.8, o.rand), wob = noiseField(w, h, 6, 6, o.rand), P = 2.5 + o.p * 0.5, a0 = 0.5;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, hatch = 0.5 + 0.5 * Math.cos((2 * Math.PI * (x * Math.cos(a0) + y * Math.sin(a0))) / P + wob[k] * 1.5), e = Math.hypot(gx[k], gy[k]) * 6;
      const a = c01((c01(L[k] * 1.3 - 0.5 - (1 - hatch) * 0.7 * s) + e) * c01(0.5 + 0.7 * grain[k])), bf = 1 + 0.07 * smudge[k];
      d[i] = mix(40 * bf + 12 * c01(smudge[k]), 232, a); d[i + 1] = mix(55 * bf + 12 * c01(smudge[k]), 238, a); d[i + 2] = mix(48 * bf + 12 * c01(smudge[k]), 232, a);
    }
  }
  // ---- 163. Pop-art grid: the picture four times in a 2 x 2 grid, each flattened to three tones in its own bold colour
  // set. A picked palette supplies the colours instead.
  function ssPopArt(d, w, h, o) {
    const n = w * h, src = new Uint8ClampedArray(d), L = gaussBlur(lumArr(d, n), w, h, 1), q1 = quantile(L, 0.33), q2 = quantile(L, 0.66), tw = w / 2, th = h / 2;
    let SETS = [[[24, 24, 70], [238, 40, 140], [255, 228, 0]], [[10, 10, 10], [255, 120, 0], [0, 200, 230]], [[64, 0, 96], [150, 225, 0], [255, 110, 190]], [[180, 0, 30], [20, 80, 220], [255, 220, 40]]];
    if (o.pal && o.pal.length >= 3) { const p = o.pal.slice().sort((a, b) => lumOf(a[0], a[1], a[2]) - lumOf(b[0], b[1], b[2])); SETS = [0, 1, 2, 3].map((t) => [p[0], p[1 + (t % (p.length - 2))], p[p.length - 1]]); }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, t = (x >= tw ? 1 : 0) + (y >= th ? 2 : 0), sx = (x % tw) * 2, sy = (y % th) * 2, l = fsample(L, w, h, sx, sy), set = SETS[t];
      const col = Math.abs(x - tw) < 1.5 || Math.abs(y - th) < 1.5 ? [0, 0, 0] : l < q1 ? set[0] : l < q2 ? set[1] : set[2];
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2];
    }
    void src;
  }
  // ---- 164. Japanese woodblock print: flat colours pulled towards a woodblock palette (indigo, vermilion, ochre, sage,
  // cream), black keylines, a slightly loose register, wood grain in the colour and paper fibres.
  function ssWoodblock(d, w, h, o) {
    const n = w * h, s = o.str, UK = [[36, 54, 96], [196, 66, 46], [214, 170, 92], [128, 150, 112], [240, 228, 200], [32, 28, 26]], base = o.pal || mainColours(d, 6);
    const pal = o.pal ? base : base.map((c) => { const u = closestColor(c[0], c[1], c[2], UK); return c.map((v, j) => mix(v, u[j], 0.6 * s)); }), id = quantId(d, w, h, pal, 1.5), D = idEdges(id, w, h);
    const grain = noiseField(w, h, 10, 0.6, o.rand), fib = noiseField(w, h, 0.4, 3, o.rand), lw = 0.6 + o.p * 0.12;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, kr = Math.min(h - 1, y + 1) * w + Math.min(w - 1, x + 1), col = pal[id[kr]], f = (1 + 0.07 * s * grain[k] + 0.03 * fib[k]) * (1 - 0.1 * s * c01(1 - D[kr] / 2.5));
      for (let c = 0; c < 3; c++) d[i + c] = mix(col[c] * f, 30, c01(lw + 0.5 - D[k]));
    }
  }
  // ---- 165. Letterpress: the design's ink colours pressed into thick cotton paper, mottled ink darker at its rim, and
  // the paper dented in round it.
  function ssLetterpress(d, w, h, o) {
    const n = w * h, s = o.str, [bare, cov] = inkCover(d, w, h, o), pal = o.pal || inkColours(d, bare, 3), PAPER = [245, 239, 226], mot = noiseField(w, h, 1.2, 1.2, o.rand), fib = noiseField(w, h, 0.5, 0.5, o.rand);
    const ink = new Uint8Array(n); for (let k = 0; k < n; k++) ink[k] = bare[k] ? 0 : 1;
    const Dn = distTo(ink, w, h), [gx, gy] = slopes(gaussBlur(cov, w, h, 1 + o.p * 0.2), w, h);
    for (let k = 0; k < n; k++) {
      const i = k * 4, a = cov[k], col = closestColor(d[i], d[i + 1], d[i + 2], pal), sh = 1 - s * (gx[k] + gy[k]) * 2.4, rim = ink[k] && Dn[k] < 1.6 ? 0.85 : 1;
      for (let c = 0; c < 3; c++) d[i + c] = mix(PAPER[c] * (1 + 0.025 * fib[k]), col[c] * rim * (1 + 0.06 * s * mot[k]), a) * sh;
    }
  }
  // ---- 166. Rubber stamp: the picture's dark parts stamped in one ink (its darkest colour, or a picked palette's),
  // patchy with the rubber's texture, soft-edged, the ink pooling darker at the edges.
  function ssRubberStamp(d, w, h, o) {
    const n = w * h, s = o.str, [bare] = inkCover(d, w, h, o), ink = o.pal ? inkPaper(o.pal)[0] : darkest(inkColours(d, bare, 4)), T = tone01(d, w, h, 0.8), rub = noiseField(w, h, 1 + o.p * 0.2, 1 + o.p * 0.2, o.rand), fine = noiseField(w, h, 0.6, 0.6, o.rand), PAPER = [247, 244, 236];
    const A = new Float32Array(n); for (let k = 0; k < n; k++) A[k] = c01((0.62 - T[k]) * 8);
    const B = gaussBlur(A, w, h, 0.9);
    for (let k = 0; k < n; k++) {
      const i = k * 4, a = c01((B[k] - 0.5 + 0.12 * fine[k]) * 4 + 0.5) * c01(1 + 0.12 * rub[k] - 0.7 * s * c01(-rub[k] - 1.3)), pool = 1 - 0.25 * s * c01(1 - Math.abs(B[k] - 0.5) * 3);
      for (let c = 0; c < 3; c++) d[i + c] = mix(PAPER[c], ink[c] * pool, a * (0.75 + 0.25 * s));
    }
  }
  // ---- 167. Crayon drawing: waxy hatched strokes in the picture's colours (brighter, the way crayons are), pressed
  // harder in the darker and stronger colours, skipping over the paper's tooth.
  function ssCrayon(d, w, h, o) {
    const s = o.str, [R, G, B] = blurRGB(d, w, h, 1), tooth = noiseField(w, h, 0.7, 0.7, o.rand), dir = noiseField(w, h, 30, 30, o.rand), P = 2.5 + o.p * 0.45, PAPER = [248, 245, 236];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, a = 1.1 + 0.5 * dir[k], hatch = 0.5 + 0.5 * Math.cos((2 * Math.PI * (x * Math.cos(a) + y * Math.sin(a))) / P), col = o.pal ? closestColor(R[k], G[k], B[k], o.pal) : sat([R[k], G[k], B[k]], 1.35);
      const mx = Math.max(R[k], G[k], B[k]), mn = Math.min(R[k], G[k], B[k]), pr = c01(1 - lumOf(R[k], G[k], B[k]) / 255 + (mx ? (mx - mn) / mx : 0) * 0.6);
      const cv = c01((pr * 1.5 - 0.15 + 0.4 * hatch - 0.45 + 0.4 * tooth[k]) * (1.2 + s));
      for (let c = 0; c < 3; c++) d[i + c] = mix(PAPER[c], col[c] * 0.92, cv);
    }
  }
  // ---- 168. Paper marbling: the picture's colours swirled and combed like marbled paper.
  function ssMarble(d, w, h, o) {
    const s = o.str, src = new Uint8ClampedArray(d), pal = o.pal || mainColours(d, 6), A = (3 + o.p * 1.6) * (0.3 + s), l1 = (w + h) * 0.045, l2 = l1 * 0.37;
    const sw = [[0.3, 0.35, 1], [0.7, 0.6, -1], [0.45, 0.8, 1]].map(([u, v, sg]) => [u * w, v * h, sg]), Rs = Math.min(w, h) * 0.18;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let X = x, Y = y;
      for (const [cx, cy, sg] of sw) { const dx = X - cx, dy = Y - cy, a = sg * 1.1 * s * Math.exp(-(dx * dx + dy * dy) / (Rs * Rs)), ca = Math.cos(a), sa = Math.sin(a); X = cx + dx * ca - dy * sa; Y = cy + dx * sa + dy * ca; }
      X += A * Math.sin((2 * Math.PI * Y) / l1); Y += A * 0.6 * Math.sin((2 * Math.PI * X) / l1); X += A * 0.35 * Math.sin((2 * Math.PI * Y) / l2);
      const i = (y * w + x) * 4, col = closestColor(sample(src, w, h, X, Y, 0), sample(src, w, h, X, Y, 1), sample(src, w, h, X, Y, 2), pal);
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2];
    }
  }
  // ---- 169. Postage stamp: the picture engraved in fine lines of one ink (deep red, or a picked palette's darkest),
  // in a white border with a perforated, see-through edge.
  function ssPostage(d, w, h, o) {
    const n = w * h, s = o.str, src = new Uint8ClampedArray(d), P = Math.round(Math.min(w, h) * 0.045) + 3, hr = P * 0.42, gap = hr * 2.6, inset = P * 2.2;
    const IW = w - 2 * inset, IH = h - 2 * inset, at = coverFit(src, w, h, inset, inset, IW, IH), ink = o.pal ? inkPaper(o.pal)[0] : [128, 28, 40], S = 2 + o.p * 0.3, PAPER = [248, 245, 236], A = new Float32Array(n);
    const nx = Math.max(1, Math.round(w / gap)), ny = Math.max(1, Math.round(h / gap));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, hx = (Math.round((x / w) * nx - 0.5) + 0.5) * (w / nx), hy = (Math.round((y / h) * ny - 0.5) + 0.5) * (h / ny);
      const hole = Math.min(Math.hypot(x - hx, y), Math.hypot(x - hx, h - 1 - y), Math.hypot(x, y - hy), Math.hypot(w - 1 - x, y - hy));
      A[k] = c01(hole - hr + 0.5);
      const inX = x - inset, inY = y - inset, frame = Math.min(Math.abs(inX + P * 0.5), Math.abs(inY + P * 0.5), Math.abs(inX - IW - P * 0.5), Math.abs(inY - IH - P * 0.5));
      let a = 0;
      if (inX >= 0 && inY >= 0 && inX < IW && inY < IH) { const l = lumOf(at(x, y, 0), at(x, y, 1), at(x, y, 2)) / 255, v = y / S - 0.5, dist = Math.abs(v - Math.round(v)) * S; a = c01((1 - l) * S * 0.55 * (0.6 + 0.6 * s) + 0.2 + 0.5 - dist); }
      else if (frame < 0.8 && inX > -P && inY > -P && inX < IW + P && inY < IH + P) a = 1;
      for (let c = 0; c < 3; c++) d[i + c] = mix(PAPER[c], ink[c], a);
    }
    for (let k = 0; k < n; k++) d[k * 4 + 3] = 255 * A[k];
  }

  // ---- 170. Paint by numbers: the picture flattened into a few colours, tidied into areas, drawn as grey outlines with
  // each area's number, and a numbered colour key along the bottom.
  function ssPbn(d, w, h, o) {
    const n = w * h, s = o.str, pal = o.pal || mainColours(d, 6 + Math.round(6 * s)), K = pal.length; let id = quantId(d, w, h, pal, 1.5 + o.p * 0.15);
    for (let pass = 0; pass < 2; pass++) { // a 3 x 3 majority vote clears the specks
      const nx = new Uint8Array(n), cnt = new Uint16Array(K);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        cnt.fill(0); let best = id[y * w + x], bc = 0;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) { const j = id[yy * w + xx]; if (++cnt[j] > bc) { bc = cnt[j]; best = j; } }
        nx[y * w + x] = best;
      }
      id = nx;
    }
    const D = idEdges(id, w, h), comp = new Int32Array(n).fill(-1), st = new Int32Array(n), deep = [];
    for (let k0 = 0; k0 < n; k0++) {
      if (comp[k0] >= 0) continue;
      const c = deep.length, me = id[k0]; let top = 0, bk = k0; st[top++] = k0; comp[k0] = c;
      while (top) { const q = st[--top], x = q % w; if (D[q] > D[bk]) bk = q; for (const p of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) if (p >= 0 && p < n && comp[p] < 0 && id[p] === me) { comp[p] = c; st[top++] = p; } }
      deep.push([bk, me]);
    }
    const ts = Math.max(6, 4 + o.p * 0.7), r = Math.max(0.45, ts / 14), num = new Float32Array(n), kh = Math.max(14, Math.round(h * 0.08));
    for (const [bk, me] of deep) if (D[bk] >= ts * 0.75) { const t = String(me + 1), x = (bk % w) - textWidth(t, ts) / 2, y = ((bk / w) | 0) - ts / 2; if (y + ts < h - kh) drawText(num, w, h, t, x, y, ts, r); }
    for (let k = 0; k < n; k++) { const i = k * 4, line = c01(1.3 - D[k]) * 0.55, v = 255 * (1 - line); d[i] = mix(v, 90, num[k]); d[i + 1] = mix(v, 110, num[k]); d[i + 2] = mix(v, 150, num[k]); }
    // the key: a white strip with a numbered swatch for each colour
    const sw = kh * 0.55, ks = Math.max(6, kh * 0.4), key = new Float32Array(n);
    for (let y = h - kh; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = y === h - kh ? 160 : 255; }
    for (let j = 0; j < K; j++) {
      const x0 = Math.round(kh * 0.3 + j * (sw + ks * 1.8 + kh * 0.3)), y0 = Math.round(h - kh + (kh - sw) / 2);
      for (let y = y0; y < Math.min(h, y0 + sw); y++) for (let x = x0; x < Math.min(w, x0 + sw); x++) { const i = (y * w + x) * 4; d[i] = pal[j][0]; d[i + 1] = pal[j][1]; d[i + 2] = pal[j][2]; }
      drawText(key, w, h, String(j + 1), x0 + sw + ks * 0.3, h - kh + (kh - ks) / 2, ks, Math.max(0.5, ks / 12));
    }
    for (let k = 0; k < n; k++) if (key[k]) { const i = k * 4; for (let c = 0; c < 3; c++) d[i + c] *= 1 - key[k] * 0.85; }
  }
  // ---- 171. Jigsaw puzzle: the picture cut into interlocking pieces with knobs, each piece bevelled, and a few missing.
  // Scale: piece size. Intensity: how deep the bevels are and how many pieces are missing.
  function mkJigsaw(d, w, h, o) {
    const n = w * h, s = o.str, P = 24 + o.p * 6, seed = (o.rand() * 1e9) | 0, rk = 0.17 * P, off = 0.13 * P, cols = Math.ceil(w / P), own = new Int32Array(n);
    const tabH = (i, j) => (hrand(i, j, seed) < 0.5 ? 1 : -1), tabV = (i, j) => (hrand(j, i, seed ^ 77) < 0.5 ? 1 : -1); // +1: the knob of (i, j) goes right / down
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = Math.floor(x / P), j = Math.floor(y / P), mx = (i + 0.5) * P, my = (j + 0.5) * P; let oi = i, oj = j;
      if (tabH(i - 1, j) === 1 && Math.hypot(x - (i * P + off), y - my) < rk) oi = i - 1;
      else if (tabH(i, j) === -1 && Math.hypot(x - ((i + 1) * P - off), y - my) < rk) oi = i + 1;
      else if (tabV(i, j - 1) === 1 && Math.hypot(x - mx, y - (j * P + off)) < rk) oj = j - 1;
      else if (tabV(i, j) === -1 && Math.hypot(x - mx, y - ((j + 1) * P - off)) < rk) oj = j + 1;
      own[y * w + x] = oj * (cols + 2) + oi + 1;
    }
    const D = idEdges(own, w, h), Dc = new Float32Array(n); for (let k = 0; k < n; k++) Dc[k] = Math.min(D[k], 3);
    const [gx, gy] = slopes(gaussBlur(Dc, w, h, 0.7), w, h);
    for (let k = 0; k < n; k++) {
      const i = k * 4, pi = own[k], gone = hrand(pi, 3, seed) < 0.035 * s;
      if (gone) { d[i] = 44; d[i + 1] = 38; d[i + 2] = 34; continue; }
      const f = (1 + s * (gx[k] + gy[k]) * 0.35) * (1 - 0.65 * c01(1.1 - D[k]));
      for (let c = 0; c < 3; c++) d[i + c] *= f;
    }
  }
  // ---- 172. Dot-to-dot: numbered dots round the main shape's outline, in order, ready to join up: a logo's own outline
  // (its background is bare all round the edge), or a photo's darker half. One ink. Intensity: how many dots.
  function ptDots(d, w, h, o) {
    const n = w * h, s = o.str, bare = bareMask(d, w, h, o), [ink, paper] = inkPaper(o.pal), m0 = new Float32Array(n); let rim = 0;
    for (let x = 0; x < w; x++) rim += bare[x] + bare[(h - 1) * w + x];
    for (let y = 0; y < h; y++) rim += bare[y * w] + bare[y * w + w - 1];
    const logo = rim > 0.8 * 2 * (w + h);
    if (logo) for (let k = 0; k < n; k++) m0[k] = bare[k] ? 0 : 1; else { const T = tone01(d, w, h, 1.2), th = quantile(T, 0.5); for (let k = 0; k < n; k++) m0[k] = T[k] < th ? 1 : 0; }
    const mb = gaussBlur(m0, w, h, logo ? 1 : 3), m = new Uint8Array(n), edge = new Uint8Array(n), seen = new Uint8Array(n), walks = [];
    for (let k = 0; k < n; k++) m[k] = mb[k] > 0.5 ? 1 : 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; edge[k] = m[k] && (!m[k - 1] || !m[k + 1] || !m[k - w] || !m[k + w]) ? 1 : 0; }
    const NB = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    for (let k0 = 0; k0 < n; k0++) { // follow each outline pixel by pixel
      if (!edge[k0] || seen[k0]) continue;
      const path = []; let k = k0, dir = 0;
      for (;;) { seen[k] = 1; path.push(k); const x = k % w, y = (k / w) | 0; let nx = -1;
        for (let t = 0; t < 8; t++) { const q = (dir + 6 + t) % 8, xx = x + NB[q][0], yy = y + NB[q][1]; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const kk = yy * w + xx; if (edge[kk] && !seen[kk]) { nx = kk; dir = q; break; } }
        if (nx < 0) break; k = nx; }
      if (path.length > 12) walks.push(path);
    }
    walks.sort((a, b) => b.length - a.length);
    const total = walks.reduce((a, p) => a + p.length, 0), want = 30 + 120 * s, step = Math.max(4, total / want), pts = [];
    for (const p of walks) { if (p.length < step * 3) continue; for (let t = 0; t < p.length; t += step) pts.push([p[Math.floor(t)] % w, (p[Math.floor(t)] / w) | 0]); }
    const cov = new Float32Array(n), dr = Math.max(1, Math.min(w, h) / 320), ts = Math.max(5, Math.min(step * 0.5, Math.min(w, h) / 40));
    pts.forEach(([x, y], q) => { disc(cov, w, h, x, y, dr); drawText(cov, w, h, String(q + 1), x + dr + 1.5, q & 1 ? y + 2 : y - ts - 1, ts, Math.max(0.4, ts / 13)); }); // labels alternate above and below
    for (let k = 0; k < n; k++) put(d, k, ink, paper, cov[k]);
  }
  // ---- 173. Pixel-art sprite: clean chunky pixels in a small palette (its own 8 main colours, or a picked palette), with
  // a dark outline round the design and its edges shaded, like a game sprite. Scale: pixel size.
  function ssSprite(d, w, h, o) {
    const n = w * h, c = 2 + o.p, bare = bareMask(d, w, h, o), [cell, cw, ch] = cellMeans(d, w, h, c), pal = o.pal || mainColours(cell, 8), out = mix(0, 1, 0), dk = darkest(pal).map((v) => v * 0.35 + 8);
    const cb = new Uint8Array(cw * ch), cc = [];
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { let b = 0, t = 0; for (let y = j * c; y < Math.min(h, (j + 1) * c); y++) for (let x = i * c; x < Math.min(w, (i + 1) * c); x++) { b += bare[y * w + x]; t++; } cb[j * cw + i] = b * 2 > t ? 1 : 0; const q = (j * cw + i) * 4; cc.push(closestColor(cell[q], cell[q + 1], cell[q + 2], pal)); }
    const L = cc.map((v) => lumOf(v[0], v[1], v[2])), col = (i, j) => {
      const q = j * cw + i; if (cb[q]) return null;
      const nb = [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]].map(([a, b]) => (a < 0 || b < 0 || a >= cw || b >= ch ? -1 : b * cw + a));
      if (nb.some((p) => p >= 0 && cb[p])) return dk;
      return nb.some((p) => p >= 0 && L[p] - L[q] > 70) ? cc[q].map((v) => v * 0.72) : cc[q];
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = col((x / c) | 0, (y / c) | 0); if (v) { const i = (y * w + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; } }
    void out;
  }

  // ---- 174. Frozen in ice: the picture chilled blue behind the ice, frost crystals growing in from the edges (six-way
  // branching feathers) and a frosted haze round the border. Scale: crystal size.
  function mkIce(d, w, h, o) {
    const n = w * h, s = o.str, [R, G, B] = blurRGB(d, w, h, 0.8 + 0.8 * s), cov = new Float32Array(n), E = Math.min(w, h);
    const branch = (x, y, a, L, dep, r) => { const x2 = x + Math.cos(a) * L, y2 = y + Math.sin(a) * L; strokeSeg(cov, w, h, x, y, x2, y2, r); if (dep > 0) for (const f of [0.3, 0.55, 0.8]) for (const sg of [-1, 1]) branch(x + (x2 - x) * f, y + (y2 - y) * f, a + sg * Math.PI / 3, L * 0.42 * (1 - f * 0.5), dep - 1, r * 0.7); };
    const seeds = Math.round(((w * h) / 9000) * (0.4 + s));
    for (let q = 0; q < seeds; q++) {
      const side = (o.rand() * 4) | 0, t = o.rand(), dep = o.rand() ** 2 * E * 0.3, x = side === 0 ? dep : side === 1 ? w - 1 - dep : t * w, y = side === 2 ? dep : side === 3 ? h - 1 - dep : t * h;
      branch(x, y, o.rand() * 2 * Math.PI, (8 + o.p * 3) * (0.5 + o.rand()), 2, 0.5 + 0.03 * o.p);
    }
    const glow = gaussBlur(cov, w, h, 1.4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, l = lumOf(R[k], G[k], B[k]), haze = 0.45 * s * Math.pow(c01(1 - Math.min(x, y, w - 1 - x, h - 1 - y) / (E * 0.25)), 2), a = c01(cov[k] * 0.85 + glow[k] * 0.6 + haze);
      const col = [mix(R[k], l * 0.82, 0.4 * s), mix(G[k], l * 0.95, 0.4 * s), mix(B[k], Math.min(255, l * 1.12 + 20), 0.4 * s)];
      d[i] = mix(col[0], 232, a); d[i + 1] = mix(col[1], 244, a); d[i + 2] = mix(col[2], 252, a);
    }
  }
  // ---- 175. Rain on a window: the view behind fogged and soft, drops on the glass each showing a sharp, upside-down
  // little view (as real drops do), with a dark rim and a catch-light, and a few clear trails where drops ran down.
  // Scale: drop size. Intensity: how many.
  function mkRain(d, w, h, o) {
    const n = w * h, s = o.str, src = new Uint8ClampedArray(d), [R, G, B] = blurRGB(d, w, h, 3 + o.p * 0.4);
    for (let k = 0; k < n; k++) { const i = k * 4; d[i] = R[k] * 0.86 + 20; d[i + 1] = G[k] * 0.88 + 22; d[i + 2] = B[k] * 0.9 + 28; }
    for (let q = 0; q < Math.round(3 + 10 * s); q++) { // trails wiped clear by running drops
      const x0 = o.rand() * w, y0 = o.rand() * h * 0.6, y1 = y0 + (0.2 + 0.5 * o.rand()) * h, tw = 1 + o.p * 0.3;
      for (let y = Math.max(0, y0 | 0); y < Math.min(h, y1); y++) { const xc = x0 + Math.sin(y * 0.05 + q) * 3; for (let x = Math.max(0, Math.floor(xc - tw)); x <= Math.min(w - 1, Math.ceil(xc + tw)); x++) { const a = c01(tw + 0.5 - Math.abs(x - xc)) * 0.85, i = (y * w + x) * 4; for (let c = 0; c < 3; c++) d[i + c] = mix(d[i + c], src[i + c], a); } }
    }
    const drops = Math.round(((w * h) / (60 * (1 + o.p * 0.5) ** 2)) * (0.15 + s));
    for (let q = 0; q < drops; q++) {
      const cx = o.rand() * w, cy = o.rand() * h, r = (1 + o.p * 0.45) * (0.4 + 1.6 * o.rand() ** 2), ry = r * 1.12;
      for (let y = Math.max(0, Math.floor(cy - ry - 1)); y <= Math.min(h - 1, Math.ceil(cy + ry + 1)); y++) for (let x = Math.max(0, Math.floor(cx - r - 1)); x <= Math.min(w - 1, Math.ceil(cx + r + 1)); x++) {
        const ux = (x - cx) / r, uy = (y - cy) / ry, rho = Math.hypot(ux, uy), a = c01((1 - rho) * r + 0.5); if (a <= 0) continue;
        const i = (y * w + x) * 4, sx = cx - ux * r * 4, sy = cy - uy * ry * 4, f = 1 - 0.45 * Math.pow(c01(rho), 3) * c01(0.3 + uy), hl = 230 * Math.exp(-((ux + 0.35) ** 2 + (uy + 0.45) ** 2) / 0.012);
        for (let c = 0; c < 3; c++) d[i + c] = mix(d[i + c], sample(src, w, h, sx, sy, c) * f + hl, a);
      }
    }
  }
  // ---- 176. Frosted glass etching: the picture sandblasted into a sheet of clear glass, its dark parts frosted white in
  // fine sandblast grain over dark glass with a reflection. Scale: grain size.
  function mkEtch(d, w, h, o) {
    const n = w * h, s = o.str, px = new Uint8ClampedArray(d), gn = noiseField(w, h, 0.5 + o.p * 0.08, 0.5 + o.p * 0.08, o.rand), span = (w + h) * 0.35;
    for (let k = 0; k < n; k++) { const i = k * 4, l = lumOf(px[i], px[i + 1], px[i + 2]) + gn[k] * 30 * (o.p / 24); px[i] = px[i + 1] = px[i + 2] = l; }
    diffuse(px, w, h, KERNELS.ed_floyd, [[0, 0, 0], [255, 255, 255]], 1, o.rand);
    const F = new Float32Array(n); for (let k = 0; k < n; k++) F[k] = px[k * 4] < 128 ? 1 : 0;
    const Fs = gaussBlur(F, w, h, 0.55);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, t = y / h, refl = 30 * s * Math.pow(0.5 + 0.5 * Math.sin(((x * 0.6 - y) / span) * 2 * Math.PI), 10), g = [mix(20, 44, t) + refl, mix(36, 64, t) + refl, mix(38, 66, t) + refl], fr = 0.88 + 0.12 * gn[k];
      d[i] = mix(g[0], 226 * fr, Fs[k]); d[i + 1] = mix(g[1], 234 * fr, Fs[k]); d[i + 2] = mix(g[2], 234 * fr, Fs[k]);
    }
  }
  // ---- 177. Voxel blocks: the picture as a field of cubes, each the colour under it and standing taller where the
  // picture is brighter, seen from above and in front. Scale: cube size. Intensity: how tall they stand.
  function mkVoxel(d, w, h, o) {
    const c = 4 + o.p, [cell, cw, ch] = cellMeans(d, w, h, c), Hm = c * 2.4 * (0.25 + o.str);
    for (let k = 0; k < w * h; k++) { const i = k * 4; d[i] = 16; d[i + 1] = 16; d[i + 2] = 20; }
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const q = (j * cw + i) * 4, col = [cell[q], cell[q + 1], cell[q + 2]], H = Math.round((lumOf(col[0], col[1], col[2]) / 255) * Hm), x0 = i * c, top = j * c - H;
      for (let y = Math.max(0, top); y < Math.min(h, j * c + c); y++) for (let x = x0; x < Math.min(w, x0 + c); x++) {
        const face = y < top + c ? 1 : 0.58, edge = x === x0 || y === top || y === top + c ? 0.8 : 1, p = (y * w + x) * 4;
        d[p] = col[0] * face * edge; d[p + 1] = col[1] * face * edge; d[p + 2] = col[2] * face * edge;
      }
    }
  }
  // ---- 178. Pin art: the pinscreen toy, its pins pushed out by the picture (further where brighter), each a shiny
  // round head casting a shadow that grows with how far it sticks out. Scale: pin size. Intensity: how far they push.
  function mkPinArt(d, w, h, o) {
    const s = o.str, D = 4 + o.p * 0.6, vy = D * 0.866, r = D * 0.4, T = tone01(d, w, h, D / 3);
    const pin = (ii, j) => { const x = ii * D + (j & 1) * D / 2, y = j * vy; return [x, y, T[Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))]]; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, j0 = Math.round(y / vy); let v = 52, shadow = 0;
      for (let j = Math.max(0, j0 - 2); j <= j0 + 1; j++) { const ox = (j & 1) * D / 2, i0 = Math.round((x - ox) / D);
        for (let ii = Math.max(0, i0 - 2); ii <= i0 + 1; ii++) { const [px, py, t] = pin(ii, j), L = t * D * 1.4 * s;
          const sd = Math.hypot(x - px - L * 0.55, y - py - L * 0.55); if (sd < r * 1.1) shadow = Math.max(shadow, c01((r * 1.1 - sd) / 1.5) * (0.35 + 0.4 * c01(L / D)));
          const e = Math.hypot(x - px, y - py); if (e < r) { const ux = (x - px) / r, uy = (y - py) / r; v = 1000 + (110 + 120 * t) * (0.75 + 0.35 * (-ux - uy) * 0.5) + 255 * Math.exp(-((ux + 0.35) ** 2 + (uy + 0.35) ** 2) / 0.03); } } }
      const val = v >= 1000 ? v - 1000 : v * (1 - shadow); d[i] = val; d[i + 1] = val; d[i + 2] = val + 4;
    }
  }

  // ---- 179. Constellations: the picture's brightest points as stars joined into constellations (a spanning tree of
  // near neighbours) on a night sky, with a faint ghost of the picture. Intensity: how many stars.
  function mkStars(d, w, h, o) {
    const n = w * h, s = o.str, T = tone01(d, w, h, 2), g = Math.max(6, (10 + o.p * 2) * Math.sqrt(n) / 700), cand = [], seed = (o.rand() * 1e9) | 0, Lo = gaussBlur(T, w, h, g * 2), Q = new Float32Array(n);
    for (let k = 0; k < n; k++) Q[k] = T[k] - Lo[k] + 0.25 * T[k];
    for (let cy = 0; cy < h; cy += g) for (let cx = 0; cx < w; cx += g) { let bk = -1, bv = -1; for (let y = Math.floor(cy); y < Math.min(h, cy + g); y++) for (let x = Math.floor(cx); x < Math.min(w, cx + g); x++) if (Q[y * w + x] > bv) { bv = Q[y * w + x]; bk = y * w + x; } cand.push([bk % w, (bk / w) | 0, T[bk]]); }
    cand.sort((a, b) => Q[b[1] * w + b[0]] - Q[a[1] * w + a[0]]);
    const P = cand.slice(0, Math.round(20 + 100 * s)), N = P.length, line = new Float32Array(n), star = new Float32Array(n);
    const inT = new Uint8Array(N), best = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1); best[0] = 0;
    for (let it = 0; it < N; it++) { let u = -1; for (let j = 0; j < N; j++) if (!inT[j] && (u < 0 || best[j] < best[u])) u = j; inT[u] = 1;
      if (from[u] >= 0 && best[u] < (g * 4) ** 2) strokeSeg(line, w, h, P[u][0], P[u][1], P[from[u]][0], P[from[u]][1], Math.max(0.4, g / 18));
      for (let j = 0; j < N; j++) if (!inT[j]) { const e = (P[j][0] - P[u][0]) ** 2 + (P[j][1] - P[u][1]) ** 2; if (e < best[j]) { best[j] = e; from[j] = u; } } }
    P.forEach(([x, y, v], q) => { const r = Math.max(1, g * (0.08 + 0.12 * v)); disc(star, w, h, x, y, r); if (q < N * 0.15) { strokeSeg(star, w, h, x - r * 4, y, x + r * 4, y, 0.4); strokeSeg(star, w, h, x, y - r * 4, x, y + r * 4, 0.4); } });
    const glow = gaussBlur(star, w, h, g * 0.2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, t = y / h, tiny = hrand(x, y, seed) < 0.0015 ? 120 * hrand(y, x, seed) : 0, ghost = 26 * T[k];
      const base = [mix(6, 18, t) + ghost * 0.6 + tiny, mix(10, 26, t) + ghost * 0.75 + tiny, mix(30, 62, t) + ghost + tiny];
      const a = c01(star[k] + glow[k] * 0.8), l = line[k] * 0.55;
      for (let c = 0; c < 3; c++) d[i + c] = mix(mix(base[c], [120, 160, 230][c], l), [255, 250, 235][c], a);
    }
  }
  // ---- 180. Spirograph: the picture drawn as small spirograph rosettes in its colours, bigger and loopier where it's
  // darker, on white. Scale: rosette size.
  function ssSpiro(d, w, h, o) {
    const n = w * h, s = o.str, C = 8 + o.p * 1.8, [R, G, B] = blurRGB(d, w, h, C / 3), cov = new Float32Array(n), seed = (o.rand() * 1e9) | 0;
    for (let cy = C / 2, j = 0; cy < h; cy += C, j++) for (let cx = C / 2, i = 0; cx < w; cx += C, i++) {
      const kc = Math.min(h - 1, cy | 0) * w + Math.min(w - 1, cx | 0), t = c01(1 - lumOf(R[kc], G[kc], B[kc]) / 255); if (t < 0.06) continue;
      const q = 3 + Math.floor(hrand(i, j, seed) * 5), Rr = 1, rr = Rr / q, dd = rr * (0.4 + 1.3 * t), sc = (C * 0.48 * (0.55 + 0.45 * t)) / (Rr - rr + dd), M = 140, lw = 0.5 + 0.9 * t * s;
      let px = cx + sc * (Rr - rr + dd), py = cy;
      for (let m = 1; m <= M; m++) { const th = (m / M) * 2 * Math.PI, x = cx + sc * ((Rr - rr) * Math.cos(th) + dd * Math.cos(((Rr - rr) / rr) * th)), y = cy + sc * ((Rr - rr) * Math.sin(th) - dd * Math.sin(((Rr - rr) / rr) * th)); strokeSeg(cov, w, h, px, py, x, y, lw); px = x; py = y; }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = k * 4, kc = Math.min(h - 1, Math.floor(y / C) * C + C / 2 | 0) * w + Math.min(w - 1, Math.floor(x / C) * C + C / 2 | 0), raw = [R[kc], G[kc], B[kc]], col = o.pal ? closestColor(raw[0], raw[1], raw[2], o.pal) : sat(raw, 1.3).map((v) => v * 0.85);
      for (let c = 0; c < 3; c++) d[i + c] = mix(250, col[c], Math.min(1, cov[k] * 1.4));
    }
  }
  // ---- 181. Circle packing: the picture filled with touching circles, big where it's plain and small where there's
  // detail, each the colour under it, on charcoal. Scale: the biggest circle.
  function ssCircles(d, w, h, o) {
    const n = w * h, s = o.str, rmax = 3 + o.p * 1.2, rmin = Math.max(1.2, rmax * 0.14), [R, G, B] = blurRGB(d, w, h, 1.5), T = tone01(d, w, h, 1.5), [gx, gy] = slopes(T, w, h), occ = new Uint8Array(n);
    const lim = new Float32Array(n); for (let k = 0; k < n; k++) lim[k] = Math.max(rmin, rmax * (1 - c01(Math.hypot(gx[k], gy[k]) * (20 + 40 * s))));
    for (let k = 0; k < n; k++) { const i = k * 4; d[i] = 22; d[i + 1] = 22; d[i + 2] = 26; }
    const free = (x, y, r) => { if (x < 0 || y < 0 || x >= w || y >= h || occ[(y | 0) * w + (x | 0)]) return false; for (let q = 0; q < 16; q++) { const a = (q * Math.PI) / 8; for (const f of [1, 0.55]) { const sx = (x + Math.cos(a) * r * f) | 0, sy = (y + Math.sin(a) * r * f) | 0; if (sx >= 0 && sy >= 0 && sx < w && sy < h && occ[sy * w + sx]) return false; } } return true; };
    for (let rho = rmax; rho >= rmin * 0.999; rho /= 1.45) {
      const tries = Math.round(((w * h) / (rho * rho)) * 1.6);
      for (let q = 0; q < tries; q++) {
        const x = o.rand() * w, y = o.rand() * h, k = (y | 0) * w + (x | 0), r = rho * (0.8 + 0.2 * o.rand()); if (lim[k] < r || !free(x, y, r + 0.8)) continue;
        const col = [R[k], G[k], B[k]];
        for (let yy = Math.max(0, Math.floor(y - r - 1)); yy <= Math.min(h - 1, Math.ceil(y + r + 1)); yy++) for (let xx = Math.max(0, Math.floor(x - r - 1)); xx <= Math.min(w - 1, Math.ceil(x + r + 1)); xx++) {
          const e = Math.hypot(xx - x, yy - y), a = c01(r + 0.5 - e), p = yy * w + xx; if (e < r + 1.3) occ[p] = 1; if (a > 0) { const i = p * 4; d[i] = mix(d[i], col[0], a); d[i + 1] = mix(d[i + 1], col[1], a); d[i + 2] = mix(d[i + 2], col[2], a); }
        }
      }
    }
  }

  // ---- 182. RGB light dots: the picture as light, like a screen seen up close. One tilted grid of soft dots on black,
  // the dots taking turns red, green and blue, each as big as its colour is bright there. Intensity: how much the dots
  // take over from the picture. Scale: dot spacing.
  function patRgb(d, w, h, o) {
    const n = w * h, C = 3 + o.p, src = new Uint8ClampedArray(d), ch = blurRGB(d, w, h, C / 2), soft = 0.5 + C * 0.15, mx = w / 2, my = h / 2;
    const co = Math.cos(Math.PI / 6), si = Math.sin(Math.PI / 6), L = [0, 1, 2].map(() => new Float32Array(n));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = x - mx, Y = y - my, u = X * co + Y * si, v = -X * si + Y * co, i = Math.round(u / C), j = Math.round(v / C), c = (((i + 2 * j) % 3) + 3) % 3;
      const cx = Math.min(w - 1, Math.max(0, Math.round(mx + C * (i * co - j * si)))), cy = Math.min(h - 1, Math.max(0, Math.round(my + C * (i * si + j * co))));
      const r = C * 0.5 * Math.sqrt(ch[c][cy * w + cx] / 255);
      L[c][y * w + x] = 255 * c01((r - Math.hypot(u - i * C, v - j * C)) / soft + 0.5);
    }
    const B = L.map((f) => gaussBlur(f, w, h, C * 0.14)); // a touch out of focus
    for (let k = 0; k < n; k++) {
      const i = k * 4, grey = (B[0][k] + B[1][k] + B[2][k]) / 3;
      // each colour lights only a third of the dots, so they shine brighter to keep the picture's light; some spills
      // into the other colours and glows between the dots, as through the glass of a real screen
      for (let c = 0; c < 3; c++) d[i + c] = mix(src[i + c], 1.4 * (0.55 * B[c][k] + 0.45 * grey) + ch[c][k] * 0.35, o.str);
    }
  }



  // Effects that make a whole object (a garment, a patch, a sheet): the page doesn't put a see-through source's outline
  // back afterwards, so the garment or sheet shows round the logo. Those that cut a shape out set their own see-through.
  const OWN_ALPHA = new Set(['mk_tee', 'mk_tote', 'mk_darktee', 'mk_discharge', 'mk_tiedye', 'ss_patch', 'mk_leather', 'ss_pvc', 'ss_pin', 'mk_sticker', 'mk_proof', 'mk_screen', 'mk_dtf', 'mk_polaroid', 'ss_popart', 'ss_postage', 'mk_cctv', 'ss_pbn', 'mk_etch']);
  Object.assign(EFFECTS, {
    mk_tee: mkTee, mk_tote: mkTote, mk_darktee: mkDarkTee, mk_discharge: mkDischarge, ss_flock: ssFlock, ss_foil: ssFoil, ss_glow: ssGlow,
    ss_reflect: ssReflect, ss_htv: ssHtv, ss_rhine: ssRhine, ss_sequin: ssSequin, ss_stencil: ssStencil, mk_tiedye: mkTieDye,
    ss_patch: ssPatch, ss_puff3d: ssPuff3d, ss_chain: ssChain, ss_twill: ssTwill, ss_chenille: ssChenille, mk_leather: mkLeather, ss_pvc: ssPvc, ss_pin: ssPin, mk_sticker: mkSticker,
    pt_spiral: ptSpiral, pt_wavy: ptWavy, pat_heart: (d, w, h, o) => patShape(d, w, h, o, HEART), pat_star: (d, w, h, o) => patShape(d, w, h, o, STAR), pt_words: ptWords,
    mk_proof: mkProof, mk_screen: mkScreen, mk_dtf: mkDtf,
    mk_polaroid: mkPolaroid, mk_tintype: mkTintype, mk_toycam: mkToyCam, mk_nightvis: mkNightVis, mk_cctv: mkCctv, mk_xray: mkXray,
    ss_papercut: ssPaperCut, ss_tattoo: ssTattoo, mk_chalk: mkChalk, ss_popart: ssPopArt, ss_woodblock: ssWoodblock, ss_letterpress: ssLetterpress, ss_rubberstamp: ssRubberStamp, ss_crayon: ssCrayon, ss_marble: ssMarble, ss_postage: ssPostage,
    ss_pbn: ssPbn, mk_jigsaw: mkJigsaw, pt_dots: ptDots, ss_sprite: ssSprite, mk_ice: mkIce, mk_rain: mkRain, mk_etch: mkEtch, mk_voxel: mkVoxel, mk_pinart: mkPinArt,
    mk_stars: mkStars, ss_spiro: ssSpiro, ss_circles: ssCircles,
    pat_rgb: patRgb,
  });

  return { clamp, lumOf, closestColor, KERNELS, diffuse, printPx, INKS, CMYK_ANGLES, plates, radiusFor, screen, screenMask, screenSvg, tracePath, svgDoc, withPrintSize,
    rng, seedOf, lumArr, gaussBlur, noiseField, OSTRO, edgeChar, cellSlope, blockChar, textArt, jpegCrush, delaunay, mainColours, EFFECTS, OWN_ALPHA };
});
