"use client"

import ArtworkCheckBadge from "./artwork-check-badge"
import { loadStudioFontSheet } from "../lib/studio-fonts"
import { ChangeEvent, memo, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useParams } from "next/navigation"

/** dataTransfer type for dragging an artwork tile onto the garment canvas. */
export const ARTWORK_DRAG_TYPE = "application/x-scp-artwork"

// Free Google Fonts curated for apparel/print work. Each entry pairs the
// CSS family name (used by Fabric IText) with a Google Fonts URL family
// id. "Arial" is the safe fallback that needs no remote load.
const TEXT_FONT_OPTIONS: Array<{ label: string; family: string }> = [
  { label: "Arial (system)", family: "Arial" },
  { label: "Inter", family: "Inter" },
  { label: "Oswald", family: "Oswald" },
  { label: "Bebas Neue", family: "Bebas Neue" },
  { label: "Anton", family: "Anton" },
  { label: "Playfair Display", family: "Playfair Display" },
  { label: "Pacifico", family: "Pacifico" },
]

const TEXT_COLOR_SWATCHES = [
  "#111827", // ink black
  "#ffffff", // white
  "#FF2E63", // SC Prints brand pink
  "#e11d48", // red
  "#1d4ed8", // royal blue
  "#0f766e", // teal
  "#f59e0b", // amber
  "#22c55e", // green
]


type InputPanelProps = {
  onUploadFile: (file: File) => Promise<void>
  uploads: Array<{ id: string; name: string; previewUrl: string; type: string; sourceScale?: number }>
  onReuseUpload: (uploadId: string) => Promise<void>
  onAddText: (input: { text: string; color: string; fontFamily: string; letterSpacing: number }) => void
  onAddCurvedText: (input: { text: string; color: string; radius: number }) => void
  onRemoveSelectedImage: () => void
  canRemoveImage: boolean
  /** When provided, each upload tile shows a bin icon that removes it from "My uploads" after confirmation. */
  onDeleteUpload?: (uploadId: string) => void
  /**
   * Designs the customer has already attached to other cart line items
   * (typically via the bundle wizard). When supplied, the panel surfaces a
   * "From your cart" section that lets the customer drop an existing
   * artwork onto this view without re-uploading. Resolves the URL → file
   * via `onAddCartDesign` so the rest of the upload pipeline (EXIF
   * normalisation, MinIO archive, canvas add) is reused unchanged.
   */
  cartDesigns?: Array<{ id: string; name: string; url: string }>
  onAddCartDesign?: (design: { id: string; name: string; url: string }) => Promise<void>
  /**
   * When false, the panel hides the uploader, "My uploads", and Remove button
   * behind a placeholder telling the customer which wizard step to finish
   * first. When undefined, the panel is fully enabled (back-compat for the
   * standalone /customizer route).
   */
  enabled?: boolean
  /** Optional copy shown in the placeholder when `enabled` is false. */
  disabledMessage?: { title: string; body: string }
  /**
   * When the canvas selection is a text layer, the parent passes a snapshot
   * here so the panel swaps into "edit" mode — the text input, font, colour
   * and swatches mutate the live object via `onUpdateSelectedText` instead
   * of staging a new layer. Clearing the canvas selection (or selecting a
   * non-text layer) sets this back to null and the panel returns to the
   * add-text flow.
   */
  selectedText?: {
    id: string
    text: string
    color: string
    fontFamily: string
    letterSpacing: number
  } | null
  onUpdateSelectedText?: (patch: Partial<{ text: string; color: string; fontFamily: string; letterSpacing: number }>) => void
  /** Drops the canvas selection so the panel returns to add-text mode. */
  onDeselectText?: () => void
  /** New text starts white on a dark garment (black text on a black tee is invisible). */
  darkGarment?: boolean
  className?: string
}

