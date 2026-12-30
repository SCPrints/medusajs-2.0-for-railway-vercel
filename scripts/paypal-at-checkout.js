// Shows or hides PayPal at checkout: adds or removes only the Australia region's PayPal link. Keys and setup stay.
//   python3 scripts/do-console.py scripts/paypal-at-checkout.js      (runs on the live server)
// Hidden since 30 Dec 2026. Set SHOW to true to put it back.
const SHOW = false
const fs = require("fs"), { spawnSync } = require("child_process"), root = "/app/.medusa/server", file = root + "/src/scripts/_paypal-tmp.js"
fs.writeFileSync(file, `exports.default = async ({ container }) => {
  const link = container.resolve("link"), query = container.resolve("query"), id = "pp_paypal_paypal"
  const read = async () => (await query.graph({ entity: "region", fields: ["id", "name", "currency_code", "payment_providers.id"] })).data.filter((r) => r.currency_code === "aud")
  const before = await read(); if (before.length !== 1) throw new Error("expected one AUD region, found " + before.length)
  const has = before[0].payment_providers.some((p) => p.id === id), row = { region: { region_id: before[0].id }, payment: { payment_provider_id: id } }
  console.log("@@ before", before[0].name, before[0].payment_providers.map((p) => p.id).join(", "))
  if (${SHOW} && !has) await link.create(row)
  if (!${SHOW} && has) await link.dismiss(row)
  console.log("@@ after ", (await read())[0].payment_providers.map((p) => p.id).join(", "))
}`)
// server mode: this short-lived process must not pick up the live server's jobs
const r = spawnSync("node_modules/.bin/medusa", ["exec", "src/scripts/_paypal-tmp.js"], { cwd: root, encoding: "utf8", timeout: 55000, env: { ...process.env, MEDUSA_WORKER_MODE: "server", PORT: "9777" } })
fs.unlinkSync(file)
const out = (r.stdout + r.stderr).split("\n"), lines = out.filter((l) => l.includes("@@")); console.log(lines.length ? lines.join("\n") : "@@ FAILED " + out.slice(-6).join(" | "))
fetch(process.env.STOREFRONT_URL.replace(/\/$/, "") + "/api/revalidate-products", { method: "POST", headers: { authorization: "Bearer " + process.env.REVALIDATE_SECRET, "content-type": "application/json" }, body: JSON.stringify({ tags: ["payment_providers", "regions"] }) })
  .then((x) => console.log("@@ shop cache cleared:", x.status), (e) => console.log("@@ shop cache NOT cleared:", e.message))
