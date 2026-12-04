// What the stage→fulfilment bridge does with POS orders whose lines mix managed stock,
// unmanaged stock (Gildan / JB's style: no inventory item) and service lines.
// Medusa 2.23.1 changed `requires_shipping` on order lines made by createOrderWorkflow,
// so run this on the old and the new version and compare. Throwaway DB only.
//   node scripts/medusa-upgrade/pos-fulfilment-check.mjs   (backend on ADMIN_URL, default http://localhost:9000)
const B = process.env.ADMIN_URL || "http://localhost:9000"
const j = async (path, init = {}) => {
  const r = await fetch(B + path, { ...init, headers: { "content-type": "application/json", ...(init.headers || {}) }, body: init.body ? JSON.stringify(init.body) : undefined })
  const t = await r.text(); let d; try { d = JSON.parse(t) } catch { d = t }
  if (!r.ok) throw new Error(`${init.method || "GET"} ${path} → ${r.status} ${t.slice(0, 300)}`)
  return d
}
const { token } = await j("/auth/user/emailpass", { method: "POST", body: { email: process.env.ADMIN_EMAIL || "staff@e2e.test", password: process.env.ADMIN_PASSWORD || "e2e-staff-pass" } })
const H = { authorization: `Bearer ${token}` }
const a = (p, init = {}) => j(p, { ...init, headers: H })

const region = (await a("/admin/regions?limit=1")).regions[0]
const channel = (await a("/admin/sales-channels?limit=1")).sales_channels[0]
const profile = (await a("/admin/shipping-profiles?limit=1")).shipping_profiles[0]
const find = async (q) => (await a(`/admin/products?q=${encodeURIComponent(q)}&fields=id,title,*variants`)).products[0]
let unmanaged = await find("Unmanaged Tee")
if (!unmanaged) unmanaged = (await a("/admin/products", { method: "POST", body: {
  title: "Unmanaged Tee", status: "published", shipping_profile_id: profile.id, sales_channels: [{ id: channel.id }],
  options: [{ title: "Size", values: ["M"] }],
  variants: [{ title: "M", sku: "UNMANAGED-M", manage_inventory: false, options: { Size: "M" }, prices: [{ currency_code: "aud", amount: 20 }] }],
} })).product
// On a copy of the live catalogue, name real products: MANAGED_Q (a supplier garment), SERVICE_Q (a setup-fee product).
const managed = await find(process.env.MANAGED_Q || "Medusa T-Shirt")
const service = await find(process.env.SERVICE_Q || "Screen Printing Setup")
if (!managed || !service) throw new Error(`product not found: managed=${!!managed} service=${!!service}`)
const line = (p, cents) => ({ kind: "standard", variant_id: p.variants[0].id, product_id: p.id, product_title: p.title, variant_title: p.variants[0].title, quantity: 1, unit_price_cents: cents })

const cases = {
  "unmanaged only": [line(unmanaged, 2000)],
  "unmanaged + managed": [line(unmanaged, 2000), line(managed, 2500)],
  "unmanaged + service line": [line(unmanaged, 2000), line(service, 9900)],
  "managed + service line": [line(managed, 2500), line(service, 9900)],
}
for (const [name, items] of Object.entries(cases)) {
  try {
    const s = await a("/admin/pos/sessions", { method: "POST", body: {} })
    const sid = (s.session || s.pos_session || s).id
    const out = await a("/admin/pos/checkout", { method: "POST", body: { pos_session_id: sid, items, region_id: region.id, sales_channel_id: channel.id, payment_method: "cash" } })
    const oid = out.order.id
    await a(`/admin/pos/orders/${oid}/fast-forward`, { method: "POST", body: {} })
    await new Promise((r) => setTimeout(r, 4000))
    const o = (await a(`/admin/orders/${oid}?fields=id,display_id,fulfillment_status,*items,*shipping_methods`)).order
    console.log(`${name.padEnd(26)} order #${o.display_id} fulfilment=${o.fulfillment_status} shipping_methods=${o.shipping_methods?.length ?? 0} | ` + o.items.map((i) => `${i.title}: requires_shipping=${i.requires_shipping}`).join("; "))
  } catch (e) { console.log(`${name.padEnd(26)} FAILED: ${e.message}`) }
}
