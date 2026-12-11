import http from "node:http"
import type { AddressInfo } from "node:net"
import { chromium, expect, test, webkit, type BrowserType } from "@playwright/test"

// Coming back from Zip/Klarna/Afterpay is a visit from another site. A SameSite=Strict
// cart cookie is left off that visit, so checkout had no cart and said "Page not found"
// to a customer who had just paid (6 Dec 2026, order #157). Two local "sites" stand in
// for the shop (localhost) and Zip (127.0.0.1): no live site needed.

const HOP = `<script>
  // Same as StripeReturnWithoutCart: one reload from our own page.
  const u = new URL(location.href)
  if (!document.getElementById("got").dataset.cart && !u.searchParams.has("_back")) {
    u.searchParams.set("_back", "1"); location.replace(u.toString())
  }
</script>`

async function serve() {
  const seen: { path: string; cart: string | null }[] = []
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x")
    const cart = /(?:^|; )cart=([^;]+)/.exec(req.headers.cookie ?? "")?.[1] ?? null
    res.setHeader("content-type", "text/html")
    if (url.pathname === "/set") {
      res.setHeader("set-cookie", `cart=c1; Path=/; HttpOnly; SameSite=${url.searchParams.get("ss")}`)
      return res.end("<p>cart saved</p>")
    }
    if (url.pathname === "/zip") {
      // Zip sends the customer back once they've paid.
      return res.end(`<script>location.href = ${JSON.stringify(url.searchParams.get("back"))}</script>`)
    }
    if (url.pathname === "/checkout") {
      seen.push({ path: url.search, cart })
      return res.end(`<p id="got" data-cart="${cart ?? ""}">${cart ?? "no cart"}</p>${HOP}`)
    }
    res.statusCode = 404
    res.end()
  })
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r))
  const port = (server.address() as AddressInfo).port
  return { seen, server, shop: `http://localhost:${port}`, zip: `http://127.0.0.1:${port}` }
}

async function payWithZip(type: BrowserType, sameSite: "Strict" | "Lax") {
  const { seen, server, shop, zip } = await serve()
  const browser = await type.launch()
  try {
    const page = await browser.newPage()
    await page.goto(`${shop}/set?ss=${sameSite}`)
    const back = `${shop}/checkout?payment_intent=pi_1&payment_intent_client_secret=s&redirect_status=succeeded`
    await page.goto(`${zip}/zip?back=${encodeURIComponent(back)}`)
    await page.waitForFunction(() => document.getElementById("got")?.dataset.cart || location.search.includes("_back"))
    await page.waitForLoadState("load")
    return seen.map((s) => ({ hop: s.path.includes("_back"), cart: s.cart }))
  } finally {
    await browser.close()
    server.close()
  }
}

for (const [name, type] of [["Chromium", chromium], ["WebKit (Safari)", webkit]] as const) {
  test(`${name}: back from Zip, a Strict cart cookie needs the reload; a Lax one arrives`, async () => {
    try {
      const b = await type.launch()
      await b.close()
    } catch {
      test.skip(true, `${name} isn't installed here`)
    }
    // The old cookie: missing on the way back (the bug), present after one reload (the fallback).
    expect(await payWithZip(type, "Strict")).toEqual([
      { hop: false, cart: null },
      { hop: true, cart: "c1" },
    ])
    // The new cookie: there on the first visit, no reload needed.
    expect(await payWithZip(type, "Lax")).toEqual([{ hop: false, cart: "c1" }])
  })
}
