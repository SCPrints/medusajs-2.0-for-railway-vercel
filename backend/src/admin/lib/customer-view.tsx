import { Eye, EyeSlash } from "@medusajs/icons"
import { Button } from "@medusajs/ui"
import { useSyncExternalStore } from "react"
import { readCustomerView, setCustomerView, subscribeCustomerView } from "./customer-view-store"

export { setCustomerView }

/** True while Customer view is on (cost + margin hidden). */
export const useCustomerView = () => useSyncExternalStore(subscribeCustomerView, readCustomerView, () => false)

export function CustomerViewToggle() {
  const on = useCustomerView()
  return (
    <Button
      size="small"
      variant={on ? "primary" : "secondary"}
      onClick={() => setCustomerView(!on)}
      title={on ? "Show cost and margin again" : "Hide cost and margin while the customer can see the screen"}
      aria-pressed={on}
    >
      {on ? <EyeSlash /> : <Eye />} Customer view{on ? " on" : ""}
    </Button>
  )
}
