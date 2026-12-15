/**
 * Pure builders for the XML sitemaps (sitemaps.org protocol 0.9, as Google reads it). No database or
 * Next.js imports, so the tests can load this module directly.
 *
 * - /sitemap.xml                 sitemap index: /sitemap-static.xml and every /sitemaps/domains-{n}.xml
 * - /sitemap-static.xml          the site's fixed pages
 * - /sitemaps/domains-{n}.xml    domain review pages, DOMAINS_PER_SITEMAP per file
 *
 * Every <loc> is an absolute https URL on the canonical origin, XML-escaped and listed once.
 * <lastmod> is only written when a real date is known (W3C datetime); Google ignores
 * <changefreq> and <priority>, so they are left out.
 */

export const SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9";
/** Domain review URLs per sitemap file. Google's own limit is 50,000 URLs and 50 MB per file. */
export const DOMAINS_PER_SITEMAP = 5_000;
export const MAX_URLS_PER_FILE = 50_000;

export const STATIC_SITEMAP_PATH = "/sitemap-static.xml";
export const domainSitemapPath = (index) => `/sitemaps/domains-${index}.xml`;

/**
 * Whether saving a review changes the sitemaps. They list indexable reviews with their scan date, so
 * they change when a review becomes indexable (added), is rescanned while indexable (new lastmod) or
 * stops being indexable (removed). A review that was never indexable is not in them.
 */
export function sitemapChanged({ indexable, wasIndexable }) {
  return Boolean(indexable) || Boolean(wasIndexable);
}

/** Parse "domains-{n}.xml" into n, or null. */
export function domainSitemapIndex(file) {
  const match = /^domains-(0|[1-9]\d{0,5})\.xml$/.exec(file || "");
  return match ? Number(match[1]) : null;
}

/**
 * The fixed pages. `lastmod: "reviews"` means the page shows the latest reviews, so it changes whenever
 * a review does. The other pages have no reliable modification date, so none is claimed.
 */
export const STATIC_PAGES = [
  { path: "/" },
  { path: "/check-website", lastmod: "reviews" },
  { path: "/report-website" },
  { path: "/about-us" },
  { path: "/how-we-check-websites" },
  { path: "/contact-us" },
  { path: "/privacy-policy" },
  { path: "/terms-and-conditions" },
  { path: "/disclaimer" },
];

const XML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
export const escapeXml = (value) => String(value).replace(/[&<>"']/g, (char) => XML_ESCAPES[char]);

/** The canonical origin for sitemap URLs: always https, no trailing slash, no path. */
export function canonicalOrigin(siteUrl) {
  const url = new URL(siteUrl);
  url.protocol = "https:";
  return url.origin;
}

/** Absolute canonical URL for a site path. */
export function sitemapUrl(path, origin) {
  return new URL(path.startsWith("/") ? path : `/${path}`, origin).href;
}

/** A W3C datetime (ISO 8601, UTC) for a valid date that is not in the future; otherwise null. */
export function w3cDate(value, now = Date.now()) {
  if (value === null || value === undefined || value === "") return null;
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms) || ms <= 0 || ms > now + 60_000) return null;
  return new Date(ms).toISOString();
}

/** The latest valid date among `values`, as a W3C datetime, or null. */
export function latestDate(values, now = Date.now()) {
  let latest = null;
  for (const value of values) {
    const date = w3cDate(value, now);
    if (date && (!latest || date > latest)) latest = date;
  }
  return latest;
}

/** Split `items` into consecutive chunks of `size` (the last one may be shorter). */
export function chunk(items, size = DOMAINS_PER_SITEMAP) {
  const chunks = [];
  for (let start = 0; start < items.length; start += size) chunks.push(items.slice(start, start + size));
  return chunks;
}

/** Keep the first entry for each loc. */
function uniqueByLoc(entries) {
  const seen = new Set();
  return entries.filter((entry) => {
    if (!entry?.loc || seen.has(entry.loc)) return false;
    seen.add(entry.loc);
    return true;
  });
}

function entryXml(tag, { loc, lastmod }) {
  return `<${tag}><loc>${escapeXml(loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</${tag}>`;
}

/** <urlset> document for [{ loc, lastmod? }]. Duplicates are dropped; at most MAX_URLS_PER_FILE URLs. */
export function urlsetXml(entries) {
  const body = uniqueByLoc(entries).slice(0, MAX_URLS_PER_FILE).map((entry) => entryXml("url", entry)).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="${SITEMAP_NS}">\n${body}${body ? "\n" : ""}</urlset>\n`;
}

/** <sitemapindex> document for [{ loc, lastmod? }]. */
export function sitemapIndexXml(entries) {
  const body = uniqueByLoc(entries).slice(0, MAX_URLS_PER_FILE).map((entry) => entryXml("sitemap", entry)).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="${SITEMAP_NS}">\n${body}${body ? "\n" : ""}</sitemapindex>\n`;
}

/**
 * Everything the three kinds of sitemap need, from the list of indexable domains in their stable
 * sitemap order ([{ key, scannedAt }], first seen first) and a function from domain key to review path.
 */
export function buildSitemaps({ domains, reviewPath, siteUrl, now = Date.now() }) {
  const origin = canonicalOrigin(siteUrl);

  // A domain key appears once even if the database returned it twice.
  const seen = new Set();
  const unique = domains.filter((domain) => domain?.key && !seen.has(domain.key) && seen.add(domain.key));

  const shards = chunk(unique).map((items) =>
    items.map((domain) => ({ loc: sitemapUrl(reviewPath(domain.key), origin), lastmod: w3cDate(domain.scannedAt, now) })),
  );
  const reviewsLastmod = latestDate(unique.map((domain) => domain.scannedAt), now);

  const staticEntries = STATIC_PAGES.map((page) => ({
    loc: sitemapUrl(page.path, origin),
    lastmod: page.lastmod === "reviews" ? reviewsLastmod : null,
  }));

  const index = [
    { loc: sitemapUrl(STATIC_SITEMAP_PATH, origin), lastmod: latestDate(staticEntries.map((entry) => entry.lastmod), now) },
    ...shards.map((entries, i) => ({ loc: sitemapUrl(domainSitemapPath(i), origin), lastmod: latestDate(entries.map((entry) => entry.lastmod), now) })),
  ];

  return { index, staticEntries, shards };
}
