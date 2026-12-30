#!/usr/bin/env node
/**
 * Creates or updates the backend on DigitalOcean App Platform (Sydney), beside the database.
 * Settings are read from the running Fly machine and handed to DigitalOcean in memory: values
 * are never printed or written to disk. This repo is public, so never put one in this file.
 *
 *   node scripts/do-app.mjs --check           no accounts needed: builds the specs, checks their shape
 *   node scripts/do-app.mjs rehearsal         against the database fork, with no payment, email or supplier keys
 *   node scripts/do-app.mjs rehearsal shared  the same plus scheduled jobs and events, without file storage
 *   node scripts/do-app.mjs live server       live database, answers requests, runs no jobs (cut-over step C1)
 *   node scripts/do-app.mjs live shared       the same plus scheduled jobs and events (step C4)
 *   node scripts/do-app.mjs deploy            puts the latest master live, settings untouched. Doesn't need Fly
 *
 * Needs `doctl auth init` and a signed-in `fly`. Plan: Docs/FLY_SYDNEY_CLOSURE_PLAN_2026_12.md
 */
import assert from "node:assert"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"

const FLY_APP = "sc-prints-backend"
const LIVE_URL = "https://api.scprints.com.au"
// DigitalOcean only issues a certificate once a name points at it, ~2 minutes with no working address (timed
// 30 Dec 2026). So the shop moves to api-new, whose certificate is ready beforehand, before api is switched.
const LIVE_DOMAINS = [{ domain: "api.scprints.com.au", type: "PRIMARY" }, { domain: "api-new.scprints.com.au", type: "ALIAS" }]
const APP = { rehearsal: "sc-prints-rehearsal", live: "sc-prints-backend" }
const DB = { rehearsal: "sc-prints-db-rehearsal", live: "sc-prints-db" }
const VALKEY = "sc-prints-valkey"

// The only settings a rehearsal gets. Anything that can charge, email, order, or touch the live search stays out.
const REHEARSAL_KEYS = [
  "JWT_SECRET", "COOKIE_SECRET", "AUTH_MFA_ENCRYPTION_KEY", "NPS_LINK_SECRET", "UNSUBSCRIBE_LINK_SECRET",
  "STOREFRONT_URL", "STOREFRONT_DEFAULT_COUNTRY_CODE", "STORE_CORS", "TEAM_STORES_ENABLED",
  "MINIO_ENDPOINT", "MINIO_ACCESS_KEY", "MINIO_SECRET_KEY", "MINIO_BUCKET", "MINIO_PUBLIC_URL",
]
// Set below, or meaningless off Fly.
const REPLACED = ["DATABASE_URL", "REDIS_URL", "BACKEND_URL", "BACKEND_PUBLIC_URL", "ADMIN_PUBLIC_URL", "MEDUSA_WORKER_MODE"]

