import { TURNAROUNDS } from "@modules/decoration/lib/rush"

export type ServiceItem = {
  slug: string
  title: string
  /** Search-facing name when the nav label isn't what people type (e.g. "DTF Printing"). */
  seoTitle?: string
  /** Offer-led <meta description>; falls back to shortDescription. */
  metaDescription?: string
  /** Short on-page paragraph naming the studio, Sydney and what we actually do here. */
  localIntro?: string
  shortDescription: string
  heroDescription: string
  bulletPoints: string[]
  bestFor: string
  notIdealFor: string
  typicalTurnaround: string
  /** Explainer blocks under the intro, each an <h2> (what searchers ask about the method). */
  explainer?: { heading: string; body: string }[]
  /** Rendered as an FAQ list plus FAQPage JSON-LD. No prices (content-page rule). */
  faqs?: { q: string; a: string; link?: { href: string; label: string } }[]
}

export const services: ServiceItem[] = [
  {
    slug: "screen-printing",
    title: "Screen Printing",
    metaDescription:
      "Screen printing in Sydney from our Villawood studio — tees, hoodies, hi-vis and uniforms for businesses, clubs and schools. Runs from 25 pieces, Pantone matched, shipped Australia-wide.",
    localIntro:
      "We screen print in-house at our Villawood studio in Sydney's south-west — tees, hoodies, hi-vis workwear and uniforms for businesses, clubs and schools across Sydney, with delivery Australia-wide. Runs start at 25 pieces per design. Bring your own garments or choose from AS Colour, Gildan, Shaka Wear and the rest of our range.",
    shortDescription:
      "Best-value print method for larger runs, delivering bold colour, strong wash durability, and consistent repeat results.",
    heroDescription:
      "Screen printing is ideal when you need reliable, high-impact branding across medium and large quantities. We separate and burn artwork with production-ready setups, match colours accurately, and run quality checks through every print stage for a clean, durable finish.",
    bulletPoints: [
      "Most cost-effective method as order quantities increase",
      "Strong colour opacity and long-term wash performance",
      "Suitable for uniforms, promo campaigns, events, and merch drops",
      "Pantone colour matching available for brand consistency",
    ],
    bestFor:
      "Medium-to-large quantity orders that need strong colour, durability, and repeat consistency across all pieces.",
    notIdealFor:
      "Very small runs with many design variations where setup-heavy methods can be less efficient.",
    typicalTurnaround:
      "Typically around 7-10 business days after artwork approval, depending on run size and garment availability.",
  },
  {
    slug: "embroidery",
    title: "Embroidery",
    metaDescription:
      "Embroidery in Sydney — polos, caps, jackets and workwear stitched in-house at Villawood. Logo digitised, test stitch-out, hundreds of thread colours. From a single garment, shipped Australia-wide.",
    localIntro:
      "Embroidered polos, caps, jackets and workwear, stitched in-house at our Villawood studio in Sydney. We digitise your logo, run a test stitch-out and keep hundreds of thread colours on hand, so corporate, hospitality, healthcare and trade uniforms get the same finish on the first order and the reorder — from a single garment.",
    shortDescription:
      "Premium stitched branding for uniforms and retail garments where a structured, high-end finish is required.",
    heroDescription:
      "Embroidery is perfect for businesses and teams that want a polished, premium look. We digitise your artwork to stitch cleanly, recommend sizing and placement for readability, and run test-outs where needed before full production.",
    bulletPoints: [
      "Premium textured finish that elevates uniforms and branded apparel",
      "Excellent for polos, caps, jackets, workwear, and hospitality garments",
      "Built to hold shape and detail across repeated wear and laundering",
      "In-house digitising support for clean, production-ready stitch files",
    ],
    bestFor:
      "Corporate uniforms, hospitality teams, and retail branding that benefit from a premium stitched finish.",
    notIdealFor:
      "Very fine detail or tiny text that cannot hold clarity in thread at small sizes.",
    typicalTurnaround:
      "Usually 7-10 business days once digitising and sample approval are complete.",
  },
  {
    slug: "digital-transfers",
    title: "Digital Transfers",
    // "dtf printing" / "dtf gang sheet builder" are what people type; the
    // retired /dtf-builder page (pos 5-8 for gang-sheet queries) 301s here.
    seoTitle: "DTF Printing",
    // Transfers are bought in and pressed at Villawood: never say "printed in-house".
    metaDescription:
      "DTF printing in Sydney: full-colour DTF transfers pressed onto tees, hoodies and totes at our Villawood studio. From 1 piece, ready in 3–5 business days, shipped Australia-wide.",
    localIntro:
      "DTF (direct to film) printing from our Villawood studio in Sydney's south-west. Full-colour artwork, photos, names and numbers pressed onto tees, hoodies and totes, from a single shirt to a full team kit. Order online or come in, then collect from the studio or we ship Australia-wide. DTF gang sheets are also printed to order for pressing yourself: send your artwork laid out on a sheet, or ask us to arrange it.",
    shortDescription:
      "Flexible full-colour decoration for short runs, variable data jobs, and fast-turnaround orders.",
    heroDescription:
      "DTF printing puts full-colour artwork on a garment with nothing to set up first. Photos, gradients, fine detail and a different name on every shirt are all fine, and you can order from one piece.",
    bulletPoints: [
      "Unlimited colours: photos, gradients and fine detail print as designed",
      "From 1 piece, with no screens or setup to make first",
      "Every shirt can carry its own name, number or design",
      "Works on dark and light garments",
      "3–5 business days as standard, with priority and express options",
    ],
    bestFor:
      "Small and mid-size runs, full-colour or photo artwork, names and numbers, and jobs with a tight deadline.",
    notIdealFor:
      "Big runs of a bold design in a few solid colours, where screen printing costs less per piece and feels lighter. Not for puffer jackets.",
    typicalTurnaround:
      "Typically 3-5 business days after artwork sign-off, depending on garment supply and print complexity.",
    explainer: [
      {
        heading: "What is DTF printing?",
        body: "DTF stands for direct to film. Your design is printed in full colour onto a clear film with a white layer underneath, coated with a fine adhesive powder and cured. We then heat-press it onto the garment at our Villawood studio. Because there are no screens or stitch files to make first, a single shirt is as easy as a box of fifty.",
      },
      {
        heading: "What can DTF go on?",
        body: "DTF works best on tees, hoodies, crews and tote bags, and it does small prints on caps. The white layer under the colours means it looks just as bright on a black shirt as on a white one. It can't go on puffer jackets, and polyester sportswear needs a different transfer, so ask us first if you're printing team sports gear.",
      },
      {
        heading: "How does a DTF print look and feel?",
        body: "Colours are bright and sharp, and photos, gradients and fine lines come through in full detail. The print sits as a thin, smooth layer on top of the fabric. On a chest logo you'll hardly notice it. A big solid block feels heavier than a screen print, so for a large run of a simple design in a few colours, screen printing is usually the better choice.",
      },
      {
        heading: "Names, numbers and team kits",
        body: "Each transfer can be a different design, so every shirt in an order can carry its own name, number or artwork with nothing extra to set up. That makes DTF the go-to for sports teams, staff shirts with names, and mixed orders where every piece is a little different.",
      },
      {
        heading: "How to order DTF printing",
        body: `Pick a garment, add your design in the customiser and choose DTF. You see the price before you order, and you approve a proof before we press anything. Standard turnaround is ${TURNAROUNDS.dtf.standard}. Need it sooner? Priority takes ${TURNAROUNDS.dtf.priority}, and express is ready the ${TURNAROUNDS.dtf.express?.toLowerCase()}.`,
      },
    ],
    faqs: [
      {
        q: "Is DTF the same as a digital transfer?",
        a: "Yes. DTF stands for direct to film. We call the same service digital transfers elsewhere on the site.",
      },
      {
        q: "Is there a minimum order for DTF printing?",
        a: "No. DTF on our garments starts from one piece, with no setup fee.",
      },
      {
        q: "How do I wash a DTF printed shirt?",
        a: "Turn it inside out and wash it on a cool cycle. Don't iron straight over the print, and line dry where you can.",
      },
      {
        q: "What artwork do I need?",
        a: "A high-resolution PNG with a transparent background is best, but upload what you have. The customiser checks the resolution as you place your design, and you get a proof to approve before anything is pressed.",
      },
      {
        q: "Can you press DTF onto my own garments?",
        a: "Yes. Bring your own shirts, hoodies or bags and we'll press your design onto them.",
        link: { href: "/byo", label: "How bring your own merch works" },
      },
      {
        q: "Can I pick up from the studio?",
        a: "Yes. Collect from our Villawood studio (we close at 3pm), or we ship Australia-wide.",
      },
    ],
  },
  {
    slug: "uv-printing",
    title: "UV Printing",
    shortDescription:
      "Direct-to-surface branding for hard goods and promo products requiring crisp detail and fast turnaround.",
    heroDescription:
      "UV printing allows us to decorate rigid and non-textile items with sharp, high-definition results. It is a strong fit for promotional products, event assets, and branded accessories where clean detail and quick production are important.",
    bulletPoints: [
      "Designed for hard surfaces and specialty promotional items",
      "High-resolution output for logos, text, and fine line detail",
      "Fast-curing process with durable, production-ready finish",
      "Great for branded collateral, accessories, and custom campaigns",
    ],
    bestFor:
      "Promotional products and rigid materials where sharp detail and clean logo placement are critical.",
    notIdealFor:
      "Soft textile garments that are better suited to screen printing, embroidery, or transfer methods.",
    typicalTurnaround:
      "Generally 5-10 business days, based on substrate type, quantity, and finishing requirements.",
  },
  {
    slug: "uv-dtf",
    title: "UV DTF",
    shortDescription:
      "Full-colour UV transfers for hard goods and curved surfaces — bottles, tumblers, helmets, signage, and more.",
    heroDescription:
      "UV DTF pairs the colour fidelity of UV printing with the flexibility of a transfer. We print your artwork onto a clear UV-cured film that you then apply to almost any hard surface — including the curves direct UV printing struggles with. Perfect for branded drinkware, signage accents, and promo runs where shape gets in the way.",
    bulletPoints: [
      "Wraps around curved surfaces — bottles, tumblers, helmets, mugs",
      "High-resolution full-colour artwork including gradients and white",
      "Durable, scratch- and water-resistant finish",
      "Low minimums — great for short runs and prototypes",
    ],
    bestFor:
      "Branded drinkware, promo accessories, and any hard goods with curves or odd shapes where direct UV printing isn't practical.",
    notIdealFor:
      "Soft textile garments — DTF transfers, screen print, or embroidery are better matched to fabric.",
    typicalTurnaround:
      "Typically 3-7 business days after artwork sign-off, depending on quantity and finish requirements.",
  },
]

export const getServiceBySlug = (slug: string) =>
  services.find((service) => service.slug === slug)
