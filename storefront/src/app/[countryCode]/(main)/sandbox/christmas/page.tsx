import { Metadata } from "next"

import LocalizedClientLink from "@modules/common/components/localized-client-link"
import ChristmasCastSheet from "@modules/themes/christmas/cast-sheet"

export const metadata: Metadata = {
  title: "Christmas cast",
  description: "Review sheet of every Christmas theme mascot.",
  robots: { index: false, follow: false },
}

/**
 * Owner review page for the Christmas mascots. Shows the whole cast at
 * 240px regardless of the active theme (it's a lab page, not a decoration),
 * so the artwork is imported statically here — nothing else links to it.
 */
export default function ChristmasSandboxPage() {
  return (
    <div className="content-container py-12">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ui-fg-muted">
        <LocalizedClientLink href="/sandbox" className="hover:underline">
          Animation Lab
        </LocalizedClientLink>{" "}
        / Christmas cast
      </p>
      <h1 className="page-title-marketing mt-3">Christmas mascots</h1>
      <p className="mt-3 max-w-2xl text-base text-ui-fg-subtle">
        Every mascot in the Christmas theme at 240px. Same manga ink + cel paint
        style as the Halloween cast, with an Australian summer twist. Drop one on
        any page with{" "}
        <code className="text-sm">{'<SeasonalMascot christmas="…" size={…} />'}</code>.
        Animations are 2–3 frame holds and switch off under reduced motion.
      </p>
      <div className="mt-10">
        <ChristmasCastSheet />
      </div>
    </div>
  )
}
