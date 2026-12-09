import { withWidgetBoundary } from "../../../components/widget-error-boundary"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Badge, Button, Container, Heading, Input, Text, toast, usePrompt } from "@medusajs/ui"
import { useMemo, useState } from "react"

import { HelpTooltip } from "../../../components/reports/help-tooltip"
import { SIDE_LABELS } from "../../../../lib/print-profile"
import {
  VECTORIZATION_FEE_PRESETS,
  isVectorizationFeeLine,
  lineRequestsVectorization,
} from "../../../../lib/vectorization-fee"

type Line = {
  id: string
  product_title?: string | null
  variant_title?: string | null
  title?: string | null
  unit_price?: number | null
  metadata?: Record<string, unknown> | null
}

type OriginalFile = { fileName?: string; sides?: string[] }

function lineLabel(line: Line): string {
  const product = line.product_title || line.title || "Custom design"
  return line.variant_title ? `${product} · ${line.variant_title}` : product
}

/** The customer's uploaded files on a line, e.g. "Back: logo.png". */
function artworkFiles(line: Line): string[] {
  const files = (line.metadata?.customizerDesign as { customerOriginalFiles?: OriginalFile[] } | undefined)
    ?.customerOriginalFiles
  if (!Array.isArray(files)) return []
  return files
    .filter((f) => f?.fileName)
    .map((f) => {
      const sides = (f.sides ?? []).map((s) => SIDE_LABELS[s] ?? s).join(", ")
      return sides ? `${sides}: ${f.fileName}` : String(f.fileName)
    })
}

const OrderVectorizationFlagWidget = ({ data }: DetailWidgetProps<AdminOrder>) => {
  const prompt = usePrompt()
  const [busy, setBusy] = useState(false)
  const [custom, setCustom] = useState("")
  const items = (data?.items ?? []) as unknown as Line[]
  const flaggedLines = useMemo(() => items.filter(lineRequestsVectorization), [items])
  const feeLine = items.find(isVectorizationFeeLine)

  if (!flaggedLines.length || !data?.id) {
    return null
  }

  const addFee = async (amount: number, label?: string) => {
    if (!(amount >= 1)) {
      toast.error("Enter the fee in dollars (inc GST).")
      return
    }
    const ok = await prompt({
      title: `Add a $${amount.toFixed(2)} vectorization fee?`,
      description:
        "It goes on the order as its own line and the order then shows that amount owing. Nothing is sent to the customer: send them a payment link from Invoice & payment.",
      confirmText: "Add fee",
      cancelText: "Cancel",
    })
    if (!ok) return
    setBusy(true)
    try {
      const res = await fetch(`/admin/orders/${data.id}/vectorization-fee`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount, label }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.message ?? `HTTP ${res.status}`)
      toast.success(`Vectorization fee of $${amount.toFixed(2)} added.`)
      window.location.reload()
    } catch (err: any) {
      toast.error(err?.message ?? "Couldn't add the fee.")
      setBusy(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-start justify-between gap-3 px-6 py-4">
        <div>
          <Heading level="h2" className="flex items-center">
            Vectorization requested
            <HelpTooltip
              text={{
                title: "Vectorization requested",
                body: "The customer's artwork was too low-resolution for its print size (under 150 DPI in the Studio) and they chose \"Add vectorization to my order\" instead of uploading a better file.",
                bullets: [
                  "They were told artwork edits are paid: quick fixes from $30, a full redraw $80, custom work $100/hr quoted first. Checkout did NOT charge it.",
                  "Add the fee with the buttons below, then send a payment link for the balance from Invoice & payment.",
                  "Redraw or upscale the artwork before the job goes to print.",
                ],
              }}
            />
          </Heading>
          <Text size="small" className="text-ui-fg-subtle mt-1">
            {feeLine
              ? "Fee is on the order. Redraw or upscale the artwork before it goes to print, and collect the balance if it isn't paid yet."
              : "The artwork is too low-resolution to print sharp, and the customer asked us to redraw it. 1) Add the fee (not charged at checkout). 2) Send a payment link for it. 3) Redraw before print."}
          </Text>
        </div>
        {feeLine ? (
          <Badge color="green">Fee added{feeLine.unit_price != null ? ` · $${Number(feeLine.unit_price).toFixed(2)}` : ""}</Badge>
        ) : (
          <Badge color="orange">Action needed</Badge>
        )}
      </div>
      <div className="px-6 py-4 flex flex-col gap-y-3">
        <ul className="list-none p-0 m-0 flex flex-col gap-y-2">
          {flaggedLines.map((line) => (
            <li key={line.id} className="rounded-md bg-ui-bg-subtle px-3 py-2">
              <Text size="small" weight="plus">
                {lineLabel(line)}
              </Text>
              {artworkFiles(line).map((f) => (
                <Text key={f} size="xsmall" className="text-ui-fg-subtle">
                  Artwork to redraw · {f}
                </Text>
              ))}
            </li>
          ))}
        </ul>
        {feeLine ? null : (
          <div className="flex flex-wrap items-center gap-2">
            {VECTORIZATION_FEE_PRESETS.map((p) => (
              <Button key={p.label} size="small" variant="secondary" disabled={busy} onClick={() => addFee(p.amount, p.label)}>
                Add {p.label} ${p.amount}
              </Button>
            ))}
            <Input
              size="small"
              type="number"
              min={1}
              step="0.01"
              placeholder="Other $"
              className="w-28"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
            <Button size="small" variant="secondary" disabled={busy || !custom} onClick={() => addFee(Number(custom))}>
              Add fee
            </Button>
          </div>
        )}
      </div>
    </Container>
  )
}

export default withWidgetBoundary(OrderVectorizationFlagWidget, "order-vectorization-flag")
