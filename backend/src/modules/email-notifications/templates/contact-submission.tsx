import { Button, Hr, Img, Link, Section, Text } from "react-email"
import { Base, STYLES, NAVY, BG_SUBTLE } from "./base"
import type { OpenCart } from "../../../lib/open-carts"

export const CONTACT_SUBMISSION = "contact-submission"

export interface ContactSubmissionAttachment {
  url: string
  fileName: string
  mimeType?: string | null
  bytes?: number | null
}

export interface ContactSubmissionEmailData {
  id: string
  firstName?: string | null
  lastName?: string | null
  email: string
  phone?: string | null
  /** The customer's own deadline, YYYY-MM-DD. */
  neededBy?: string | null
  subject?: string | null
  message: string
  sourceOrigin?: string | null
  sourceIp?: string | null
  userAgent?: string | null
  attachments?: ContactSubmissionAttachment[] | null
}

const formatBytes = (bytes?: number | null): string | null => {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return null
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${Math.round(kb)} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}

export interface ContactSubmissionEmailProps {
  submission: ContactSubmissionEmailData
  /** Open carts for the sender's email — see lib/open-carts.ts. */
  carts?: OpenCart[] | null
  /** The job the enquiry became (Jobs list → New). */
  jobUrl?: string | null
  /**
   * BotID flagged the sender. Shown in the body, never the subject: staff
   * reply to this email, so a subject tag reaches the customer.
   */
  possibleBot?: boolean | null
  preview?: string
}

const money = (n: number) => `$${n.toFixed(2)}`

const OpenCartsBlock = ({ carts }: { carts: OpenCart[] }) => (
  <>
    <Hr style={STYLES.divider} />
    <Text style={STYLES.h2}>{carts.length === 1 ? "Their open cart" : `Their open carts (${carts.length})`}</Text>
    {carts.map((cart) => (
      <Section key={cart.id} style={{ margin: "12px 0 0", padding: "14px 16px", background: BG_SUBTLE, borderRadius: "8px" }}>
        <Text style={{ ...STYLES.meta, margin: 0 }}>
          {cart.id} &middot; last active {new Date(cart.updated_at).toLocaleString("en-AU", { timeZone: "Australia/Sydney" })}
        </Text>
        {cart.lines.map((line) => (
          <Section key={line.id} style={{ margin: "12px 0 0" }}>
            {line.thumbnail ? (
              <Img src={line.thumbnail} alt="" width="96" style={{ borderRadius: "6px", margin: "0 0 6px" }} />
            ) : null}
            <Text style={{ ...STYLES.body, margin: 0 }}>
              <strong style={{ color: NAVY }}>
                {line.quantity} &times; {line.title}
                {line.variant_title ? ` — ${line.variant_title}` : ""}
              </strong>{" "}
              &middot; {money(line.unit_price)} ea
            </Text>
            {line.files.map((f) => (
              <Text key={f.url} style={{ ...STYLES.meta, margin: "2px 0 0" }}>
                <Link href={f.url} style={STYLES.link}>{f.label}</Link>
              </Text>
            ))}
            {line.print_notes ? (
              <Text style={{ ...STYLES.meta, margin: "2px 0 0" }}>Notes: {line.print_notes}</Text>
            ) : null}
          </Section>
        ))}
        <Text style={{ ...STYLES.body, margin: "12px 0 0" }}>
          <strong style={{ color: NAVY }}>Items total:</strong> {money(cart.item_total)} inc GST (excl. shipping) &middot;{" "}
          <Link href={cart.admin_url} style={STYLES.link}>Open in admin</Link>
        </Text>
      </Section>
    ))}
  </>
)

export const isContactSubmissionData = (data: any): data is ContactSubmissionEmailProps =>
  typeof data?.submission === "object" &&
  typeof data?.submission?.id === "string" &&
  typeof data?.submission?.email === "string" &&
  typeof data?.submission?.message === "string"

