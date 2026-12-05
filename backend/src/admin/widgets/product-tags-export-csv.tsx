import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { withWidgetBoundary } from "../components/widget-error-boundary"
import { TaxonomyCsvPanel } from "../components/taxonomy-csv-panel"

const ProductTagsExportCsv = () => <TaxonomyCsvPanel kind="tag" />

export const config = defineWidgetConfig({
  zone: "product_tag.list.before",
})

export default withWidgetBoundary(ProductTagsExportCsv, "product-tags-export-csv")
