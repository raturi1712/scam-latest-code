/**
 * Permanent redirects for the URLs of the previous ScamMentor site (a WordPress blog on the same domain),
 * which search engines still have indexed. Each old page goes to the closest page of the current site:
 *
 * - a review post about one website   -> that website's review page, /check-website/{domain}
 * - /about-us, /contact-us, /privacy-policy, /disclaimer -> no rule: the current site has pages at
 *   the same addresses
 * - an old page that moved                -> its new address (/terms-conditions -> /terms-and-conditions)
 * - an article, image or info page    -> the home page
 * - archives (categories, authors, dates, pages, community forum) -> the website reviews directory
 *
 * Every rule also covers the old page's sub-paths (WordPress attachment pages such as
 * /{post}/screenshot-2026-02-18-122512/), so they land on the same page instead of a 404.
 * The list comes from the old site's archived URLs; next.config.mjs turns it into redirects.
 */

/** Old review post slug -> the reviewed website's domain. */
export const LEGACY_REVIEW_POSTS = {
  "accurateg-com-scam-or-real-accurateg-review-accurateg-com-shopping-store": "accurateg.com",
  "addmecart-com-review-is-it-safe-or-risky-to-shop-here": "addmecart.com",
  "amerohome-com-review-legit-home-store-or-another-risky-website": "amerohome.com",
  "anaaceous-com-detailed-analysis-key-concerns-when-shopping-on-anaaceous-com": "anaaceous.com",
  "ariatnl-shop-review-is-ariatnl-legit-or-a-scam-store-detailed-analysis": "ariatnl.shop",
  "arisefrom-com-review-what-are-the-possible-risk-associated-with-arisefrom": "arisefrom.com",
  "avelunee-com-review-genuine-store-or-another-risky-online-shop": "avelunee.com",
  "badnanadly-com-detailed-review-legit-or-a-potential-scam": "badnanadly.com",
  "bosexclusive-com-review-is-this-website-legit-or-a-possible-scam": "bosexclusive.com",
  "buylateralhome-com-review-is-this-home-lifestyle-store-genuine-or-just-another-risky-website": "buylateralhome.com",
  "coachics-is-not-a-trusted-website-coachics-com-real-review": "coachics.com",
  "coecla-com-detailed-review-curious-to-know-about-coecla-before-you-buy-from-this-website-read-this": "coecla.com",
  "cottonwardrobe-com-review-simple-clothing-store-or-something-you-should-think-twice-about": "cottonwardrobe.com",
  "doolphie-com-review-all-that-you-need-to-know-about-doolphie": "doolphie.com",
  "dropstates-com-review-a-closer-look-at-what-this-store-really-offers": "dropstates.com",
  "electronw-com-website-review-legit-store-or-another-online-trap": "electronw.com",
  "ellisharpervancouver-com-review-is-this-fashion-store-legit-or-just-another-online-trap": "ellisharpervancouver.com",
  "emilyandrose-toronto-com-review-a-charming-boutique-or-a-carefully-built-online-store": "emilyandrose-toronto.com",
  "emorystore-com-review-legit-store-or-risky-purchase": "emorystore.com",
  "evelynandparker-com-review-a-beautiful-story-or-a-website-you-should-question": "evelynandparker.com",
  "fairsox-com-review-2025-is-it-legit-or-a-scam": "fairsox.com",
  "fastfitstyle-com-review-a-website-that-is-just-1-month-old-but-behaves-like-a-professional-online-store": "fastfitstyle.com",
  "faylunara-com-review-is-this-shopping-website-legit-or-a-scam": "faylunara.com",
  "fewcas-com-review-unveiling-the-truth-behind-the-website": "fewcas.com",
  "florelle-fashion-com-review-what-looks-stylish-may-not-always-be-safe": "florelle-fashion.com",
  "foster-atelier-com-review-is-this-lighting-store-legit-or-a-risky-online-shop": "foster-atelier.com",
  "foxwex-com-review-is-it-a-legit-crypto-gambling-platform-or-a-scam": "foxwex.com",
  "frenira-is-not-a-good-website-frenira-com-scam-alert-frenira-com-review": "frenira.com",
  "fulgous-com-review-what-are-the-possible-risk-associated-with-fulgous": "fulgous.com",
  "goodedgestu-com-review-is-this-online-store-legit-or-a-newly-created-risky-website": "goodedgestu.com",
  "is-raeroice-com-a-good-website-raeroice-com-review-2025": "raeroice.com",
  "jott-com-review-what-are-the-possible-risk-associated-with-jott": "jott.com",
  "katepeterlondon-com-review-is-it-really-a-premium-brand-or-just-another-online-store-with-good-packaging": "katepeterlondon.com",
  "khalejiabaya-com-review-a-detailed-analysis-of-products-policies-and-trustworthiness": "khalejiabaya.com",
  "lilywish-com-review-a-budget-fashion-store-that-looks-tempting-but-needs-careful-attention": "lilywish.com",
  "lindaaura-com-review-this-clothing-website-looks-attractive-but-lets-check-the-details": "lindaaura.com",
  "londonalice-com-review-is-this-stylish-store-worth-your-trust-or-just-another-suspicious-store": "londonalice.com",
  "luckyjourney-shop-review-is-luckyjourney-a-genuine-shopping-platform": "luckyjourney.shop",
  "lucyandporter-com-review-is-this-fashion-store-worth-your-money-or-just-a-risky-trap": "lucyandporter.com",
  "lumenpick-com-review-looks-good-at-first-but-something-feels-off": "lumenpick.com",
  "lune-london-co-uk-review-clean-fashion-store-on-the-surface-but-worth-a-closer-look": "lune-london.co.uk",
  "mezory-london-com-review-a-simple-store-that-raises-complex-questions": "mezory-london.com",
  "missyusabags-com-review-is-missyusabags-a-safe-online-store": "missyusabags.com",
  "moxyna-com-a-careful-look-before-you-trust-this-website": "moxyna.com",
  "neously-com-review-all-that-you-need-to-know-about-neously-com": "neously.com",
  "ottotuoa-shop-review-is-ottotuoa-legit-or-a-scam-store-detailed-analysis": "ottotuoa.shop",
  "outdoorwearseuro-com-is-a-scam-website-stay-away-from-outdoorwearseuro-online-store": "outdoorwearseuro.com",
  "pasephase-com-review-should-you-trust-this-website-or-stay-away": "pasephase.com",
  "pavilook-com-review-a-neatly-built-store-that-leaves-too-many-questions-unanswered": "pavilook.com",
  "permagift-com-review-a-genuine-gift-store-or-another-risky-online-shop": "permagift.com",
  "pinbaodr-com-review-should-you-trust-this-online-store": "pinbaodr.com",
  "pipitea-com-review-is-this-online-tea-store-legit-or-something-you-should-avoid": "pipitea.com",
  "polybtg-com-review-a-genuine-store-or-another-risky-online-trap": "polybtg.com",
  "probabledy-com-review-what-are-they-really-selling-is-it-safe": "probabledy.com",
  "revolutionracesale-com-review-everthing-you-need-to-know-about-revolutionracesale": "revolutionracesale.com",
  "rumposity-review-is-rumposity-com-a-good-website-for-online-shopping-rumposity-com-review": "rumposity.com",
  "savevaulted-com-review-is-this-online-store-safe-or-a-risky-purchase": "savevaulted.com",
  "sorinelle-com-review-is-this-fashion-store-worth-your-money-or-just-another-risky-website": "sorinelle.com",
  "springfarmny-com-review-is-this-handmade-store-genuine-or-risky": "springfarmny.com",
  "strwear-store-review-legit-fashion-store-or-risky-website": "strwear.store",
  "stylesofparis-com-review-is-stylesofparis-legit-or-a-scam-store-detailed-analysis": "stylesofparis.com",
  "suecollura-com-review-024-is-suecollura-com-a-scam-or-legit-suecollura-review": "suecollura.com",
  "sunelva-com-review-stylish-fashion-store-or-another-website-that-looks-attractive-than-it-really-is": "sunelva.com",
  "vollagent-com-review-is-vollagent-a-safe-online-store": "vollagent.com",
  "weial-com-review-is-weial-legit-or-a-scam-store-detailed-analysis": "weial.com",
  "what-is-anunene-com-anunene-com-review-is-anunene-scam-or-legit": "anunene.com",
  "what-is-doramao-com-is-doramao-com-a-real-or-fake-website-read-below": "doramao.com",
  "what-is-jerseyvic-com-is-jerseyvic-com-a-good-website-for-online-shopping-jerseyvic-review": "jerseyvic.com",
  "what-is-vulpitious-is-vulpitious-com-a-real-or-fake-online-store-vulpitious-com-review": "vulpitious.com",
  "wuiaen-com-review-a-fresh-store-or-another-risky-online-shop": "wuiaen.com",
  "xavoryn-com-review-a-stylish-fashion-store-or-another-online-shopping-risk": "xavoryn.com",
  "xsven-com-review-a-comprehensive-review-of-its-legitimacy": "xsven.com",
  "zarino-originals-com-website-review-legit-or-scam": "zarino-originals.com",
  "zenraline-com-review-should-you-trust-this-fashion-store-or-avoid-it": "zenraline.com",

  // Posts about well-known Indian shopping and payment sites (the old blog wrote for an Indian audience).
  "amazon-the-ultimate-shopping-app-for-everything-you-want": "amazon.in",
  "amazon": "amazon.in",
  "amazon-2": "amazon.in",
  "flipkart-the-ultimate-destination-of-online-shopping": "flipkart.com",
  "flipkart": "flipkart.com",
  "unleashing-the-power-of-fashion-a-comprehensive-guide-to-the-ajio-app": "ajio.com",
  "ajio": "ajio.com",
  "make-your-fashion-choices-with-myntra-app": "myntra.com",
  "what-is-bewakoof-com-is-bewakoof-com-a-legit-e-commerce-platform": "bewakoof.com",
  "bewkoof": "bewakoof.com",
  "what-is-firstcry-com-how-does-firstcry-com-works": "firstcry.com",
  "firstcry": "firstcry.com",
  "what-is-jiomart-how-does-jiomart-works-is-jiomart-safe-for-online-shopping": "jiomart.com",
  "jiomart": "jiomart.com",
  "what-is-kreditbee-how-does-it-works-is-kreditbee-safe-or-not-read-review": "kreditbee.in",
  "kreditbee": "kreditbee.in",
  "what-is-paytm-how-does-paytm-works-is-paytm-safe-paytm-review-2024": "paytm.com",
  "paytm": "paytm.com",
  "what-is-tatacliq-com-how-does-tatacliq-com-works": "tatacliq.com",
  "tatacliq": "tatacliq.com",
};

