// 13 Dec 2026: twelve calls used `updateX(id, data)` on our own modules, whose generated
// update takes one argument ({ id, ...data }), so every one threw "X with id "" not found".
// Each section below runs one of the fixed paths on a real backend and checks the row changed.
import { adminToken, api, check, customer, db, describe, summary } from "./lib.mjs"

const admin = await adminToken()
const A = (m, p, body) => api(m, p, { token: admin, body, store: false })
const one = async (sql, args) => (await db.query(sql, args)).rows[0]

describe("Admin 'who's viewing' heartbeat")
const entityId = `qt_e2e_${Date.now()}`
let r = await A("POST", "/admin/admin-workspace/presence", { entity: "quote", entity_id: entityId })
check("first heartbeat saves", r.status === 200, r.body)
const first = await one(`select count(*)::int as n, max(last_heartbeat_at) as at from admin_presence where entity_id = $1`, [entityId])
await new Promise((res) => setTimeout(res, 20))
r = await A("POST", "/admin/admin-workspace/presence", { entity: "quote", entity_id: entityId })
check("the next heartbeat saves too (was a 500)", r.status === 200, r.body)
const second = await one(`select count(*)::int as n, max(last_heartbeat_at) as at from admin_presence where entity_id = $1`, [entityId])
check("it moves the same row on, not a new one", second.n === 1 && second.at > first.at, { first, second })

describe("Report alerts")
r = await A("POST", "/admin/reports/alerts", { name: "E2E alert", metric: "sla_breach_pct_7d", comparator: "gt", threshold: 1e9, recipient_email: "alerts@e2e.test" })
const alertId = r.body.alert?.id
check("set up: an alert", r.status === 201 || (r.status === 200 && !!alertId), r.body)
r = await A("PATCH", `/admin/reports/alerts/${alertId}`, { threshold: 2e9, cooldown_days: 3 })
check("editing it saves (was a 500)", r.status === 200 && Number(r.body.alert?.threshold) === 2e9, r.body)
r = await A("GET", "/admin/reports/alerts?run=1")
check("a GET link can't run alerts (review 2-27)", r.status === 405, r.body)
r = await A("POST", "/admin/reports/alerts?run=1", {})
check("running alerts works", r.status === 200, r.body)
const stamped = await one(`select last_value from report_alert where id = $1`, [alertId])
check("the run stamps the alert's current value (the same call saves its cooldown)", stamped?.last_value !== null && stamped?.last_value !== undefined, stamped)

describe("Automation rules")
r = await A("POST", "/admin/admin-workspace/automation-rules", { name: "E2E rule", trigger_event: "order.placed", actions: [{ kind: "tag_customer", tag: "e2e" }], enabled: true })
const ruleId = r.body.rule?.id
check("set up: a rule", !!ruleId, r.body)
r = await A("PATCH", `/admin/admin-workspace/automation-rules/${ruleId}`, { enabled: false, name: "E2E rule (off)" })
check("editing it saves (was a 500)", r.status === 200 && r.body.rule?.enabled === false, r.body)

describe("Customer notes and anonymising")
const c = await customer(`anon-${Date.now()}@e2e.test`)
r = await A("POST", `/admin/customers/${c.id}/notes`, { body: "E2E note" })
const noteId = r.body.note?.id
check("set up: a note", !!noteId, r.body)
r = await A("PATCH", `/admin/customers/${c.id}/notes/${noteId}`, { pinned: true })
check("pinning it saves (was a 500)", r.status === 200 && r.body.note?.pinned === true, r.body)
const v = await one(`select v.id, v.product_id from product_variant v join product p on p.id = v.product_id where p.handle = 'test-polo' and v.deleted_at is null limit 1`)
const meta = { version: 2, type: "fabric_customizer", method: "print", variantId: v.id, prints: [], artifacts: [], sideLayouts: {}, activeSide: "front" }
r = await api("POST", "/store/customers/me/designs", { token: c.token, body: { name: "My secret design", base_product_id: v.product_id, base_variant_id: v.id, customizer_metadata: meta } })
const designId = r.body.design?.id
check("set up: a saved design", !!designId, r.body)
r = await A("POST", `/admin/customers/${c.id}/anonymize`, { confirm: true })
check("anonymising works", r.status === 200, r.body)
const d = await one(`select name from design where id = $1`, [designId])
check("their saved design's name is blanked (it was left as is)", d?.name === "[redacted]", d)

describe("CRM owner rotation")
const userId = (await one(`select id from "user" where email = 'staff@e2e.test'`)).id
r = await A("POST", "/admin/rotation", { user_id: userId, enabled: true, position: 1 })
check("set up: staff in the rotation", r.status === 201, r.body)
r = await A("POST", "/admin/rotation", { user_id: userId, enabled: false })
check("changing them through POST saves (was a 500)", r.status === 200 && r.body.member?.enabled === false, r.body)
r = await A("PATCH", `/admin/rotation?user_id=${userId}`, { position: 4 })
check("changing them through PATCH saves (was a 500)", r.status === 200 && r.body.member?.position === 4, r.body)

process.exit(summary(new URL("./t29.json", import.meta.url).pathname) ? 1 : 0)
