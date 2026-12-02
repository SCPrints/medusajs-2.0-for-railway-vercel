// Order links: people added by email, emailed links + reminders, a name on the garment,
// colours of the same design as one choice, late joiners, one cart with everyone's names.
// No email provider on the throwaway copy: sends come back in `failed`, so these checks
// prove WHO each button targets; the real send is checked live.
import fs from "fs"
import { api, check, db, describe, getCart, newCart, summary } from "./lib.mjs"

const st = JSON.parse(fs.readFileSync(new URL("./state.json", import.meta.url)))
const { org, owner, buyer, viewer, poloDesign } = st
const S = (m, p, who, body) => api(m, p, { token: who.token, body })
const P = (m, token, body) => api(m, `/store/allowance/${token}`, { body })
const base = `/store/customers/me/organisations/${org.id}`
const variant = async (title) => (await db.query(`select v.id from product_variant v join product p on p.id=v.product_id where p.handle='test-polo' and v.title=$1 and v.deleted_at is null`, [title])).rows[0].id

// Two designs with the same name on two polo colours (Navy, White), shared with the organisation.
const design = (variantId) => ({
  version: 2, type: "fabric_customizer", method: "print", variantId,
  prints: [{ side: "front", sizeId: "up_to_a6", approxCm: { width: 9, height: 9 } }],
  artifacts: [{ side: "front", printFileUrl: "https://example.com/p.png", mockupUrl: "https://example.com/m.png", print_size_id: "up_to_a6" }],
  sideLayouts: {}, activeSide: "front",
})
const made = []
for (const colour of ["Navy", "White"]) {
  const vid = await variant(`${colour} / M`)
  let r = await S("POST", "/store/customers/me/designs", owner, { name: "Bowline polo", base_product_id: (await db.query(`select id from product where handle='test-polo'`)).rows[0].id, base_variant_id: vid, customizer_metadata: design(vid) })
  made.push(r.body.design)
  await S("POST", `/store/customers/me/designs/${r.body.design.id}`, owner, { organisation_id: org.id })
}
const [navy, white] = made

describe("People by email")
let r = await S("POST", `${base}/roster`, buyer, { members: [{ email: " Only.Email@Club.example.com " }, { name: "Named Person", email: "named@club.example.com" }] })
const emailOnly = r.body.members?.find((m) => m.email === "only.email@club.example.com")
check("a person can be added by email alone (lower-cased, no name yet)", r.status === 201 && emailOnly && emailOnly.name === "", r.body.members?.slice(-2))
r = await S("POST", `${base}/roster`, buyer, { members: [{ email: "not-an-email" }] })
check("a row with no name and no real email is refused", r.status >= 400, r.status)

describe("Create an order link with a name on the polo")
r = await S("POST", `${base}/allowances`, buyer, {
  name: "Polo run", closes_on: "2030-12-31",
  items: [{ design_id: navy.id, per_person: 3, ask_name: true }, { design_id: white.id, per_person: 3, ask_name: true }, { design_id: poloDesign.id, per_person: 1 }],
})
check("created", r.status === 201, r.body)
const al = r.body.id
r = await S("GET", `${base}/allowances/${al}`, buyer)
check("ask_name kept on the items that asked", r.body.allowance.items.filter((i) => i.ask_name).length === 2, r.body.allowance.items)
const startCount = r.body.people.length

describe("Paste email addresses")
r = await S("POST", `${base}/allowances/${al}/people`, viewer, { emails: ["x@y.example.com"] })
check("a viewer cannot add people", r.status >= 400, r.status)
r = await S("POST", `${base}/allowances/${al}/people`, buyer, { emails: ["NEW.one@club.example.com", "new.one@club.example.com", "named@club.example.com", "rubbish"] })
check("one new person, one already linked, one invalid", r.status === 201 && r.body.added.length === 1 && r.body.already === 1 && r.body.invalid.join() === "rubbish", r.body)
const newOne = r.body.added[0]
r = await S("POST", `${base}/allowances/${al}/people`, buyer, { emails: ["new.one@club.example.com"] })
check("pasting the same address again adds nobody", r.status === 201 && r.body.added.length === 0 && r.body.already === 1, r.body)
r = await S("GET", `${base}/allowances/${al}`, buyer)
check("the new address is on the link list, with its email", r.body.people.length === startCount + 1 && r.body.people.some((p) => p.email === "new.one@club.example.com" && p.name === ""), r.body.people.length)

describe("Late joiner from People")
r = await S("POST", `${base}/roster`, buyer, { members: [{ name: "Late Larry", email: "larry@club.example.com" }] })
const larry = r.body.members.find((m) => m.name === "Late Larry")
r = await S("GET", `${base}/allowances/${al}`, buyer)
check("someone added to People after the link was made can be given one", r.body.can_add.some((p) => p.id === larry.id), r.body.can_add.map((p) => p.name))
r = await S("POST", `${base}/allowances/${al}/people`, buyer, { roster_member_id: larry.id })
check("…and gets a link on a one-off link (not only new-starter packs)", r.status === 201 && r.body.token?.length > 20, r.body)

