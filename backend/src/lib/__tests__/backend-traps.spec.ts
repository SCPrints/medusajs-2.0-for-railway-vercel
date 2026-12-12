import fs from "fs"
import path from "path"

/**
 * Traps that have each bitten this backend before and fail silently in
 * production, so a test catches them instead.
 *
 * 1. Migration names are global. Every module's migrations share one
 *    `mikro_orm_migrations` table keyed by name, so a second module's
 *    migration with the same name is skipped and its table never exists on a
 *    fresh database (four collisions by May 2026).
 * 2. No monthly or yearly cron. Medusa arms each job with one setTimeout; a
 *    delay over ~24.8 days overflows and the job fires in a tight loop. Run
 *    daily and check the date in the handler (send-monthly-digest.ts).
 * 3. Every send-* job has an on/off switch (an `*_ENABLED` flag, or a
 *    recipients list for staff-only mail), so a send can be stopped without
 *    a deploy.
 */

const SRC = path.join(__dirname, "..", "..")
const JOBS = path.join(SRC, "jobs")

const jobFiles = () =>
  fs.readdirSync(JOBS).filter((f) => f.endsWith(".ts") && !f.endsWith(".spec.ts"))

/** A cron whose day-of-month or month field is fixed runs less often than the timer can wait. */
export const runsMonthlyOrRarer = (cron: string) => {
  const [, , dayOfMonth, month] = cron.trim().split(/\s+/)
  return dayOfMonth !== "*" || month !== "*"
}

describe("backend traps", () => {
  it("no two modules ship a migration with the same name", () => {
    const seen = new Map<string, string>()
    const clashes: string[] = []
    const modules = path.join(SRC, "modules")
    for (const mod of fs.readdirSync(modules)) {
      const dir = path.join(modules, mod, "migrations")
      if (!fs.existsSync(dir)) continue
      for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
        const names = [file.replace(/\.ts$/, ""), ...Array.from(fs.readFileSync(path.join(dir, file), "utf8").matchAll(/class (Migration\w+)/g), (m) => m[1])]
        for (const name of new Set(names)) {
          const other = seen.get(name)
          if (other && other !== mod) clashes.push(`${name}: ${other} and ${mod}`)
          seen.set(name, mod)
        }
      }
    }
    expect(seen.size).toBeGreaterThan(40)
    expect(clashes).toEqual([])
  })

  it("spots a monthly cron", () => {
    expect(runsMonthlyOrRarer("0 22 2 * *")).toBe(true)
    expect(runsMonthlyOrRarer("0 0 1 1 *")).toBe(true)
    expect(runsMonthlyOrRarer("0 20 * * 2")).toBe(false)
    expect(runsMonthlyOrRarer("*/15 * * * *")).toBe(false)
  })

  it("every job has a written-out schedule that runs at least weekly", () => {
    const problems: string[] = []
    for (const file of jobFiles()) {
      const cron = fs.readFileSync(path.join(JOBS, file), "utf8").match(/schedule:\s*["'`]([^"'`]+)["'`]/)?.[1]
      if (!cron) problems.push(`${file}: no schedule string`)
      else if (runsMonthlyOrRarer(cron)) problems.push(`${file}: "${cron}" (run daily, check the date in the handler)`)
    }
    expect(jobFiles().length).toBeGreaterThan(25)
    expect(problems).toEqual([])
  })

  it("every send-* job can be switched off without a deploy", () => {
    const ungated = jobFiles()
      .filter((f) => f.startsWith("send-"))
      .filter((f) => !/[A-Z][A-Z0-9_]*_(ENABLED|RECIPIENTS)\b/.test(fs.readFileSync(path.join(JOBS, f), "utf8")))
    expect(ungated).toEqual([])
  })
})
