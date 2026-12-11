import { getEmailStatus } from "@lib/data/identity"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

import ResendButton from "./resend-button"

/** Shown on every account page until the sign-up email is confirmed. */
export default async function EmailBanner() {
  const status = await getEmailStatus()
  if (!status || status.verified) return null
  if (status.bounced) {
    return (
      <div className="mb-6 rounded-md border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900" data-testid="email-bounced-banner">
        Our email to {status.email} bounced, so the confirmation link can&apos;t reach you. If that address has a typo,
        make a new account with the right one. If it&apos;s right,{" "}
        <LocalizedClientLink href="/contact" className="underline">contact us</LocalizedClientLink> and we&apos;ll sort it out.
      </div>
    )
  }
  return (
    <div className="mb-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="email-confirm-banner">
      Confirm your email to see your quotes. We sent a link to {status.email}. <ResendButton />
    </div>
  )
}
