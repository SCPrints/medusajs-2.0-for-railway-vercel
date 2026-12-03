import { Metadata } from "next"
import { notFound } from "next/navigation"

import { getTeamStoreApproval } from "@lib/data/team-stores"
import ApproveForm from "@modules/team-store/components/approve-form"

type Params = {
  params: Promise<{ countryCode: string; handle: string }>
  searchParams: Promise<{ sig?: string }>
}

export const metadata: Metadata = { title: "Approve your team store", robots: { index: false, follow: false } }

const SIDE_LABEL: Record<string, string> = {
  front: "Front",
  back: "Back",
  left_sleeve: "Left sleeve",
  right_sleeve: "Right sleeve",
  printed_tag: "Neck tag",
}

const aud = (n: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(n)

/** The organiser checks every item once before the store opens (Decision 7). */
export default async function ApproveTeamStorePage({ params, searchParams }: Params) {
  const { handle } = await params
  const { sig } = await searchParams
  const data = sig ? await getTeamStoreApproval(handle, sig) : null
  if (!data) notFound()
  const { store, items } = data

  return (
    <div className="content-container flex max-w-3xl flex-col gap-6 py-8">
      <div>
        {store.organisation_name ? <p className="text-sm font-semibold uppercase tracking-wide text-ui-fg-subtle">{store.organisation_name}</p> : null}
        <h1 className="text-3xl font-semibold">{store.title}</h1>
        <p className="mt-2 text-ui-fg-subtle">
          Please check every item: garment, colour, artwork and price.
          {store.fundraising_per_item
            ? ` Each price includes $${store.fundraising_per_item.toFixed(2)} raised for you, paid back once the order is delivered.`
            : ""}
        </p>
      </div>
      <div className="flex flex-col gap-4">
        {items.map((item) => (
          <div key={item.id} className="flex flex-col gap-3 rounded-xl border p-3">
            {/* Big enough to check a chest print; tap opens the full-size mockup to zoom in on the artwork. */}
            <div className={`grid grid-cols-1 gap-2 ${item.mockups.length > 1 ? "phone:grid-cols-2" : ""}`}>
              {(item.mockups.length ? item.mockups : item.thumbnail ? [item.thumbnail] : []).map((src) => (
                <a key={src} href={src} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center gap-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`${item.title} in ${item.colour}`} className="w-full rounded-lg bg-ui-bg-subtle object-contain" />
                  <span className="text-xs text-ui-fg-subtle underline">Tap to view full size</span>
                </a>
              ))}
            </div>
            <div>
              <p className="font-semibold">{item.title}</p>
              <p className="text-sm text-ui-fg-subtle">{item.colour}</p>
              {item.print_areas?.length ? (
                <ul className="mt-1 text-sm">
                  {item.print_areas.map((a) => (
                    <li key={a.side}>
                      {SIDE_LABEL[a.side] ?? a.side} {a.method === "embroidery" ? "embroidery" : a.method === "screen" ? "screen print" : "print"}:{" "}
                      <span className="font-semibold">
                        {a.width_cm} × {a.height_cm} cm
                      </span>{" "}
                      <span className="text-ui-fg-subtle">(wide × high)</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="text-sm text-ui-fg-subtle">Sizes: {item.sizes.map((s) => s.size).join(", ")}</p>
              <p className="mt-1 font-semibold">{aud(item.unit_price)} each</p>
              {item.sizes.some((s) => s.price != null && s.price > item.unit_price) ? (
                <p className="text-sm text-ui-fg-subtle">
                  {item.sizes
                    .filter((s) => s.price != null && s.price > item.unit_price)
                    .map((s) => `${s.size} ${aud(s.price as number)}`)
                    .join(" · ")}
                </p>
              ) : null}
            </div>
          </div>
        ))}
      </div>
      {data.can_approve ? (
        <ApproveForm handle={handle} sig={sig!} />
      ) : (
        <p className="rounded-md bg-ui-bg-subtle p-4">
          {store.approved_at ? `Approved by ${store.approved_by_name ?? "you"}. Thanks!` : "This store isn't waiting for approval."}
        </p>
      )}
    </div>
  )
}
