/**
 * The email that sends one person their own order link (an organisation
 * "order link", built on the uniform allowance). Pure: the sender and the test
 * agree on every word. Wording approved by Sean before it may send.
 */

/** The person's private link on the shop. Null when STOREFRONT_URL is unset. */
export function orderLinkUrl(token: string): string | null {
  const shop = process.env.STOREFRONT_URL?.replace(/\/+$/, "")
  if (!shop || !token) return null
  const cc = process.env.STOREFRONT_DEFAULT_COUNTRY_CODE
  return `${shop}${cc ? `/${cc}` : ""}/allowance/${encodeURIComponent(token)}`
}

/** "11 December 2026" in Sydney time. */
const closeDay = (at: Date | string) =>
  new Date(at).toLocaleDateString("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "long", year: "numeric" })

export type OrderLinkEmailInput = {
  organisation: string
  orderName: string
  personName: string | null
  url: string
  closesAt: Date | string | null
  reminder: boolean
}

export const orderLinkSubject = (organisation: string, reminder: boolean) =>
  `${reminder ? "Reminder: choose" : "Choose"} your ${organisation} gear`

/** The CUSTOMER_MESSAGE template's data: a few lines, one button, small print. */
export function orderLinkMessage(i: OrderLinkEmailInput) {
  const first = i.personName?.trim().split(/\s+/)[0]
  const opener = i.reminder ? "Just a reminder: you haven't chosen yet. " : ""
  return {
    // The template's body keeps line breaks (pre-wrap): the greeting is its first line.
    body:
      `Hi ${first || "there"},\n\n` +
      `${opener}${i.organisation} is ordering ${i.orderName} and you've got your own link to choose yours. ` +
      `Pick your items, colours and sizes. You won't be asked to pay on this link: ${i.organisation} places one order for everyone.`,
    button: { label: "Choose my gear", url: i.url },
    footnote: `${i.closesAt ? `Choices close on ${closeDay(i.closesAt)}. ` : ""}This link is just for you, so please don't forward it.`,
    signature: "SC Prints",
  }
}
