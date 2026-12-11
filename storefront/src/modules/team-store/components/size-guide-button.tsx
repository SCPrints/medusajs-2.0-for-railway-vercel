"use client"

import Modal from "@modules/common/components/modal"
import type { SizeGuideMetadata } from "@modules/products/components/size-guide"
import { useState } from "react"
import { ownDomainImageUrl } from "@lib/util/catalog-image-url"

/**
 * A store item's measurements in a popup. The card is too narrow to read a
 * six-column table in, so the table opens full width in large, dark type.
 */
export default function SizeGuideButton({ guide, title }: { guide: SizeGuideMetadata | null; title: string }) {
  const [open, setOpen] = useState(false)
  if (!guide) return null
  const images = guide.images ?? []
  const tips = guide.tips ?? []

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 rounded-md border border-(--brand-primary) px-4 text-sm font-semibold text-(--brand-primary)"
        data-testid="size-guide-button"
      >
        Size guide and measurements
      </button>
      <Modal isOpen={open} close={() => setOpen(false)} size="large" data-testid="size-guide-modal">
        <Modal.Title>{title}: size guide</Modal.Title>
        {/* Not a flex column: its children would shrink (the table's sideways-scroll box first) and cut rows off instead of this box scrolling. */}
        <div className="mt-4 min-h-0 space-y-5 overflow-y-auto text-ui-fg-base">
          {guide.table ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left tabular-nums">
                <thead>
                  <tr className="border-b-2 border-ui-border-strong align-bottom">
                    {guide.table.header.map((cell, i) => (
                      <th key={i} className="px-0.5 py-2 text-xs font-semibold tablet:px-4 tablet:text-base">
                        {cell}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {guide.table.rows.map((row, ri) => (
                    <tr key={ri} className="border-b border-ui-border-base odd:bg-ui-bg-subtle">
                      {row.map((cell, ci) => (
                        <td key={ci} className={`whitespace-nowrap px-0.5 py-2 text-sm tablet:px-4 tablet:text-lg ${ci === 0 ? "font-bold" : ""}`}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <div className="flex flex-col items-center gap-4 tablet:flex-row tablet:items-start">
            {images.map((url) => (
              // A supplier's chart picture is the whole guide, so it gets the full width; a measuring diagram sits beside the tips.
              // eslint-disable-next-line @next/next/no-img-element
              <img key={url} src={ownDomainImageUrl(url, 1080)} alt={`${title} size chart`} className={guide.table ? "w-44 shrink-0 tablet:w-52" : "w-full"} />
            ))}
            {tips.length ? (
              <ul className="list-disc space-y-2 pl-5 text-sm tablet:text-base">
                {tips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
        <div className="mt-4">
          <Modal.Footer>
            <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-md bg-(--brand-primary) px-6 font-semibold text-white">
              Close
            </button>
          </Modal.Footer>
        </div>
      </Modal>
    </>
  )
}
