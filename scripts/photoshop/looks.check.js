// Self-check for the look data in looks.jsx. Run: node scripts/photoshop/looks.check.js
// Photoshop itself is tested by looks-test.jsx (see the comment at its top).
const assert = require("assert");
const fs = require("fs");
const src = fs.readFileSync(__dirname + "/looks.jsx", "utf8");
const data = src.slice(src.indexOf("// ===== LOOKS-BEGIN"), src.indexOf("// ===== LOOKS-END"));
const { LOOKS, EXTRAS } = new Function(data + "\nreturn { LOOKS, EXTRAS };")();

const tail = src.slice(src.lastIndexOf("function main()"));
assert(!/^var /m.test(tail), "a top-level var sits below main(); ExtendScript sees it as undefined");
assert(!/\b(let|const)\s|=>|\.forEach\(|\.map\(|JSON\./.test(src), "ExtendScript is ES3: no let/const, arrows, forEach/map or JSON");

const names = new Set();
for (const look of LOOKS) {
  assert(look.name && look.note, "every look needs a name and a note");
  assert(!names.has(look.name), `duplicate look name ${look.name}`);
  names.add(look.name);
  assert(look.curves && look.curves.rgb, `${look.name}: needs an rgb curve`);
  for (const [ch, pts] of Object.entries(look.curves)) {
    assert(["rgb", "r", "g", "b"].includes(ch), `${look.name}: unknown curve channel ${ch}`);
    assert(pts.length >= 2 && pts.length <= 16, `${look.name} ${ch}: Photoshop curves take 2-16 points`);
    pts.forEach(([x, y], i) => {
      assert(Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x <= 255 && y >= 0 && y <= 255, `${look.name} ${ch}: point out of 0-255`);
      if (i) assert(x > pts[i - 1][0], `${look.name} ${ch}: inputs must rise`);
      if (i) assert(y >= pts[i - 1][1], `${look.name} ${ch}: outputs must not fall (would invert tones)`);
    });
    assert(pts[0][0] === 0 && pts[pts.length - 1][0] === 255, `${look.name} ${ch}: curve must span 0-255`);
  }
  for (const [k, v] of Object.entries(look.balance || {})) {
    assert(["s", "m", "h"].includes(k), `${look.name}: unknown balance range ${k}`);
    assert(v.length === 3 && v.every((n) => Number.isInteger(n) && n >= -100 && n <= 100), `${look.name}: balance out of -100..100`);
  }
  assert(!(look.mono && look.vibrance), `${look.name}: mono and vibrance both set; only one is used`);
  if (look.vibrance) assert(look.vibrance.length === 2 && look.vibrance.every((n) => Number.isInteger(n) && n >= -100 && n <= 100), `${look.name}: vibrance out of -100..100`);
}
assert(EXTRAS.glowFrom > 0 && EXTRAS.glowFrom < 255, "glowFrom is a Levels black point");
for (const k of ["glowOpacity", "grainOpacity", "vignetteOpacity"]) assert(EXTRAS[k] > 0 && EXTRAS[k] <= 100, `${k} is an opacity`);
console.log(`looks.jsx: ${LOOKS.length} looks OK (${LOOKS.map((l) => l.name).join(", ")})`);
