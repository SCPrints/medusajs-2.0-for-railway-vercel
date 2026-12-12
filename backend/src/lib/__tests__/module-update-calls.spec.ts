import fs from "fs"
import path from "path"
import { pluralize } from "@medusajs/framework/utils"

/**
 * The update method MedusaService generates for our own modules takes ONE argument:
 * `updateBrands({ id, ...fields })` (or `{ selector, data }`, or an array). Called as
 * `updateBrands(id, fields)` it reads the id string as the data and throws
 * `Brand with id "" not found`. Medusa's own modules (products, orders, customers...)
 * do take `(id, data)`, which is why the wrong form looked right.
 *
 * Found 13 Dec 2026: 12 calls used the wrong form. The admin "who's viewing" heartbeat
 * failed every 20 s, a report alert emailed daily for a week because its cooldown was
 * never saved, and anonymising a customer left their saved designs untouched.
 * This fails the build when one of our modules' update methods is called with two
 * arguments: `(id, data)` throws, and `({ id }, data)` saves nothing (the second
 * argument is Medusa's internal context).
 */
const SRC = path.join(__dirname, "..", "..")

/** update<Models> for every model of our MedusaService modules, minus any the service writes itself. */
function generatedUpdateMethods(): Set<string> {
  const names = new Set<string>()
  const modules = path.join(SRC, "modules")
  for (const dir of fs.readdirSync(modules)) {
    const file = path.join(modules, dir, "service.ts")
    if (!fs.existsSync(file)) continue
    const src = fs.readFileSync(file, "utf8")
    const models = src.match(/MedusaService\(\s*\{([^}]*)\}/)?.[1]
    if (!models) continue
    for (const model of models.split(",").map((s) => s.trim().split(":")[0].trim()).filter(Boolean)) {
      const method = `update${pluralize(model)}`
      if (!new RegExp(`\\basync\\s+${method}\\s*\\(`).test(src)) names.add(method)
    }
  }
  return names
}

/** The top-level arguments of the call whose "(" is at `open`. */
function callArgs(src: string, open: number): string[] {
  const args: string[] = []
  let depth = 0
  let quote: string | null = null
  let start = open + 1
  for (let i = open; i < src.length; i++) {
    const c = src[i]
    if (quote) {
      if (c === "\\") i++
      else if (c === quote) quote = null
      continue
    }
    if (c === '"' || c === "'" || c === "`") quote = c
    else if ("([{".includes(c)) depth++
    else if (")]}".includes(c)) {
      depth--
      if (depth === 0) {
        args.push(src.slice(start, i))
        break
      }
    } else if (c === "," && depth === 1) {
      args.push(src.slice(start, i))
      start = i + 1
    }
  }
  return args.map((a) => a.trim()).filter(Boolean)
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== "__tests__" && e.name !== "node_modules") sourceFiles(p, out)
    } else if (/\.tsx?$/.test(e.name) && !/\.spec\.tsx?$/.test(e.name)) out.push(p)
  }
  return out
}

/** "file:line method(first, ...)" for every generated update called with two arguments. */
export function wrongUpdateCalls(methods: Set<string>, files: Array<{ name: string; src: string }>): string[] {
  const found: string[] = []
  const re = new RegExp(`\\.(${[...methods].join("|")})\\s*\\(`, "g")
  for (const { name, src } of files) {
    for (const m of src.matchAll(re)) {
      const args = callArgs(src, m.index! + m[0].length - 1)
      if (args.length >= 2) {
        const line = src.slice(0, m.index).split("\n").length
        found.push(`${name}:${line} ${m[1]}(${args[0]}, ...)`)
      }
    }
  }
  return found
}

describe("our modules' update methods take one argument", () => {
  const methods = generatedUpdateMethods()

  it("finds the generated update methods", () => {
    expect(methods.has("updateBrands")).toBe(true)
    expect(methods.has("updateAdminPresences")).toBe(true)
    expect(methods.size).toBeGreaterThan(40)
  })

  it("flags update(id, data) and update({ id }, data), passes update({ id, ...data })", () => {
    const files = [
      {
        name: "x.ts",
        src: [
          "await svc.updateBrands(existing.id, { parent_id: p })",
          "await svc.updateBrands({ id: existing.id, parent_id: p })",
          "await svc.updateBrands([{ id: a }, { id: b }])",
          "await svc.updateBrands({ id: a }, { parent_id: p })",
          "await svc.updateBrands(\n  (rows as any[])[0].id,\n  body\n)",
          "await productModule.updateProducts(id, { title })",
        ].join("\n"),
      },
    ]
    expect(wrongUpdateCalls(methods, files)).toEqual([
      "x.ts:1 updateBrands(existing.id, ...)",
      "x.ts:4 updateBrands({ id: a }, ...)",
      "x.ts:5 updateBrands((rows as any[])[0].id, ...)",
    ])
  })

  it("no file calls one as update(id, data)", () => {
    const files = sourceFiles(SRC).map((f) => ({ name: path.relative(SRC, f), src: fs.readFileSync(f, "utf8") }))
    expect(wrongUpdateCalls(methods, files)).toEqual([])
  })
})
