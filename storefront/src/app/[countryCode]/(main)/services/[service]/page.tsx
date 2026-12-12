import { Metadata } from "next"
import { notFound } from "next/navigation"
import Image from "next/image"
import type { SVGProps } from "react"
import { buildAbsoluteUrl, SEO } from "@lib/util/seo"
import { safeJsonLd } from "@lib/util/json-ld"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import MarketingHero from "@modules/common/components/marketing-hero"
import SectionHeader from "@modules/common/components/section-header"
import { iconBase } from "@modules/common/icons/icon-base"
import { getServiceBySlug } from "@modules/services/data"
import AreasWeServe from "@modules/locations/components/areas-we-serve"
import { SeasonalMarginMascot } from "@modules/themes/components/seasonal-decorations"

/** Seasonal mascot per service (Halloween theme only). */
const SERVICE_MASCOT = {
  "screen-printing": { halloween: "vampire", christmas: "seal" },
  "digital-transfers": { halloween: "mummy", christmas: "gumnuts" },
} as const

const SERVICE_PLACEHOLDER_IMAGES_BY_SLUG: Record<string, string[]> = {
  "uv-printing": Array(3).fill("/placeholders/services/uv-printing.svg"),
  "uv-dtf": Array(3).fill("/placeholders/services/uv-printing.svg"),
}

type ServiceGalleryImage = {
  src: string
  alt: string
  /** Inner frame size vs cell; >1 shows more of the photo (zoom out). */
  frameScale?: number
  /** For framed images, passed to CSS object-position. */
  objectPosition?: string
}

const EMBROIDERY_GALLERY: ServiceGalleryImage[] = [
  {
    src: "/images/services/embroidery/anime-character-grid.png",
    alt: "Collage of detailed anime and character embroidery samples on assorted coloured fabrics.",
    frameScale: 1.14,
    objectPosition: "center center",
  },
  {
    src: "/images/services/embroidery/gundam-mecha-polo.png",
    alt: "Intricate multi-colour mecha embroidery on royal blue pique fabric.",
    frameScale: 1.1,
    objectPosition: "center 24%",
  },
  {
    src: "/images/services/embroidery/snip-society-scissors.png",
    alt: "Detailed gold and silver embroidery on black fabric: crossed scissors, crown, gems, and Snip Society banner lettering.",
    frameScale: 1.22,
    objectPosition: "center center",
  },
]

const SCREEN_PRINTING_GALLERY: ServiceGalleryImage[] = [
  {
    src: "/images/services/screen-printing/onpoint-kitchens.png",
    alt: "Assorted shirt colours showing yellow and white screen-printed Onpoint Kitchens branding and contact details.",
  },
  {
    src: "/images/services/screen-printing/eco-flush-plumbing.png",
    alt: "Black t-shirts with a neon green and white multi-colour screen-printed plumbing services design.",
  },
  {
    src: "/images/services/screen-printing/hitec-drainage-hivis.png",
    alt: "Bulk stack of hi-vis orange workwear with navy screen-printed Hitec Drainage branding.",
  },
]

const DIGITAL_TRANSFERS_GALLERY: ServiceGalleryImage[] = [
  {
    src: "/images/services/digital-transfers/kazu-base-back.jpg",
    alt: "Full-colour DTF print on the back of a navy tee: a round Kazu Base bar badge with a red paper lantern and Kyoto, Japan lettering.",
  },
  {
    src: "/images/services/digital-transfers/hedone-cat-front.jpg",
    alt: "DTF print across the chest of an ecru oversized tee: the Greek word ἡδονή with a white cat in place of one letter.",
  },
  {
    src: "/images/services/digital-transfers/hedone-cat-back.jpg",
    alt: "Large full-colour DTF print on the back of an ecru oversized tee: a white cat inside an orange floral circle.",
  },
]

const ArrowRightIcon = ({ className }: { className?: string }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden
  >
    <path d="M3 8h10M9 4l4 4-4 4" />
  </svg>
)

const ArrowLeftIcon = ({ className }: { className?: string }) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden
  >
    <path d="M13 8H3M7 4L3 8l4 4" />
  </svg>
)

const ThumbsUpIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...iconBase} {...props} width="22" height="22">
    <path d="M12 13V8a3 3 0 016 0v5h4a2 2 0 012 2l-2 9a2 2 0 01-2 2H8V13z" />
    <rect x="3" y="13" width="5" height="13" rx="1" />
  </svg>
)

const ThumbsDownIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...iconBase} {...props} width="22" height="22">
    <path d="M12 19v5a3 3 0 006 0v-5h4a2 2 0 002-2l-2-9a2 2 0 00-2-2H8v13z" />
    <rect x="3" y="6" width="5" height="13" rx="1" />
  </svg>
)

const ClockIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...iconBase} {...props} width="22" height="22">
    <circle cx="16" cy="16" r="11" />
    <path d="M16 9v7l4 3" />
  </svg>
)

type Props = {
  params: Promise<{
    countryCode: string
    service: string
  }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { service: serviceSlug, countryCode } = await params
  const service = getServiceBySlug(serviceSlug)

  if (!service) {
    return {
      title: "Service",
    }
  }

  // City in the title: "screen printing sydney" / "embroidery sydney" had
  // no page to land on and fell to the homepage at position ~50.
  const title = `${service.seoTitle ?? service.title} Sydney`
  const description = service.metaDescription ?? service.shortDescription

  return {
    title,
    description,
    alternates: {
      canonical: `/${countryCode}/services/${service.slug}`,
    },
    openGraph: {
      url: buildAbsoluteUrl(`/${countryCode}/services/${service.slug}`),
      title: `${title} | ${SEO.siteName}`,
      description,
      images: [SEO.ogImage],
    },
    twitter: {
      title: `${title} | ${SEO.siteName}`,
      description,
      images: [SEO.ogImage],
    },
  }
}