describe("Email links and reminders")
r = await S("GET", `${base}/allowances/${al}`, buyer)
const people = r.body.people
const withEmail = people.filter((p) => p.email)
r = await S("POST", `${base}/allowances/${al}/send`, buyer, { kind: "links" })
check("links: everyone with an email is tried, the rest listed as no email", r.status === 200 && r.body.sent.length + r.body.failed.length === withEmail.length && r.body.no_email.length === people.length - withEmail.length, r.body)
r = await S("POST", `${base}/allowances/${al}/send`, viewer, { kind: "links" })
check("a viewer cannot send", r.status >= 400, r.status)

describe("The person's own link")
const tokOf = (rid) => people.find((p) => p.roster_member_id === rid)?.token
const tNew = tokOf(newOne.roster_member_id)
r = await P("GET", tNew)
check("added by email: asked for their name, no prices", r.status === 200 && r.body.person.needs_name === true && !JSON.stringify(r.body).match(/price|\$/), r.body.person)
const polos = r.body.items.filter((i) => i.name === "Bowline polo")
check("both colours come back with their colour and ask_name", polos.length === 2 && polos.map((i) => i.colour).sort().join() === "Navy,White" && polos.every((i) => i.ask_name), polos.map((i) => [i.colour, i.ask_name]))
r = await P("POST", tNew, { picks: [{ design_id: navy.id, size: "M", quantity: 1, print_name: "N. ONE" }] })
check("without their name: refused", r.status === 400 && /name/i.test(r.body.error), r.body)
r = await P("POST", tNew, { name: "  New   One ", picks: [
  { design_id: navy.id, size: "M", quantity: 1, print_name: "  N.  ONE " },
  { design_id: white.id, size: "L", quantity: 1, print_name: "NEWBIE" },
  { design_id: poloDesign.id, size: "M", quantity: 1, print_name: "ignored here" },
] })
check("with their name: saved", r.status === 200, r.body)
r = await P("GET", tNew)
check("their name is now on People", r.body.person.name === "New One" && !r.body.person.needs_name, r.body.person)
check("names kept per garment, dropped where not asked", JSON.stringify(r.body.picks.map((p) => p.print_name ?? null).sort()) === JSON.stringify(["N. ONE", "NEWBIE", null].sort()), r.body.picks)
r = await P("POST", tNew, { name: "Someone Else", picks: [{ design_id: navy.id, size: "M", quantity: 1 }] })
r = await P("GET", tNew)
check("a link can't rename someone who already has a name", r.body.person.name === "New One", r.body.person)
await P("POST", tNew, { picks: [
  { design_id: navy.id, size: "M", quantity: 1, print_name: "N. ONE" },
  { design_id: white.id, size: "L", quantity: 1, print_name: "NEWBIE" },
] })
r = await P("POST", tokOf(larry.id), { picks: [{ design_id: navy.id, size: "M", quantity: 4, print_name: "LARRY" }] })
check("over the limit per colour is refused", r.status === 400, r.body)
r = await P("POST", tokOf(larry.id), { picks: [{ design_id: navy.id, size: "M", quantity: 2, print_name: "LARRY" }] })
check("Larry picks 2 navy M with his name", r.status === 200, r.body)

describe("Reminders go only to those who haven't chosen")
r = await S("GET", `${base}/allowances/${al}`, buyer)
const notChosen = r.body.people.filter((p) => !p.submitted_at && p.email)
r = await S("POST", `${base}/allowances/${al}/send`, buyer, { kind: "reminders" })
const tried = [...r.body.sent, ...r.body.failed]
check("reminders tried exactly the people with an email who haven't chosen", r.status === 200 && tried.length === notChosen.length && !tried.includes("New One") && !tried.includes("Late Larry"), { tried, notChosen: notChosen.map((p) => p.name || p.email) })

describe("One cart with everyone's names")
const cart = await newCart(buyer.token)
r = await S("POST", `${base}/allowances/${al}/add-to-cart`, buyer, { cart_id: cart.id })
check("added to one cart", r.status === 200 && r.body.added_lines >= 2, r.body)
const lines = (await getCart(cart.id, buyer.token)).items.filter((l) => l.metadata?.allowance_people)
const navyM = lines.find((l) => (l.metadata.allowance_people ?? []).some((p) => p.print_name === "LARRY"))
check(
  "the navy M line says who and what name goes on each",
  navyM && navyM.quantity === 3 &&
    JSON.stringify(navyM.metadata.allowance_people) === JSON.stringify([{ name: "Late Larry", quantity: 2, print_name: "LARRY" }, { name: "New One", quantity: 1, print_name: "N. ONE" }]),
  navyM?.metadata?.allowance_people
)
check("the white L line is New One's, named NEWBIE", lines.some((l) => JSON.stringify(l.metadata.allowance_people) === JSON.stringify([{ name: "New One", quantity: 1, print_name: "NEWBIE" }])), lines.map((l) => l.metadata.allowance_people))
r = await S("POST", `${base}/allowances/${al}/send`, buyer, { kind: "links" })
check("once it's in a cart, no more emails", r.status >= 400, r.status)

process.exit(summary(new URL("./t20.json", import.meta.url).pathname) ? 1 : 0)
