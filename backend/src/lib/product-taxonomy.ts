import type { AsColourProduct } from "../modules/ascolour/types"
import type { FashionBizProduct } from "../modules/fashionbiz/types"
import type { AussiePacificProduct } from "../modules/aussiepacific/types"
import type { GildanProduct } from "../modules/gildan/types"

// Canonical product type names — must match create-product-types.ts exactly.
// All alias keys are lowercase; the values are the exact Medusa ProductType.value strings.
export const PRODUCT_TYPE_ALIASES: Record<string, string> = {
  // T-Shirts
  "tee": "T-Shirts",
  "tees": "T-Shirts",
  "t-shirt": "T-Shirts",
  "t-shirts": "T-Shirts",
  "t shirt": "T-Shirts",
  "t shirts": "T-Shirts",
  "tshirt": "T-Shirts",
  "tshirts": "T-Shirts",
  "basic tee": "T-Shirts",
  "ss tee": "T-Shirts",
  "short sleeve t-shirts": "T-Shirts",
  "short sleeve t-shirt": "T-Shirts",
  // Athletic / casual variants treated as T-Shirts in the canonical type
  // list — "Jersey" (rugby/baseball), "One-piece" (infant bodysuit) are
  // shirt-shaped enough to live here; the sub-router decides the fine
  // grain.
  "jersey": "T-Shirts",
  "jerseys": "T-Shirts",
  "baseball jersey": "T-Shirts",
  "rugby jersey": "T-Shirts",
  "one piece": "T-Shirts",
  "onepiece": "T-Shirts",
  "onesie": "T-Shirts",
  "onesies": "T-Shirts",
  "bodysuit": "T-Shirts",
  "romper": "T-Shirts",
  // Polos
  "polo": "Polos",
  "polos": "Polos",
  "polo shirt": "Polos",
  "polo shirts": "Polos",
  // Hoodies — including AS Colour's "Hooded Sweatshirts" / "Zip Sweatshirts"
  // (most AS Colour zip styles are zip hoodies; the few non-hooded zip crews
  // can be re-categorised manually in admin). "Hood" is AS Colour's shorthand
  // for hoodie — they title products "Heavy Hood", "Stencil Hood", "Wo's
  // Relax Hood" etc. Without the alias these fall through title-inference.
  "hoodie": "Hoodies",
  "hoodies": "Hoodies",
  "hoody": "Hoodies", // Legend Life / Stormtech / James Harvest titles
  "hood": "Hoodies",
  "hoods": "Hoodies",
  "hooded": "Hoodies",
  "pullover hoodie": "Hoodies",
  "zip hoodie": "Hoodies",
  "zip up hoodie": "Hoodies",
  "zip-up hoodie": "Hoodies",
  "zip hood": "Hoodies",
  "zip up hood": "Hoodies",
  "half zip hood": "Hoodies",
  "hooded sweatshirt": "Hoodies",
  "hooded sweatshirts": "Hoodies",
  "zip sweatshirt": "Hoodies",
  "zip sweatshirts": "Hoodies",
  // Sweatshirts / Crews (non-hooded). "Half Zip" is AS Colour shorthand for
  // a quarter-zip pullover sweat (no hood); shop-categories.ts further
  // routes it to the quarter-zips sub via KW_QUARTER_ZIP.
  //
  // Australian workwear vocab (DNC catalog mostly uses these):
  //   - "fleecy" / "fleecy top" — fleece-lined pullover (most of DNC's HiVis
  //     1/2 Zip Fleecy Top line). Distinct from "fleece" which routes to
  //     Jackets because AS Colour uses "fleece" exclusively for outer wear.
  //   - "jumper" — AU/UK for sweater
  //   - "sloppy joe" — AU for sweatshirt
  //   - "track top" — top half of a tracksuit
  "sweatshirt": "Sweatshirts",
  "sweatshirts": "Sweatshirts",
  "crew": "Sweatshirts",
  "crew neck": "Sweatshirts",
  "crewneck": "Sweatshirts",
  "crew sweatshirt": "Sweatshirts",
  "crew sweatshirts": "Sweatshirts",
  "half zip": "Sweatshirts",
  "half-zip": "Sweatshirts",
  "quarter zip": "Sweatshirts",
  "quarter-zip": "Sweatshirts",
  "1/4 zip": "Sweatshirts",
  // Titles are split on "/" and "-" before matching, so "1/4 Zip" arrives as "1 4 zip".
  "1 4 zip": "Sweatshirts",
  "1 2 zip": "Sweatshirts",
  "fleecy": "Sweatshirts",
  "fleecy top": "Sweatshirts",
  "fleecys": "Sweatshirts", // JB's Wear sub-category
  "knitwear": "Sweatshirts", // JB's Wear sub-category (jumpers)
  // Polar-fleece pullovers/zips and rugby tops — worn as a jumper. Without
  // these "JB's Kids Rugby" fell through to the "kids" alias as its TYPE.
  "polar": "Sweatshirts",
  "polars": "Sweatshirts",
  "rugby": "Sweatshirts",
  "rugbys": "Sweatshirts",
  "jumper": "Sweatshirts",
  "jumpers": "Sweatshirts",
  "sweater": "Sweatshirts", // Aussie Pacific "Mawson 1/4 Zip Sweater"
  "sweaters": "Sweatshirts",
  "sloppy joe": "Sweatshirts",
  "track top": "Sweatshirts",
  // Shirts (woven / work / dress)
  "shirt": "Shirts",
  "shirts": "Shirts",
  "work shirt": "Shirts",
  "business shirt": "Shirts",
  "short sleeve shirt": "Shirts",
  "ss shirt": "Shirts",
  "shirting and tops": "Shirts",
  "blouse": "Shirts",
  "blouses": "Shirts",
  // A fabric, but a title ending in it is a shirt ("Cotton Chambray - Short Sleeve").
  "chambray": "Shirts",
  // Healthcare uniforms — Biz Care territory. These canonical types
  // route to the `healthcare-*` audience subs (scrub-tops / scrub-pants /
  // tunics / lab-coats / cardigans). Generic "scrubs" defaults to tops.
  "scrubs": "Scrub Tops",
  "scrub": "Scrub Tops",
  "scrub top": "Scrub Tops",
  "scrub tops": "Scrub Tops",
  "scrub shirt": "Scrub Tops",
  "scrub shirts": "Scrub Tops",
  "scrub pant": "Scrub Pants",
  "scrub pants": "Scrub Pants",
  "scrub trouser": "Scrub Pants",
  "scrub trousers": "Scrub Pants",
  "tunic": "Tunics",
  "tunics": "Tunics",
  "lab coat": "Lab Coats",
  "lab coats": "Lab Coats",
  "laboratory coat": "Lab Coats",
  "cardigan": "Cardigans",
  "cardigans": "Cardigans",
  "cardi": "Cardigans",
  // Longsleeves — both hyphenated and space-form variants needed.
  // `inferTypeFromTitle` strips hyphens during tokenisation, so a title
  // like "Womens Long Sleeve T-Shirt" becomes tokens [..., "t", "shirt"]
  // and only matches the space-form alias. Direct alias lookups (FB
  // classifier scanning `product.tags[]`, spreadsheet sync reading the
  // Type column verbatim) still match the hyphenated forms.
  "longsleeve": "Longsleeves",
  "longsleeves": "Longsleeves",
  "long sleeve": "Longsleeves",
  "long-sleeve": "Longsleeves",
  "long sleeve shirt": "Longsleeves",
  "long sleeve t-shirt": "Longsleeves",
  "long sleeve t-shirts": "Longsleeves",
  "long sleeve t shirt": "Longsleeves",
  "long sleeve t shirts": "Longsleeves",
  "long sleeve tee": "Longsleeves",
  "long sleeve tees": "Longsleeves",
  "longsleeve t-shirt": "Longsleeves",
  "longsleeve t-shirts": "Longsleeves",
  "longsleeve t shirt": "Longsleeves",
  "longsleeve t shirts": "Longsleeves",
  "longsleeve tee": "Longsleeves",
  "longsleeve tees": "Longsleeves",
  "ls shirt": "Longsleeves",
  "ls tee": "Longsleeves",
  // Singlets — distinct canonical type from Tanks. The shop tree has
  // mens-singlets, womens-singlets, kids-singlets as their own sub-handles
  // (see TYPE_TO_SUB_HANDLE in shop-categories.ts), so collapsing singlets
  // into "Singlets / Tanks" routes every singlet into mens-tanks instead
  // of mens-singlets — making the singlets sub permanently empty.
  "singlet": "Singlets",
  "singlets": "Singlets",
  // Tanks — distinct from singlets above. "Tank top" / "sleeveless" /
  // "racerback" all describe tank-style garments rather than singlets
  // (which in AU/NZ usage are the close-fit athletic vest cut), so they
  // land here.
  "tank": "Tanks",
  "tanks": "Tanks",
  "tank top": "Tanks",
  "sleeveless": "Tanks",
  "racerback": "Tanks",
  "racer back": "Tanks",
  // Shorts
  "shorts": "Shorts",
  "skorts": "Shorts", // JB's Wear (Podium sport skorts)
  "skort": "Shorts",
  // FashionBiz industry "Business Skirt" / "Functional Skirt", Biz Corporates tag "skirts".
  "skirt": "Skirts",
  "skirts": "Skirts",
  "short": "Shorts",
  "board short": "Shorts",
  "board shorts": "Shorts",
  "boardshort": "Shorts",
  "boardshorts": "Shorts",
  // Pants
  "pants": "Pants",
  "pant": "Pants",
  "trouser": "Pants",
  "trousers": "Pants",
  "cargo pant": "Pants",
  "cargo pants": "Pants",
  "chino": "Pants",
  "chinos": "Pants",
  "legging": "Pants",
  "leggings": "Pants",
  // Denim — DNC workwear catalog has multiple Jeans / Denim Stretch Jeans
  // / Cotton Denim Jeans variants. "denim" alone catches titles where the
  // garment word ("jeans"/"trousers") is dropped.
  "jeans": "Pants",
  "jean": "Pants",
  "denim": "Pants",
  "denim jeans": "Pants",
  // Jackets
  //
  // Australian workwear vocab (DNC catalog):
  //   - "windcheater" — AU for windbreaker (often fleecy-lined)
  //   - "parka" — heavy hooded jacket
  //   - "jerkin" — sleeveless work jacket
  //   - "bluey coat" / "bluey jacket" — heavy wool work coat (Australian
  //     workwear staple)
  //   - "dust coat" — long protective lab/work coat
  "jacket": "Jackets",
  "jackets": "Jackets",
  "fleece": "Jackets",
  "softshell": "Jackets",
  "soft shell": "Jackets",
  "windbreaker": "Jackets",
  "windcheater": "Jackets",
  "windcheaters": "Jackets",
  "rain jacket": "Jackets",
  "parka": "Jackets",
  "parkas": "Jackets",
  "jerkin": "Jackets",
  "jerkins": "Jackets",
  "bluey": "Jackets",
  "bluey coat": "Jackets",
  "bluey jacket": "Jackets",
  "dust coat": "Jackets",
  "dust coats": "Jackets",
  "vest": "Jackets",
  "vests": "Jackets",
  // Headwear
  "cap": "Headwear",
  "caps": "Headwear",
  "hat": "Headwear",
  "hats": "Headwear",
  "beanie": "Headwear",
  "beanies": "Headwear",
  "headwear": "Headwear",
  "bucket hat": "Headwear",
  "trucker": "Headwear",
  "trucker cap": "Headwear",
  "snapback": "Headwear",
  "visor": "Headwear",
  // Bags
  "bag": "Bags",
  "bags": "Bags",
  "tote": "Bags",
  "tote bag": "Bags",
  "backpack": "Bags",
  "backpacks": "Bags",
  "drawstring bag": "Bags",
  "cooler bag": "Bags",
  // Accessories
  //
  // Australian workwear PPE (DNC catalog):
  //   - "bandanna"/"bandana"/"neck chief" — neck covers
  //   - "boot"/"boots"/"gumboot"/"gum boot" — work footwear
  //   - "glove"/"gloves" — work gloves
  //   - "knee pad"/"knee pads" — tradie knee protection
  "accessory": "Accessories",
  "accessories": "Accessories",
  "lanyard": "Accessories",
  "lanyards": "Accessories",
  "blanket": "Accessories",
  "blankets": "Accessories",
  "mask": "Accessories",
  "masks": "Accessories",
  "face mask": "Accessories",
  "face masks": "Accessories",
  "belt": "Accessories",
  "belts": "Accessories",
  "umbrella": "Accessories",
  "towel": "Accessories",
  "tea towel": "Accessories",
  "tea towels": "Accessories",
  "flag": "Accessories",
  "flags": "Accessories",
  "bandanna": "Accessories",
  "bandanas": "Accessories",
  "bandana": "Accessories",
  "bandannas": "Accessories",
  "neck chief": "Accessories",
  "neck chiefs": "Accessories",
  "boot": "Accessories",
  "boots": "Accessories",
  "gumboot": "Accessories",
  "gum boot": "Accessories",
  "gumboots": "Accessories",
  "gum boots": "Accessories",
  "glove": "Accessories",
  "gloves": "Accessories",
  // JB's Wear footwear / PPE sub-categories
  "shoes": "Accessories",
  "eyewear": "Accessories",
  "ear muff": "Accessories",
  "ear muffs": "Accessories",
  "earplug": "Accessories",
  "earplugs": "Accessories",
  "foot bed": "Accessories",
  "knee pad": "Accessories",
  "knee pads": "Accessories",
  "kneepad": "Accessories",
  "kneepads": "Accessories",
  // Socks
  "socks": "Socks",
  "sock": "Socks",
  // Aprons — includes baby bibs (functionally chest-covering garments; the
  // shop tree short-circuits all Aprons to accessories-aprons regardless
  // of demographic, so baby bibs sit alongside adult aprons).
  "apron": "Aprons",
  "aprons": "Aprons",
  "bib": "Aprons",
  "bibs": "Aprons",
  // Overalls
  "overalls": "Overalls",
  "overall": "Overalls",
  "coverall": "Overalls",
  "coveralls": "Overalls",
  // Trackpants
  "trackpants": "Trackpants",
  "track pants": "Trackpants",
  "tracksuit pants": "Trackpants",
  "cuffless": "Trackpants", // AS Colour "Relax Cuffless" (open-hem track pants)
  // Gildan-style fleecewear bottoms — "sweatpants" is the US/Gildan term,
  // closest AU equivalent is "Trackpants" (already the canonical type).
  "sweatpants": "Trackpants",
  // Gildan-style athletic tank cut. "racerback" already routes to Tanks
  // above; "racerneck" is Gildan's spelling for the same cut.
  "racerneck": "Tanks",
  "jogger": "Trackpants",
  "joggers": "Trackpants",
  // Underwear / Kids
  "underwear": "Underwear",
  "kids": "Kids",
  "youth": "Kids",
  "children": "Kids",
}

