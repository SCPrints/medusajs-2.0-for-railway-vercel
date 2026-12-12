/**
 * Lists live DNC sizes that DNC's price list marks Discontinued, matched by SKU code, plus
 * "Default" placeholder colours (bare sibling style codes left by the May 2026 import, shown to
 * shoppers as a "Default" swatch). Read only.
 *
 * Match by SKU, never colour name: several DNC products merge sibling styles (dnc-3360's Black
 * is style 3364), so a name match called 42 current colours "missing" on 12 Dec 2026.
 * DNC sizes don't track stock, so a discontinued size stays orderable until it is removed.
 *
 * Writes REVIEW_OUT in apply-supplier-review's shape (products to draft, whole colours to remove,
 * and the discontinued sizes of colours that stay) and prints those part-discontinued colours.
 *
 *   DNC_PRICE_LIST=/tmp/dnc.csv REVIEW_OUT=/tmp/dnc-review.json \
 *     npx medusa exec src/scripts/check-dnc-discontinued.js
 */
import fs from "node:fs"
import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { isDiscontinued, parseCsv } from "./import-dnc-products"

export default async function checkDncDiscontinued({ container }: ExecArgs) {
  const listPath = process.env.DNC_PRICE_LIST
  if (!listPath) throw new Error("Set DNC_PRICE_LIST to DNC's price list CSV.")
  const priceList = new Map(parseCsv(fs.readFileSync(listPath, "utf8")).map((r) => [(r["ProductCode"] ?? "").trim(), r]))

  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any
  const { rows } = await pg.raw(`
    select p.handle, v.sku,
      (select pov.value from product_variant_option pvo
         join product_option_value pov on pov.id = pvo.option_value_id
         join product_option po on po.id = pov.option_id and lower(po.title) in ('colour','color')
       where pvo.variant_id = v.id limit 1) as colour
    from product p join product_variant v on v.product_id = p.id and v.deleted_at is null
    where p.deleted_at is null and p.status = 'published' and p.handle like 'dnc-%'`)

  const byColour = new Map<string, { handle: string; colour: string; skus: string[] }>()
  for (const r of rows as Array<{ handle: string; sku: string; colour: string | null }>) {
    const colour = r.colour || "Default"
    const key = `${r.handle}|${colour}`
    const g = byColour.get(key) ?? { handle: r.handle, colour, skus: [] }
    g.skus.push(r.sku)
    byColour.set(key, g)
  }

  const colours: Array<{ handle: string; colour: string }> = []
  const partial: string[] = []
  const partialSkus: string[] = []
  let notInList = 0
  for (const g of byColour.values()) {
    if (g.colour === "Default") { colours.push(g); continue }
    notInList += g.skus.filter((s) => !priceList.has(s)).length
    const gone = g.skus.filter((s) => priceList.has(s) && isDiscontinued(priceList.get(s)!))
    if (!gone.length) continue
    if (gone.length === g.skus.length) colours.push(g)
    else {
      partialSkus.push(...gone)
      partial.push(`${g.handle} | ${g.colour} | ${gone.map((s) => priceList.get(s)!["Description3"] || s).join(", ")} (${gone.length} of ${g.skus.length})`)
    }
  }

  // A product losing every colour is taken down whole instead.
  const left = new Map<string, number>()
  for (const g of byColour.values()) left.set(g.handle, (left.get(g.handle) ?? 0) + 1)
  for (const c of colours) left.set(c.handle, left.get(c.handle)! - 1)
  const draft = [...left].filter(([, n]) => n === 0).map(([h]) => h)

  const review = { draft, colours: colours.filter((c) => !draft.includes(c.handle)).map(({ handle, colour }) => ({ handle, colour })), publish_ids: [], skus: partialSkus }
  if (process.env.REVIEW_OUT) fs.writeFileSync(process.env.REVIEW_OUT, JSON.stringify(review))
  console.log(`[dnc-check] live sizes ${rows.length}, not in the price list ${notInList}`)
  console.log(`[dnc-check] take down ${draft.length} product(s); remove ${review.colours.length} colour(s) (${review.colours.filter((c) => c.colour === "Default").length} "Default" placeholders); ${partial.length} colour(s) with some sizes discontinued:`)
  for (const line of partial) console.log(`[dnc-check]   ${line}`)
}
