/*
 * SC Looks — one-click colour looks for Photoshop (File > Scripts > Browse…)
 *
 * The Photoshop version of a Lightroom profile pack: pick a look, set Amount,
 * tick the extras, OK. It adds ONE group at the top of the layers, so nothing
 * underneath is touched:
 *
 *   SC Look - Warm Glow
 *     Grain                    film grain (Overlay)
 *     Vignette                 darker edges (Curves + soft mask)
 *     Colour - Warm Glow       the look itself; group opacity = Amount
 *       Vibrance / Black & White, Colour Balance, Curves
 *     Dodge - paint white      brighten where you paint (mask starts black)
 *     Burn - paint white       darken where you paint (mask starts black)
 *     Light - paint a colour   Screen layer: paint warm light, glints, sun
 *     Glow                     soft bloom from the bright areas (Screen)
 *
 * Every layer stays editable: open any adjustment to tweak it, drag a layer's
 * opacity to make it stronger or weaker, turn the group's eye off to compare.
 * "Compare all looks" adds every look as its own group (only the top one
 * showing) so you can click the eyes to choose. One Cmd+Z undoes a run.
 * RGB 8- or 16-bit images only.
 */

// ===== LOOKS-BEGIN (checked by looks.check.js)
// curves: [input, output] points 0-255 per channel (rgb = all channels together).
// balance: [cyan-red, magenta-green, yellow-blue] for shadows (s), midtones (m), highlights (h).
// vibrance: [vibrance, saturation]. mono: Black & White layer instead of Vibrance.
var LOOKS = [
  { name: "Warm Glow", note: "Portraits: soft, warm skin, lifted shadows.",
    curves: { rgb: [[0, 18], [64, 66], [128, 134], [192, 200], [255, 250]],
              r: [[0, 0], [128, 136], [255, 255]],
              b: [[0, 8], [128, 118], [255, 240]] },
    balance: { m: [8, 0, -10], h: [4, 0, -8] },
    vibrance: [10, -5] },
  { name: "Golden Hour", note: "Outdoors: late-afternoon sun, warm and rich.",
    curves: { rgb: [[0, 10], [128, 136], [255, 248]],
              r: [[0, 6], [128, 142], [255, 255]],
              g: [[0, 0], [128, 130], [255, 250]],
              b: [[0, 0], [128, 110], [255, 225]] },
    balance: { m: [10, 0, -15], h: [8, 0, -10] },
    vibrance: [20, 0] },
  { name: "Teal & Orange", note: "Cinematic: teal shadows, warm skin. Turns blacks navy: not for product shots.",
    curves: { rgb: [[0, 8], [64, 56], [192, 205], [255, 252]],
              r: [[0, 0], [64, 54], [192, 205], [255, 255]],
              b: [[0, 16], [64, 76], [192, 180], [255, 240]] },
    balance: { s: [-15, 0, 15], h: [10, 0, -15] },
    vibrance: [15, 0] },
  { name: "Moody Cool", note: "Dark, cool and muted. Weather, streets, drama.",
    curves: { rgb: [[0, 24], [70, 60], [180, 185], [255, 235]],
              r: [[0, 0], [128, 120], [255, 250]],
              g: [[0, 6], [128, 128], [255, 255]],
              b: [[0, 20], [128, 138], [255, 245]] },
    balance: { s: [-10, 0, 12], m: [-5, 0, 6] },
    vibrance: [-15, -15] },
  { name: "Night City", note: "City lights: blue-magenta shadows, punchy. Turns blacks purple: not for product shots.",
    curves: { rgb: [[0, 6], [64, 52], [192, 206], [255, 250]],
              r: [[0, 6], [128, 126], [255, 255]],
              b: [[0, 26], [128, 140], [255, 240]] },
    balance: { s: [-8, -6, 14], m: [-4, -2, 6], h: [6, 0, -4] },
    vibrance: [10, 5] },
  { name: "Faded Film", note: "Analog: faded blacks, soft whites, gentle colour.",
    curves: { rgb: [[0, 36], [64, 72], [192, 190], [255, 230]],
              g: [[0, 8], [128, 130], [255, 250]],
              b: [[0, 24], [128, 124], [255, 232]] },
    balance: { s: [-4, 6, 0], h: [6, -2, -8] },
    vibrance: [-5, -20] },
  { name: "Clean Bright", note: "Products and catalogue: brighter, crisp, colours kept true.",
    curves: { rgb: [[0, 0], [48, 44], [128, 140], [208, 222], [255, 255]] },
    vibrance: [12, 0] },
  { name: "Rich Black & White", note: "Mono with deep blacks and bright whites.",
    curves: { rgb: [[0, 8], [64, 52], [192, 210], [255, 250]] },
    mono: true }
];
// Extras: fixed starting strengths; change any of them afterwards with the layer's opacity.
var EXTRAS = { glowOpacity: 45, glowFrom: 150, grainNoise: 6, grainOpacity: 35, vignetteOpacity: 70 };
// ===== LOOKS-END