// Canonical tag names. Lowercase keys → canonical Medusa ProductTag.value strings.
export const TAG_ALIASES: Record<string, string> = {
  // Gender
  "men": "Men",
  "mens": "Men",
  "men's": "Men",
  "male": "Men",
  "women": "Women",
  "womens": "Women",
  "women's": "Women",
  "ladies": "Women",
  "female": "Women",
  "unisex": "Unisex",
  "uni-sex": "Unisex",
  "kids | youth": "Kids",
  "kids": "Kids",
  "youth": "Kids",
  "toddler": "Kids",
  "toddlers": "Kids",
  "infant": "Kids",
  "infants": "Kids",
  "baby": "Kids",
  "babies": "Kids",
  // Fit
  "regular": "Regular Fit",
  "regular fit": "Regular Fit",
  "slim": "Slim Fit",
  "slim fit": "Slim Fit",
  "slim-regular": "Slim Fit",
  "relaxed": "Relaxed Fit",
  "relaxed fit": "Relaxed Fit",
  "loose": "Relaxed Fit",
  "oversized": "Oversized",
  "modern fit": "Modern Fit",
  "classic fit": "Classic Fit",
  "class fit": "Classic Fit", // observed FashionBiz typo for "Classic Fit"
  "tailored fit": "Tailored Fit",
  "easy fit": "Easy Fit",
  "semi-fitted": "Semi-Fitted",
  "semi fitted": "Semi-Fitted",
  // Sleeve length
  "short sleeve": "Short Sleeve",
  "short-sleeve": "Short Sleeve",
  "shortsleeve": "Short Sleeve",
  "short": "Short Sleeve",
  "ss": "Short Sleeve",
  "long sleeve": "Long Sleeve",
  "long-sleeve": "Long Sleeve",
  "longsleeve": "Long Sleeve",
  "long": "Long Sleeve",
  "ls": "Long Sleeve",
  "sleeveless": "Sleeveless",
  "3/4 sleeve": "3/4 Sleeve",
  "3/4 sleeves": "3/4 Sleeve",
  // Cap profile (headwear)
  "high profile": "High Profile",
  "mid profile": "Mid Profile",
  "low profile": "Low Profile",
  // Industry
  "corporate": "Corporate",
  "business": "Corporate",
  "healthcare": "Healthcare",
  "medical": "Healthcare",
  "hospitality": "Hospitality",
  "construction": "Construction",
  "industrial": "Industrial",
  "industrial-workwear": "Industrial", // merge into the canonical Industrial tag
  "industrial workwear": "Industrial",
  // Safety
  "hi-vis": "Hi-Vis",
  "hi vis": "Hi-Vis",
  "high vis": "Hi-Vis",
  "high-vis": "Hi-Vis",
  "high visibility": "Hi-Vis",
  "hivis": "Hi-Vis",
  "hi vis taped": "Hi-Vis",
  // Tech / fabric properties
  "stretch": "Stretch",
  "4-way stretch": "Stretch",
  "moisture-wicking": "Moisture-Wicking",
  "moisture wicking": "Moisture-Wicking",
  "quick-dry": "Quick-Dry",
  "quick dry": "Quick-Dry",
  "uv protection": "UV Protection",
  "uv": "UV Protection",
  "upf": "UV Protection",
  "uv50+": "UV Protection",
  "upf50+": "UV Protection",
  "recycled": "Recycled",
  "recycled polyester": "Recycled",
  "sustainable": "Recycled",
  "outdoor": "Outdoor",
  "organic": "Organic",
  "anti-static": "Anti-Static",
  "antistatic": "Anti-Static",
  "waterproof": "Waterproof",
  "water resistant": "Waterproof",
  "water-resistant": "Waterproof",
  "reflective": "Reflective",
  "breathable": "Breathable",
  "antibacterial": "Antibacterial",
  // Fabric materials
  "cotton": "Cotton",
  "polyester": "Polyester",
  "elastane": "Elastane",
  "spandex": "Elastane",
  "bamboo": "Bamboo",
  "wool": "Wool",
  "merino": "Wool",
  "linen": "Linen",
  // Healthcare sub-industries (FashionBiz Biz Care)
  "pharmaceutical": "Pharmaceutical",
  "dentistry": "Dentistry",
  "healthwear": "Healthcare",
  "veterinary": "Veterinary",
  "pharmacy": "Pharmacy",
  "health aged care": "Healthcare",
  "aged care": "Aged Care",
  "allied health": "Allied Health",
  "nursing": "Nursing",
  "carers": "Carers",
  "clinical": "Clinical",
  // Use-case / vertical tags (FashionBiz)
  "retail uniforms": "Retail",
  "event promotional": "Promotional",
  "auto transport": "Automotive",
  "auto & transport": "Automotive",
  "government and council": "Government",
  "corporate office": "Corporate",
  "banking and finance": "Finance",
  "school education": "Education",
  "sports teams": "Sports",
  "mix and match": "Mix & Match",
  // Industry aliases — FashionBiz / Syzmik API stragglers that fell through
  // the 2026-05 backfill audit. Normalise to existing canonical industries.
  "health & aged care": "Healthcare",
  "hospitalities": "Hospitality", // plural typo in FB API
  "chef wear": "Hospitality",
  "alfresco": "Hospitality",
  "outerwears": "Outerwear", // plural typo in Syzmik API
  "made with cotton": "Cotton",
  // Brand range names — pass through cleaned (drop ™ etc.). These are
  // genuine fabric / safety / sustainability tech labels customers may
  // filter on. Aliased here so REBUILD_TAGS preserves them.
  "biz cool™": "Biz Cool",
  "biz cool": "Biz Cool",
  "biz eco™": "Biz Eco",
  "biz eco": "Biz Eco",
  "fire armour": "Fire Armour",
  "fire-armour": "Fire Armour", // hyphenated raw input from Syzmik API
  "fire armour™": "Fire Armour",
  "bio motion": "Bio Motion",
  // Fit variations (FashionBiz Biz Corporates)
  "executive fit": "Executive Fit",
  // Misc
  "clearance": "Clearance",
  "separates": "Separates",
  "outerwear": "Outerwear",
}

