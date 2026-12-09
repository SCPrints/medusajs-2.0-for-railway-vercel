/**
 * Re-make one side of an order whose typed text was drawn in the fallback font
 * (orders before 9 Dec 2026, when the server had none of the Studio's fonts),
 * and save it as a revised proof, which is what "Create revised proof" does.
 * Only for sides that hold typed text alone (one line each, the Studio's text
 * tool): anything else needs the Studio, so the script stops.
 *
 * Runs on the backend machine, with the deployed render service:
 *   fly ssh console --app sc-prints-backend -C "sh -c 'cat > /tmp/r.cjs && \
 *     ORDER=171 SIDE=front GARMENT_URL=<white front photo> MODE=check node /tmp/r.cjs; rm /tmp/r.cjs'" \
 *     < scripts/rerender-text-proof.cjs
 *
 * MODE=check  draws the side in DejaVu Sans (what the old server did), uploads
 *             nothing, and compares with the order's current images: proves the
 *             rebuilt SVG is the one the Studio sent.
 * MODE=save   draws it in the customer's font, uploads the mockup and a large
 *             artwork file, and appends a revised proof (no note: notes reach
 *             the customer's proof page).
 */
const SERVER = "/app/.medusa/server"
const MODE = process.env.MODE || "check"
const ORDER = Number(process.env.ORDER)
const SIDE = process.env.SIDE
const GARMENT_URL = process.env.GARMENT_URL || null
if (!ORDER || !SIDE) throw new Error("Set ORDER and SIDE")
if (MODE === "check") for (const k of ["MINIO_ENDPOINT", "MINIO_ACCESS_KEY", "MINIO_SECRET_KEY"]) delete process.env[k]

const req = (m) => require(require.resolve(m, { paths: [SERVER] }))
const { Client } = req("pg")
const sharp = req("sharp")
const { ulid } = req("ulid")
const render = require(`${SERVER}/src/services/customizer-render/service.js`)

// Fabric 7 text export constants (Text._fontSizeMult, _fontSizeFraction, config.NUM_FRACTION_DIGITS).
const FONT_SIZE_MULT = 1.13
const FONT_SIZE_FRACTION = 0.222
const fx = (n) => String(Number(Number(n).toFixed(4)))
const rgb = (hex) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || "")
  if (!m) return hex
  const n = parseInt(m[1], 16)
  return `rgb(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255})`
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;")

