import * as React from "react"
// react-email's render() does a dynamic import Jest can't run; prerender waits for the same suspended parts.
import { prerender } from "react-dom/static"
import OrderPlacedTemplate, { OrderPlacedTemplateProps } from "../order-placed"

const text = async (props: OrderPlacedTemplateProps) => {
  const { prelude } = await prerender(React.createElement(OrderPlacedTemplate, props))
  return (await new Response(prelude).text()).replace(/<!-- -->/g, "")
}

const base = OrderPlacedTemplate.PreviewProps as unknown as OrderPlacedTemplateProps

describe("order-placed source banner", () => {
  it("staff copy says who made the order", async () => {
    const staff = await text({ ...base, audience: "merchant", orderSource: { by: "staff", label: "POS sale" } })
    expect(staff).toContain("Created by staff")
    expect(staff).toContain("POS sale")
    const online = await text({ ...base, audience: "merchant", orderSource: { by: "online", label: "Checked out on the online store" } })
    expect(online).toContain("Online store order")
  })

  it("the customer's copy never shows it", async () => {
    const html = await text({ ...base, audience: "customer", orderSource: { by: "staff", label: "POS sale" } })
    expect(html).not.toContain("Created by staff")
  })
})

describe("order-placed rush request", () => {
  it("staff copy shows the customer's rush request", async () => {
    const staff = await text({ ...base, audience: "merchant", rushRequest: { tier: "priority", needed_by: "2026-12-24" } })
    expect(staff).toContain("Rush asked for: Priority, needed by")
    expect(staff).toContain("Price not agreed yet")
  })

  it("the customer's copy never shows it", async () => {
    const html = await text({ ...base, audience: "customer", rushRequest: { tier: "express" } })
    expect(html).not.toContain("Rush asked for")
  })
})