// Tag values that are placeholders / garbage data — silently dropped.
const GARBAGE_TAG_VALUES = new Set<string>([
  "to be filled in",
  "n/a",
  "na",
  "tbd",
  "tbc",
  "undefined",
  "null",
  "none",
  "-",
])

// Supplier-specific values we explicitly drop because they're either:
//   - internal range/collection groupings that don't help cross-supplier filtering
//     (e.g. FashionBiz "Collection Sports", overlaps with our "Sports" tag)
//   - product-line/model names that are meaningless without the supplier context
//     (e.g. "Camden" is a FashionBiz shirt style; not useful as a Medusa tag)
//   - garment-category labels for products outside our canonical type list
//     (e.g. "Biz Separates" — those products get product_type set manually)
const DROP_TAG_VALUES = new Set<string>([
  // FashionBiz Biz Collection internal range groupings
  "collection mix and match",
  "collection sports",
  "collection business",
  "collection hospitality",
  "collection education",
  "collection promotion",
  "collection retail",
  "collection automotive",
  "collection care",
  // FashionBiz model/style range names — typically already in the title
  "camden",
  "city",
  "memphis",
  "aston",
  "charlie",
  "focus",
  "hudson",
  "boulevard",
  // FashionBiz internal flags / usage classifications (not useful as tags)
  "best sellers",
  "best seller",
  "customer service",
  "corporate hospitality",
  "corporate education",
  "mix and match",
  // FashionBiz internal garment-category labels (not in our canonical type list)
  "biz separates",
  "separates",
  // Colour tags — colour is already a variant attribute, no need to
  // duplicate as a product tag. Add new colour-name patterns here as
  // they appear (FB API leaks colour names into the tag list, esp.
  // for Biz Care's pink range).
  "pink",
  "pink products",
  // ──────────────────────────────────────────────────────────────────
  // 2026-05-24 cleanup — values surfaced by DUMP_UNTYPED=1 backfill run.
  // Most are supplier marketing line names (Syzmik / BizCollection /
  // BizCare product ranges) or internal IDs that have no semantic value
  // to a SC Prints customer browsing the storefront. They were silently
  // title-cased and added as tags by the old fall-through behaviour,
  // polluting both the tag table and the /store ?tag=… filter dropdown.
  // ──────────────────────────────────────────────────────────────────
  // Syzmik marketing range labels
  "syzmik essentials",
  // Syzmik product line names
  "streetworx",
  "engineered-outerwear",
  "rugged cooling", // Syzmik cooling-fabric range — promote to TAG_ALIASES if we want a "Cooling" canonical later
  "antarctic",
  "meta",
  "sonar",
  "renegade",
  // NB: "fire-armour" lives in TAG_ALIASES above — it's a safety-compliance
  // signal, not noise. Don't drop it here.
  // BizCollection (Workwear / Sports) product line names
  "aero",
  "hype",
  "triton",
  "jet",
  "cambridge",
  "sprint",
  "razor",
  "elite",
  "talon",
  "charger",
  "cyber",
  "resort",
  "splice",
  "rival",
  "oceana",
  "shadow",
  "viva",
  "nitro",
  "united",
  "fusion",
  "blade",
  "edge",
  "balance",
  "byron",
  "action",
  "profile",
  // Biz Care medical line names
  "avery",
  "riley",
  "tokyo",
  "beauty",
  // Biz Collection internal pricing/sort flags (not customer-facing)
  "bizlist18101",
  "bizlist18103",
  // Marketing labels — descriptive but not semantic enough to filter on
  "basic",
  "all",
  "collections",
  "new colors",
  "ice",
  "casualwear",
  "teamwear",
  "fitness for all",
  "2017 power up",
  "careers",
  "early learning",
  // Generic absence indicators — every product without a hi-vis classification
  // would otherwise carry these. Tagging the absence of a feature is noise.
  "non hi vis",
  "hi vis non taped", // safety-coding variant; rolls up into "Hi-Vis" via the alias above
  "non taped",
  // Cultural / Biz Care medical sub-line names — drop unless we later want
  // dedicated facets for them. "Hijab" is a real garment but the catalog has
  // only ~1-2 SKUs and they're tagged as Healthcare already.
  "underscrubs",
  "t-tops",
  "hijab",
  "health", // ambiguous; "Healthcare" is the canonical, already aliased from "health aged care"
  // Fabric texture / descriptor terms — too granular to be useful as filter
  // tags. Real fabric composition (Cotton / Polyester / Bamboo) is captured
  // separately via the existing fabric aliases above.
  "cotton rich",
  "micro waffle",
  "viscose",
  "blends",
  // Misc style descriptors that are already captured elsewhere
  "fitted",
  "printed",
])

