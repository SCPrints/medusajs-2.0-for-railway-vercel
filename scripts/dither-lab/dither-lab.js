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
        d[idx] = or + (nr - or) * str; d[idx + 1] = og + (ng - og) * str; d[idx + 2] = ob + (nb - ob) * str;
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

  return { clamp, lumOf, closestColor, KERNELS, diffuse, printPx, INKS, CMYK_ANGLES, plates, radiusFor, screen, screenMask, screenSvg, tracePath, svgDoc, withPrintSize };
});