var SC_LOOKS_ARGS; // buildLook() options, global so suspendHistory's code string can see them

function c(s) { return charIDToTypeID(s); }
function s(s) { return stringIDToTypeID(s); }

function curvesSettings(curves) {
  var keys = { rgb: "Cmps", r: "Rd  ", g: "Grn ", b: "Bl  " }, list = new ActionList();
  for (var k in keys) {
    if (!curves[k]) continue;
    var ch = new ActionDescriptor(), ref = new ActionReference(), pts = new ActionList();
    ref.putEnumerated(c("Chnl"), c("Chnl"), c(keys[k]));
    ch.putReference(c("Chnl"), ref);
    for (var i = 0; i < curves[k].length; i++) {
      var p = new ActionDescriptor();
      p.putDouble(c("Hrzn"), curves[k][i][0]);
      p.putDouble(c("Vrtc"), curves[k][i][1]);
      pts.putObject(c("Pnt "), p);
    }
    ch.putList(c("Crv "), pts);
    list.putObject(c("CrvA"), ch);
  }
  var d = new ActionDescriptor();
  d.putEnumerated(s("presetKind"), s("presetKindType"), s("presetKindCustom"));
  d.putList(c("Adjs"), list);
  return d;
}

function balanceSettings(b) {
  var d = new ActionDescriptor(), keys = { s: "ShdL", m: "MdtL", h: "HghL" };
  for (var k in keys) {
    var v = b[k] || [0, 0, 0], l = new ActionList();
    for (var i = 0; i < 3; i++) l.putInteger(v[i]);
    d.putList(c(keys[k]), l);
  }
  d.putBoolean(c("PrsL"), true);
  return d;
}

function vibranceSettings(v) {
  var d = new ActionDescriptor();
  d.putInteger(s("vibrance"), v[0]);
  d.putInteger(c("Strt"), v[1]);
  return d;
}

function monoSettings() {
  var d = new ActionDescriptor();
  d.putEnumerated(s("presetKind"), s("presetKindType"), s("presetKindDefault"));
  d.putInteger(c("Rd  "), 40); d.putInteger(c("Yllw"), 60); d.putInteger(c("Grn "), 40);
  d.putInteger(c("Cyn "), 60); d.putInteger(c("Bl  "), 20); d.putInteger(c("Mgnt"), 80);
  d.putBoolean(s("useTint"), false);
  return d;
}

// Adds an adjustment layer above the active layer and returns it (its mask is targeted).
function addAdjustment(name, type, settings) {
  var d = new ActionDescriptor(), ref = new ActionReference(), layer = new ActionDescriptor();
  ref.putClass(c("AdjL"));
  d.putReference(c("null"), ref);
  layer.putString(c("Nm  "), name);
  layer.putObject(c("Type"), type, settings);
  d.putObject(c("Usng"), c("AdjL"), layer);
  executeAction(c("Mk  "), d, DialogModes.NO);
  return app.activeDocument.activeLayer;
}

function invertMask() { executeAction(c("Invr"), undefined, DialogModes.NO); }

function blurTarget(px) {
  var d = new ActionDescriptor();
  d.putUnitDouble(c("Rds "), c("#Pxl"), Math.max(0.1, Math.min(1000, px)));
  executeAction(c("GsnB"), d, DialogModes.NO);
}

function selectEllipse(top, left, bottom, right) {
  var d = new ActionDescriptor(), ref = new ActionReference(), e = new ActionDescriptor();
  ref.putProperty(c("Chnl"), c("fsel"));
  d.putReference(c("null"), ref);
  e.putUnitDouble(c("Top "), c("#Pxl"), top);
  e.putUnitDouble(c("Left"), c("#Pxl"), left);
  e.putUnitDouble(c("Btom"), c("#Pxl"), bottom);
  e.putUnitDouble(c("Rght"), c("#Pxl"), right);
  d.putObject(c("T   "), c("Elps"), e);
  d.putBoolean(c("AntA"), true);
  executeAction(c("setd"), d, DialogModes.NO);
}

