import LocalizedClientLink from "@modules/common/components/localized-client-link"
import SectionHeader from "@modules/common/components/section-header"
import GuideCard from "@modules/guides/components/guide-card"
import { GUIDES } from "@modules/guides/guides"

// Home-page entry point for the guides. Shows the first three from the shared
// list; "All guides" leads to the full index.
export default function HomeGuidesRail() {
  return (
    <section className="content-container py-7 tablet:py-14">
      <SectionHeader
        eyebrow="Know before you order"
        title="Guides"
        action={
          <LocalizedClientLink
            href="/guides"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-brand! underline underline-offset-4"
          >
            All guides
          </LocalizedClientLink>
        }
      />
      {/* Phones: one swipeable row, so three guides don't cost three screens. */}
      <ul className="no-scrollbar -mx-6 flex snap-x snap-mandatory scroll-px-6 list-none gap-3 overflow-x-auto px-6 py-0 tablet:mx-0 tablet:grid tablet:grid-cols-2 tablet:gap-4 tablet:overflow-visible tablet:px-0 small:grid-cols-3">
        {GUIDES.slice(0, 3).map((guide) => (
          <li key={guide.slug} className="w-[78%] shrink-0 snap-start tablet:w-auto">
            <GuideCard
              guide={guide}
              sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 78vw"
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
