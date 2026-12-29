import Image from "next/image"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { formatMonthDay, getSeasonalTheme } from "@lib/themes/config"
import {
  SeasonalCtaMascot,
  SeasonalHeroArt,
} from "@modules/themes/components/seasonal-decorations"

// Home hero (Dec 2026 redesign): headline, two buttons and ticks beside three
// real jobs from the studio. On phones and tablets the photos come first.
// The photos are copies in /public/images/home (not the lookbook, which rotates
// and can be edited away); swap a file and its caption to change one.

const PHOTOS = [
  {
    src: "/images/home/work-snip-society.jpg",
    caption: "Snip Society",
    alt: "Snip Society crest embroidered on a black jacket",
    frame: "small:row-span-2",
    sizes: "(min-width: 1440px) 380px, (min-width: 1024px) 27vw, 50vw",
  },
  {
    src: "/images/home/work-buota-lodge.jpg",
    caption: "Buota Lodge",
    alt: "Buota Lodge tees printed in four colours",
    frame: "order-first col-span-2 small:order-none small:col-span-1",
    sizes: "(min-width: 1440px) 380px, (min-width: 1024px) 27vw, 100vw",
  },
  {
    src: "/images/home/work-mag-boxing.jpg",
    caption: "M.A.G Boxing",
    alt: "M.A.G Boxing tees with a printed flag design",
    frame: "",
    sizes: "(min-width: 1440px) 380px, (min-width: 1024px) 27vw, 50vw",
  },
]

// Turnarounds match TURNAROUNDS in modules/decoration/lib/rush.
const TICKS = [
  "No minimum order",
  "Free design proof before we print",
  "DTF ships in 3–5 business days, embroidery and screen in 7–10",
  "10+ years printing in Sydney",
]

const CheckIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="mt-[3px] shrink-0 text-brand"
    aria-hidden
  >
    <path d="M20 6L9 17l-5-5" />
  </svg>
)

const HALLOWEEN_ORDER_BY = getSeasonalTheme("halloween")?.orderBy
const CHRISTMAS_ORDER_BY = getSeasonalTheme("christmas")?.orderBy

// Seasonal one-liners. Always in the static HTML, hidden unless the matching
// theme is on <html> (see `.theme-seasonal` in styles/themes.css), so they
// paint with the page — no client JS, no layout shift. The colour is
// !important because globals.css colours every rounded-full + text-xs chip
// with --brand-secondary (red on the dark pill at Christmas).
const SEASONAL_LINE_CLASS =
  "theme-seasonal mb-4 w-fit items-center gap-2 rounded-full bg-[rgb(var(--header-bg))] px-3.5 py-1.5 text-xs font-semibold text-[rgb(var(--seasonal-glow))]! phone:text-sm"

const BUTTON_CLASS =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border-2 px-2 text-[15px] font-semibold transition tablet:min-h-[52px] tablet:w-auto tablet:px-7 tablet:text-base"

export default function HomeHero() {
  return (
    <section className="relative overflow-hidden">
      <div className="relative mx-auto flex max-w-[1440px] flex-col-reverse gap-4 pb-6 tablet:gap-8 tablet:pb-10 small:grid small:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] small:items-center small:gap-12 small:px-10 small:py-9">
        <div className="px-[18px] tablet:px-6 small:px-0">
          {HALLOWEEN_ORDER_BY ? (
            <p className={SEASONAL_LINE_CLASS} data-season-show="halloween">
              Halloween merch? Order by {formatMonthDay(HALLOWEEN_ORDER_BY)} for
              delivery before the 31st.
            </p>
          ) : null}
          <p className={SEASONAL_LINE_CLASS} data-season-show="halloween-late">
            Happy Halloween from the SC Prints studio.
          </p>
          {CHRISTMAS_ORDER_BY ? (
            <p className={SEASONAL_LINE_CLASS} data-season-show="christmas">
              Christmas gear? Order by {formatMonthDay(CHRISTMAS_ORDER_BY)} for
              delivery before Christmas.
            </p>
          ) : null}
          <p className={SEASONAL_LINE_CLASS} data-season-show="christmas-late">
            Merry Christmas from the SC Prints studio.
          </p>

          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] tablet:text-xs tablet:tracking-[0.16em]">
            Custom apparel &amp; branded merch · Villawood, Sydney
          </p>

          <h1 className="mt-2 text-[28px] font-bold leading-[1.1] tracking-[-0.02em] text-(--brand-primary) tablet:text-4xl tablet:leading-[1.1] small:mt-3.5 small:text-[44px] small:leading-[1.08]">
            Custom printed gear for Sydney teams, clubs and brands.
          </h1>

          <p className="mt-4 hidden max-w-[46ch] text-[17px] leading-[1.55] text-ui-fg-subtle tablet:block">
            Screen print, DTF, embroidery and UV, done in our Villawood studio
            and shipped Australia-wide.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2.5 tablet:mt-6 tablet:flex tablet:gap-3">
            <LocalizedClientLink
              href="/store"
              className={`${BUTTON_CLASS} border-brand bg-brand text-white hover:brightness-110`}
            >
              Shop the range
              <span aria-hidden>→</span>
            </LocalizedClientLink>
            {/* `relative` wrapper anchors the seasonal mascot to the last button. */}
            <span className="relative flex">
              <LocalizedClientLink
                href="/contact"
                className={`${BUTTON_CLASS} border-(--brand-primary) bg-white text-(--brand-primary)! hover:bg-ui-bg-subtle`}
              >
                Get a quote
              </LocalizedClientLink>
              <SeasonalCtaMascot />
            </span>
          </div>

          <ul className="mt-3.5 flex list-none flex-col gap-1.5 p-0 tablet:mt-6 tablet:gap-2">
            {TICKS.map((tick) => (
              <li
                key={tick}
                className="flex items-start gap-2 text-[13px] text-ui-fg-base tablet:text-sm"
              >
                <CheckIcon />
                {tick}
              </li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-2 grid-rows-[196px_134px] gap-1 tablet:grid-rows-[280px_200px] small:grid-rows-[266px_266px] small:gap-3">
          {PHOTOS.map((photo) => (
            <figure
              key={photo.src}
              className={`relative overflow-hidden bg-ui-bg-subtle small:rounded-[14px] ${photo.frame}`}
            >
              <Image
                src={photo.src}
                alt={photo.alt}
                fill
                // The photos are the page's largest paint.
                priority
                quality={50}
                sizes={photo.sizes}
                className="object-cover"
              />
              <figcaption className="absolute bottom-1.5 left-1.5 rounded-md bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-(--brand-primary) small:bottom-2.5 small:left-2.5 small:px-2.5 small:py-1 small:text-xs">
                {photo.caption}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>

      {/* Seasonal decorations (lazy, theme-gated; renders nothing for classic).
          After the content so the corner pieces sit over the photos. */}
      <SeasonalHeroArt />
    </section>
  )
}
