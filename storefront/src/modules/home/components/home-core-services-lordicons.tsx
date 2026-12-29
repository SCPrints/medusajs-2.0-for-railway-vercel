"use client"

import type { SVGProps } from "react"

import { iconBase } from "@modules/common/icons/icon-base"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

type Service = {
  id: string
  title: string
  description: string
  /** Its page; services without one go to the contact page. */
  page?: string
  Icon: (props: SVGProps<SVGSVGElement>) => JSX.Element
}

const ScreenPrintIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...iconBase} {...props}>
    <rect x="6" y="5" width="20" height="14" rx="1.5" />
    <path d="M9 19v5h14v-5" />
    <path d="M11 9h10M11 13h7" />
  </svg>
)

const DigitalTransferIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...iconBase} {...props}>
    <rect x="4" y="6" width="13" height="16" rx="1.5" />
    <path d="M20 10h8v16h-8" />
    <path d="M14 14l4 2-4 2" />
  </svg>
)

const EmbroideryIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...iconBase} {...props}>
    <circle cx="16" cy="16" r="10" />
    <path d="M22 10l-12 12" />
    <circle cx="22" cy="10" r="1.5" />
    <path d="M10 22l3-3" strokeDasharray="1.2 2" />
  </svg>
)

const WarehousingIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...iconBase} {...props}>
    <path d="M4 12l12-6 12 6v14H4z" />
    <rect x="10" y="16" width="5" height="10" />
    <rect x="17" y="16" width="5" height="6" />
  </svg>
)

const UvPrintingIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...iconBase} {...props}>
    <circle cx="16" cy="16" r="5" />
    <path d="M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2 2M22.5 22.5l2 2M7.5 24.5l2-2M22.5 9.5l2-2" />
  </svg>
)

const DesignIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg {...iconBase} {...props}>
    <path d="M5 27l4-1 14-14-3-3L6 23z" />
    <path d="M19 9l3 3" />
    <path d="M22 6l4 4-2 2-4-4z" />
  </svg>
)

const SERVICES: Service[] = [
  {
    id: "screen_print",
    title: "Screen Print",
    description: "High-volume, vibrant, durable",
    page: "/services/screen-printing",
    Icon: ScreenPrintIcon,
  },
  {
    id: "digital_transfer",
    title: "Digital Transfer",
    description: "Photo-quality, low minimums",
    page: "/services/digital-transfers",
    Icon: DigitalTransferIcon,
  },
  {
    id: "embroidery",
    title: "Embroidery",
    description: "Premium, textured finish",
    page: "/services/embroidery",
    Icon: EmbroideryIcon,
  },
  {
    id: "uv_printing",
    title: "UV Printing",
    description: "Hard goods & promo items",
    page: "/services/uv-printing",
    Icon: UvPrintingIcon,
  },
  {
    id: "design",
    title: "Design",
    description: "In-house artwork & proofs",
    Icon: DesignIcon,
  },
  {
    id: "warehousing_fulfillment",
    title: "Warehousing & Fulfilment",
    description: "Hold, pick, pack, ship",
    Icon: WarehousingIcon,
  },
]

export default function HomeCoreServicesLordicons() {
  return (
    // gap-px over the border colour draws the lines between tiles.
    <ul className="mt-8 grid list-none grid-cols-2 gap-px overflow-hidden rounded-lg border border-ui-border-base bg-ui-border-base p-0 tablet:grid-cols-3">
      {SERVICES.map(({ id, title, description, page, Icon }) => (
        <li key={id} className="bg-white">
          <LocalizedClientLink
            href={page ?? "/contact"}
            className="group flex h-full flex-col p-4 transition-colors hover:bg-ui-bg-subtle tablet:p-6"
          >
            <Icon className="text-ui-fg-base transition-colors group-hover:text-brand" />
            <span className="mt-4 text-sm font-semibold uppercase tracking-wide text-ui-fg-base">
              {title}
            </span>
            <span className="mt-1 text-xs text-ui-fg-subtle">
              {description}
            </span>
            <span className="mt-auto pt-3 text-xs font-semibold">
              {page ? "Learn more →" : "Ask us →"}
            </span>
          </LocalizedClientLink>
        </li>
      ))}
    </ul>
  )
}
