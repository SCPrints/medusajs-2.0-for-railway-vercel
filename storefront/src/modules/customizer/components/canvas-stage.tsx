"use client"

import { tagZoomStyle as TAG_ZOOM_CSS } from "@modules/customizer/lib/print-geometry"
import { isGenericGarmentBackUrl } from "@modules/products/lib/variant-options"
import { RenderPlacement } from "@modules/customizer/lib/types"
import { memo, RefObject, useEffect, useMemo, useState } from "react"

type CanvasStageProps = {
  garmentImage: string | null
  /**
   * Ordered alternates tried (in order) when `garmentImage` fails to load — a
   * supplier's colour-specific shot can 404 (the AS Colour CDN rotates per-colour
   * files) while the generic front/main shot is still live. Lets the canvas show
   * a working garment instead of a blank placeholder.
   */
  garmentImageFallbacks?: string[]
  garmentTitle: string | null
  /** Included in the image key so front/back swaps remount even if URLs match. */
  printSideKey?: string
  printArea: RenderPlacement
  outOfBoundsWarning: string | null
  dpiWarning: string | null
  /** Screen-print oversize notice — same slot as the DPI warning. */
  sizeWarning?: string | null
  /** Empty mount node; parent creates the canvas imperatively so Fabric can wrap the canvas without breaking React’s sibling tree. */
  fabricContainerRef: RefObject<HTMLDivElement | null>
  /** Hex colour sampled from the variant photo, used to tint the sleeve placeholder line drawing. */
  tintColor?: string | null
  /**
   * Sizing classes for the canvas frame. Default fills the column width at a
   * 4:5 aspect. The full-screen studio passes a height-bound variant so the
   * whole garment fits the tall column instead of overflowing (and being
   * clipped) at the bottom.
   */
  frameClassName?: string
  /** Garment size the mockup is drawn at (e.g. "M"); shows a small caption when set. */
  previewSize?: string | null
}

