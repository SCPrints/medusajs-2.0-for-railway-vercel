import { model } from "@medusajs/framework/utils"

/**
 * A design saved by a shopper who isn't signed in: "Save to my designs" asks
 * for an email and we send them a private link back to it. Kept apart from
 * `design` so nothing that lists customers' designs ever sees one. When that
 * email signs in with a confirmed account, the row is copied into their
 * designs (`claimed_design_id`). See lib/guest-designs.ts.
 */
const GuestDesign = model
  .define("guest_design", {
    id: model.id({ prefix: "gdes" }).primaryKey(),
    /** Lower-cased. */
    email: model.text(),
    /** sha256 of the link's key: the link itself is never stored. */
    key_hash: model.text(),
    /** sha256 of the sender's IP, for the hourly cap. */
    ip_hash: model.text().nullable(),
    name: model.text(),
    thumbnail_url: model.text().nullable(),
    base_product_id: model.text().nullable(),
    base_variant_id: model.text().nullable(),
    customizer_metadata: model.json(),
    claimed_design_id: model.text().nullable(),
  })
  .indexes([{ on: ["email"] }, { on: ["ip_hash"] }])

export default GuestDesign
