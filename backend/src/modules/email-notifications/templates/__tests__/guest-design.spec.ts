import * as React from "react"
// react-email's render() does a dynamic import Jest can't run; prerender waits for the same suspended parts.
import { prerender } from "react-dom/static"
import GuestDesignEmail, { guestDesignSubject, GuestDesignEmailProps } from "../guest-design"

const text = async (props: GuestDesignEmailProps) => {
  const { prelude } = await prerender(React.createElement(GuestDesignEmail, props))
  return (await new Response(prelude).text()).replace(/<!-- -->/g, "")
}

const design = {
  productTitle: "Staple Tee",
  url: "https://www.scprints.com.au/au/products/as-colour-staple-tee-5001?design=gdes_1&key=abc",
}

describe("guest design email", () => {
  it("links the design and names the garment", async () => {
    const html = await text({ design })
    expect(html).toContain('href="https://www.scprints.com.au/au/products/as-colour-staple-tee-5001?design=gdes_1&amp;key=abc"')
    expect(html).toContain("Your design on the Staple Tee is saved.")
    expect(guestDesignSubject("Staple Tee")).toBe("Your design on the Staple Tee")
  })

  it("shows a picture from our bucket, through our own domain", async () => {
    const html = await text({ design: { ...design, pictureUrl: "https://pub-abc.r2.dev/mockups/front.png" } })
    expect(html).toContain("https://www.scprints.com.au/_next/image?url=https%3A%2F%2Fpub-abc.r2.dev%2Fmockups%2Ffront.png")
  })

  it("never shows a picture from another site or a data URL", async () => {
    for (const pictureUrl of ["https://evil.example/x.png", "data:image/jpeg;base64,AAAA"]) {
      const html = await text({ design: { ...design, pictureUrl } })
      expect(html).not.toContain("<img alt=\"Your design")
      expect(html).not.toContain("evil.example")
    }
  })
})
