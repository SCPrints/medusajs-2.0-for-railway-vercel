jest.mock("@lib/posthog", () => ({ phCapture: jest.fn() }))
jest.mock("next/link", () => () => null)
jest.mock("next/navigation", () => ({ useParams: () => ({}) }))

import { phCapture } from "@lib/posthog"
import { watchForStalledNavigation } from "./index"

const go = (path: string) => {
  ;(globalThis as any).window.location.href = `https://x.test${path}`
  ;(globalThis as any).window.location.pathname = path
}

describe("watchForStalledNavigation", () => {
  beforeEach(() => {
    jest.useFakeTimers()
    ;(phCapture as jest.Mock).mockClear()
    ;(globalThis as any).window = {
      location: { origin: "https://x.test", href: "", pathname: "", search: "" },
      setInterval,
      clearInterval,
    }
    ;(globalThis as any).document = { visibilityState: "visible" }
    go("/au/account/organisations")
  })
  afterEach(() => jest.useRealTimers())

  it("reports a click that never leaves the page", () => {
    watchForStalledNavigation("/au/account/addresses")
    jest.advanceTimersByTime(5300)
    expect(phCapture).toHaveBeenCalledWith("navigation_stalled", expect.objectContaining({ href: "/au/account/addresses" }))
  })

  it("stays quiet when the visitor arrives and comes back within the window (A → B → A)", () => {
    watchForStalledNavigation("/au/account/addresses")
    jest.advanceTimersByTime(300)
    go("/au/account/addresses")
    jest.advanceTimersByTime(2000)
    go("/au/account/organisations")
    jest.advanceTimersByTime(5000)
    expect(phCapture).not.toHaveBeenCalled()
  })
})
