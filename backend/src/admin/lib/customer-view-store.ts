/**
 * "Customer view" switch (pure, unit-tested): hides cost, margin and profit on
 * the Job pricer, the job's Lines card and the Job breakdown card, so a quote
 * can be built with the customer looking at the screen. One switch per browser
 * (localStorage); every component showing it follows a change at once.
 * The hook and the button live in customer-view.tsx.
 */
const KEY = "scp:customer-view"
const EVENT = "scp:customer-view-change"
let fallback = false // private window: localStorage throws, keep the switch in memory

export const readCustomerView = () => {
  try {
    return localStorage.getItem(KEY) === "1"
  } catch {
    return fallback
  }
}

export function setCustomerView(on: boolean) {
  fallback = on
  try {
    if (on) localStorage.setItem(KEY, "1")
    else localStorage.removeItem(KEY)
  } catch {
    /* private window */
  }
  window.dispatchEvent(new Event(EVENT))
}

export const subscribeCustomerView = (cb: () => void) => {
  window.addEventListener(EVENT, cb)
  window.addEventListener("storage", cb) // other tabs
  return () => {
    window.removeEventListener(EVENT, cb)
    window.removeEventListener("storage", cb)
  }
}