export function buildSpec({ mode, worker, flyEnv, pgUri, redisUri, vpcId, url }) {
  const live = mode === "live"
  const pg = new URL(pgUri)
  pg.search = "?sslmode=verify-full&uselibpqcompat=true"
  const redis = new URL(redisUri)
  if (!live) redis.pathname = "/1" // keeps rehearsal jobs out of the live queues

  const copied = Object.entries(flyEnv)
    .filter(([k, v]) => v && !REPLACED.includes(k) && (live || REHEARSAL_KEYS.includes(k)))
    // Jobs that tidy up files would work from the copy's records but on the live bucket.
    .filter(([k]) => live || worker === "server" || !k.startsWith("MINIO_"))
    .map(([key, value]) => ({ key, value, scope: "RUN_TIME", type: "SECRET" }))
  const secret = (key, value) => ({ key, value, scope: "RUN_TIME", type: "SECRET" })
  const plain = (key, value) => ({ key, value, scope: "RUN_TIME" })

  const envs = [
    ...copied,
    secret("DATABASE_URL", pg.href),
    secret("REDIS_URL", redis.href),
    plain("MEDUSA_WORKER_MODE", worker),
    plain("ADMIN_PUBLIC_URL", url),
    // Also baked into the admin pages at build time (Dockerfile ARG).
    { key: "BACKEND_PUBLIC_URL", value: url, scope: "RUN_AND_BUILD_TIME" },
    ...(live ? [] : [plain("ADMIN_CORS", url), plain("AUTH_CORS", url)]),
    // The rest mirrors backend/fly.toml [env]; the reasons are there.
    plain("PORT", "9000"),
    plain("NODE_ENV", "production"),
    plain("NODE_EXTRA_CA_CERTS", "/app/certs/do-postgres-ca.crt"),
    plain("NODE_OPTIONS", "--max-old-space-size=3072"),
  ]

  const source = {
    git: { repo_clone_url: "https://github.com/SCPrints/medusajs-2.0-for-railway-vercel.git", branch: "master" },
    source_dir: "backend",
    dockerfile_path: "backend/Dockerfile",
  }
  return {
    name: APP[mode],
    region: "syd",
    vpc: { id: vpcId },
    ...(live ? { domains: LIVE_DOMAINS } : {}), // an update without them would disconnect the names
    envs,
    alerts: [{ rule: "DEPLOYMENT_FAILED" }, { rule: "DOMAIN_FAILED" }],
    services: [{
      name: "backend",
      ...source,
      http_port: 9000,
      instance_count: 1,
      instance_size_slug: "apps-d-2vcpu-4gb", // dedicated CPUs: shared ones stalled requests on Fly (May 2026)
      health_check: { http_path: "/health", initial_delay_seconds: 20, period_seconds: 10, timeout_seconds: 10, failure_threshold: 18 },
      // Replaces the "restarted without a deploy" email, which reads Fly's own variables.
      alerts: [
        { rule: "RESTART_COUNT", operator: "GREATER_THAN", value: 1, window: "FIVE_MINUTES" },
        { rule: "MEM_UTILIZATION", operator: "GREATER_THAN", value: 85, window: "FIVE_MINUTES" },
      ],
    }],
    // Migrations once per deploy, before the new version starts (fly.toml release_command).
    jobs: [{
      name: "migrate",
      kind: "PRE_DEPLOY",
      ...source,
      instance_count: 1,
      instance_size_slug: "apps-s-2vcpu-4gb",
      run_command: "sh -c 'cd /app/.medusa/server && npx medusa db:migrate --execute-safe-links --execute-safe-search'",
    }],
  }
}

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 32 << 20, stdio: ["pipe", "pipe", "inherit"], ...opts })
const doctl = (...args) => JSON.parse(run("doctl", [...args, "-o", "json"]) || "[]")

function readFlyEnv() {
  // Plain `fly` often reports an expired session on this Mac while the saved token still works.
  const saved = readFileSync(`${process.env.HOME}/.fly/config.yml`, "utf8").match(/access_token:\s*"?([^"\n]+)/)?.[1]
  const env = { ...process.env, FLY_ACCESS_TOKEN: process.env.FLY_ACCESS_TOKEN || saved }
  const names = JSON.parse(run("fly", ["secrets", "list", "--app", FLY_APP, "--json"], { env })).map((s) => s.Name ?? s.name)
  const script = `console.log("@@"+JSON.stringify(Object.fromEntries(${JSON.stringify(names)}.map(k=>[k,process.env[k]])))+"@@")`
  const out = run("fly", ["ssh", "console", "--app", FLY_APP, "-C", "node -"], { env, input: script })
  const found = JSON.parse(out.match(/@@(.*)@@/s)[1])
  const missing = names.filter((n) => found[n] == null)
  if (missing.length) throw new Error(`Not on the running machine: ${missing.join(", ")}`)
  return found
}

