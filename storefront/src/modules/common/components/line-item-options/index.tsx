import { HttpTypes } from "@medusajs/types"
import { Text } from "@medusajs/ui"

type LineItemOptionsProps = {
  variant: HttpTypes.StoreProductVariant | undefined
  // The line's own saved variant title: used when the product is hidden from the shop
  // (sold only through a team store), so the catalogue lookup returns no variant.
  title?: string | null
  "data-testid"?: string
  "data-value"?: HttpTypes.StoreProductVariant
}

// Team-store lines only: setup-fee lines are hidden products too, and their "Standard" variant stays unshown.
export const savedVariantTitle = (item: {
  variant_title?: string | null
  metadata?: Record<string, unknown> | null
}) => (item.metadata?.team_store_size ? item.variant_title : null)

const LineItemOptions = ({
  variant,
  title,
  "data-testid": dataTestid,
  "data-value": dataValue,
}: LineItemOptionsProps) => {
  // Service lines (names, postage) have no variant title: no empty "Variant:".
  const label = variant?.title?.trim() || title?.trim()
  if (!label) return null
  return (
    <Text
      data-testid={dataTestid}
      data-value={dataValue}
      className="inline-block txt-medium text-ui-fg-subtle w-full overflow-hidden text-ellipsis"
    >
      Variant: {label}
    </Text>
  )
}

export default LineItemOptions