/** Old forum threads about one website, matched before the general /community rule. */
export const LEGACY_COMMUNITY_THREADS = {
  "/community/online-shopping-scams/is-lumenpick-com-a-good-website": "lumenpick.com",
};

/** Old articles, image attachment pages and info pages with no counterpart: the home page. */
export const LEGACY_HOME_PAGES = [
  "sample-page",
  "10-tips-to-stay-safe-and-secure-while-shopping-online",
  "a-beginners-guide-for-online-shopping-tips-and-tricks",
  "exploring-niche-online-shopping-sites-unconventional-finds",
  "how-to-choose-the-right-online-shopping-site-for-electronics",
  "how-to-find-the-best-deals-on-online-shopping-sites",
  "online-shopping-for-tech-gadgets-finding-the-latest-innovations",
  "online-shopping-hacks-how-to-save-time-and-money",
  "online-shopping-vs-brick-and-mortar-which-is-better",
  "the-best-online-shopping-sites-for-beauty-and-skincare-products",
  "the-future-of-online-shopping-trends-to-watch-out-for",
  "the-pros-and-cons-of-using-online-auction-shopping-sites",
  "the-ultimate-guide-to-online-grocery-shopping",
  "top-8-online-shopping-sites-for-fashion-lovers",
  "2009-i605-034-hacker-cybersecurity-horizontal-banner",
  "21727022_6505894",
  "336-2",
  "4661435_2448638",
  "4954407_2621279",
  "5358350_2741840",
  "6505894",
  "close-up-view-online-shopping-concept",
  "image",
  "image-2",
  "online-fashion-shopping-collage",
  "online-fashion-shopping-with-laptop",
  "showing-cart-trolley-shopping-online-sign-graphic",
  "smartphone-near-laptop-shopping-trolley",
  "woman-with-tablet-checking-shopping-cart-see-if-she-has-everything-she-needs-lunch",
];

/** Old pages whose content now lives at a different address. */
export const LEGACY_MOVED_PAGES = {
  "terms-conditions": "/terms-and-conditions",
};

/** Old archive sections (lists of posts): the website reviews directory. */
export const LEGACY_ARCHIVES = ["category", "author", "page", "community", "participant", "participants", "2024", "2025", "2026"];

/** The redirect rules for next.config.mjs: each old page and everything under it, permanent (308). */
export function legacyRedirects() {
  const rule = (source, destination) => ({ source, destination, permanent: true });
  return [
    ...Object.entries(LEGACY_COMMUNITY_THREADS).map(([path, domain]) => rule(`${path}/:rest*`, `/check-website/${domain}`)),
    ...Object.entries(LEGACY_REVIEW_POSTS).map(([slug, domain]) => rule(`/${slug}/:rest*`, `/check-website/${domain}`)),
    ...Object.entries(LEGACY_MOVED_PAGES).map(([slug, destination]) => rule(`/${slug}/:rest*`, destination)),
    ...LEGACY_HOME_PAGES.map((slug) => rule(`/${slug}/:rest*`, "/")),
    ...LEGACY_ARCHIVES.map((slug) => rule(`/${slug}/:rest*`, "/check-website")),
  ];
}
