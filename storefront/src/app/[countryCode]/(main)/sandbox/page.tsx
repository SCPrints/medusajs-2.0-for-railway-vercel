import { Metadata } from "next"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

export const metadata: Metadata = {
  title: "Animation Lab",
  description: "All SC Prints animation experiments and design references in one place.",
  robots: { index: false, follow: false },
}

type Status = "active" | "candidate" | "archived" | "lab"

type SandboxItem = {
  href: string
  label: string
  description: string
  status?: Status
  tech?: string
}

type Category = {
  title: string
  description: string
  items: SandboxItem[]
}

const STATUS_LABELS: Record<Status, string> = {
  active: "Active",
  candidate: "Candidate",
  archived: "Archived",
  lab: "Lab",
}

const STATUS_STYLES: Record<Status, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  candidate: "bg-blue-50 text-blue-700 ring-1 ring-blue-200",
  archived: "bg-gray-50 text-gray-500 ring-1 ring-gray-200",
  lab: "bg-violet-50 text-violet-700 ring-1 ring-violet-200",
}

const CATEGORIES: Category[] = [
  {
    title: "Print-process heroes",
    description:
      "Hero candidates that show what SC Prints actually does — the logo being decorated by each production method (DTF, screen print, embroidery), not abstract particles.",
    items: [
      {
        href: "/print-formation-hero",
        label: "Ink → Garment (DTF print-formation)",
        description:
          "Loose ink particles swarm onto a blank tee and assemble the SC Prints mark, then a heat-press bar sweeps across and sets it crisp with a flash + steam. Cursor brushes the wet ink.",
        status: "candidate",
        tech: "Canvas 2D",
      },
      {
        href: "/screenprint-hero",
        label: "CMYK screen-print registration",
        description:
          "The wordmark registers from four CMYK halftone separations (C→M→Y→K at real screen angles) into a full-colour rosette on press stock, then resolves to a solid fill. Cursor is a loupe over the dots.",
        status: "candidate",
        tech: "Canvas 2D",
      },
      {
        href: "/embroidery-hero",
        label: "Machine embroidery stitch-on",
        description:
          "The wordmark is stitched in satin thread on a hooped fabric, stitch by stitch, a needle bobbing along the sewing path. Finishes with a specular sheen that rakes across and follows the cursor.",
        status: "candidate",
        tech: "Canvas 2D",
      },
    ],
  },
  {
    title: "Wordmark animations",
    description: "Particle physics applied to the SC Prints wordmark.",
    items: [
      {
        href: "/particle-logo",
        label: "Particle logo — Newmix fluid sim",
        description:
          "Cursor pushes a velocity field with pressure projection; particles ride the field bilinearly. SC Prints wordmark. The current active tuning.",
        status: "active",
        tech: "Custom fluid sim",
      },
      {
        href: "/particle-fluid",
        label: "Particle logo — fluid grid",
        description:
          "Cursor stirs a coarse velocity grid; particles ride it with a speed-gated home spring. No tuner — fixed constants. Powers the lookbook sphere poles.",
        status: "active",
        tech: "Three.js",
      },
      {
        href: "/particle-threejs",
        label: "Particle logo — Three.js GPU",
        description:
          "140k-particle Three.js Points-mesh alternative. GPU-accelerated so it stays smooth at high counts. SC Prints wordmark.",
        status: "candidate",
        tech: "Three.js",
      },
      {
        href: "/old-hero",
        label: "Particle logo — Newmix v3",
        description:
          "The v3 Newmix tuning currently running as the home page hero. This page is a standalone reference of the same animation.",
        status: "active",
        tech: "Custom fluid sim",
      },
    ],
  },
  {
    title: "Home hero candidates",
    description:
      "Full-screen scenes tested (or currently running) as the SC Prints homepage hero.",
    items: [
      {
        href: "/digital-rain-hero",
        label: "Digital rain",
        description:
          "Neon digital-rain canvas that previously ran as the home page hero, before the Newmix v3 particle wordmark was adopted. Preserved for reference.",
        status: "archived",
        tech: "Canvas 2D",
      },
      {
        href: "/space-hero",
        label: "Space hero",
        description:
          "Full-viewport 3D space scene — the previous home hero before digital rain was adopted. Preserved for reference.",
        status: "archived",
        tech: "Three.js",
      },
      {
        href: "/block-hero",
        label: "Block grid hero",
        description:
          "Perspective grid of bobbing pastel blocks with the flat black SC Prints wordmark over the centre. A/B candidate against digital rain.",
        status: "candidate",
        tech: "Three.js",
      },
      {
        href: "/city-hero",
        label: "Block city hero",
        description:
          "Extruded rounded-sm blocks with visible walls seen from above, bobbing toward the viewer with the wordmark laid over the top.",
        status: "candidate",
        tech: "Three.js",
      },
    ],
  },
  {
    title: "Scenes & environments",
    description: "Isolated 3D and canvas scene experiments.",
    items: [
      {
        href: "/jungle-scene",
        label: "Jungle scene",
        description:
          "Three.js pixel-art dinosaur sprites with a forest environment. Built to test scene composition and sprite handling in isolation.",
        status: "archived",
        tech: "Three.js",
      },
      {
        href: "/particle-flow",
        label: "Particle flow",
        description:
          "Tsparticles flow-field experiment with the SC Prints wordmark. An earlier approach before the custom Newmix fluid sim.",
        status: "archived",
        tech: "tsparticles",
      },
    ],
  },
  {
    title: "UI & component labs",
    description: "Widget, button, and micro-interaction experiments.",
    items: [
      {
        href: "/sandbox/design-system",
        label: "UI Design System",
        description:
          "Live reference of the storefront's design tokens — brand & semantic colours, greyscale, type scale, spacing, border radius, elevation and the shared components (buttons, cards, section headers, chips).",
        status: "active",
        tech: "Reference",
      },
      {
        href: "/sandbox/halloween",
        label: "Halloween cast",
        description:
          "Every Halloween theme mascot at 240px with its name and personality note — the hero/header set plus the extended print-shop cast (hoodie skeleton, ink witch, cat in a box, film mummy, patchwork monster, squeegee vampire, zombie hand, cap spider, candy-corn trio, stamp ghost).",
        status: "active",
        tech: "SVG ink + cel paint",
      },
      {
        href: "/sandbox/christmas",
        label: "Christmas cast",
        description:
          "Every Christmas theme mascot at 240px with its name and personality note — Santa, the Christmas roo, beach snowman, test-print tree, present, gingerbread, sleepy star, baubles, stocking, sleigh, fairy lights and the village.",
        status: "active",
        tech: "SVG ink + cel paint",
      },
      {
        href: "/test/animation-widgets",
        label: "Animation widgets lab",
        description:
          "Paginated lab with 10 sections per page: embeds, Rive presets, Spline slots, WebGL, button interactions. Add ?page=2 for more.",
        status: "lab",
        tech: "Rive · Spline · WebGL",
      },
    ],
  },
]

