/**
 * Add given picture URLs to given products, through the safe image writer.
 *
 * Append-only: every current picture and the current thumbnail stay
 * (`writeProductImages` keeps live images and HEAD-checks each addition; a URL
 * that doesn't answer 200 is skipped). Then purges each product's storefront
 * cache.
 *
 * Made for Google Merchant Center (Dec 2026): from 31 Jan 2027 a main picture
 * under 500x500 is refused, and Comfort Colors' Australian photos are all
 * 386x483. The brand's own site has the same garments at 1024x1280, named by
 * colour CODE (`1466-C8P-alt1`), so they match no colour NAME on the product
 * page (its gallery stays as it was), while the feed puts the bigger picture first.
 *
 * Input: APPEND_IMAGES_JSON = {"<product handle>": ["https://…", …], …}
 * An entry "file:/abs/path.jpg" is uploaded to our storage first (applied runs
 * only) and its URL added: for a photo we made, like Gildan Hammer H000's
 * enlarged 520 px copy (12 Dec 2026), whose supplier only has 386 px photos.
 * Name the file without a colour name, so it stays out of the colour galleries.
 * Dry run unless APPEND_IMAGES_APPLY=1.
 *
 * Fly (env vars, since `-- --flags` don't reach scripts there):
 *   cd /app/.medusa/server && APPEND_IMAGES_JSON='{…}' APPEND_IMAGES_APPLY=1 npx medusa exec src/scripts/append-product-images.js
 */
import type { ExecArgs } from "@medusajs/framework/types"
import { readFileSync } from "fs"
import { basename } from "path"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { writeProductImages } from "../lib/safe-product-images"
import { revalidateStorefrontTags, tagsForProduct } from "../lib/storefront-revalidate"

export default async function appendProductImages({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const apply = process.env.APPEND_IMAGES_APPLY === "1"
  const wanted = JSON.parse(process.env.APPEND_IMAGES_JSON || "{}") as Record<string, string[]>
  const handles = Object.keys(wanted)
  if (!handles.length) throw new Error("APPEND_IMAGES_JSON is empty")

  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "handle", "thumbnail", "images.url"],
    filters: { handle: handles },
  })
  const missing = handles.filter((h) => !products.some((p: any) => p.handle === h))
  if (missing.length) logger.warn(`append-images: no product with handle ${missing.join(", ")}`)

  const fileModule = container.resolve(Modules.FILE)
  for (const p of products as any[]) {
    const current = (p.images ?? []).map((i: any) => i.url).filter(Boolean) as string[]
    const additions: string[] = []
    for (const entry of wanted[p.handle]) {
      if (!entry.startsWith("file:")) {
        additions.push(entry)
        continue
      }
      const path = entry.slice("file:".length)
      if (!apply) {
        logger.info(`append-images ${p.handle}: would upload ${basename(path)} (dry run)`)
        continue
      }
      const [uploaded] = await fileModule.createFiles([
        {
          filename: basename(path),
          mimeType: path.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg",
          content: readFileSync(path).toString("base64"),
        },
      ])
      logger.info(`append-images ${p.handle}: uploaded ${uploaded.url}`)
      additions.push(uploaded.url)
    }
    const result = await writeProductImages(container, p.id, [...current, ...additions], {
      currentUrls: current,
      thumbnail: p.thumbnail ?? undefined,
      dryRun: !apply,
      logger,
    })
    logger.info(
      `append-images ${p.handle}: ${result.before} → ${result.after} pictures, thumbnail ${
        result.thumbnail === p.thumbnail ? "unchanged" : `CHANGED to ${result.thumbnail}`
      }, added ${result.added.length}, refused ${JSON.stringify(result.rejected)}${apply ? (result.wrote ? ", written" : `, NOT written (${result.abortReason ?? "no change"})`) : " (dry run)"}`
    )
    if (apply && result.wrote) await revalidateStorefrontTags(tagsForProduct(p.handle), logger)
  }
}