function check() {
  const flyEnv = Object.fromEntries([...REHEARSAL_KEYS, ...REPLACED, "STRIPE_API_KEY", "RESEND_API_KEY", "PAYPAL_CLIENT_SECRET", "MEILISEARCH_ADMIN_KEY", "REVALIDATE_SECRET", "REORDER_REMINDERS_ENABLED"].map((k) => [k, `fly-${k}`]))
  const base = { flyEnv, pgUri: "postgresql://u:p%40w@db.example:25060/defaultdb?sslmode=require", redisUri: "rediss://default:pw@kv.example:25061", vpcId: "c33931f2-a26a-4e61-b85c-4e95a2ec431b" }
  const specs = {
    rehearsal: buildSpec({ ...base, mode: "rehearsal", worker: "server", url: "https://r.example" }),
    live: buildSpec({ ...base, mode: "live", worker: "server", url: LIVE_URL }),
  }
  const env = (s) => Object.fromEntries(s.envs.map((e) => [e.key, e.value]))
  for (const s of Object.values(specs)) {
    const keys = s.envs.map((e) => e.key)
    assert.equal(new Set(keys).size, keys.length, "a setting is listed twice")
    assert.equal(env(s).DATABASE_URL, "postgresql://u:p%40w@db.example:25060/defaultdb?sslmode=verify-full&uselibpqcompat=true")
    assert(s.envs.every((e) => !String(e.value).startsWith("fly-") || e.type === "SECRET"), "a copied setting isn't encrypted")
    console.log(s.name, run("doctl", ["apps", "spec", "validate", "--schema-only", "-"], { input: JSON.stringify(s) }) ? "shape ok" : "")
  }
  assert(!Object.keys(env(specs.rehearsal)).some((k) => /STRIPE|PAYPAL|RESEND|MEILI|REVALIDATE|REMINDERS/.test(k)), "the rehearsal got a live key")
  const jobs = env(buildSpec({ ...base, mode: "rehearsal", worker: "shared", url: "https://r.example" }))
  assert(env(specs.rehearsal).MINIO_BUCKET && !Object.keys(jobs).some((k) => k.startsWith("MINIO_")), "rehearsal jobs can reach the live files")
  assert.equal(env(specs.rehearsal).REDIS_URL, "rediss://default:pw@kv.example:25061/1")
  assert.equal(env(specs.live).STRIPE_API_KEY, "fly-STRIPE_API_KEY")
  assert.equal(env(specs.live).BACKEND_PUBLIC_URL, LIVE_URL)
  assert(specs.live.domains.length === 2 && !specs.rehearsal.domains, "the live names belong to the live app only")
  console.log("check passed")
}

function deploy(mode, worker) {
  const clusters = doctl("databases", "list")
  const cluster = (name) => clusters.find((c) => c.name === name) ?? assert.fail(`No DigitalOcean database called ${name}`)
  const pg = cluster(DB[mode])
  const apps = doctl("apps", "list")
  const named = (name) => apps.find((a) => a.spec.name === name)
  // The first live run turns the tested rehearsal app into the live one: api-new and its certificate come with it.
  const existing = named(APP[mode]) ?? (mode === "live" ? named(APP.rehearsal) : undefined)
  const spec = buildSpec({
    mode, worker,
    flyEnv: readFlyEnv(),
    pgUri: pg.private_connection.uri,
    redisUri: cluster(VALKEY).private_connection.uri,
    vpcId: pg.private_network_uuid,
    // A rehearsal only learns its address once it exists: run this twice for a working admin page.
    url: mode === "live" ? LIVE_URL : existing?.default_ingress ?? "https://not-yet.invalid",
  })
  console.log(`${existing ? `Updating ${existing.spec.name} to` : "Creating"} ${spec.name} (${worker}) with ${spec.envs.length} settings:\n  ${spec.envs.map((e) => e.key).join(", ")}`)
  const verb = existing ? ["update", existing.id, "--update-sources"] : ["create"] // without the flag an update rebuilds the old commit
  console.log(run("doctl", ["apps", ...verb, "--spec", "-", "--format", "ID,DefaultIngress", "--no-header"], { input: JSON.stringify(spec) }))
}

function release() {
  const app = doctl("apps", "list").find((a) => a.spec.name === APP.live) ?? assert.fail(`No app called ${APP.live}`)
  const spec = run("doctl", ["apps", "spec", "get", app.id, "--format", "json"]) // secrets come back encrypted and go back as they are
  run("doctl", ["apps", "update", app.id, "--update-sources", "--spec", "-"], { input: spec })
  console.log(`Deploying master. Follow it with: doctl apps list-deployments ${app.id}`)
}

const [mode, worker = "server"] = process.argv.slice(2)
if (mode === "--check") check()
else if (mode === "deploy") release()
else if (["server", "shared"].includes(worker) && (mode === "rehearsal" || (mode === "live" && process.argv[3]))) deploy(mode, worker)
else { console.error("Usage: do-app.mjs --check | deploy | rehearsal [shared] | live server | live shared"); process.exit(1) }