function CanvasStage({
  garmentImage,
  garmentImageFallbacks = [],
  garmentTitle,
  printSideKey = "front",
  outOfBoundsWarning,
  dpiWarning,
  sizeWarning = null,
  fabricContainerRef,
  tintColor,
  frameClassName = "aspect-4/5 w-full rounded-2xl border border-ui-border-base bg-ui-bg-subtle",
  previewSize = null,
}: CanvasStageProps) {
  // The mockup URL can be dead (supplier CDN rotated the file, R2 object GC'd).
  // Rather than drop straight to the blank placeholder, walk an ordered list of
  // candidates — the colour-specific shot first, then generic/working fallbacks —
  // advancing on each load error. Only show the placeholder once every candidate
  // has failed. Reset to the top of the list whenever the garment or side changes.
  const candidates = useMemo(
    () =>
      [garmentImage, ...garmentImageFallbacks].filter(
        (u): u is string => typeof u === "string" && u.length > 0
      ),
    [garmentImage, garmentImageFallbacks]
  )
  const [srcIndex, setSrcIndex] = useState(0)
  useEffect(() => {
    setSrcIndex(0)
  }, [garmentImage, printSideKey])
  const effectiveSrc = candidates[srcIndex] ?? null
  const handleImgError = () => setSrcIndex((i) => i + 1)
  const showPhoto = Boolean(effectiveSrc)
  // Sleeve placeholders are line drawings on white. When we have a sampled
  // variant colour, paint the body by laying the colour behind the image and
  // multiplying — dark line work stays dark, white body picks up the colour.
  const isSleeveView = printSideKey === "left_sleeve" || printSideKey === "right_sleeve"
  // Generic back photo (supplier has no back photo) — arrives already in the garment colour.
  const isGenericBack = printSideKey === "back" && isGenericGarmentBackUrl(effectiveSrc)
  const applySleeveTint = isSleeveView && Boolean(tintColor)

  // Pre-compute whether the tint is dark; on dark colours the multiply blend
  // hides the (already-dark) line work, so we invert the SVG and use a
  // "lighten" blend instead — lines become bright while the body still picks
  // up the tint colour.
  const isDarkTint = (() => {
    if (!tintColor) return false
    const m = /^#?([0-9a-f]{6})$/i.exec(tintColor)
    if (!m) return false
    const v = parseInt(m[1], 16)
    const r = (v >> 16) & 0xff
    const g = (v >> 8) & 0xff
    const b = v & 0xff
    // Rec.709 luminance, normalised 0..1
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
    return lum < 0.4
  })()
  // Tag prints sit at the inner-back of the collar. We don't have separate tag
  // photography per colour, so zoom into the neck area of the variant's
  // primary photo. transform-origin is the focal point (top-centre of the tee).
  const isTagView = printSideKey === "printed_tag"
  // Right-sleeve view shares the left-sleeve placeholder, mirrored.
  const isRightSleeveView = printSideKey === "right_sleeve"
  const transform = isTagView
    ? TAG_ZOOM_CSS.transform
    : isRightSleeveView
    ? "scaleX(-1)"
    : undefined
  const tagZoomStyle = transform
    ? {
        transform,
        transformOrigin: isTagView ? TAG_ZOOM_CSS.transformOrigin : "center",
      }
    : undefined

  return (
    <div className={`relative overflow-hidden ${frameClassName}`}>
      {showPhoto ? (
        <>
          {applySleeveTint ? (
            // The colour backdrop is masked by the same sleeve SVG so it only
            // fills the sleeve silhouette, not the whole canvas. Combined with
            // the multiply blend on the <img> above, white sleeve body picks up
            // the colour while the dark line work stays dark.
            <div
              className="absolute inset-0"
              style={{
                backgroundColor: tintColor ?? "transparent",
                WebkitMaskImage: `url(${effectiveSrc})`,
                maskImage: `url(${effectiveSrc})`,
                WebkitMaskRepeat: "no-repeat",
                maskRepeat: "no-repeat",
                WebkitMaskSize: "cover",
                maskSize: "cover",
                WebkitMaskPosition: "center",
                maskPosition: "center",
                transform: isRightSleeveView ? "scaleX(-1)" : undefined,
              }}
              aria-hidden
            />
          ) : null}
          {/* Native <img>: garment URLs come from variant metadata / many CDNs and may not match
              next/image remotePatterns; using next/image here caused render errors caught by PDP boundary. */}
          <img
            key={`${printSideKey}-${srcIndex}-${effectiveSrc}`}
            src={effectiveSrc!}
            alt={garmentTitle ?? "Garment"}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 ease-out"
            draggable={false}
            onError={handleImgError}
            style={
              applySleeveTint
                ? {
                    ...(tagZoomStyle ?? {}),
                    mixBlendMode: isDarkTint ? "lighten" : "multiply",
                    filter: isDarkTint ? "invert(1)" : undefined,
                  }
                : tagZoomStyle
            }
          />
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-sm text-ui-fg-subtle">
          No garment image available. You can still design and export artwork.
        </div>
      )}

      {/*
        Sleeve view uses a generic line-drawing placeholder (we don't have
        per-product sleeve photography). Without a label, customers read the
        minimal art as a broken canvas. Surface a small caption so it's clear
        the placeholder is intentional — your artwork still prints on the
        actual garment sleeve.
      */}
      {previewSize && !isSleeveView && !isGenericBack && showPhoto ? (
        <div
          className="pointer-events-none absolute bottom-1 right-1 rounded-md border border-ui-border-base px-1 py-0.5 text-[9px] font-medium text-ui-fg-subtle shadow-xs small:bottom-auto small:right-3 small:top-3 small:px-2 small:py-1 small:text-[11px] [@media(max-height:520px)]:max-small:hidden"
          aria-hidden
        >
          Preview shown on a size {previewSize}
        </div>
      ) : null}

      {isSleeveView && showPhoto ? (
        <div
          className="pointer-events-none absolute left-3 top-3 rounded-md border border-ui-border-base px-2 py-1 text-[11px] font-medium text-ui-fg-subtle shadow-xs"
          aria-hidden
        >
          Generic sleeve preview · artwork prints on the real garment
        </div>
      ) : null}

      {isGenericBack && showPhoto ? (
        <div
          className="pointer-events-none absolute left-3 top-3 rounded-md border border-ui-border-base px-2 py-1 text-[11px] font-medium text-ui-fg-subtle shadow-xs"
          aria-hidden
        >
          Generic back preview · artwork prints on the real garment
        </div>
      ) : null}

      <div
        ref={fabricContainerRef}
        className="absolute inset-0 h-full w-full touch-none"
        aria-hidden
        // The mockup scale is a Fabric viewport zoom set by the customizer
        // (mockupViewportTransform). A CSS scale here shrank the draggable
        // area to ~68% of the frame and pinned artwork above the hem.
      />

      {(outOfBoundsWarning || dpiWarning || sizeWarning) && (
        <div className="pointer-events-none absolute bottom-1 left-1 right-1 space-y-1 rounded-md bg-white/95 p-1 text-[10px] leading-tight shadow-sm small:bottom-3 small:left-3 small:right-3 small:p-2 small:text-xs small:leading-4">
          {/* The phone canvas is ~140 px wide: the full sentences spilled out of
              the frame and over its controls, so phones get a few words. */}
          {[
            { text: outOfBoundsWarning, short: "Moved back onto garment", colour: "text-rose-600" },
            { text: dpiWarning, short: "May print blurry", colour: "text-amber-700" },
            { text: sizeWarning, short: "Oversize: we'll quote it", colour: "text-amber-700" },
          ].map(({ text, short, colour }) =>
            text ? (
              <p key={short} className={colour}>
                <span className="small:hidden">{short}</span>
                <span className="hidden small:inline">{text}</span>
              </p>
            ) : null
          )}
        </div>
      )}
    </div>
  )
}

// Memoised: every prop is a primitive (compared by value) or a stable
// reference — printArea is useMemo'd and fabricContainerRef is a ref — so the
// garment <img> + tint computation no longer re-render on unrelated customizer
// state changes (layers, pricing, wizard step, DPI assessment, …).
export default memo(CanvasStage)
