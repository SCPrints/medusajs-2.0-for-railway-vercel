/**
 * Rename one option's values on one product, and the variant titles that carry them.
 * First use: Gildan 5100P toddler tee, sizes S–2XL → 2T–6T (Gildan's own labels), 13 Dec 2026.
 * SKUs, prices, stock and past orders are untouched (an order keeps its own copy of the title).
 *
 * Input: RELABEL='{"handle":"gildan-5100p","option":"Size","map":{"S":"2T","M":"3T"}}'
 * Dry run by default; APPLY=1 writes, then purges the storefront cache. Sizes are not in the
 * search index, so search needs no refresh.
 * Fly: cd /app/.medusa/server && RELABEL='…' APPLY=1 npx medusa exec src/scripts/relabel-option-values.js
 */
import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

type Input = { handle: string; option: string; map: Record<string, string> }

export default async function relabelOptionValues({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const products = container.resolve(Modules.PRODUCT)
  const apply = process.env.APPLY === "1"
  const input: Input = JSON.parse(process.env.RELABEL ?? "{}")
  const tag = `[relabel ${input.handle}]${apply ? "" : " (DRY RUN)"}`

  const [product] = await products.listProducts(
    { handle: input.handle },
    { relations: ["options", "options.values", "variants", "variants.options"] }
  )
  if (!product) throw new Error(`no product with handle ${input.handle}`)
  const option = product.options.find((o) => o.title === input.option)
  if (!option) throw new Error(`${input.handle} has no "${input.option}" option`)
  const current = new Set(option.values.map((v) => v.value))
  for (const [from, to] of Object.entries(input.map)) {
    if (!current.has(from)) throw new Error(`"${input.option}" has no value "${from}" (has ${[...current].join(", ")})`)
    if (current.has(to) && !(to in input.map)) throw new Error(`"${to}" already exists on "${input.option}"`)
  }

  for (const v of option.values) {
    const to = input.map[v.value]
    if (!to) continue
    logger.info(`${tag} ${input.option}: ${v.value} → ${to}`)
    if (apply) await products.updateProductOptionValues(v.id, { value: to })
  }

  let titles = 0
  for (const variant of product.variants) {
    const from = variant.options?.find((ov) => ov.option_id === option.id)?.value
    const to = from ? input.map[from] : undefined
    if (!from || !to || !variant.title) continue
    const title = variant.title.split(" / ").map((part) => (part === from ? to : part)).join(" / ")
    if (title === variant.title) continue
    titles++
    if (apply) await products.updateProductVariants(variant.id, { title })
  }
  logger.info(`${tag} ${titles} of ${product.variants.length} variant titles renamed`)
  if (!apply) return

  const url = (process.env.STOREFRONT_URL ?? "https://www.scprints.com.au").replace(/\/$/, "")
  const res = await fetch(`${url}/api/revalidate-products`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.REVALIDATE_SECRET}` },
    body: JSON.stringify({ tags: ["products", `product-${input.handle}`] }),
  }).catch((e) => ({ status: `error ${e.message}` }))
  logger.info(`${tag} cache purge → ${res.status}`)
}