function InputPanel({
  onUploadFile,
  uploads,
  onReuseUpload,
  onAddText,
  onRemoveSelectedImage,
  canRemoveImage,
  onDeleteUpload,
  cartDesigns,
  onAddCartDesign,
  enabled = true,
  disabledMessage,
  selectedText,
  onUpdateSelectedText,
  onDeselectText,
  darkGarment = false,
  className,
}: InputPanelProps) {
  const [text, setText] = useState("")
  const [fontFamily, setFontFamily] = useState("Inter")
  const defaultColor = darkGarment ? "#FFFFFF" : "#111827"
  const [color, setColor] = useState(defaultColor)
  // Follow the garment until the customer picks a colour themselves.
  const colorPicked = useRef(false)
  useEffect(() => {
    if (!colorPicked.current && !selectedText) setColor(defaultColor)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultColor])
  const [addingText, setAddingText] = useState(false)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const { countryCode } = useParams() as { countryCode?: string }
  const [addingCartDesignId, setAddingCartDesignId] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)

  const isEditingText = !!selectedText
  const lastSyncedTextId = useRef<string | null>(null)

  // When the canvas selection changes to a different text layer, mirror its
  // current attributes into the panel inputs so the controls show what the
  // customer is actually editing. We key off the layer id so live edits
  // dispatched from this panel don't stomp the typed-in value mid-stroke.
  useEffect(() => {
    if (selectedText && selectedText.id !== lastSyncedTextId.current) {
      setText(selectedText.text)
      setFontFamily(selectedText.fontFamily || "Inter")
      setColor(selectedText.color || "#111827")
      lastSyncedTextId.current = selectedText.id
    } else if (selectedText) {
      // Same layer, text typed straight onto the garment: show it, or the next
      // keystroke here would overwrite it. Typing here sets both to the same value.
      setText(selectedText.text)
    } else {
      lastSyncedTextId.current = null
      // Returning to "add" mode (deselected): clear the field so the next add
      // starts blank instead of re-using the just-edited text (which would add
      // a duplicate layer if "Add text to design" is tapped again).
      setText("")
    }
  }, [selectedText])

  const applyColor = (next: string) => {
    if (!isEditingText) colorPicked.current = true
    setColor(next)
    if (isEditingText) onUpdateSelectedText?.({ color: next })
  }

  const applyFontFamily = async (next: string) => {
    setFontFamily(next)
    if (!isEditingText) return
    if (typeof document !== "undefined" && (document as any).fonts?.load) {
      try {
        await (document as any).fonts.load(`16px "${next}"`)
      } catch {
        // Non-fatal — fall through and let Fabric repaint with the fallback.
      }
    }
    onUpdateSelectedText?.({ fontFamily: next })
  }

  const applyText = (next: string) => {
    setText(next)
    if (isEditingText) onUpdateSelectedText?.({ text: next })
  }

  // Load the curated Google Fonts once per page lifetime so the canvas can
  // actually render the chosen family. Idempotent — re-mounting InputPanel
  // doesn't duplicate the <link>.
  useEffect(() => {
    void loadStudioFontSheet()
  }, [])

  const handleAddTextClick = async () => {
    const trimmed = text.trim()
    if (!trimmed) return
    setAddingText(true)
    try {
      // Wait for the chosen webfont to be ready before handing the text to
      // Fabric — IText draws once to the canvas, so a missing font at draw
      // time would lock in the fallback and the customer's selection is
      // silently ignored. `document.fonts.load` returns immediately for
      // system fonts (Arial) and for already-loaded webfonts.
      if (typeof document !== "undefined" && (document as any).fonts?.load) {
        try {
          // The stylesheet must have arrived first, or fonts.load finds no such font and resolves at once.
          await loadStudioFontSheet()
          await (document as any).fonts.load(`16px "${fontFamily}"`)
        } catch {
          // Non-fatal — fall through and let Fabric draw with whatever's
          // available rather than blocking the customer entirely.
        }
      }
      onAddText({ text: trimmed, color, fontFamily, letterSpacing: 0 })
      // Clear the field after adding so a second tap doesn't duplicate the
      // text. If the new layer auto-selects, the selection effect repopulates
      // it for editing; otherwise it stays blank for the next add.
      setText("")
    } finally {
      setAddingText(false)
    }
  }

  const handleCartDesignClick = async (design: { id: string; name: string; url: string }) => {
    if (!onAddCartDesign) return
    setAddingCartDesignId(design.id)
    try {
      await onAddCartDesign(design)
    } finally {
      setAddingCartDesignId(null)
    }
  }

  const onFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }

    setIsUploading(true)
    try {
      await onUploadFile(file)
    } finally {
      setIsUploading(false)
      event.target.value = ""
    }
  }

  return (
    <div
      className={`space-y-4 rounded-xl border border-ui-border-base bg-ui-bg-base p-4 ${className ?? ""}`}
    >
      <div>
        <h3 className="text-sm font-semibold text-ui-fg-base">Add to design</h3>
        <p className="mt-1 text-xs text-ui-fg-subtle">Upload art and text.</p>
      </div>

      {!enabled ? (
        <div className="rounded-lg border border-dashed border-ui-border-base p-3">
          <p className="text-xs font-semibold text-ui-fg-base">
            {disabledMessage?.title ?? "Customize first"}
          </p>
          <p className="mt-1 text-xs text-ui-fg-subtle">
            {disabledMessage?.body ??
              "Pick your colour and print location above to get started."}
          </p>
        </div>
      ) : null}

      {enabled && cartDesigns !== undefined && cartDesigns.length === 0 ? (
        <p className="text-[11px] text-ui-fg-muted">
          No cart designs yet — add a customized item to your cart first to reuse its artwork here.
        </p>
      ) : null}

      {enabled && cartDesigns && cartDesigns.length > 0 && onAddCartDesign ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-ui-fg-subtle">From your cart</label>
            <span className="text-[11px] text-ui-fg-subtle">Reuse without uploading</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {cartDesigns.map((design) => {
              const busy = addingCartDesignId === design.id
              return (
                <button
                  key={design.id}
                  type="button"
                  onClick={() => handleCartDesignClick(design)}
                  disabled={Boolean(addingCartDesignId)}
                  className="group relative block overflow-hidden rounded-md border border-ui-border-base bg-ui-bg-subtle text-left hover:border-ui-fg-subtle disabled:opacity-50"
                  title={`Add ${design.name} to this view`}
                >
                  <div className="aspect-square w-full overflow-hidden bg-white">
                    <img src={design.url} alt={design.name} className="h-full w-full object-contain" />
                  </div>
                  <p className="truncate px-1.5 py-1 text-[11px] text-ui-fg-subtle group-hover:text-ui-fg-base">
                    {busy ? "Adding…" : design.name}
                  </p>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {enabled ? (
        <div className="space-y-2">
          <p className="text-xs font-medium text-ui-fg-subtle">
            Image uploader (PNG/JPG/SVG)
          </p>
          {/*
            Wrap the native file input in a styled label so the browser's
            "No file chosen" hover tooltip (which used to bleed across the
            wizard sidebar) is replaced with a meaningful title, and the
            raw input chrome is hidden behind a button + filename pair.
          */}
          <label
            aria-busy={isUploading}
            className={`flex w-full items-center gap-3 rounded-md border border-ui-border-base bg-ui-bg-base px-3 py-2 text-sm transition ${
              isUploading
                ? "cursor-wait opacity-70"
                : "cursor-pointer hover:bg-ui-bg-subtle"
            }`}
            title="Upload a PNG, JPG, or SVG to add to your design"
          >
            <span className="inline-flex items-center gap-1.5 rounded-md border border-ui-border-base bg-ui-bg-subtle px-2.5 py-1 text-xs font-semibold text-ui-fg-base">
              {isUploading && (
                <span
                  aria-hidden
                  className="h-3 w-3 animate-spin rounded-full border-2 border-ui-border-strong border-t-transparent"
                />
              )}
              {isUploading ? "Uploading…" : "Choose file"}
            </span>
            <span className="truncate text-xs text-ui-fg-subtle">
              {isUploading ? "Please wait" : "PNG, JPG, or SVG"}
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/svg+xml"
              onChange={onFileChange}
              disabled={isUploading}
              data-artwork-upload-input
              className="sr-only"
              aria-label="Upload a PNG, JPG, or SVG to add to your design"
            />
          </label>
          {/* The contact form takes AI/EPS/PDF up to 20 MB; new tab keeps the design. */}
          <a
            href={`/${countryCode ?? "au"}/contact`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center text-[11px] text-ui-fg-subtle underline hover:text-ui-fg-base"
          >
            Only have an AI, EPS or PDF file? Send it to us through our contact form.
          </a>
        </div>
      ) : null}

      {enabled && uploads.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-ui-fg-subtle">Your artwork</label>
            <span className="text-[11px] text-ui-fg-subtle">Tap, or drag onto the garment</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {uploads.map((upload) => {
              return (
                <div
                  key={upload.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(ARTWORK_DRAG_TYPE, upload.id)
                    e.dataTransfer.effectAllowed = "copy"
                  }}
                  className="group relative cursor-grab rounded-md border border-ui-border-base bg-ui-bg-subtle hover:border-ui-fg-subtle active:cursor-grabbing"
                >
                  <button
                    type="button"
                    onClick={() => onReuseUpload(upload.id)}
                    className="block w-full overflow-hidden rounded-md text-left"
                    title={`Add ${upload.name} to this view`}
                  >
                    <div className="aspect-square w-full overflow-hidden">
                      <img src={upload.previewUrl} alt={upload.name} className="h-full w-full object-cover" />
                    </div>
                    <p className="truncate px-1.5 py-1 text-[11px] text-ui-fg-subtle group-hover:text-ui-fg-base">
                      {upload.name}
                    </p>
                    <ArtworkCheckBadge url={upload.previewUrl} mimeType={upload.type} sourceScale={upload.sourceScale} />
                  </button>

                  {onDeleteUpload ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setPendingDeleteId(upload.id)
                      }}
                      aria-label={`Delete ${upload.name} from My uploads`}
                      title="Delete from My uploads"
                      className="absolute -right-1.5 -top-1.5 z-10 inline-flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white shadow-md ring-2 ring-white transition-colors hover:bg-rose-700"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width="13"
                        height="13"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                      >
                        <path d="M3 6h18" />
                        <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                        <path d="M10 11v6" />
                        <path d="M14 11v6" />
                      </svg>
                    </button>
                  ) : null}

                </div>
              )
            })}
          </div>
        </div>
      ) : null}

      {enabled && pendingDeleteId && onDeleteUpload && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-1000 flex items-center justify-center bg-black/40 p-4"
              role="dialog"
              aria-modal
              aria-label="Confirm delete upload"
              onClick={(e) => {
                if (e.target === e.currentTarget) setPendingDeleteId(null)
              }}
            >
              <div className="w-[min(22rem,90vw)] space-y-3 rounded-xl border border-ui-border-base bg-ui-bg-base p-4 text-center shadow-2xl">
                <p className="text-sm font-semibold text-ui-fg-base">Delete this upload?</p>
                <p className="text-xs text-ui-fg-subtle">
                  It will be removed from your <span className="font-medium">My uploads</span> list.
                  Designs already placed on the canvas stay put.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDeleteId(null)}
                    className="flex-1 rounded-md border border-ui-border-base bg-ui-bg-base px-3 py-2 text-sm text-ui-fg-base hover:bg-ui-bg-subtle"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteUpload(pendingDeleteId)
                      setPendingDeleteId(null)
                    }}
                    className="flex-1 rounded-md bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}

      {enabled ? (
        <button
          type="button"
          className="w-full rounded-md border border-rose-200 bg-rose-50/80 px-3 py-2 text-sm text-rose-900 hover:bg-rose-100 disabled:opacity-50"
          onClick={onRemoveSelectedImage}
          disabled={!canRemoveImage}
          title={
            canRemoveImage
              ? "Remove the currently selected layer from the canvas"
              : "Select a layer (click on it in the preview) first"
          }
        >
          Remove selected
        </button>
      ) : null}

      {enabled ? (
        <div
          className={`space-y-2 rounded-lg border p-3 ${
            isEditingText
              ? "border-rose-300 bg-rose-50/40"
              : "border-ui-border-base"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-ui-fg-subtle">
              {isEditingText ? "Edit text" : "Add text"}
            </p>
            <span className="text-[11px] text-ui-fg-subtle">
              {isEditingText ? "Changes apply live" : "Type, style, drop on artwork"}
            </span>
          </div>

          <label className="block">
            <span className="sr-only">{isEditingText ? "Text to edit" : "Text to add"}</span>
            <input
              type="text"
              value={text}
              onChange={(e) => applyText(e.target.value)}
              placeholder="Your text"
              maxLength={120}
              className="w-full rounded-md border border-ui-border-base bg-ui-bg-base px-3 py-2 text-sm text-ui-fg-base placeholder:text-ui-fg-muted focus:border-ui-fg-base focus:outline-hidden focus:ring-1 focus:ring-ui-fg-base"
              style={{ fontFamily: `"${fontFamily}", sans-serif` }}
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ui-fg-subtle">
                Font
              </span>
              <select
                value={fontFamily}
                onChange={(e) => applyFontFamily(e.target.value)}
                className="w-full rounded-md border border-ui-border-base bg-ui-bg-base px-2 py-1.5 text-sm text-ui-fg-base focus:border-ui-fg-base focus:outline-hidden focus:ring-1 focus:ring-ui-fg-base"
                style={{ fontFamily: `"${fontFamily}", sans-serif` }}
              >
                {TEXT_FONT_OPTIONS.map((font) => (
                  <option
                    key={font.family}
                    value={font.family}
                    style={{ fontFamily: `"${font.family}", sans-serif` }}
                  >
                    {font.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ui-fg-subtle">
                Colour
              </span>
              <div className="flex items-center gap-2 rounded-md border border-ui-border-base bg-ui-bg-base px-2 py-1.5">
                <input
                  type="color"
                  value={color}
                  onChange={(e) => applyColor(e.target.value)}
                  aria-label="Pick a custom text colour"
                  className="h-6 w-8 cursor-pointer rounded-sm border border-ui-border-base bg-transparent p-0"
                />
                <span className="font-mono text-xs uppercase text-ui-fg-subtle">{color}</span>
              </div>
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {TEXT_COLOR_SWATCHES.map((swatch) => {
              const isActive = swatch.toLowerCase() === color.toLowerCase()
              return (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => applyColor(swatch)}
                  aria-label={`Use ${swatch}`}
                  title={swatch}
                  className={`h-11 w-11 small:h-6 small:w-6 rounded-full border transition-transform hover:scale-110 ${
                    isActive
                      ? "border-ui-fg-base ring-2 ring-ui-fg-base ring-offset-1"
                      : "border-ui-border-base"
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              )
            })}
          </div>

          {/* Dark behind the text on a dark garment, so the preview looks like the shirt. */}
          <div
            className={`rounded-md border border-dashed border-ui-border-base px-3 py-2 ${
              darkGarment ? "bg-gray-800" : "bg-ui-bg-base"
            }`}
          >
            <p className={`text-[11px] uppercase tracking-wide ${darkGarment ? "text-gray-300" : "text-ui-fg-muted"}`}>
              Preview
            </p>
            <p
              className="mt-0.5 truncate text-lg leading-tight"
              style={{ fontFamily: `"${fontFamily}", sans-serif`, color }}
            >
              {text.trim() || "Your text"}
            </p>
          </div>

          {isEditingText ? (
            <button
              type="button"
              onClick={() => onDeselectText?.()}
              className="w-full rounded-md border border-ui-border-base bg-ui-bg-base px-3 py-2 text-sm font-semibold text-ui-fg-base transition-colors hover:bg-ui-bg-subtle"
            >
              Done editing
            </button>
          ) : (
            <button
              type="button"
              onClick={handleAddTextClick}
              disabled={!text.trim() || addingText}
              className="w-full rounded-md bg-ui-fg-base px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-ui-fg-base-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {addingText ? "Adding…" : "Add text to design"}
            </button>
          )}
        </div>
      ) : null}
    </div>
  )
}

// Memoised: the parent stabilises every prop (handlers via latest-ref, the
// uploads + disabledMessage objects via useMemo), so this no longer re-renders
// on every canvas interaction while the customizer is open.
export default memo(InputPanel)
