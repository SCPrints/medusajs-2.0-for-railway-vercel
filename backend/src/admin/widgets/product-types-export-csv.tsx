import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { withWidgetBoundary } from "../components/widget-error-boundary"
import { TaxonomyCsvPanel } from "../components/taxonomy-csv-panel"

const ProductTypesExportCsv = () => <TaxonomyCsvPanel kind="type" />

export const config = defineWidgetConfig({
  zone: "product_type.list.before",
})

export default withWidgetBoundary(ProductTypesExportCsv, "product-types-export-csv")