function fillSelection(black) {
  var d = new ActionDescriptor();
  d.putEnumerated(c("Usng"), c("FlCn"), c(black ? "Blck" : "Gry "));
  executeAction(c("Fl  "), d, DialogModes.NO);
}

// Puts layer at the top of group (moving into a group only takes INSIDE or before/after a layer).
function into(group, layer) {
  if (!group.layers.length) layer.move(group, ElementPlacement.INSIDE);
  else if (group.layers[0].id !== layer.id) layer.move(group.layers[0], ElementPlacement.PLACEBEFORE);
  return layer;
}

// The look's colour layers in their own group; Amount is that group's opacity.
function addColourGroup(doc, parent, look, amount) {
  var g = parent.layerSets.add();
  g.name = "Colour - " + look.name;
  into(g, addAdjustment("Curves", c("Crvs"), curvesSettings(look.curves)));
  if (look.balance) into(g, addAdjustment("Colour Balance", c("ClrB"), balanceSettings(look.balance)));
  if (look.mono) into(g, addAdjustment("Black & White", c("BanW"), monoSettings()));
  else if (look.vibrance) into(g, addAdjustment("Vibrance", s("vibrance"), vibranceSettings(look.vibrance)));
  g.opacity = amount;
  return g;
}

function addGlow(doc, group) {
  doc.activeLayer = doc.layers[doc.layers.length > 1 ? 1 : 0]; // the top layer under our new group
  var layer;
  try {
    var d = new ActionDescriptor();
    d.putBoolean(c("Dplc"), true);
    executeAction(c("MrgV"), d, DialogModes.NO); // stamp everything visible to a new layer
    layer = doc.activeLayer;
  } catch (e) {
    layer = doc.activeLayer.duplicate(); // a lone Background layer can't be stamped
  }
  layer.name = "Glow";
  layer.adjustLevels(EXTRAS.glowFrom, 255, 1, 0, 255); // keep only the bright areas
  layer.applyGaussianBlur(Math.min(250, Math.max(6, longEdge(doc) * 0.015)));
  layer.blendMode = BlendMode.SCREEN;
  layer.opacity = EXTRAS.glowOpacity;
  return into(group, layer);
}

function addPaintLayers(doc, group) {
  var light = doc.artLayers.add();
  light.name = "Light - paint a colour (soft brush)";
  light.blendMode = BlendMode.SCREEN;
  light.opacity = 60;
  into(group, light);
  into(group, addAdjustment("Burn - paint white to darken", c("Crvs"), curvesSettings({ rgb: [[0, 0], [128, 92], [255, 255]] })));
  invertMask();
  into(group, addAdjustment("Dodge - paint white to brighten", c("Crvs"), curvesSettings({ rgb: [[0, 0], [128, 168], [255, 255]] })));
  invertMask();
}

function addVignette(doc, group) {
  var w = doc.width.as("px"), h = doc.height.as("px"), inset = 0.06;
  var layer = addAdjustment("Vignette", c("Crvs"), curvesSettings({ rgb: [[0, 0], [128, 88], [255, 205]] }));
  selectEllipse(h * inset, w * inset, h * (1 - inset), w * (1 - inset));
  fillSelection(true); // keep the centre clear
  doc.selection.deselect();
  blurTarget(Math.min(w, h) * 0.15);
  layer.opacity = EXTRAS.vignetteOpacity;
  return into(group, layer);
}

function addGrain(doc, group) {
  var layer = doc.artLayers.add();
  layer.name = "Grain";
  doc.selection.selectAll();
  fillSelection(false);
  doc.selection.deselect();
  layer.applyAddNoise(EXTRAS.grainNoise, NoiseDistribution.GAUSSIAN, true);
  layer.blendMode = BlendMode.OVERLAY;
  layer.opacity = EXTRAS.grainOpacity;
  return into(group, layer);
}

function longEdge(doc) { return Math.max(doc.width.as("px"), doc.height.as("px")); }

