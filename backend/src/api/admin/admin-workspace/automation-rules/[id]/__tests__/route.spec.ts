import { PATCH } from "../route"

// Editing a rule's trigger used to keep the old trigger and save the cleared
// conditions, so the rule fired on every event; stage fields were refused (13 Dec 2026).
const run = async (body: Record<string, unknown>) => {
  const updateAutomationRules = jest.fn(async (u: unknown) => u)
  const req: any = { params: { id: "rule_1" }, body, scope: { resolve: () => ({ updateAutomationRules }) } }
  const res: any = { statusCode: 200, payload: null }
  res.status = (c: number) => ((res.statusCode = c), res)
  res.json = (p: unknown) => ((res.payload = p), res)
  await PATCH(req, res)
  return { res, saved: updateAutomationRules.mock.calls[0]?.[0] as Record<string, unknown> | undefined }
}

describe("PATCH automation rule", () => {
  it("saves a changed trigger with its new conditions", async () => {
    const { res, saved } = await run({
      trigger_event: "order.production_stage_changed",
      conditions: [{ field: "to_stage", op: "eq", value: "awaiting_approval" }],
    })
    expect(res.statusCode).toBe(200)
    expect(saved).toMatchObject({ id: "rule_1", trigger_event: "order.production_stage_changed" })
  })

  it("refuses an unknown trigger and saves nothing", async () => {
    const { res, saved } = await run({ trigger_event: "order.exploded", conditions: null })
    expect(res.statusCode).toBe(400)
    expect(saved).toBeUndefined()
  })

  it("leaves the trigger alone when it isn't sent", async () => {
    const { saved } = await run({ enabled: false })
    expect(saved).toEqual({ id: "rule_1", enabled: false })
  })
})
