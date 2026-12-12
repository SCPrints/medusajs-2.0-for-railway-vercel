// Sends a Studio guest-save body to the live save route from inside the backend
// machine, as the storefront relay would. A headless browser is always flagged by
// the bot check (the backend then saves and sends nothing), so this is how the
// real email and its link get tested (first run 12 Dec 2026).
//
// 1. cd storefront && GUEST_SAVE_BODY_OUT=/tmp/body.json npx playwright test -c playwright.studio.config.ts e2e-studio/guest-save.spec.ts
// 2. Change "email" in the file to an inbox you read (info+guest-test@scprints.com.au).
// 3. base64 -i /tmp/body.json | fly ssh console --app sc-prints-backend -C "sh -c 'base64 -d > /tmp/guest-body.json'"
// 4. fly ssh console --app sc-prints-backend -C "sh -c 'cat > /tmp/p.js && node /tmp/p.js; rm -f /tmp/p.js'" < scripts/guest-save/post-on-server.cjs
// Expect "status 201". The email comes from orders@scprints.com.au within seconds.
// It leaves one guest_design row behind.
const fs = require("fs")
const { Client } = require("/app/.medusa/server/node_modules/pg")
;(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true } })
  await db.connect()
  await db.query("SET default_transaction_read_only = on")
  const [key] = (await db.query(`select token from api_key where type = 'publishable' and revoked_at is null and deleted_at is null order by created_at limit 1`)).rows
  await db.end()
  const body = fs.readFileSync("/tmp/guest-body.json", "utf8")
  fs.unlinkSync("/tmp/guest-body.json")
  const res = await fetch(`http://localhost:${process.env.PORT || 9000}/store/designs/guest`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": key.token,
      "x-scp-relay": process.env.REVALIDATE_SECRET.trim(),
      "x-scp-client-ua": "sc-prints guest-save test",
    },
    body,
  })
  console.log("status", res.status, (await res.text()).slice(0, 200))
})().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