export default async function ServiceDetailPage({ params }: Props){const { service: serviceSlug } = await params
  const service = getServiceBySlug(serviceSlug)

  if (!service) {
    notFound()
  }

  const galleryImages = buildServiceGalleryImages(service.slug, service.title)

  return (
    <div className="content-container py-14 small:py-20">
      <LocalizedClientLink
        href="/services"
        className="group inline-flex items-center gap-1.5 text-sm font-semibold text-ui-fg-base underline underline-offset-4 transition hover:text-brand"
      >
        <ArrowLeftIcon className="transition-transform group-hover:-translate-x-0.5" />
        Back to services
      </LocalizedClientLink>

      <div className="relative mt-6">
        {service.slug in SERVICE_MASCOT ? (
          <SeasonalMarginMascot
            {...SERVICE_MASCOT[service.slug as keyof typeof SERVICE_MASCOT]}
            size={130}
            className="right-6 top-2"
            show="hidden small:block"
          />
        ) : null}
        <MarketingHero
          eyebrow={service.title}
          eyebrowVariant="muted"
          title={`${service.seoTitle ?? service.title} Sydney`}
          subtitle={service.heroDescription}
        >
          <div className="mt-7 flex flex-wrap gap-3">
            <LocalizedClientLink
              href="/contact"
              className="group inline-flex items-center gap-2 rounded-lg bg-brand px-6 py-3 text-sm font-semibold text-white shadow-xs transition hover:brightness-110"
            >
              Get a quote
              <ArrowRightIcon className="transition-transform group-hover:translate-x-0.5" />
            </LocalizedClientLink>
            <LocalizedClientLink
              href="/store"
              className="inline-flex items-center rounded-lg border border-ui-border-base bg-white px-6 py-3 text-sm font-semibold text-ui-fg-base transition hover:bg-ui-bg-subtle"
            >
              Browse blanks
            </LocalizedClientLink>
          </div>
        </MarketingHero>
      </div>

      {service.localIntro ? (
        <p className="mt-8 max-w-3xl text-base text-ui-fg-subtle small:text-lg">
          {service.localIntro}
        </p>
      ) : null}

      {service.explainer ? (
        <section className="mt-12 grid gap-6 small:grid-cols-2">
          {service.explainer.map((block) => (
            <article
              key={block.heading}
              className="rounded-xl border border-ui-border-base bg-white p-6 small:p-7"
            >
              <h2 className="text-xl font-semibold text-ui-fg-base">{block.heading}</h2>
              <p className="mt-3 text-sm leading-6 text-ui-fg-subtle">{block.body}</p>
            </article>
          ))}
        </section>
      ) : null}

      <section className="mt-12">
        <SectionHeader
          eyebrow="Service gallery"
          title="Recent style references"
        />

        <div className="overflow-hidden rounded-2xl border border-ui-border-base bg-ui-bg-subtle">
          {/* Phones: first photo full width, two below. The tall left tile cut
              the round Kazu badge to a 170 px strip (review 14-14). */}
          <div className="relative tablet:h-[420px] small:h-[520px]">
            <div className="grid grid-cols-2 gap-1 bg-white tablet:absolute tablet:inset-0 tablet:grid-rows-2 tablet:gap-0 tablet:bg-transparent">
              {galleryImages.map((image, index) => {
                const frameScale = image.frameScale ?? 1
                const useFramedCrop =
                  frameScale !== 1 || image.objectPosition !== undefined

                return (
                  <div
                    key={`${service.slug}-gallery-${index}`}
                    className={`relative overflow-hidden ${
                      index === 0
                        ? "col-span-2 aspect-7/6 tablet:col-span-1 tablet:row-span-2 tablet:aspect-auto"
                        : "aspect-square tablet:aspect-auto"
                    }`}
                  >
                    {useFramedCrop ? (
                      <div className="absolute inset-0 overflow-hidden">
                        <div
                          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                          style={{
                            width: `${frameScale * 100}%`,
                            height: `${frameScale * 100}%`,
                          }}
                        >
                          <Image
                            src={image.src}
                            alt={image.alt}
                            fill
                            sizes="(max-width: 1024px) 100vw, 50vw"
                            className="object-cover"
                            style={{
                              objectPosition:
                                image.objectPosition ?? "center center",
                            }}
                          />
                        </div>
                      </div>
                    ) : (
                      <Image
                        src={image.src}
                        alt={image.alt}
                        fill
                        sizes="(max-width: 1024px) 100vw, 50vw"
                        className="object-cover object-top"
                      />
                    )}
                  </div>
                )
              })}
              {galleryImages.length < 3 &&
                Array.from({ length: 3 - galleryImages.length }).map((_, index) => (
                  <div key={`${service.slug}-fallback-tile-${index}`} className="aspect-square bg-ui-bg-base tablet:aspect-auto" />
                ))}
            </div>

            <div aria-hidden className="pointer-events-none absolute inset-0 z-10 hidden tablet:block">
              <svg
                className="absolute left-1/2 top-0 h-full w-6 -translate-x-1/2"
                viewBox="0 0 24 100"
                preserveAspectRatio="none"
              >
                <path
                  d="M4 0 L20 100"
                  stroke="white"
                  strokeWidth="8"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>

              <svg
                className="absolute right-0 top-1/2 h-6 w-1/2 -translate-y-1/2"
                viewBox="0 0 100 24"
                preserveAspectRatio="none"
              >
                <path
                  d="M0 16 L100 8"
                  stroke="white"
                  strokeWidth="8"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </div>
        </div>
      </section>

      {service.slug === "embroidery" && (
        <section className="mt-12">
          <SectionHeader
            eyebrow="Thread library"
            title="Hundreds of thread colours, in-house"
          />
          <figure className="overflow-hidden rounded-2xl border border-ui-border-base bg-ui-bg-subtle">
            <div className="relative h-[320px] small:h-[460px]">
              <Image
                src="/images/services/embroidery/thread-colour-wall.jpg"
                alt="Wall of embroidery thread cones arranged in a rainbow colour spectrum at the SC Prints studio."
                fill
                sizes="(max-width: 1024px) 100vw, 1200px"
                className="object-cover"
              />
            </div>
            <figcaption className="px-6 py-4 text-sm text-ui-fg-subtle">
              Our studio thread wall — with hundreds of colours on hand, we can
              match your brand palette closely without waiting on special-order
              thread.
            </figcaption>
          </figure>
        </section>
      )}

      <section className="mt-12 grid gap-6 large:grid-cols-[2fr_1fr]">
        <div className="rounded-xl border border-ui-border-base bg-white p-6 small:p-7">
          <p className="text-xs font-semibold uppercase tracking-[0.12em]">
            Why choose this method
          </p>
          <h2 className="mt-2 text-2xl font-semibold text-ui-fg-base">
            Why choose {service.seoTitle ?? service.title}?
          </h2>
          <ul className="mt-5 space-y-3 text-sm text-ui-fg-subtle">
            {service.bulletPoints.map((point) => (
              <li key={point} className="flex gap-3">
                <span className="mt-1.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <aside className="rounded-xl border border-ui-border-base bg-ui-bg-subtle p-6 small:p-7">
          <p className="text-xs font-semibold uppercase tracking-[0.12em]">
            Not sure?
          </p>
          <h3 className="mt-2 text-xl font-semibold text-ui-fg-base">
            Which method is right?
          </h3>
          <p className="mt-3 text-sm text-ui-fg-subtle">
            Tell us your garment, artwork, quantity, and deadline. We&apos;ll
            recommend the best method and provide a practical quote for
            production.
          </p>
          <LocalizedClientLink
            href="/contact"
            className="group mt-5 inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:brightness-110"
          >
            Request service quote
            <ArrowRightIcon className="transition-transform group-hover:translate-x-0.5" />
          </LocalizedClientLink>
          <LocalizedClientLink
            href="/guides/dtf-vs-screen-printing-vs-embroidery"
            className="mt-4 flex min-h-11 items-center text-sm font-semibold text-brand! underline underline-offset-4"
          >
            Compare DTF, screen printing and embroidery
          </LocalizedClientLink>
        </aside>
      </section>

      <section className="mt-12 grid gap-4 small:grid-cols-3">
        <article className="group rounded-xl border border-ui-border-base bg-white p-6 transition hover:-translate-y-0.5 hover:shadow-xs">
          <ThumbsUpIcon className="text-accent transition-colors group-hover:text-brand" />
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.12em]">
            Best for
          </p>
          <p className="mt-2 text-sm text-ui-fg-subtle">{service.bestFor}</p>
        </article>

        <article className="group rounded-xl border border-ui-border-base bg-white p-6 transition hover:-translate-y-0.5 hover:shadow-xs">
          <ThumbsDownIcon className="text-ui-fg-muted transition-colors group-hover:text-brand" />
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.12em]">
            Not ideal for
          </p>
          <p className="mt-2 text-sm text-ui-fg-subtle">{service.notIdealFor}</p>
        </article>

        <article className="group rounded-xl border border-ui-border-base bg-white p-6 transition hover:-translate-y-0.5 hover:shadow-xs">
          <ClockIcon className="text-accent transition-colors group-hover:text-brand" />
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.12em]">
            Typical turnaround
          </p>
          <p className="mt-2 text-sm text-ui-fg-subtle">{service.typicalTurnaround}</p>
        </article>
      </section>

      {service.slug === "screen-printing" ? (
        <p className="mt-8 text-sm text-ui-fg-subtle">
          Wondering about setup fees?{" "}
          <LocalizedClientLink
            href="/guides/screen-printing-cost"
            className="font-semibold text-brand! underline underline-offset-4"
          >
            Why screen printing has setup costs and a minimum order
          </LocalizedClientLink>
        </p>
      ) : null}

      {service.faqs ? (
        <section className="mt-16">
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: safeJsonLd({
                "@context": "https://schema.org",
                "@type": "FAQPage",
                mainEntity: service.faqs.map((f) => ({
                  "@type": "Question",
                  name: f.q,
                  acceptedAnswer: { "@type": "Answer", text: f.a },
                })),
              }),
            }}
          />
          <SectionHeader
            eyebrow="Quick answers"
            title={`${service.seoTitle ?? service.title} FAQ`}
          />
          <div className="mt-6 max-w-3xl space-y-3">
            {service.faqs.map((f) => (
              <details
                key={f.q}
                className="group rounded-xl border border-ui-border-base bg-ui-bg-subtle p-4 transition hover:border-brand"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-ui-fg-base">
                  <span>{f.q}</span>
                  <span
                    aria-hidden
                    className="shrink-0 text-lg leading-none text-brand transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-6 text-ui-fg-subtle">
                  {f.a}
                  {f.link ? (
                    <>
                      {" "}
                      <LocalizedClientLink
                        href={f.link.href}
                        className="font-semibold text-brand! underline underline-offset-4"
                      >
                        {f.link.label}
                      </LocalizedClientLink>
                    </>
                  ) : null}
                </p>
              </details>
            ))}
          </div>
        </section>
      ) : null}

      <AreasWeServe
        suburbsOnly
        className="mt-16 border-t border-ui-border-base pt-8"
        heading={`${service.seoTitle ?? service.title} across South West Sydney`}
        intro="We print and embroider from our Villawood studio for businesses, clubs and schools in these suburbs — drop in to check a sample, or order online and collect."
      />
    </div>
  )
}

function buildServiceGalleryImages(
  serviceSlug: string,
  serviceTitle: string
): ServiceGalleryImage[] {
  if (serviceSlug === "screen-printing") {
    return SCREEN_PRINTING_GALLERY
  }

  if (serviceSlug === "embroidery") {
    return EMBROIDERY_GALLERY
  }

  if (serviceSlug === "digital-transfers") {
    return DIGITAL_TRANSFERS_GALLERY
  }

  const urls =
    SERVICE_PLACEHOLDER_IMAGES_BY_SLUG[serviceSlug] ??
    Array(3).fill("/placeholders/service-1.svg")

  return urls.map((src, index) => ({
    src,
    alt: `${serviceTitle} sample ${index + 1}`,
  }))
}
