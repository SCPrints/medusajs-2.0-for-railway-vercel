import { notifyQuoteCustomerAction } from "../notify-quote-action"

jest.mock("../constants", () => ({ CONTACT_NOTIFICATION_EMAIL: "Info@SCPrints.example", ADMIN_PUBLIC_URL: "https://api.example", BACKEND_URL: "" }))

const setup = (users: Array<{ id: string; email: string }>) => {
  const createNotifications = jest.fn().mockResolvedValue({})
  const listUsers = jest.fn(async ({ id }: { id: string[] }) => users.filter((u) => id.includes(u.id)))
  const container = {
    resolve: (key: string) => (key === "user" ? { listUsers } : { createNotifications }),
  } as any
  return { container, createNotifications, listUsers }
}
const quote = { id: "quote_1", public_id: "Q-ABC", email: "buyer@shop.example", company: "Acme", assigned_to: "user_1" }

describe("notifyQuoteCustomerAction", () => {
  it("emails the assigned staff member's address, not their user id, plus the shop inbox", async () => {
    const { container, createNotifications } = setup([{ id: "user_1", email: "sam@scprints.example" }])
    await notifyQuoteCustomerAction(container, { quote, action: "design_approved" })
    const to = createNotifications.mock.calls.map((c) => c[0].to).sort()
    expect(to).toEqual(["info@scprints.example", "sam@scprints.example"])
  })

  it("gives the email a subject naming the action, quote and company", async () => {
    const { container, createNotifications } = setup([])
    await notifyQuoteCustomerAction(container, { quote: { ...quote, assigned_to: null }, action: "design_changes_requested", comment: "Bigger logo" })
    const sent = createNotifications.mock.calls[0][0]
    expect(sent.data.emailOptions.subject).toBe("Design changes requested: quote Q-ABC (Acme)")
    expect(sent.data.alert).toMatchObject({ publicId: "Q-ABC", comment: "Bigger logo", quoteUrl: "https://api.example/app/jobs/quote_1" })
  })

  it("sends one email when the assigned staff member is the shop inbox", async () => {
    const { container, createNotifications } = setup([{ id: "user_1", email: "info@scprints.example" }])
    await notifyQuoteCustomerAction(container, { quote, action: "quote_accepted" })
    expect(createNotifications).toHaveBeenCalledTimes(1)
  })

  it("never throws when the user lookup fails", async () => {
    const { container } = setup([])
    container.resolve = () => { throw new Error("down") }
    await expect(notifyQuoteCustomerAction(container, { quote, action: "quote_accepted" })).resolves.toBeUndefined()
  })
})
