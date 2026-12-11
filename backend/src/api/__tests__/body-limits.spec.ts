import fs from "fs"
import path from "path"

/**
 * Medusa reads a JSON body only up to ~100 KB and answers anything bigger with a 413.
 * Seven routes that take designs or files shipped without their own limit (found
 * 11-12 Dec 2026), so every design over ~100 KB, or any real photo, was refused.
 * This fails when a route reads one of the big fields below from the request and
 * middlewares.ts gives it no `bodyParser: { sizeLimit }`.
 */
const API = path.join(__dirname, "..")
const BIG = "\\w*[bB]ase64|customizer_metadata|customizerDesign|customizer_design|side_layouts|shared_side_layouts|sideLayouts|mood_board"
const READS = [
  new RegExp(`\\b(${BIG})\\??\\s*:\\s*z\\.`), // a zod schema key
  new RegExp(`\\b(req\\.body|body|input|parsed|payload)\\??\\.(${BIG})\\b`), // body.field
  new RegExp(`\\{[^}]*\\b(${BIG})\\b[^}]*\\}\\s*=\\s*(req\\.body|body|parsed)`), // { field } = body
]
const WRITES = ["POST", "PUT", "PATCH"]

function routeFiles(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory() && e.name !== "__tests__") routeFiles(p, out)
    else if (e.name === "route.ts") out.push(p)
  }
  return out
}

/** "METHOD /path/:p" for every write handler that reads a big field from its request. */
function routesTakingBigBodies(): string[] {
  const found: string[] = []
  for (const file of routeFiles(API)) {
    const src = fs.readFileSync(file, "utf8")
    if (!READS.some((re) => re.test(src))) continue
    const route = "/" + path.relative(API, path.dirname(file)).split(path.sep).join("/").replace(/\[[^\]]+\]/g, ":p")
    for (const m of WRITES) {
      if (new RegExp(`export\\s+(async\\s+function|const)\\s+${m}\\b`).test(src)) found.push(`${m} ${route}`)
    }
  }
  return found.sort()
}

/** The matchers in middlewares.ts that set a size limit, and the methods each covers (null = all). */
function limits(middlewares: string): Array<{ re: RegExp; methods: string[] | null }> {
  const starts = [...middlewares.matchAll(/matcher:\s*"([^"]+)"/g)]
  return starts.flatMap((m, i) => {
    const block = middlewares.slice(m.index, starts[i + 1]?.index ?? middlewares.length)
    if (!/sizeLimit/.test(block)) return []
    const methods = block.match(/methods:\s*\[([^\]]*)\]/)?.[1].match(/[A-Z]+/g) ?? null
    const pattern = m[1]
      .split("/")
      .map((seg) => (seg.startsWith(":") ? "[^/]+" : seg.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")))
      .join("/")
    return [{ re: new RegExp(`^${pattern}$`), methods }]
  })
}

function uncovered(middlewares: string, routes: string[]): string[] {
  const set = limits(middlewares)
  return routes.filter((r) => {
    const [method, route] = r.split(" ")
    return !set.some((l) => l.re.test(route) && (!l.methods || l.methods.includes(method)))
  })
}

const middlewares = fs.readFileSync(path.join(API, "middlewares.ts"), "utf8")
const routes = routesTakingBigBodies()

describe("body size limits", () => {
  it("finds the routes that take designs and files", () => {
    expect(routes).toEqual(
      expect.arrayContaining(["POST /store/quotes", "POST /store/customers/me/designs", "POST /admin/organisations/:p/designs"])
    )
  })

  it("every route that takes a design, picture or file has its own size limit in middlewares.ts", () => {
    expect(uncovered(middlewares, routes)).toEqual([])
  })

  it("would catch a route whose limit is missing", () => {
    const withoutQuotes = middlewares.replace('matcher: "/store/quotes",', 'matcher: "/store/not-quotes",')
    expect(withoutQuotes).not.toBe(middlewares)
    expect(uncovered(withoutQuotes, routes)).toEqual(["POST /store/quotes"])
  })
})