export default function SandboxPage() {
  return (
    <div className="content-container py-14 small:py-20">
      <header className="mx-auto max-w-3xl text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.18em]">
          Internal
        </p>
        <h1 className="page-title-marketing mt-3 tracking-tight">
          Animation Lab
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-ui-fg-subtle small:text-lg small:leading-7">
          Every animation experiment and design reference in one place. Not
          linked from primary navigation. No tracking, no indexing.
        </p>
      </header>

      <div className="mx-auto mt-12 max-w-3xl space-y-10">
        {CATEGORIES.map((category) => (
          <section key={category.title}>
            <div className="mb-4 border-l-4 pl-4">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ui-fg-base">
                {category.title}
              </h2>
              <p className="mt-0.5 text-sm text-ui-fg-subtle">
                {category.description}
              </p>
            </div>

            <ul className="grid list-none gap-2 p-0">
              {category.items.map((item) => (
                <li key={item.href}>
                  <LocalizedClientLink
                    href={item.href}
                    className="group flex items-start gap-3 rounded-xl border border-transparent p-3 transition hover:border-ui-border-base hover:bg-ui-bg-subtle"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ui-fg-base transition-colors group-hover:text-(--brand-primary)">
                          {item.label}
                        </span>
                        {item.status && (
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold leading-none ${STATUS_STYLES[item.status]}`}
                          >
                            {STATUS_LABELS[item.status]}
                          </span>
                        )}
                        {item.tech && (
                          <span className="inline-block rounded-sm bg-ui-bg-subtle px-1.5 py-0.5 text-[10px] font-medium leading-none text-ui-fg-muted ring-1 ring-ui-border-base">
                            {item.tech}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-ui-fg-subtle">
                        {item.description}
                      </p>
                    </div>
                    <span className="mt-0.5 shrink-0 text-ui-fg-muted transition group-hover:translate-x-0.5 group-hover:text-ui-fg-subtle">
                      →
                    </span>
                  </LocalizedClientLink>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
