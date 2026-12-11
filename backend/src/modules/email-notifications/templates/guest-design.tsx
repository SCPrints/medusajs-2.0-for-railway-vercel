import { Hr, Section, Text, Button, Img } from "react-email"

import { Base, STYLES } from "./base"
import { emailImageUrl } from "../../../lib/email-image-url"
import { isOwnArchiveUrl } from "../../../lib/side-layouts-archive"

/**
 * Sent when a shopper who isn't signed in saves a Studio design: a private
 * link back to it (store/designs/guest). Wording needs Sean's yes before it
 * goes live (GUEST_DESIGN_EMAILS_ENABLED).
 */
export const GUEST_DESIGN = "guest-design"

export interface GuestDesignEmailProps {
  design: {
    productTitle: string
    url: string
    /** The garment with the design on it. Shown only from our own bucket. */
    pictureUrl?: string | null
  }
  preview?: string
}

export const isGuestDesignData = (data: any): data is GuestDesignEmailProps =>
  typeof data?.design?.url === "string" && typeof data?.design?.productTitle === "string"

export const guestDesignSubject = (productTitle: string) => `Your design on the ${productTitle}`

export const GuestDesignEmail = ({ design, preview }: GuestDesignEmailProps) => {
  // The picture comes from the shopper's browser: only our bucket, never another site's image.
  const picture = design.pictureUrl && isOwnArchiveUrl(design.pictureUrl) ? emailImageUrl(design.pictureUrl) : null
  return (
    <Base preview={preview ?? "Your design, saved. Open it any time."}>
      <Text style={STYLES.eyebrow}>Saved for you</Text>
      <Text style={STYLES.h1}>Here&apos;s your design</Text>
      {picture ? (
        <Section style={{ margin: "20px 0 0" }}>
          <Img src={picture} alt={`Your design on the ${design.productTitle}`} width="280" style={{ borderRadius: "8px" }} />
        </Section>
      ) : null}
      <Text style={STYLES.body}>
        Your design on the {design.productTitle} is saved. Open it to change it, choose sizes or order.
      </Text>
      <Section style={{ margin: "24px 0 0" }}>
        <Button href={design.url} style={STYLES.buttonPrimary}>
          Open my design &rarr;
        </Button>
      </Section>
      <Hr style={STYLES.divider} />
      <Text style={STYLES.meta}>
        Make an account with this email address and the design will be in My designs too. Questions about
        printing or prices? Reply to this email.
      </Text>
      <Text style={{ ...STYLES.meta, margin: "8px 0 0" }}>
        You asked for this email on scprints.com.au. We haven&apos;t added you to any mailing list.
      </Text>
    </Base>
  )
}

export default GuestDesignEmail
