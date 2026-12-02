import { readVisitIds } from "../posthog"

describe("readVisitIds", () => {
  it("keeps the browser's ids", () => {
    expect(readVisitIds({ distinct_id: "019a-anon", session_id: "019b-sess" })).toEqual({
      distinct_id: "019a-anon",
      session_id: "019b-sess",
    })
  })

  it("drops a bad session id but keeps the person", () => {
    expect(readVisitIds({ distinct_id: "cus_1", session_id: 5 })).toEqual({
      distinct_id: "cus_1",
      session_id: null,
    })
  })

  it("rejects missing, oversized or non-printable ids", () => {
    expect(readVisitIds(undefined)).toBeNull()
    expect(readVisitIds({})).toBeNull()
    expect(readVisitIds({ distinct_id: "a".repeat(201) })).toBeNull()
    expect(readVisitIds({ distinct_id: "a b" })).toBeNull()
    expect(readVisitIds({ distinct_id: "a\nb" })).toBeNull()
  })
})
