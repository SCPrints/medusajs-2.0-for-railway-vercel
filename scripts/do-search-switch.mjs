#!/usr/bin/env node
/**
 * Points the shop, then the backend, at the search server on DigitalOcean (search.scprints.com.au).
 * Keys go from the search server straight to Vercel or Fly in memory; none is printed or saved.
 *
 *   node scripts/do-search-switch.mjs check       changes nothing: both keys work and have the right powers
 *   node scripts/do-search-switch.mjs shop        Vercel settings; they reach the site on the next storefront push
 *   node scripts/do-search-switch.mjs backend     Fly settings; restarts the backend (about a minute, no downtime)
 *
 * Order: shop, push, wait for that build to be live and check search, then backend, then reindex
 * (reindex-meilisearch.js). Reindexing renames the live index, which the old server doesn't have.
 * Undo the shop step: promote the previous Vercel deployment (only before the reindex).
 */
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"

const URL_ = "https://search.scprints.com.au"
const HOST = "170.64.243.107"
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["pipe", "pipe", "inherit"], ...opts })

function keys() {
  const list = run("ssh", ["-i", `${process.env.HOME}/.ssh/sc_prints_search`, "-o", "IdentitiesOnly=yes", "-o", "ConnectTimeout=10", `root@${HOST}`,
    `. /etc/meili.env; printf 'header = "Authorization: Bearer %s"' "$MEILI_MASTER_KEY" | curl -sf -K - http://127.0.0.1:7700/keys`])
  const find = (name) => JSON.parse(list).results.find((k) => k.name === name)?.key ?? (() => { throw new Error(`No "${name}" on the search server`) })()
  return { search: find("Default Search API Key"), admin: find("Default Admin API Key") }
}
const hit = async (key, path, init = {}) => (await fetch(URL_ + path, { ...init, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" } }))

async function check({ search, admin }) {
  const indexes = (await (await hit(admin, "/indexes")).json()).results.map((i) => i.uid)
  const newest = indexes.filter((u) => /^products_v\d+$/.test(u)).sort((a, b) => +a.slice(10) - +b.slice(10)).at(-1)
  const found = await (await hit(search, `/indexes/${newest}/search`, { method: "POST", body: '{"q":"hoodie"}' })).json()
  const refused = [await hit(search, "/indexes"), await hit(search, `/indexes/${newest}/documents`), await hit(search, "/keys")].map((r) => r.status)
  if (!found.estimatedTotalHits || refused.some((s) => s !== 403)) throw new Error(`Search key is wrong: ${found.estimatedTotalHits} hits, other requests answered ${refused}`)
  console.log(`Search server ok: ${newest}, "hoodie" finds ${found.estimatedTotalHits}, the public key can only search.`)
}

const step = process.argv[2]
if (!["check", "shop", "backend"].includes(step)) { console.error("Usage: do-search-switch.mjs check | shop | backend"); process.exit(1) }
const k = keys()
await check(k) // never point anything at a server that doesn't answer
if (step === "shop") {
  const cwd = new URL("../storefront", import.meta.url).pathname
  // Config, not Secret: Vercel refuses a Secret for a NEXT_PUBLIC_ name, and every visitor's browser gets both
  // values anyway. `env update` can't change the type, `env add --force` overwrites it (tried 30 Dec 2026).
  for (const target of ["production", "preview"])
    for (const [name, value] of [["NEXT_PUBLIC_SEARCH_API_KEY", k.search], ["NEXT_PUBLIC_SEARCH_ENDPOINT", URL_]]) {
      try {
        run("vercel", ["env", "add", name, "--environment", target, "--type", "config", "--force", "--yes"], { input: value, cwd, stdio: ["pipe", "pipe", "pipe"] })
        console.log(`  ${name} (${target}) saved`)
      } catch (e) {
        console.error(`Stopped at ${name} (${target}): ${String(e.stderr || e.message).trim().split("\n").pop()}\nThe shop is unaffected until the next storefront push. Don't push until this has finished cleanly.`)
        process.exit(1)
      }
    }
  console.log("Vercel settings changed. They reach the site with the next storefront push.")
}
if (step === "backend") {
  const saved = readFileSync(`${process.env.HOME}/.fly/config.yml`, "utf8").match(/access_token:\s*"?([^"\n]+)/)?.[1]
  run("fly", ["secrets", "import", "--app", "sc-prints-backend"], { input: `MEILISEARCH_HOST=${URL_}\nMEILISEARCH_ADMIN_KEY=${k.admin}\n`, stdio: ["pipe", "inherit", "inherit"], env: { ...process.env, FLY_ACCESS_TOKEN: process.env.FLY_ACCESS_TOKEN || saved } })
  console.log("Fly settings changed.")
}
