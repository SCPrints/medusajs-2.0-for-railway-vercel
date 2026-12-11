// 12 Dec 2026: staff uploads over ~100 KB were refused (413, Medusa's default body limit)
// on an organisation range design and on replacing a lookbook tile's photo.
import fs from "fs"
import { adminToken, api, check, describe, summary } from "./lib.mjs"

const { org } = JSON.parse(fs.readFileSync(new URL("./state.json", import.meta.url)))
const admin = await adminToken()
const A = (m, p, body) => api(m, p, { token: admin, body, store: false })
const file = (name, mb) => ({ filename: name, mime_type: "image/png", data_base64: "data:image/png;base64," + Buffer.alloc(mb * 1024 * 1024, 7).toString("base64") })

describe("Organisation range design with uploaded files")
let r = await A("POST", `/admin/organisations/${org.id}/designs`, { name: "Crest (upload)", thumbnail_upload: file("crest.png", 2) })
const designId = r.body.design?.id
check("adding a design with a 2 MB picture works", r.status === 201 && !!r.body.design?.thumbnail_url, r.status)
r = await A("POST", `/admin/organisations/${org.id}/designs/${designId}`, { print_file_upload: file("crest-print.png", 6) })
check("giving it a 6 MB print file works", r.status === 200 && !!r.body.design?.print_file_url, r.status)

describe("Lookbook: replacing a tile's photo")
r = await A("POST", "/admin/lookbook", { title: `Upload test ${Date.now()}`, image_url: "https://example.com/first.jpg" })
const tile = r.body.item
check("set up: a tile", r.status === 201 && !!tile?.id, r.body)
r = await A("POST", `/admin/lookbook/${tile.id}`, { image_data_base64: file("new.jpg", 3).data_base64, image_filename: "new.jpg", image_mime_type: "image/jpeg" })
check("a 3 MB replacement photo goes up", r.status === 200 && r.body.item?.image_url && r.body.item.image_url !== tile.image_url, r.status)

process.exit(summary(new URL("./t24.json", import.meta.url).pathname) ? 1 : 0)
