import { MedusaService } from "@medusajs/framework/utils"

import Design from "./models/design"
import DesignVersion from "./models/design-version"
import GuestDesign from "./models/guest-design"

class DesignsModuleService extends MedusaService({
  Design,
  DesignVersion,
  GuestDesign,
}) {}

export default DesignsModuleService