function topGroup(doc, name) {
  doc.activeLayer = doc.layers[0];
  var g = doc.layerSets.add();
  if (g.parent.typename !== "Document") g.move(doc, ElementPlacement.PLACEATBEGINNING);
  g.name = name;
  return g;
}

// opts: { look: index into LOOKS or -1 for compare-all, amount: 0-100, glow, paint, vignette, grain }
function buildLook(doc, opts) {
  if (opts.look < 0) {
    var all = topGroup(doc, "SC Looks - compare (eye on one at a time)");
    for (var i = LOOKS.length - 1; i >= 0; i--) {
      var g = addColourGroup(doc, all, LOOKS[i], opts.amount);
      into(all, g).visible = i === 0;
    }
    return all;
  }
  var look = LOOKS[opts.look], group = topGroup(doc, "SC Look - " + look.name);
  if (opts.glow) addGlow(doc, group);
  if (opts.paint) addPaintLayers(doc, group);
  doc.activeLayer = group;
  into(group, addColourGroup(doc, group, look, opts.amount));
  if (opts.vignette) addVignette(doc, group);
  if (opts.grain) addGrain(doc, group);
  doc.activeLayer = group;
  return group;
}

// show: test hook that stands in for the blocking w.show() (returns 1 for OK).
function ask(show) {
  var w = new Window("dialog", "SC Looks");
  w.alignChildren = "fill";
  var p = w.add("panel", undefined, "Look");
  p.alignChildren = "fill";
  var names = [];
  for (var i = 0; i < LOOKS.length; i++) names.push(LOOKS[i].name);
  names.push("Compare all looks");
  var list = p.add("dropdownlist", undefined, names);
  list.selection = 0;
  var note = p.add("statictext", undefined, LOOKS[0].note, { multiline: true });
  note.preferredSize = [340, 32];
  list.onChange = function () {
    var i = list.selection.index;
    note.text = i < LOOKS.length ? LOOKS[i].note : "Adds every look as its own group. Click the eyes to pick one.";
    extras.enabled = i < LOOKS.length;
  };
  var row = p.add("group");
  row.add("statictext", undefined, "Amount");
  var slider = row.add("slider", undefined, 100, 0, 100);
  slider.preferredSize.width = 200;
  var num = row.add("edittext", undefined, "100");
  num.characters = 4;
  slider.onChanging = function () { num.text = String(Math.round(slider.value)); };
  num.onChange = function () {
    var v = Math.max(0, Math.min(100, parseInt(num.text, 10) || 0));
    slider.value = v; num.text = String(v);
  };

  var extras = w.add("panel", undefined, "Extras");
  extras.alignChildren = "left";
  var glow = extras.add("checkbox", undefined, "Glow: soft bloom from the bright areas");
  var vignette = extras.add("checkbox", undefined, "Vignette: darker edges");
  var grain = extras.add("checkbox", undefined, "Film grain");
  var paint = extras.add("checkbox", undefined, "Dodge, burn and light layers to paint on");
  glow.value = vignette.value = true;

  var b = w.add("group");
  b.alignment = "right";
  b.add("button", undefined, "Cancel", { name: "cancel" });
  b.add("button", undefined, "OK", { name: "ok" });
  if ((show ? show(w) : w.show()) !== 1) return null;
  var idx = list.selection.index;
  return { look: idx < LOOKS.length ? idx : -1, amount: Math.round(slider.value),
           glow: glow.value, vignette: vignette.value, grain: grain.value, paint: paint.value };
}

function main(show) {
  if (!app.documents.length) return alert("Open a photo first.");
  var doc = app.activeDocument;
  if (doc.mode !== DocumentMode.RGB || doc.bitsPerChannel === BitsPerChannelType.THIRTYTWO)
    return alert("SC Looks works on RGB 8- or 16-bit images.\nImage > Mode > RGB Color (and 8 or 16 Bits/Channel), then run it again.");
  var opts = ask(show);
  if (!opts) return;
  var units = app.preferences.rulerUnits;
  app.preferences.rulerUnits = Units.PIXELS;
  try {
    SC_LOOKS_ARGS = opts;
    doc.suspendHistory("SC Looks", "buildLook(app.activeDocument, SC_LOOKS_ARGS)");
  } catch (e) {
    alert("SC Looks stopped: " + e.message + (e.line ? " (line " + e.line + ")" : ""));
  } finally {
    app.preferences.rulerUnits = units;
  }
}

if (typeof SC_LOOKS_NO_UI === "undefined") main();
