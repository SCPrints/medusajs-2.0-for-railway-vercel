import * as React from "react"
// react-email's render() does a dynamic import Jest can't run; prerender waits for the same suspended parts.
import { prerender } from "react-dom/static"
import ContactSubmissionEmail, { ContactSubmissionEmailProps } from "../contact-submission"

const base: ContactSubmissionEmailProps = {
  submission: {
    id: "qt_TEST",
    firstName: "Test Customer",
    email: "test@example.com",
    phone: "0400 000 000",
    neededBy: "2026-12-11",
    subject: "BYO (bring your own) inquiry",
    message: "Can you do same day pickup?",
  },
}

const text = async (props: ContactSubmissionEmailProps) => {
  const { prelude } = await prerender(React.createElement(ContactSubmissionEmail, props))
  return (await new Response(prelude).text()).replace(/<!-- -->/g, "")
}

describe("contact-submission staff email", () => {
  it("shows the phone and the needed-by date", async () => {
    const html = await text(base)
    expect(html).toContain("Phone:</strong> 0400 000 000")
    expect(html).toContain("Needed by:</strong> Fri 11 December 2026")
  })

  // Staff alerts reply to the customer, and a reply quotes the whole email:
  // no internal tag in the subject, no bot flag anywhere (14-8, 14-23).
  it("no staff alert puts a [tag] in its subject or a bot flag in the email", () => {
    const fs = require("fs")
    const path = require("path")
    for (const file of [
      "api/contact/route.ts",
      "api/store/quotes/route.ts",
      "api/store/quotes/poa-request/route.ts",
      "api/store/cart-quote-requests/route.ts",
      "subscribers/order-placed.ts",
    ]) {
      const src: string = fs.readFileSync(path.join(__dirname, "../../../../", file), "utf8")
      expect(src).not.toMatch(/Possible bot\] |\[Has cart|possibleBot/)
      for (const line of src.split("\n").filter((l) => /^\s*subject:/.test(l))) {
        expect(line).not.toMatch(/Tag\b|\$\{[a-zA-Z]*Tag|\[/)
      }
    }
  })

  it("leaves the needed-by row out when there is no date", async () => {
    const html = await text({ ...base, submission: { ...base.submission, neededBy: null } })
    expect(html).toContain("Phone:</strong> 0400 000 000")
    expect(html).not.toContain("Needed by")
  })
})
