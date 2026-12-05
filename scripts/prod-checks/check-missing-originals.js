// Read-only: lists Studio designs saved since SINCE whose canvas holds uploaded
// artwork with no saved original file (tracker 11-6: the backend refused
// originals over 8 MB from 9 Nov to 5 Dec 2026 while staff could upload 20 MB).
//
// Run on prod:
//   fly ssh console --app sc-prints-backend -C "sh -c 'cat > /tmp/c.js && node /tmp/c.js'" \
//     < scripts/prod-checks/check-missing-originals.js
// Only SELECTs; archived layouts are fetched from R2 (public URLs).
const { Client } = require("/app/.medusa/server/node_modules/pg")

const SINCE = process.env.SINCE || "2026-11-09"

const SOURCES = [
  { table: "order_line_item", where: "created_at >= $1", cols: ["metadata"] },
  { table: "\"order\"", where: "updated_at >= $1", cols: ["metadata"], label: "order" },
  { table: "quote", where: "updated_at >= $1", cols: ["line_items", "metadata"] },
  { table: "design", where: "updated_at >= $1", cols: null },
  { table: "design_version", where: "created_at >= $1", cols: null },
  { table: "organisation_design", where: "updated_at >= $1", cols: null },
]

function findDesigns(node, path, out) {
  if (!node || typeof node !== "object") return
  if (node.type === "fabric_customizer" || Array.isArray(node.sideLayouts) || node.sideLayouts_archived_url) {
    out.push({ path, design: node })
    return
  }
  for (const [k, v] of Object.entries(node)) findDesigns(v, `${path}.${k}`, out)
}

// An uploaded raster is safe when the canvas itself points at the saved
// original (only the original-upload route names files `customer-original-`).
// Uploaded SVGs ride whole in the canvas JSON, so only a missing raster
// original can stop a print.
function unsavedUploads(objects, originals, into) {
  for (const o of objects || []) {
    if (!o || typeof o !== "object") continue
    if (typeof o.customizerUploadId === "string") {
      const src = typeof o.src === "string" ? o.src : ""
      const named = originals.some((f) => f && f.fileName === o.customizerLabel)
      if (o.type === "Image" && !src.includes("customer-original-") && !named) {
        into.push({ label: o.customizerLabel || null, src: src.startsWith("data:") ? "data URL" : src.slice(-60) })
      }
    } else {
      unsavedUploads(o.objects, originals, into)
    }
  }
}

async function layoutsOf(design) {
  if (Array.isArray(design.sideLayouts) && design.sideLayouts.length) return design.sideLayouts
  const url = design.sideLayouts_archived_url
  if (typeof url !== "string") return []
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const json = await res.json()
    return Array.isArray(json) ? json : json.sideLayouts || []
  } catch {
    return null
  }
}

;(async () => {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: true },
  })
  await client.connect()
  await client.query("SET default_transaction_read_only = on")
  const flagged = []
  let scanned = 0
  for (const src of SOURCES) {
    const sel = src.cols ? `id, ${src.cols.join(", ")}` : "*"
    let rows
    try {
      rows = (await client.query(`SELECT ${sel} FROM ${src.table} WHERE ${src.where}`, [SINCE])).rows
    } catch (e) {
      console.log(`skip ${src.table}: ${e.message}`)
      continue
    }
    for (const row of rows) {
      const found = []
      findDesigns(row, src.label || src.table, found)
      for (const { path, design } of found) {
        scanned++
        const layouts = await layoutsOf(design)
        const originals = Array.isArray(design.customerOriginalFiles) ? design.customerOriginalFiles : []
        const unsaved = []
        if (layouts) for (const sl of layouts) unsavedUploads(sl && sl.objects, originals, unsaved)
        if (layouts === null || unsaved.length) {
          flagged.push({ id: row.id, where: path, unsaved: layouts === null ? "layout fetch failed" : unsaved })
        }
      }
    }
  }
  await client.end()
  console.log(JSON.stringify({ since: SINCE, designsScanned: scanned, flagged }, null, 2))
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