export const ContactSubmissionEmail = ({
  submission,
  carts,
  jobUrl,
  possibleBot,
  preview = "A new contact form submission was received.",
}: ContactSubmissionEmailProps) => {
  const senderName = [submission.firstName, submission.lastName].filter(Boolean).join(" ").trim()
  const attachments = (submission.attachments ?? []).filter((a) => a?.url)

  return (
    <Base preview={preview}>
      <Text style={STYLES.eyebrow}>Contact form &middot; {submission.id}</Text>
      <Text style={STYLES.h1}>New contact submission</Text>

      {possibleBot ? (
        <Text style={{ ...STYLES.staffNote, fontStyle: "normal" }}>
          &#9888; Possible bot: the site&rsquo;s bot check flagged this sender. It has also flagged real
          people on the newest Microsoft Edge, so read it before deciding.
        </Text>
      ) : null}

      {jobUrl ? (
        <Section style={{ margin: "16px 0 0" }}>
          <Button href={jobUrl} style={STYLES.buttonPrimary}>
            Open the job &rarr;
          </Button>
          <Text style={{ ...STYLES.meta, margin: "8px 0 0" }}>
            It&rsquo;s in the Jobs list under New. Reply to this email and your answer goes to the customer and onto the job.
          </Text>
        </Section>
      ) : null}

      <Section style={{ margin: "20px 0 0" }}>
        <Text style={{ ...STYLES.body, margin: 0 }}>
          <strong style={{ color: NAVY }}>Name:</strong>{" "}
          {senderName || "Not provided"}
        </Text>
        <Text style={{ ...STYLES.body, margin: "4px 0 0" }}>
          <strong style={{ color: NAVY }}>Email:</strong> {submission.email}
        </Text>
        <Text style={{ ...STYLES.body, margin: "4px 0 0" }}>
          <strong style={{ color: NAVY }}>Phone:</strong>{" "}
          {submission.phone || "Not provided"}
        </Text>
        {submission.neededBy ? (
          <Text style={{ ...STYLES.body, margin: "4px 0 0" }}>
            <strong style={{ color: NAVY }}>Needed by:</strong>{" "}
            {new Date(`${submission.neededBy}T00:00:00Z`).toLocaleDateString("en-AU", {
              timeZone: "UTC",
              weekday: "short",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </Text>
        ) : null}
        <Text style={{ ...STYLES.body, margin: "4px 0 0" }}>
          <strong style={{ color: NAVY }}>Subject:</strong>{" "}
          {submission.subject || "Not provided"}
        </Text>
      </Section>

      <Hr style={STYLES.divider} />

      <Text style={STYLES.h2}>Message</Text>
      <Section
        style={{
          margin: "12px 0 0",
          padding: "14px 16px",
          background: BG_SUBTLE,
          borderRadius: "8px",
        }}
      >
        <Text
          style={{
            whiteSpace: "pre-wrap",
            margin: 0,
            fontSize: "15px",
            color: NAVY,
            lineHeight: "23px",
          }}
        >
          {submission.message}
        </Text>
      </Section>

      {attachments.length > 0 && (
        <>
          <Hr style={STYLES.divider} />
          <Text style={STYLES.h2}>
            {attachments.length === 1 ? "Attachment" : `Attachments (${attachments.length})`}
          </Text>
          <Section style={{ margin: "12px 0 0" }}>
            {attachments.map((file, i) => {
              const size = formatBytes(file.bytes)
              return (
                <Text key={i} style={{ ...STYLES.body, margin: i === 0 ? 0 : "8px 0 0" }}>
                  <Link href={file.url} style={STYLES.link}>
                    {file.fileName || "Download file"}
                  </Link>
                  {size ? (
                    <span style={{ color: "#9ca3af" }}> &middot; {size}</span>
                  ) : null}
                </Text>
              )
            })}
          </Section>
        </>
      )}

      {carts?.length ? <OpenCartsBlock carts={carts} /> : null}

      <Hr style={STYLES.divider} />

      <Text style={{ ...STYLES.meta, margin: "0 0 4px" }}>
        <strong style={{ color: NAVY }}>Origin:</strong>{" "}
        {submission.sourceOrigin || "Unknown"}
      </Text>
      <Text style={{ ...STYLES.meta, margin: "0 0 4px" }}>
        <strong style={{ color: NAVY }}>IP:</strong>{" "}
        {submission.sourceIp || "Unknown"}
      </Text>
      <Text style={STYLES.meta}>
        <strong style={{ color: NAVY }}>User agent:</strong>{" "}
        {submission.userAgent || "Unknown"}
      </Text>
    </Base>
  )
}

ContactSubmissionEmail.PreviewProps = {
  submission: {
    id: "01HTESTSUBMISSIONID",
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: "0412 345 678",
    neededBy: "2026-12-11",
    subject: "Order question",
    message: "Hi team,\nI need help with my latest order.",
    sourceOrigin: "https://www.scprints.com.au",
    sourceIp: "203.0.113.10",
    userAgent: "Mozilla/5.0",
    attachments: [
      {
        url: "https://example.com/contact-team-logo.ai",
        fileName: "team-logo.ai",
        mimeType: "application/postscript",
        bytes: 2_400_000,
      },
      {
        url: "https://example.com/contact-back-print.png",
        fileName: "back-print.png",
        mimeType: "image/png",
        bytes: 850_000,
      },
    ],
  },
  preview: "A new contact form submission was received.",
} as ContactSubmissionEmailProps

export default ContactSubmissionEmail
