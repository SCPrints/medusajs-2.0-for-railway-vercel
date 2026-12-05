import { posthogProjectUrl } from ".."

describe("posthogProjectUrl", () => {
  it("turns the Cloud ingest host into the app host", () => {
    expect(posthogProjectUrl("https://us.i.posthog.com", "123")).toBe(
      "https://us.posthog.com/project/123"
    )
    expect(posthogProjectUrl("https://eu.i.posthog.com", "9")).toBe(
      "https://eu.posthog.com/project/9"
    )
  })
  it("leaves other hosts alone and needs a project id", () => {
    expect(posthogProjectUrl("https://ph.example.com", "5")).toBe(
      "https://ph.example.com/project/5"
    )
    expect(posthogProjectUrl("https://us.i.posthog.com", undefined)).toBeNull()
  })
})
