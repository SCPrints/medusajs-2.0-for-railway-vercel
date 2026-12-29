import Image from "next/image"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import type { HttpTypes } from "@medusajs/types"

// "What do you need printed?" — picture tiles straight under the hero. Tees,
// hoodies and polos open the shop filtered by product type (men's, women's and
// kids together); the pictures are copies in /public/images/home/types.

const TILES: { label: string; image: string; type?: string; href?: string }[] = [
  { label: "T-shirts", image: "tees", type: "T-Shirts" },
  { label: "Hoodies", image: "hoodies", type: "Hoodies" },
  { label: "Polos", image: "polos", type: "Polos" },
  {
    label: "Caps & hats",
    image: "caps",
    href: "/categories/accessories/accessories-headwear",
  },
  { label: "Workwear", image: "workwear", href: "/categories/workwear" },
]

const TILE_CLASS =
  "flex h-full flex-col rounded-xl border p-2 text-center transition hover:-translate-y-0.5 hover:shadow-sm tablet:rounded-[14px] tablet:p-3"
const LABEL_CLASS =
  "mt-2 block text-[13px] font-semibold leading-tight tablet:text-[15px]"

export default function HomeCategoryTiles({
  types,
}: {
  /** Looked up by name, so a re-created type can't leave a dead link. */
  types: HttpTypes.StoreProductType[]
}) {
  const hrefFor = (tile: (typeof TILES)[number]) => {
    if (tile.href) return tile.href
    const id = types.find((type) => type.value === tile.type)?.id
    return id ? `/store?typeId=${id}` : "/store"
  }

  return (
    <section
      className="content-container py-7 tablet:py-10"
      aria-labelledby="home-tiles-heading"
    >
      <h2
        id="home-tiles-heading"
        className="mb-3.5 border-l-4 border-brand pl-4 text-[22px] font-semibold text-ui-fg-base tablet:mb-5 tablet:text-3xl"
      >
        What do you need printed?
      </h2>
      <ul className="grid list-none grid-cols-3 gap-2 p-0 tablet:gap-3.5 small:grid-cols-6">
        {TILES.map((tile) => (
          <li key={tile.label}>
            <LocalizedClientLink
              href={hrefFor(tile)}
              className={`${TILE_CLASS} border-ui-border-base bg-white text-(--brand-primary)!`}
              data-testid="home-type-tile"
            >
              <span className="relative block aspect-square">
                <Image
                  src={`/images/home/types/${tile.image}.jpg`}
                  alt=""
                  fill
                  sizes="(min-width: 1440px) 220px, (min-width: 1024px) 15vw, 30vw"
                  className="object-contain"
                />
              </span>
              <span className={LABEL_CLASS}>{tile.label}</span>
            </LocalizedClientLink>
          </li>
        ))}
        <li>
          <LocalizedClientLink
            href="/store"
            className={`${TILE_CLASS} border-(--brand-primary) bg-(--brand-primary) text-white`}
            data-testid="home-type-tile"
          >
            <span
              className="flex aspect-square items-center justify-center text-5xl leading-none"
              aria-hidden
            >
              →
            </span>
            <span className={LABEL_CLASS}>Everything</span>
          </LocalizedClientLink>
        </li>
      </ul>
    </section>
  )
}