/** One text object as Fabric's toSVG() writes it (TextSVGExportMixin), single line only. */
function textObjectSvg(o, familyOverride) {
  const styled = o.styles && (Array.isArray(o.styles) ? o.styles.length : Object.keys(o.styles).length)
  const plain =
    /text/i.test(o.type || "") && typeof o.text === "string" && !o.text.includes("\n") && !o.path && !o.charSpacing &&
    !styled && (o.textAlign || "left") === "left" && !o.angle && !o.skewX && !o.skewY && !o.flipX && !o.flipY &&
    o.originX === "center" && o.originY === "center" && (o.direction || "ltr") === "ltr"
  if (!plain) throw new Error(`Layer "${o.text ?? o.type}" is not plain one-line text: use Create revised proof in the Studio`)
  const lineH = o.fontSize * o.lineHeight * FONT_SIZE_MULT
  const x = -o.width / 2
  const y = -o.height / 2 + (lineH * (1 - FONT_SIZE_FRACTION)) / o.lineHeight
  const family = (familyOverride || o.fontFamily).replace(/"/g, "'")
  const style = `stroke: ${o.stroke ? rgb(o.stroke) : "none"}; stroke-width: ${fx(o.strokeWidth ?? 1)}; stroke-dasharray: none; stroke-linecap: butt; stroke-dashoffset: 0; stroke-linejoin: miter; stroke-miterlimit: 4; fill: ${rgb(o.fill)}; fill-rule: nonzero; opacity: ${fx(o.opacity ?? 1)}; white-space: pre;`
  return (
    `<g transform="matrix(${fx(o.scaleX)} 0 0 ${fx(o.scaleY)} ${fx(o.left)} ${fx(o.top)})" style=""  >\n` +
    `\t\t<text xml:space="preserve" font-family="${esc(family)}" font-size="${esc(o.fontSize)}" font-style="${esc(o.fontStyle || "normal")}" font-weight="${esc(o.fontWeight || "normal")}" style="${style}" >` +
    `<tspan x="${fx(x)}" y="${fx(y)}" >${esc(o.text)}</tspan></text>\n</g>\n`
  )
}

const svgDoc = (w, h, box, body) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="${fx(w)}" height="${fx(h)}" viewBox="${fx(box.x)} ${fx(box.y)} ${fx(box.width)} ${fx(box.height)}" xml:space="preserve">\n<desc>Created with Fabric.js 7.4.0</desc>\n<defs>\n</defs>\n${body}</svg>`

// print-geometry.ts (storefront): getPrintArea + mockupVisibleRect.
const REF = { up_to_a6: [8, 12], up_to_a4: [14, 20], up_to_a3: [19, 27], oversize: [38, 48] }
function printArea(w, h, id) {
  const [rw, rh] = REF[id] || REF.oversize
  const baseH = h * 0.72
  const areaW = w * 0.68 * (rw / 38)
  const areaH = baseH * (rh / 48)
  return { x: (w - areaW) / 2, y: h * (0.13 + 0.17 * (1 - areaH / baseH)), width: areaW, height: areaH }
}
const visibleRect = (w, h, s) => ({ x: w * 0.5 - (w * 0.5) / s, y: h * 0.13 - (h * 0.13) / s, width: w / s, height: h / s })
const validScale = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0.3 && Number(v) <= 1 ? Number(v) : null)

const fromDataUrl = (u) => Buffer.from(u.replace(/^data:[^;]+;base64,/, ""), "base64")
async function meanDiff(a, b) {
  const ma = await sharp(a).metadata()
  const [ra, rb] = await Promise.all([
    sharp(a).flatten({ background: "#fff" }).raw().toBuffer(),
    sharp(b).flatten({ background: "#fff" }).resize(ma.width, ma.height, { fit: "fill" }).raw().toBuffer(),
  ])
  let sum = 0
  for (let i = 0; i < ra.length; i++) sum += Math.abs(ra[i] - rb[i])
  return sum / ra.length
}

;(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true } })
  await db.connect()
  try {
    const order = (await db.query(`select id, metadata from "order" where display_id = $1 and deleted_at is null`, [ORDER])).rows[0]
    if (!order) throw new Error(`No order #${ORDER}`)
    const lines = (
      await db.query(
        `select distinct on (li.id) li.id, li.product_id, oi.metadata from order_item oi join order_line_item li on li.id = oi.item_id
         where oi.order_id = $1 and oi.deleted_at is null order by li.id, oi.version desc`,
        [order.id]
      )
    ).rows.filter((r) => r.metadata?.customizerDesign?.sideLayouts?.some((s) => s.side === SIDE && s.objects?.length))
    if (!lines.length) throw new Error(`#${ORDER} has no designed ${SIDE}`)
    const line = lines[0]
    const design = line.metadata.customizerDesign
    const objects = design.sideLayouts.find((s) => s.side === SIDE).objects
    const W = Math.round(design.canvas.width)
    const H = Math.round(design.canvas.height)
    const product = (await db.query(`select metadata from product where id = $1`, [line.product_id])).rows[0]
    const scale = SIDE === "front" || SIDE === "back"
      ? validScale(product?.metadata?.mockup_scale) ?? validScale(product?.metadata?.garment_fit?.mockup_scale) ?? 1
      : 1
    const rect = visibleRect(W, H, scale)
    const sizeId = (design.prints || []).find((p) => p.side === SIDE)?.sizeId || design.scpPrintSizeId || "up_to_a4"
    const pa = printArea(W, H, sizeId)
    const placement = { x: Math.max(0, Math.round(pa.x)), y: Math.max(0, Math.round(pa.y)), width: Math.max(1, Math.round(pa.width)), height: Math.max(1, Math.round(pa.height)) }
    const body = (family) => objects.map((o) => textObjectSvg(o, family)).join("")
    const mockupPayload = (family) => ({ side: SIDE, garmentImageUrl: GARMENT_URL, placement, canvas: { width: W, height: H }, artworkSvg: svgDoc(W, H, rect, body(family)) })
    const artifact = (design.artifacts || []).find((a) => a.side === SIDE) || {}

    if (MODE === "check") {
      const fallback = "DejaVu Sans"
      const printCanvas = { width: Math.round(rect.width), height: Math.round(rect.height) }
      const print = await render.renderPrintAsset({
        side: SIDE, garmentImageUrl: GARMENT_URL, canvas: printCanvas, artworkSvg: svgDoc(printCanvas.width, printCanvas.height, rect, body(fallback)),
        placement: { ...placement, x: Math.max(0, Math.round(pa.x - rect.x)), y: Math.max(0, Math.round(pa.y - rect.y)) },
      })
      const mockup = await render.renderMockupAsset(mockupPayload(fallback))
      const get = async (u) => Buffer.from(await (await fetch(u)).arrayBuffer())
      const [oldPrint, oldMockup] = await Promise.all([get(artifact.printUrl), get(artifact.mockupUrl)])
      const op = await sharp(oldPrint).metadata()
      console.log(`print: rebuilt ${print.width}x${print.height}, current ${op.width}x${op.height}, mean pixel difference ${(await meanDiff(oldPrint, fromDataUrl(print.url))).toFixed(2)} / 255`)
      console.log(`mockup: mean pixel difference ${(await meanDiff(oldMockup, fromDataUrl(mockup.url))).toFixed(2)} / 255`)
      return
    }

    // MODE=save: the customer's font, which the image must have (Dockerfile font check).
    const families = [...new Set(objects.map((o) => o.fontFamily))]
    const { execSync } = require("node:child_process")
    for (const f of families) {
      const got = execSync(`fc-match "${f.replace(/"/g, "")}" --format "%{family}"`).toString()
      if (!got.split(",").includes(f)) throw new Error(`Font "${f}" isn't installed on the server (fc-match gave ${got})`)
    }
    const mockup = await render.renderMockupAsset(mockupPayload(null))
    // Artwork: the text alone, cropped to its own box so the 3000 px render is all lettering, not empty canvas.
    const boxes = objects.map((o) => ({ x0: o.left - (o.width * o.scaleX) / 2, y0: o.top - (o.height * o.scaleY) / 2, x1: o.left + (o.width * o.scaleX) / 2, y1: o.top + (o.height * o.scaleY) / 2 }))
    const pad = 0.15 * Math.max(...boxes.map((b) => b.y1 - b.y0))
    const box = { x: Math.min(...boxes.map((b) => b.x0)) - pad, y: Math.min(...boxes.map((b) => b.y0)) - pad }
    box.width = Math.max(...boxes.map((b) => b.x1)) + pad - box.x
    box.height = Math.max(...boxes.map((b) => b.y1)) + pad - box.y
    const art = await render.renderPrintAsset({
      side: SIDE, garmentImageUrl: GARMENT_URL, canvas: { width: Math.ceil(box.width), height: Math.ceil(box.height) },
      artworkSvg: svgDoc(box.width, box.height, box, body(null)), placement: { x: 0, y: 0, width: Math.ceil(box.width), height: Math.ceil(box.height) },
    })
    if (!/^https:/.test(mockup.url) || !/^https:/.test(art.url)) throw new Error("Upload failed: nothing saved")

    const proof = {
      id: ulid(), line_item_id: line.id, side: SIDE, url: mockup.url,
      filename: mockup.url.split("/").pop(), mime_type: "image/jpeg", artwork_url: art.url, note: null,
      uploaded_at: new Date().toISOString(), uploaded_by: null,
      design: { objects, canvas: { width: W, height: H }, print_size_id: sizeId },
    }
    await db.query("begin")
    const cur = (await db.query(`select metadata from "order" where id = $1 for update`, [order.id])).rows[0].metadata || {}
    const proofs = [...(Array.isArray(cur.revised_proofs) ? cur.revised_proofs : []), proof]
    await db.query(`update "order" set metadata = $2, updated_at = now() where id = $1`, [order.id, { ...cur, revised_proofs: proofs }])
    await db.query("commit")
    console.log(JSON.stringify({ saved: proof.id, mockup: mockup.url, artwork: art.url, artwork_px: `${art.width}x${art.height}` }))
  } catch (err) {
    await db.query("rollback").catch(() => {})
    throw err
  } finally {
    await db.end()
  }
})().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
