jest.mock("@lib/data/delivery-estimate", () => ({ getDeliveryEta: jest.fn(async () => null), setCartRushRequest: jest.fn() }))

import { renderToString } from "react-dom/server"
import DeliveryEstimate from "./index"

const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'")

describe("DeliveryEstimate for a team store cart", () => {
  it("gives the store's close date, no dates from today, no proof and no rush", () => {
    const html = renderToString(
      <DeliveryEstimate cartMetadata={{ team_store_id: "tstore_1", team_store_delivery: "bulk" }} teamStoreCloses="Fri, 18 Dec" />
    )
    expect(text(html)).toContain("Made after the store closes on Fri, 18 Dec")
    expect(text(html)).toContain("then delivered to your group's address.")
    expect(html).not.toMatch(/proof|Need it sooner|Estimated delivery/)
  })

  it("home delivery is posted; no date stamped still reads right", () => {
    const html = text(renderToString(<DeliveryEstimate cartMetadata={{ team_store_id: "tstore_1", team_store_delivery: "individual" }} />))
    expect(html).toContain("Made after the store closes")
    expect(html).not.toContain(" on ")
    expect(html).toContain("then posted to you.")
  })
})
