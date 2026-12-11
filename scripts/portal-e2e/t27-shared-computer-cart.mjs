// Shared computer (12 Dec 2026, tracker 13-10): sign-out left the cart in the browser and
// Medusa moved any cart to whoever signed in next, with the last person's address and
// organisation tag. The backend now refuses to move another account's cart.
import { api, check, customer, db, describe, newCart, summary } from "./lib.mjs"

const stamp = Date.now()
const a = await customer(`cart-a-${stamp}@shop.example.com`)
const b = await customer(`cart-b-${stamp}@shop.example.com`)
const owner = async (id) => (await db.query(`select customer_id, email from cart where id = $1`, [id])).rows[0]

describe("One person's cart doesn't pass to the next")
const cartA = await newCart(a.token)
check("set up: A's cart belongs to A", cartA.customer_id === a.id, cartA.customer_id)
let r = await api("POST", `/store/carts/${cartA.id}/customer`, { token: b.token })
check("B signing in can't take A's cart", r.status === 403 && /another account/.test(r.body?.message ?? ""), { status: r.status, body: r.body })
const after = await owner(cartA.id)
check("A's cart, and its email, stay A's", after.customer_id === a.id && after.email === a.email, after)
r = await api("POST", `/store/carts/${cartA.id}/customer`, {})
check("not signed in: refused", r.status === 401, r.status)

describe("A cart built before signing in is still claimed")
const guest = await newCart()
r = await api("POST", `/store/carts/${guest.id}/customer`, { token: b.token })
check("B claims the cart they built as a guest", r.status === 200 && r.body.cart?.customer_id === b.id, { status: r.status, customer: r.body.cart?.customer_id })
r = await api("POST", `/store/carts/${guest.id}/customer`, { token: b.token })
check("claiming their own cart again is fine", r.status === 200, r.status)

process.exit(summary(new URL("./t27.json", import.meta.url).pathname) ? 1 : 0)
