// Runs the stage-event drain SQL (backend/src/lib/stage-events.ts) against a throwaway
// Postgres, to prove it hands back the queued events before it empties the queue (review 2-17).
// Usage: node scripts/portal-e2e/check-stage-drain-sql.mjs   (needs port 54339 free)
import EmbeddedPostgres from "embedded-postgres"
import fs from "fs"
import os from "os"
import path from "path"
import pgPkg from "pg"

const src = fs.readFileSync(new URL("../../backend/src/lib/stage-events.ts", import.meta.url), "utf8")
const sql = src
  .match(/DRAIN_STAGE_EVENTS_SQL = `([\s\S]*?)`/)[1]
  .replaceAll("${PENDING_STAGE_EVENTS_KEY}", "pending_stage_events")

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "drain-sql-"))
const pg = new EmbeddedPostgres({ databaseDir: dir, user: "t", password: "t", port: 54339, persistent: false })
let ok = false
try {
  await pg.initialise()
  await pg.start()
  const c = new pgPkg.Client({ host: "localhost", port: 54339, user: "t", password: "t", database: "postgres" })
  await c.connect()
  await c.query(`create table "order" (id text primary key, metadata jsonb)`)
  await c.query(`insert into "order" values
    ('order_1', '{"production_stage":"awaiting_approval","pending_stage_events":[{"name":"order.production_stage_changed","data":{"to_stage":"awaiting_approval"}}]}'),
    ('order_2', '{"pending_stage_events":[]}'),
    ('order_3', '{"x":1}')`)
  const { rows } = await c.query(sql)
  const after = (await c.query(`select metadata from "order" where id = 'order_1'`)).rows[0].metadata
  console.log("returned:", JSON.stringify(rows))
  console.log("order_1 after:", JSON.stringify(after))
  ok =
    rows.length === 1 &&
    rows[0].id === "order_1" &&
    rows[0].events?.[0]?.name === "order.production_stage_changed" &&
    Array.isArray(after.pending_stage_events) &&
    after.pending_stage_events.length === 0 &&
    after.production_stage === "awaiting_approval"
  await c.end()
} finally {
  await pg.stop().catch(() => {})
  fs.rmSync(dir, { recursive: true, force: true })
}
console.log(ok ? "PASS: events returned, queue emptied, other keys kept" : "FAIL")
process.exit(ok ? 0 : 1)