/**
 * Set of lowercase tag values that should be treated as garment-type indicators
 * (i.e. inputs to product_type derivation). When `normalizeTags` sees one of
 * these, it skips it — those values belong in product_type, not in tags.
 *
 * Built lazily from PRODUCT_TYPE_ALIASES keys so the two stay in sync.
 */
let GARMENT_TYPE_RAW_KEYS_CACHE: Set<string> | null = null
function getGarmentTypeRawKeys(): Set<string> {
  if (!GARMENT_TYPE_RAW_KEYS_CACHE) {
    GARMENT_TYPE_RAW_KEYS_CACHE = new Set(Object.keys(PRODUCT_TYPE_ALIASES))
  }
  return GARMENT_TYPE_RAW_KEYS_CACHE
}

function internalTitleCase(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ")
}

/**
 * Demographic detection in product titles. Shared with `shop-categories.ts`
 * (audience inference) so a single regex source-of-truth backs both the
 * tag pipeline and the menu drill-down.
 */
// "wo's" is AS Colour's shorthand for "women's" — appears in titles like
// "Wo's Mali Racerback", "Wo's Heavy Hood". Match it so the demographic
// tag and audience routing fire.
export const TITLE_KW_WOMENS = /\b(women|womens|woman|women's|ladies|ladie's|lady|female|wo's)s?\b/i
export const TITLE_KW_MENS = /\b(mens|men's|gents|gentlemen)\b/i
export const TITLE_KW_KIDS = /\b(kid|kids|youth|child|children|infant|baby|babies|toddler|boys|boy|girls|girl)s?\b/i

/**
 * Walk a product title right-to-left and return the first match against
 * `PRODUCT_TYPE_ALIASES`. Right-to-left because garment-type words tend
 * to sit at the END of the title (e.g. "Parcel TOTE", "Womens Venture
 * Short Sleeve POLO", "Mens Classic Crew TEE"). Left-to-right would let
 * descriptive prefixes like "Crew" win over the real garment type at
 * the end.
 *
 * At each position, the longest multi-word match (up to 4 tokens) wins,
 * so "Long Sleeve Shirt" → "Longsleeves" not "Shirts". Returns null
 * when nothing matches; pushes a log line so the alias map can be
 * extended when a real product falls through.
 */
const SHORT_SLEEVE = /\bshort[\s-]*sleeved?s?\b/gi

/**
 * A product typed "Shorts" only because its title or tags say "Short Sleeve"
 * (Dec 2026: ~70 live polos, shirts and chef jackets sat in the Shorts menus).
 */
export function isShortSleeveMistype(type: string | null | undefined, title: string | null | undefined): boolean {
  const t = title ?? ""
  return type === "Shorts" && new RegExp(SHORT_SLEEVE.source, "i").test(t) && !/\bshorts\b/i.test(t)
}

export function inferTypeFromTitle(
  title: string | null | undefined,
  unknownLog?: string[]
): string | null {
  if (!title?.trim()) return null
  const tokens = title
    .toLowerCase()
    // "Cargo Pants - knee pads not included": the missing part isn't the garment.
    .replace(/[^-–,()]*\bnot included\b[^-–,()]*/g, " ")
    // "Polo - Short Sleeve": sleeve length, not the garment ("short" alone means Shorts).
    .replace(SHORT_SLEEVE, " ")
    .replace(/[^a-z0-9\s\-/]/g, " ")
    .split(/[\s\-/]+/)
    .filter(Boolean)
  if (!tokens.length) return null

  for (let end = tokens.length - 1; end >= 0; end--) {
    const maxLen = Math.min(4, end + 1)
    for (let len = maxLen; len >= 1; len--) {
      const start = end - len + 1
      const phrase = tokens.slice(start, end + 1).join(" ")
      const canonical = PRODUCT_TYPE_ALIASES[phrase]
      if (canonical) return canonical
    }
  }
  unknownLog?.push(
    `[title-fallback] No garment-type alias matched any phrase in title "${title}" — leaving product_type unset.`
  )
  return null
}

/**
 * Return a canonical demographic tag ("Men" / "Women" / "Kids") inferred
 * from a product title, or null if no demographic cue is present. Kids
 * cues win over womens/mens cues (a "Kids Womens Polo" doesn't exist in
 * practice; the rare clash is safer biased toward kids). Order matches
 * `shop-categories.ts:inferAudience`.
 */
export function inferDemographicTagFromTitle(
  title: string | null | undefined
): "Men" | "Women" | "Kids" | null {
  if (!title) return null
  if (TITLE_KW_KIDS.test(title)) return "Kids"
  if (TITLE_KW_WOMENS.test(title)) return "Women"
  if (TITLE_KW_MENS.test(title)) return "Men"
  return null
}

/**
 * Demographic tag values the storefront's audience browse filters on.
 * A product needs at least one of these or it disappears from every
 * audience drill-down (mens/womens/kids menus, mega-menu, etc.).
 */
const DEMOGRAPHIC_TAG_VALUES = new Set(["Men", "Women", "Kids", "Unisex"])

/**
 * Product types where no garment cut implies a demographic and the title
 * almost never carries a "Mens"/"Womens"/"Kids" cue (e.g. bags, aprons,
 * caps, towels). For these we default the demographic tag to "Unisex" so
 * the storefront audience filter still surfaces them.
 *
 * `inferAudiences()` in shop-categories.ts treats Unisex as "show in BOTH
 * mens and womens browse" — so a Unisex tote ends up under both
 * `/mens/bags` and `/womens/bags` automatically, on top of any workwear
 * routing the brand context provides.
 *
 * Conservative on purpose: only types whose entire catalog is genderless.
 * Apparel types (T-Shirts, Polos, Hoodies, …) stay strict — they need an
 * explicit Mens/Womens/Kids tag because the cut is gendered.
 */
const GENDERLESS_PRODUCT_TYPES = new Set([
  "Accessories",
  "Aprons",
  "Bags",
  "Headwear",
  "Socks",
])

/**
 * Brand handles whose catalog convention is "unisex unless explicitly
 * gendered". AS Colour designs the bulk of their apparel as unisex (the
 * Staple Tee, Heavy Tee, Premium Hood, Stock Crew, …) and only ship a
 * gender field on their handful of Womens-only / Mens-only items. The
 * absence of a gender in their API is intentional — not a data gap — so
 * we default these products to Unisex once title inference has had its
 * chance to find a more specific cue.
 *
 * Ramo is added with the same convention — most of their catalog is
 * general apparel where the title (e.g. "Ranger Polo") and CSV columns
 * carry no demographic cue. Without this fallback, ungendered Ramo
 * products land without a Unisex tag (audience CATEGORY routing still
 * defaults to mens+womens via shop-categories.ts:inferAudiences, but the
 * Unisex tag matters for storefront filters + reporting).
 *
 * FashionBiz (Biz Collection / Biz Care / Biz Corporates / Syzmik) and
 * Aussie Pacific are excluded on purpose: their products carry explicit
 * gender via `gender` / `main_category`, so a missing demographic there
 * is a data issue worth surfacing, not a unisex default.
 */
const UNISEX_BY_DEFAULT_BRAND_HANDLES = new Set(["as-colour", "ascolour", "ramo"])

/**
 * Convenience wrapper for per-supplier importers. Takes the result of
 * a supplier classifier and a product title, and fills the gaps:
 *
 *  - If `productType` is null, attempt `inferTypeFromTitle`.
 *  - If a demographic tag (Men/Women/Kids) isn't already in `tags`,
 *    attempt `inferDemographicTagFromTitle` and append it.
 *  - If still no demographic tag AND the resolved product_type is in
 *    `GENDERLESS_PRODUCT_TYPES`, append "Unisex" — covers accessory
 *    catalogs whose titles never carry a Mens/Womens/Kids cue.
 *  - If still no demographic AND `brandHandle` is one whose catalog is
 *    unisex by default (AS Colour), append "Unisex". Applies only when
 *    every earlier signal has been exhausted, so an explicit Mens /
 *    Womens / Kids cue in either the classifier output or the title
 *    always wins.
 *
 * Returns a new object (does not mutate input). Use this in every
 * supplier importer after the classifier so empty type/tag fields from
 * sparse API data don't ship to production.
 */
export function applyTitleFallbacks(
  result: { productType: string | null; tags: string[] },
  title: string | null | undefined,
  unknownLog?: string[],
  brandHandle?: string | null
): { productType: string | null; tags: string[] } {
  const out = {
    productType: result.productType,
    tags: [...result.tags],
  }
  if (!out.productType) {
    out.productType = inferTypeFromTitle(title, unknownLog)
  }
  // Some titles name no garment ("Cotton Pique Knit With Piping") while a tag does ("Polo").
  if (!out.productType) {
    out.productType = out.tags.map((t) => PRODUCT_TYPE_ALIASES[t.trim().toLowerCase()]).find(Boolean) ?? null
  }
  const demographic = inferDemographicTagFromTitle(title)
  if (demographic && !out.tags.includes(demographic)) {
    out.tags.push(demographic)
  }
  // Genderless-type fallback: bags/aprons/headwear/socks/accessories.
  if (
    !out.tags.some((t) => DEMOGRAPHIC_TAG_VALUES.has(t)) &&
    out.productType &&
    GENDERLESS_PRODUCT_TYPES.has(out.productType)
  ) {
    out.tags.push("Unisex")
  }
  // Brand-convention fallback: AS Colour's apparel is unisex unless
  // explicitly gendered. Other suppliers tag explicitly so absence
  // means data gap, not unisex default.
  if (
    !out.tags.some((t) => DEMOGRAPHIC_TAG_VALUES.has(t)) &&
    out.productType &&
    brandHandle &&
    UNISEX_BY_DEFAULT_BRAND_HANDLES.has(brandHandle)
  ) {
    out.tags.push("Unisex")
  }
  return out
}

/**
 * Map a raw supplier string to a canonical product type name.
 * Falls back to title-cased trimmed value for unknowns, and pushes a log
 * message to unknownLog so the alias map can be extended.
 * Returns null for empty/null input.
 */
export function normalizeProductType(
  raw: string | null | undefined,
  unknownLog?: string[]
): string | null {
  if (!raw?.trim()) return null
  const trimmed = raw.trim()
  const key = trimmed.toLowerCase()
  const canonical = PRODUCT_TYPE_ALIASES[key]
  if (canonical) return canonical
  const fallback = internalTitleCase(trimmed)
  unknownLog?.push(
    `[product_type] Unknown raw value "${trimmed}" → fell back to "${fallback}"`
  )
  return fallback
}

/**
 * Map an array of raw supplier strings to deduplicated canonical tag names.
 *
 * Silently dropped:
 *   - null/empty values
 *   - garbage placeholders (e.g. "TO BE FILLED IN", "N/A")
 *   - explicit drop list (supplier-internal range names, model names, etc.
 *     — see DROP_TAG_VALUES)
 *   - exact garment-type indicators (anything in PRODUCT_TYPE_ALIASES) —
 *     these belong in product_type, not as tags
 *   - compound tags whose tokens contain a garment-type indicator
 *     (e.g. "shirts and polos", "syzmik-shirts", "clearance tees") —
 *     these are garment-type aliases, not useful as attribute tags
 *
 * Unknown values fall back to title-case and are logged so the alias map
 * can be extended.
 */
export function normalizeTags(
  raws: (string | null | undefined)[],
  unknownLog?: string[]
): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  const garmentTypeKeys = getGarmentTypeRawKeys()
  for (const raw of raws) {
    if (!raw?.trim()) continue
    const trimmed = raw.trim()
    const key = trimmed.toLowerCase()
    if (GARBAGE_TAG_VALUES.has(key)) continue
    if (DROP_TAG_VALUES.has(key)) continue
    if (garmentTypeKeys.has(key)) continue
    // Token-based filter: drop multi-word tags whose LAST token is a
    // garment-type indicator (compounds where the head noun is the
    // garment type, e.g. "Clearance Tees" / "Syzmik Shirts" / "Shirts
    // and Polos"). Only the trailing token matters — modifier tokens at
    // the front are fine ("Short Sleeve" has "short" → Shorts as a
    // FRONT modifier, but the tag is sleeve length, not a shorts
    // compound, so it must pass).
    const tokens = key.split(/[\s\-_]+/).filter(Boolean)
    if (
      tokens.length > 1 &&
      garmentTypeKeys.has(tokens[tokens.length - 1])
    ) {
      continue
    }
    let canonical = TAG_ALIASES[key]
    if (!canonical) {
      canonical = internalTitleCase(trimmed)
      unknownLog?.push(
        `[tag] Unknown raw value "${trimmed}" → fell back to "${canonical}"`
      )
    }
    if (!seen.has(canonical)) {
      seen.add(canonical)
      out.push(canonical)
    }
  }
  return out
}

/**
 * Derive Medusa product_type and tags from an AS Colour product.
 *   product_type ← product.productType (real API field) or product.category (legacy)
 *   tags         ← product.gender + product.fit
 */
export function classifyAsColourProduct(
  product: AsColourProduct,
  unknownLog?: string[]
): { productType: string | null; tags: string[] } {
  // The real AS Colour API returns the garment category in a `productType`
  // field (per the comments in import-as-colour-from-api.ts). Older snapshots
  // may use `category` — try both.
  const rawType = (product as any).productType ?? product.category
  const productType = normalizeProductType(rawType, unknownLog)
  const rawTags = [
    (product as any).gender as string | undefined,
    (product as any).fit as string | undefined,
  ]
  const tags = normalizeTags(rawTags, unknownLog)
  return { productType, tags }
}

/**
 * Derive Medusa product_type and tags from a FashionBiz product.
 *
 * product_type: scan product.tags[] for the first entry that resolves to a
 *   garment-type alias. For each tag, try exact match first, then split on
 *   whitespace/hyphens/underscores and check each token (so "syzmik-shirts"
 *   resolves via "shirts", "clearance tees" via "tees"). If no tag resolves,
 *   product_type is left null — better to leave it unset than guess wrong.
 *
 * tags: all of product.tags + gender + fit + sleeve + industry + tech,
 *   normalised through TAG_ALIASES and deduplicated. Garment-type indicators
 *   are excluded automatically (they're the product_type, not a tag).
 */
export function classifyFashionBizProduct(
  product: Pick<
    FashionBizProduct,
    "slug" | "tags" | "gender" | "fit" | "sleeve" | "industry" | "tech"
  >,
  unknownLog?: string[]
): { productType: string | null; tags: string[] } {
  const rawTags = product.tags ?? []

  const sleeveDescriptor = /^(short|long|3\/4)\s+sleeve(s)?$/i
  // `industry` names the garment ("Tunic", "Cardigan", "High Visibility Polo;Polo") where tags
  // are looser (a cardigan is tagged "knitwear"). Used only when every value names the same
  // garment: "Hi Visibility Fleece, Shirt;Shirt;Hoodie" is a sweatshirt, and "Accessories"
  // covers chef caps as well as buttons.
  const industryTypes = new Set(
    (product.industry ?? "").split(/[;,]/).map((s) => inferTypeFromTitle(s)).filter(Boolean)
  )
  industryTypes.delete("Accessories")
  let productType: string | null = industryTypes.size === 1 ? [...industryTypes][0]! : null
  // A tag naming two garments ("shirts and polos") is a category, not the
  // garment: used only when no other tag names one.
  let mixedCategoryType: string | null = null
  for (const t of productType ? [] : rawTags) {
    if (!t?.trim()) continue
    const key = t.trim().toLowerCase()
    // "Short Sleeve" is sleeve length; its "short" token would read as Shorts.
    if (sleeveDescriptor.test(key)) continue
    if (key in PRODUCT_TYPE_ALIASES) {
      productType = PRODUCT_TYPE_ALIASES[key]
      break
    }
    // Token-based fallback: handles "syzmik-shirts", "clearance tees", etc.
    // Right to left: the garment is the last word ("short sleeve polos" → Polos).
    const types = key
      .split(/[\s\-_]+/)
      .reverse()
      .filter((token) => token && token in PRODUCT_TYPE_ALIASES)
      .map((token) => PRODUCT_TYPE_ALIASES[token])
    if (!types.length) continue
    if (new Set(types).size > 1) {
      mixedCategoryType ??= types[0]
      continue
    }
    productType = types[0]
    break
  }
  productType ??= mixedCategoryType

  if (!productType && rawTags.length > 0) {
    unknownLog?.push(
      `[fashionbiz product_type] No garment-type tag found in tags=[${rawTags.join(", ")}] for slug="${product.slug ?? "unknown"}" — leaving product_type unset.`
    )
  }

  // FashionBiz's `tags[]` array is sometimes stale or wrong about
  // sleeve length — e.g. Syzmik ZH390 has sleeve="Long" but tags
  // include "short sleeve". The structured `sleeve` field is FB's
  // source of truth, so we filter sleeve-length descriptors out of
  // rawTags before normalising and let `product.sleeve` alone provide
  // that signal.
  const filteredRawTags = rawTags.filter((t) => !sleeveDescriptor.test(t ?? ""))

  const allRawTags: (string | null | undefined)[] = [
    ...filteredRawTags,
    product.gender,
    product.fit,
    product.sleeve,
    product.industry,
    product.tech,
  ]
  const tags = normalizeTags(allRawTags, unknownLog)

  return { productType, tags }
}

/**
 * Derive Medusa product_type and tags from an Aussie Pacific product.
 *
 * AP exposes `main_category`, `sub_category`, and `style` (a range/
 * collection name like "Bayview", "Botany"). Observed:
 *
 *   main_category   sub_category    style
 *   "Ladies"        "Shirts"        "Bayview"
 *   "Mens"          "Polos"         "Botany"
 *
 * `main_category` is usually a demographic (Ladies/Mens/Kids), not a
 * garment shape, so we look up `sub_category` first for the product
 * type. We use STRICT alias matching (no title-case fallback) so that
 * demographic strings like "Ladies" never leak through as a Type — they
 * flow into the tag pipeline instead, where `ladies → Women` etc. are
 * already mapped (see TAG_ALIASES).
 *
 * `style` is the AP range/collection name and is already present in the
 * product title (e.g. "BAYVIEW LADY SHIRT 3/4 SLEEVE - 2906T"), so it
 * adds no customer-facing value as a tag and is dropped.
 */
export function classifyAussiePacificProduct(
  product: Pick<
    AussiePacificProduct,
    "main_category" | "sub_category" | "style" | "style_code"
  >,
  unknownLog?: string[]
): { productType: string | null; tags: string[] } {
  // Map AP demographic tokens → canonical tags. DEMOGRAPHIC_KEYS — the tokens
  // that must NEVER become a productType even though e.g. "kids" is also in
  // PRODUCT_TYPE_ALIASES — is exactly this map's key set.
  const DEMOGRAPHIC_TO_TAG: Record<string, string> = {
    ladies: "Women",
    lady: "Women",
    women: "Women",
    womens: "Women",
    woman: "Women",
    mens: "Men",
    men: "Men",
    kids: "Kids",
    kid: "Kids",
    youth: "Kids",
    youths: "Kids",
    children: "Kids",
    child: "Kids",
    boys: "Kids",
    boy: "Kids",
    girls: "Kids",
    girl: "Kids",
    unisex: "Unisex",
  }
  const DEMOGRAPHIC_KEYS = new Set(Object.keys(DEMOGRAPHIC_TO_TAG))

  // Lookup a productType from a raw string. First try exact alias; if that
  // fails, split into tokens and return the first GARMENT (non-demographic)
  // token that resolves. This handles AP's compound sub_categories like
  // "Kids Polos" → "Polos", "Mens T-Shirts" → "T-Shirts", "Womens Tees" →
  // "T-Shirts".
  const lookupType = (raw: string | null | undefined): string | null => {
    if (!raw?.trim()) return null
    const key = raw.trim().toLowerCase()
    const exact = PRODUCT_TYPE_ALIASES[key]
    if (exact && !DEMOGRAPHIC_KEYS.has(key)) return exact
    for (const token of key.split(/[\s\-_/]+/).filter(Boolean)) {
      if (DEMOGRAPHIC_KEYS.has(token)) continue
      const t = PRODUCT_TYPE_ALIASES[token]
      if (t) return t
    }
    return null
  }
  // sub_category first (more specific), main_category second.
  const productType =
    lookupType(product.sub_category) ?? lookupType(product.main_category)

  if (!productType && (product.main_category || product.sub_category)) {
    unknownLog?.push(
      `[aussie-pacific product_type] Could not resolve type from sub="${product.sub_category ?? ""}" main="${product.main_category ?? ""}" for style_code="${product.style_code ?? "unknown"}" — leaving product_type unset.`
    )
  }

  // Tags: AP's main_category is a demographic (Ladies/Mens/Kids/Unisex),
  // not a garment shape. Map it directly to a canonical demographic tag.
  // We bypass normalizeTags for this because "kids" is also in
  // PRODUCT_TYPE_ALIASES (it's both a demographic AND a garment-type
  // indicator), which would otherwise cause normalizeTags to filter it.
  //
  // `style` (Bayview, Botany, …) is intentionally NOT a tag — it's
  // already in the product title and means nothing to customers.
  // `sub_category` is also not surfaced as a tag — when it doesn't
  // resolve to the productType it's usually a garment-type variant
  // ("Long Sleeve Shirts") that adds noise; the title already conveys
  // shape.
  const tags: string[] = []
  const seenTags = new Set<string>()
  // Look for demographic tokens in BOTH main_category and sub_category.
  // Examples: main="Kids", sub="Kids Polos" → tag "Kids"; main="Polos",
  // sub="Mens Polos" → tag "Men".
  for (const raw of [product.main_category, product.sub_category]) {
    const key = (raw ?? "").trim().toLowerCase()
    if (!key) continue
    // Exact match first.
    const exactTag = DEMOGRAPHIC_TO_TAG[key]
    if (exactTag && !seenTags.has(exactTag)) {
      seenTags.add(exactTag)
      tags.push(exactTag)
      continue
    }
    // Token split for compounds ("Kids Polos", "Mens-Polos").
    for (const token of key.split(/[\s\-_/]+/).filter(Boolean)) {
      const t = DEMOGRAPHIC_TO_TAG[token]
      if (t && !seenTags.has(t)) {
        seenTags.add(t)
        tags.push(t)
      }
    }
  }

  return { productType, tags }
}

/**
 * Derive Medusa product_type and tags from a DNC Workwear CSV row.
 *
 * DNC's price-list CSV carries no structured taxonomy — only Description
 * (the product title) and Description2/3 (colour + size). So this classifier
 * is intentionally minimal: it returns null type / empty tags and lets
 * `applyTitleFallbacks` do all the work. The DNC brand handle is in
 * `WORKWEAR_BRAND_HANDLES`, so audience routing into Workwear happens via
 * `inferAudiences` regardless of what we put here.
 */
export function classifyDncProduct(
  _row: Record<string, string>,
  _unknownLog?: string[]
): { productType: string | null; tags: string[] } {
  return { productType: null, tags: [] }
}

/**
 * Derive Medusa product_type and tags from a Ramo CSV row.
 *
 * Ramo's CSV has two type signals of very different quality (observed in
 * Export_Core_2026-02 across 13,801 rows):
 *
 *  - `attribute_type`: 30 distinct values, almost entirely garment words —
 *    "T-shirts", "Hoodie", "Polo", "Jacket", "Apron", "Bib", … plus
 *    comma-separated combos like "Fleece,Hoodie". This is the reliable
 *    type signal.
 *  - `primary_category`: 101 distinct values, mostly marketing range names
 *    ("Greatness Range", "Accelerator Range", "Kangaroo Pocket") or generic
 *    catch-alls ("All Products", "Accessories"). Often wrong — e.g. AP403B
 *    "Full-bib Apron" carries `primary_category="Accessories"` even though
 *    `attribute_type="Apron"` and the title says "Apron". Useful for
 *    demographic cues (Ladies/Mens/Kids variants) but unreliable for type.
 *
 * Strategy:
 *  - Type: try `attribute_type` first, then `primary_category` as fallback,
 *    then null → let `applyTitleFallbacks` use the title (most reliable signal).
 *  - Demographic tag: scan `primary_category` for Ladies/Mens/Kids tokens —
 *    that's where they live (e.g. "Ladies Polos", "Kids Tees").
 *  - Demographic-only tokens never become productType — defensive pattern
 *    copied from `classifyAussiePacificProduct`.
 */
export function classifyRamoProduct(
  row: Record<string, string>,
  unknownLog?: string[]
): { productType: string | null; tags: string[] } {
  const RAMO_DEMOGRAPHIC_TO_TAG: Record<string, string> = {
    ladies: "Women",
    lady: "Women",
    women: "Women",
    womens: "Women",
    woman: "Women",
    mens: "Men",
    men: "Men",
    kids: "Kids",
    kid: "Kids",
    youth: "Kids",
    youths: "Kids",
    children: "Kids",
    child: "Kids",
    boys: "Kids",
    boy: "Kids",
    girls: "Kids",
    girl: "Kids",
    unisex: "Unisex",
  }
  const RAMO_DEMOGRAPHIC_KEYS = new Set(Object.keys(RAMO_DEMOGRAPHIC_TO_TAG))

  // Token-aware type resolver. Accepts a comma-separated value (Ramo's
  // attribute_type sometimes carries "Jacket,Hoodie" / "Fleece,Hoodie").
  // Tries exact alias first, then splits on commas / whitespace / hyphens
  // / underscores / slashes, returning the first token that resolves to a
  // canonical productType. Demographic-only tokens are skipped so a value
  // like "Ladies" never becomes the productType.
  const tryResolveType = (raw: string | null | undefined): string | null => {
    if (!raw?.trim()) return null
    const k = raw.trim().toLowerCase()
    const exact = PRODUCT_TYPE_ALIASES[k]
    if (exact && !RAMO_DEMOGRAPHIC_KEYS.has(k)) return exact
    for (const token of k.split(/[,\s\-_/]+/).filter(Boolean)) {
      if (RAMO_DEMOGRAPHIC_KEYS.has(token)) continue
      const t = PRODUCT_TYPE_ALIASES[token]
      if (t) return t
    }
    return null
  }

  const attributeTypeRaw = (row["attribute_type"] ?? "").trim()
  const primaryRaw = (row["primary_category"] ?? "").trim()

  // Type: attribute_type (reliable) → primary_category (lower confidence) → null.
  const productType =
    tryResolveType(attributeTypeRaw) ?? tryResolveType(primaryRaw)

  if (!productType && (attributeTypeRaw || primaryRaw)) {
    unknownLog?.push(
      `[ramo product_type] Could not resolve from attribute_type="${attributeTypeRaw}" / primary_category="${primaryRaw}" — leaving null for title fallback.`
    )
  }

  // Demographic tag — extracted from primary_category tokens (that's where
  // Ladies/Mens/Kids cues live in Ramo's CSV).
  const tags: string[] = []
  const seenTags = new Set<string>()
  if (primaryRaw) {
    const pk = primaryRaw.toLowerCase()
    const exactDemo = RAMO_DEMOGRAPHIC_TO_TAG[pk]
    if (exactDemo && !seenTags.has(exactDemo)) {
      seenTags.add(exactDemo)
      tags.push(exactDemo)
    } else {
      for (const token of pk.split(/[,\s\-_/]+/).filter(Boolean)) {
        const t = RAMO_DEMOGRAPHIC_TO_TAG[token]
        if (t && !seenTags.has(t)) {
          seenTags.add(t)
          tags.push(t)
        }
      }
    }
  }

  return { productType, tags }
}

/**
 * Derive Medusa product_type and tags from a grouped Gildan product.
 *
 * Gildan's xlsx ships two structured taxonomy columns whose meaning
 * depends on each other:
 *
 *   Sub1         Sub2          → product_type
 *   T-Shirt      Crew Neck     → T-Shirts (NOT Sweatshirts — "Crew Neck"
 *                                here means the T-shirt has a crew collar,
 *                                not that it's a crewneck sweatshirt)
 *   T-Shirt      Long Sleeve   → Longsleeves
 *   T-Shirt      Tank Top      → Tanks
 *   T-Shirt      Polo          → Polos (Gildan mislabel — Sub1 is wrong)
 *   T-Shirt      V-Neck        → T-Shirts (V-Neck is a SHAPE — shop-categories.ts
 *                                routes the title-based v-necks sub)
 *   T-Shirt      Sueded/CVC/Polyester → T-Shirts (fabric variants in Sub2)
 *   Fleece       Sweatshirt/Crewneck/Crew Neck → Sweatshirts
 *   Fleece       Hooded/Hoodie → Hoodies
 *   Fleece       Sweatpants    → Trackpants
 *   Fleece       Blanket       → Accessories
 *   French Terry Jacket        → Jackets
 *   French Terry Bottoms       → Pants
 *   French Terry T-SHIRT       → T-Shirts
 *   Bottoms      Shorts        → Shorts
 *   Bottoms      Pants         → Pants
 *   Polo         (any)         → Polos
 *   Tank/Tanks   (any)         → Tanks
 *   Cap          (any)         → Headwear
 *   Bags         Tote          → Bags
 *
 * Because "Crew Neck" alone in `PRODUCT_TYPE_ALIASES` maps to Sweatshirts
 * (correct for AS Colour / other suppliers where Crewneck = sweatshirt),
 * we can't just feed Sub2 through `normalizeProductType` — it would
 * mis-classify 3,395 T-shirts. The 2D table below is supplier-specific
 * and intentional.
 *
 * tags: gender (col 8) is the most reliable demographic signal — feeds
 * straight through `normalizeTags` (Toddler/Youth/Womens already aliased
 * to Kids/Women in TAG_ALIASES). Fit (col 9) feeds through normalizeTags
 * for "Boxy Fit", "Modern Classic Fit" etc. Top tier (col 16) is mostly
 * redundant with gender but provides a fallback when gender is null.
 */
const GILDAN_SUB1_SUB2_TO_TYPE: Record<string, Record<string, string>> = {
  "t-shirt": {
    "long sleeve": "Longsleeves",
    "tank top": "Tanks",
    polo: "Polos",
    // All other Sub2 values (Crew Neck/Crew neck/Crewneck/V-Neck/CVC/
    // Sueded/Polyester) keep the Sub1-default "T-Shirts".
  },
  fleece: {
    sweatshirt: "Sweatshirts",
    "crew neck": "Sweatshirts",
    crewneck: "Sweatshirts",
    hooded: "Hoodies",
    hoodie: "Hoodies",
    sweatpants: "Trackpants",
    blanket: "Accessories",
  },
  "french terry": {
    jacket: "Jackets",
    bottoms: "Pants",
    "t-shirt": "T-Shirts",
  },
  bottoms: {
    shorts: "Shorts",
    pants: "Pants",
  },
  bags: {
    tote: "Bags",
  },
}

/** Sub1-only default when Sub2 isn't a known shape modifier. */
const GILDAN_SUB1_DEFAULT_TYPE: Record<string, string> = {
  "t-shirt": "T-Shirts",
  polo: "Polos",
  tank: "Tanks",
  tanks: "Tanks",
  cap: "Headwear",
  bags: "Bags",
}

/** Gildan-specific top-tier values to filter out before tag normalisation. */
const GILDAN_TOP_TIER_NOISE = new Set([
  // "Adult" carries no demographic info that gender doesn't already give us.
  "adult",
  // "Accessories" is a type-level signal, not a tag — already handled by
  // the productType resolver.
  "accessories",
  // "Unisex" maps through normalizeTags already; keep it out of the
  // top-tier loop to avoid double-tagging.
  "unisex",
])

/**
 * Demographic-only token map for Gildan. We bypass `normalizeTags` for
 * these because some tokens — notably "youth" — are in
 * `PRODUCT_TYPE_ALIASES` too (it's both a demographic and a garment
 * indicator depending on supplier). The token-stripping filter inside
 * `normalizeTags` would otherwise drop them. Same workaround as
 * `classifyAussiePacificProduct`.
 */
const GILDAN_DEMOGRAPHIC_TO_TAG: Record<string, string> = {
  womens: "Women",
  women: "Women",
  ladies: "Women",
  lady: "Women",
  mens: "Men",
  men: "Men",
  unisex: "Unisex",
  youth: "Kids",
  kids: "Kids",
  toddler: "Kids",
  toddlers: "Kids",
  infant: "Kids",
  baby: "Kids",
}

export function classifyGildanProduct(
  product: Pick<
    GildanProduct,
    "subcategory1" | "subcategory2" | "gender" | "fit" | "topTierCategory"
  >,
  unknownLog?: string[]
): { productType: string | null; tags: string[] } {
  const sub1 = (product.subcategory1 ?? "").trim().toLowerCase()
  const sub2 = (product.subcategory2 ?? "").trim().toLowerCase()
  const gender = (product.gender ?? "").trim()
  const top = (product.topTierCategory ?? "").trim()
  const fit = (product.fit ?? "").trim()

  // Resolve product type via the (Sub1, Sub2) table → Sub1 default.
  let productType: string | null = null
  const sub2Map = GILDAN_SUB1_SUB2_TO_TYPE[sub1]
  if (sub2Map && sub2 in sub2Map) {
    productType = sub2Map[sub2]
  } else if (sub1 in GILDAN_SUB1_DEFAULT_TYPE) {
    productType = GILDAN_SUB1_DEFAULT_TYPE[sub1]
  }
  if (!productType) {
    unknownLog?.push(
      `[gildan product_type] Unmapped (sub1="${sub1}", sub2="${sub2}") — leaving null for title fallback.`
    )
  }

  // Demographic tag — handled directly (bypassing normalizeTags so
  // "youth" / "kids" survive the garment-type filter).
  const tags: string[] = []
  const seenTags = new Set<string>()
  const addDemographic = (raw: string | null | undefined) => {
    const k = (raw ?? "").trim().toLowerCase()
    if (!k) return
    const canonical = GILDAN_DEMOGRAPHIC_TO_TAG[k]
    if (canonical && !seenTags.has(canonical)) {
      seenTags.add(canonical)
      tags.push(canonical)
    }
  }
  addDemographic(gender)
  // Fall back to top-tier category for the demographic when gender is empty
  // (3 rows in the 2026-01 file). Also picks up "Ladies" → Women when
  // gender is set to something orthogonal.
  if (top && !GILDAN_TOP_TIER_NOISE.has(top.toLowerCase())) {
    addDemographic(top)
  }

  // Fit (Boxy Fit / Classic Fit / Modern Classic Fit / Oversized fit / …)
  // flows through normalizeTags — those land in canonical form via
  // TAG_ALIASES, or fall through title-cased if unknown.
  if (fit) {
    for (const t of normalizeTags([fit], unknownLog)) {
      if (!seenTags.has(t)) {
        seenTags.add(t)
        tags.push(t)
      }
    }
  }

  return { productType, tags }
}

/** One JB's Wear style as grouped from the "SKU - WEBCC Trade" spreadsheet. */
export type JbsWearStyleSource = {
  title: string
  /** e.g. "Hi Vis Tradewear", "Traditional Workwear", "Corporate" */
  category: string
  /** e.g. "Hi Vis Polo", "Fleecys", "Scrubs", "Rugbys" */
  subCategory: string
}

// JB's sub-categories that don't name a garment type ("Rail Workwear" holds
// shirts AND pants, "Scrubs" holds tops AND pants, "Hearing" is muffs AND
// plugs). Left to applyTitleFallbacks, which reads the title.
const JBS_SUB_TITLE_DECIDES = new Set([
  "scrubs",
  "rail workwear",
  "basketball",
  "waiting vest",
  "hearing",
])

/**
 * Derive product_type + tags for a JB's Wear style (JB's Wear, Podium,
 * Colours of Cotton, Johnny Bobbin).
 *   type ← Sub Category with the "Hi Vis " / "Hospitality " prefix stripped
 *          ("Hi Vis Polo" → Polos); fabric/range words defer to the title.
 *   tags ← Category: Hi Vis Tradewear → Hi-Vis, Traditional Workwear →
 *          Industrial (both route to the Workwear audience); Scrubs →
 *          Healthcare. Demographic comes from the title via applyTitleFallbacks
 *          (JB's titles carry LADIES / KIDS / INFANT cues).
 */
export function classifyJbsWearProduct(
  src: JbsWearStyleSource,
  unknownLog?: string[]
): { productType: string | null; tags: string[] } {
  const sub = (src.subCategory ?? "")
    .trim()
    .toLowerCase()
    .replace(/^(hi vis|hospitality)\s+/, "")
  const productType =
    !sub || JBS_SUB_TITLE_DECIDES.has(sub)
      ? null
      : normalizeProductType(sub, unknownLog)

  const tags: string[] = []
  const category = (src.category ?? "").trim().toLowerCase()
  if (category === "hi vis tradewear" || /^hi vis\b/i.test(src.subCategory ?? "")) {
    tags.push("Hi-Vis")
  }
  if (category === "traditional workwear") tags.push("Industrial")
  if (sub === "scrubs") tags.push("Healthcare")
  return { productType, tags }
}

/** One Legend Life style (Stormtech, Legend, Atlantis, Stedman, James Harvest, …). */
export type LegendLifeStyleSource = {
  /** e.g. ["Jackets", "Stormtech", "Softshells", "Corporate"] */
  categorisation: string[]
  /** e.g. ["Men's"] — empty on headwear/bags. */
  genders: string[]
  /** Style name; a hood in the name beats the category (Stormtech files hoodies under Jackets). */
  name?: string | null
}

// Legend Life categories → our raw type aliases, most specific first. Brand /
// range / marketing categories ("Stormtech", "New", "Eco", "Corporate") are
// ignored. "Hoodies and Sweaters" is left to the title (hoodie vs knit), as
// are styles marked "NOT ALLOCATED".
const LEGENDLIFE_CATEGORY_TYPES: Array<[string, string]> = [
  ["vests", "vests"],
  ["stormtech vests", "vests"],
  ["puffers", "jackets"],
  ["softshells", "jackets"],
  ["rain jackets", "jackets"],
  ["3-in-1/system jacket", "jackets"],
  ["stormtech jackets", "jackets"],
  ["jackets", "jackets"],
  ["polo shirts", "polos"],
  ["polos", "polos"],
  ["stormtech polos", "polos"],
  ["performance tees", "tees"],
  ["stormtech tees", "tees"],
  ["tees", "tees"],
  ["singlets", "singlets"],
  ["stormtech shirts", "shirts"],
  ["shirts", "shirts"],
  // Scarves and gloves are also filed under "Headwear", so they come first.
  ["scarves", "accessories"],
  ["gloves", "gloves"],
  ["beanies", "beanies"],
  ["caps", "caps"],
  ["truckers", "caps"],
  ["flat peaks", "caps"],
  ["fitted caps", "caps"],
  ["visors", "headwear"],
  ["buckets", "headwear"],
  ["wide brims", "headwear"],
  ["straw", "headwear"],
  ["headwear", "headwear"],
  ["backpacks", "backpacks"],
  ["totes", "bags"],
  ["satchels", "bags"],
  ["sports and duffles", "bags"],
  ["coolers", "bags"],
  ["stormtech bags", "bags"],
  ["bags", "bags"],
  ["blankets", "blankets"],
  ["towels", "towel"],
  ["umbrellas", "umbrella"],
  ["compendiums", "accessories"],
  ["stormtech accessories", "accessories"],
  ["accessories", "accessories"],
]

/**
 * Derive product_type + tags for a Legend Life style.
 *   type ← the most specific garment category in `categorisation`
 *          (LEGENDLIFE_CATEGORY_TYPES order); null defers to the title.
 *   tags ← genders ("Men's" / "Women's" / "Unisex" / "Youth" → Kids).
 */
export function classifyLegendLifeProduct(
  src: LegendLifeStyleSource,
  unknownLog?: string[]
): { productType: string | null; tags: string[] } {
  const cats = new Set((src.categorisation ?? []).map((c) => c.trim().toLowerCase()))
  const hit = /\bhood(?:s|y|ie|ies|ed)?\b/i.test(src.name ?? "")
    ? (["", "hoodies"] as const)
    : LEGENDLIFE_CATEGORY_TYPES.find(([cat]) => cats.has(cat))
  const productType = hit ? normalizeProductType(hit[1], unknownLog) : null
  // normalizeTags drops "Youth" ("kids" is also a garment-type key), so add Kids directly.
  const youth = (src.genders ?? []).some((g) => /^youth$/i.test(g.trim()))
  const tags = normalizeTags((src.genders ?? []).filter((g) => !/^youth$/i.test(g.trim())), unknownLog)
  return { productType, tags: youth ? [...tags, "Kids"] : tags }
}
