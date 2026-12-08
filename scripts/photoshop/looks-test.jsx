/*
 * Photoshop test for looks.jsx: runs every look on a photo and saves the results.
 * Run from Terminal (Photoshop opens if it isn't running):
 *   osascript -e 'tell application "Adobe Photoshop 2027" to do javascript file "<repo>/scripts/photoshop/looks-test.jsx" with arguments {"<photo.jpg>", "<out folder>"}'
 * Writes <out>/00-original.jpg, one JPEG per look (all extras on), one per look with
 * no extras, compare-all.jpg, layers.txt (the layer tree of each run) and returns "ok" or the error.
 * Also runs one look on a layered 16-bit copy (stamp + group placement over existing groups),
 * and the real main(): builds the dialog (OK pressed for it), runs, checks the run is ONE undo step.
 */
var SC_LOOKS_NO_UI = true;
$.evalFile(new File($.fileName).parent + "/looks.jsx");

function tree(set, pad) {
  var out = "";
  for (var i = 0; i < set.layers.length; i++) {
    var l = set.layers[i];
    out += pad + l.name + " [" + (l.typename === "LayerSet" ? "group" : String(l.kind).replace("LayerKind.", "")) +
      ", " + Math.round(l.opacity) + "%" + (l.typename === "LayerSet" ? "" : ", " + String(l.blendMode).replace("BlendMode.", "")) + (l.visible ? "" : ", hidden") + "]\n";
    if (l.typename === "LayerSet") out += tree(l, pad + "  ");
  }
  return out;
}

function saveJpeg(doc, path) {
  var copy = doc.duplicate("tmp", true); // merged copy
  copy.bitsPerChannel = BitsPerChannelType.EIGHT;
  var o = new JPEGSaveOptions();
  o.quality = 10;
  copy.saveAs(new File(path), o, true);
  copy.close(SaveOptions.DONOTSAVECHANGES);
}

function mergedHistogram(doc) {
  var copy = doc.duplicate("hist", true), h = copy.histogram.join(",");
  copy.close(SaveOptions.DONOTSAVECHANGES);
  return h;
}

function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, "-"); }

(function () {
  var photo = new File(arguments[0]), out = new Folder(arguments[1]);
  if (!out.exists) out.create();
  app.displayDialogs = DialogModes.NO;
  var units = app.preferences.rulerUnits;
  app.preferences.rulerUnits = Units.PIXELS;
  var log = "", doc;
  try {
    doc = app.open(photo);
    saveJpeg(doc, out + "/00-original.jpg");
    doc.close(SaveOptions.DONOTSAVECHANGES);
    for (var i = -1; i < LOOKS.length; i++) {
      for (var pass = 0; pass < (i < 0 ? 1 : 2); pass++) {
        var extras = pass === 0;
        doc = app.open(photo);
        buildLook(doc, { look: i, amount: 100, glow: extras, vignette: extras, grain: extras, paint: extras });
        var name = i < 0 ? "compare-all" : (i + 1) + "-" + slug(LOOKS[i].name) + (extras ? "" : "-colour-only");
        log += "== " + name + "\n" + tree(doc, "  ");
        saveJpeg(doc, out + "/" + name + ".jpg");
        doc.close(SaveOptions.DONOTSAVECHANGES);
      }
    }
    // Layered 16-bit document: an existing group on top must stay below the new look group.
    doc = app.open(photo);
    doc.bitsPerChannel = BitsPerChannelType.SIXTEEN;
    doc.activeLayer.duplicate().name = "Retouch";
    var g = doc.layerSets.add();
    g.name = "Existing group";
    g.artLayers.add().name = "Empty layer in group";
    buildLook(doc, { look: 2, amount: 60, glow: true, vignette: true, grain: true, paint: true });
    log += "== layered-16bit\n" + tree(doc, "  ");
    saveJpeg(doc, out + "/layered-16bit.jpg");
    doc.close(SaveOptions.DONOTSAVECHANGES);
    // Dodge / burn masks must start black: the paint layers change nothing until painted on.
    doc = app.open(photo);
    var paintGroup = buildLook(doc, { look: 6, amount: 100, paint: true });
    var withPaint = mergedHistogram(doc);
    paintGroup.layers.getByName("Dodge - paint white to brighten").visible = false;
    paintGroup.layers.getByName("Burn - paint white to darken").visible = false;
    if (withPaint !== mergedHistogram(doc)) throw new Error("dodge/burn layers change the picture before any painting");
    log += "== dodge/burn masks start black: OK\n";
    doc.close(SaveOptions.DONOTSAVECHANGES);
    // The real entry point: dialog built and "OK" pressed with its defaults, one history step.
    doc = app.open(photo);
    var steps = doc.historyStates.length;
    main(function () { return 1; }); // dialog built, OK pressed, never shown
    var last = doc.historyStates[doc.historyStates.length - 1].name;
    log += "== main() with dialog defaults: history +" + (doc.historyStates.length - steps) + " step, named '" + last + "'\n" + tree(doc, "  ");
    if (doc.historyStates.length - steps !== 1 || last !== "SC Looks" || doc.layers.length !== 2) throw new Error("main() did not add one 'SC Looks' step and one group");
    doc.close(SaveOptions.DONOTSAVECHANGES);
  } catch (e) {
    log += "ERROR: " + e.message + " (line " + e.line + ")\n";
    try { doc.close(SaveOptions.DONOTSAVECHANGES); } catch (ignore) {}
  }
  app.preferences.rulerUnits = units;
  var f = new File(out + "/layers.txt");
  f.encoding = "UTF-8";
  f.open("w"); f.write(log); f.close();
  return log.indexOf("ERROR") < 0 ? "ok" : log;
})(arguments[0], arguments[1]);
