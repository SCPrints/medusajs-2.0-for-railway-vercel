jest.mock("../../../../lib/posthog", () => ({ captureEvent: jest.fn() }))
jest.mock("../../../../lib/audit-log", () => ({ writeAudit: jest.fn() }))

import { signUnsubscribe } from "../../../../lib/unsubscribe-token"
import { GET, POST } from "../route"

const setup = () => {
  const createEmailSuppressions = jest.fn()
  const updateCustomers = jest.fn()
  const scope = {
    resolve: (key: string) =>
      key === "customer"
        ? { updateCustomers }
        : key === "query"
        ? {
            graph: async () => ({
              data: [
                { id: "cus_guest", metadata: {} },
                { id: "cus_account", metadata: { a: 1 } },
              ],
            }),
          }
        : key === "logger"
        ? { warn: jest.fn() }
        : { listEmailSuppressions: async () => [], createEmailSuppressions },
  }
  const res: any = { status: jest.fn(() => res), send: jest.fn(() => res), redirect: jest.fn(() => res) }
  return { scope, res, createEmailSuppressions, updateCustomers }
}
const query = (kind: string) => ({ email: "a@b.com", kind, sig: signUnsubscribe("a@b.com", kind) })

describe("/email/unsubscribe", () => {
  it("POST (Gmail one-click) saves the unsubscribe and answers 200", async () => {
    const { scope, res, createEmailSuppressions } = setup()
    await POST({ query: query("reorder_reminder"), scope } as any, res)
    expect(createEmailSuppressions).toHaveBeenCalledWith(
      expect.objectContaining({ email: "a@b.com", template_kind: "reorder_reminder" })
    )
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.redirect).not.toHaveBeenCalled()
  })

  it("GET still redirects to the preference page", async () => {
    const { scope, res } = setup()
    await GET({ query: query("reorder_reminder"), scope } as any, res)
    expect(res.redirect).toHaveBeenCalledWith(303, expect.stringContaining("unsubscribed=1"))
  })

  it("a global unsubscribe turns consent off on every customer row with that email", async () => {
    const { scope, res, updateCustomers } = setup()
    await POST({ query: query("all"), scope } as any, res)
    expect(updateCustomers.mock.calls.map((c) => c[0])).toEqual(["cus_guest", "cus_account"])
  })

  it("a bad signature is refused", async () => {
    const { scope, res, createEmailSuppressions } = setup()
    await POST({ query: { ...query("all"), sig: "0000000000000000" }, scope } as any, res)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(createEmailSuppressions).not.toHaveBeenCalled()
  })
})
