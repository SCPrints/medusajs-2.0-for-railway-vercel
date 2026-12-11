// Bounced sign-up and invite emails (12 Dec 2026, tracker 13-10): the bounce was recorded
// but nobody was told. The owner's pending-invite list and the confirm-email banner now say so.
import fs from "fs"
import { api, check, customer, db, describe, summary } from "./lib.mjs"

const st = JSON.parse(fs.readFileSync(new URL("./state.json", import.meta.url)))
const stamp = Date.now()
const bounce = (email, at = "now()") =>
  db.query(`insert into email_suppression (id, email, reason, template_kind, source, created_at, updated_at) values ($1, $2, 'bounce', null, 'resend_webhook', ${at}, now())`, [`esup_t28_${Math.random().toString(36).slice(2)}`, email])
const base = `/store/customers/me/organisations/${st.org.id}/invites`
const invite = (email) => api("POST", base, { token: st.owner.token, body: { email, role: "purchaser" } })

describe("An invitation that bounced shows on the owner's list")
const bad = `typo-${stamp}@club.example.com`
const good = `fine-${stamp}@club.example.com`
const old = `old-bounce-${stamp}@club.example.com`
await bounce(old, "now() - interval '30 days'")
for (const e of [bad, good, old]) {
  const r = await invite(e)
  check(`set up: invite ${e.split("-")[0]}`, r.status === 201, r.body)
}
await bounce(bad)
let r = await api("GET", base, { token: st.owner.token })
const byEmail = Object.fromEntries((r.body.invites ?? []).map((i) => [i.email, i]))
check("the bounced invitation is flagged", byEmail[bad]?.bounced === true, byEmail[bad])
check("a delivered one isn't", byEmail[good]?.bounced === false, byEmail[good])
check("a bounce from before the invitation was sent doesn't count", byEmail[old]?.bounced === false, byEmail[old])

describe("A sign-up email that bounced shows on the confirm-email banner")
const fresh = await customer(`signup-${stamp}@club.example.com`, { unconfirmed: true })
r = await api("GET", "/store/customers/me/verify-email", { token: fresh.token })
check("before any bounce: not flagged", r.status === 200 && r.body.verified === false && r.body.bounced === false, r.body)
await bounce(fresh.email)
r = await api("GET", "/store/customers/me/verify-email", { token: fresh.token })
check("after the bounce: flagged", r.body.bounced === true, r.body)
const confirmed = await customer(`confirmed-${stamp}@club.example.com`)
await bounce(confirmed.email)
r = await api("GET", "/store/customers/me/verify-email", { token: confirmed.token })
check("a confirmed account isn't flagged (no banner)", r.body.verified === true && r.body.bounced === false, r.body)

process.exit(summary(new URL("./t28.json", import.meta.url).pathname) ? 1 : 0)
