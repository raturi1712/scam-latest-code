import { cacheLife, cacheTag } from "next/cache";
import { isAdminConfigured } from "@/lib/firebase/admin";
import { reviewPath } from "@/lib/domains/review";
import { SITEMAP_TAG } from "@/lib/server/domain-reviews";
import { countIndexableDomains, listIndexableDomains, listIndexableDomainsAlphabetical, listRecentDomains } from "@/lib/server/repositories";
import { absoluteUrl } from "@/lib/site";

/**
 * XML sitemaps for the domain review pages. Google accepts at most 50,000 URLs per sitemap file, so
 * indexable domains are split into numbered files in a stable order (first seen first): new domains
 * are always appended to the last file. All results are cached and refreshed through SITEMAP_TAG when
 * a domain becomes indexable, so a crawler fetching the sitemap does not re-read the database each time.
 */

export const DOMAINS_PER_SITEMAP = 50_000;

export async function getDomainSitemapCount() {
  "use cache";
  cacheTag(SITEMAP_TAG);
  cacheLife("hours");
  if (!isAdminConfigured()) return 0;
  try {
    return Math.ceil((await countIndexableDomains()) / DOMAINS_PER_SITEMAP);
  } catch (error) {
    console.error("[sitemaps] count failed:", error?.message);
    return 0;
  }
}

export async function getDomainSitemapEntries(index) {
  "use cache";
  cacheTag(SITEMAP_TAG);
  cacheLife("hours");
  if (!isAdminConfigured()) return [];
  return listIndexableDomains({ offset: index * DOMAINS_PER_SITEMAP, limit: DOMAINS_PER_SITEMAP });
}

/** Recently checked indexable domains, for the /check-website directory page. */
export async function getRecentDomains(limit = 48) {
  "use cache";
  cacheTag(SITEMAP_TAG);
  cacheLife("minutes");
  if (!isAdminConfigured()) return [];
  try {
    return await listRecentDomains(limit);
  } catch (error) {
    console.error("[sitemaps] recent domains failed:", error?.message);
    return [];
  }
}

/** Domains per page of the public A–Z list (/check-website, then /check-website/all/{n}). */
export const DOMAINS_PER_LIST_PAGE = 500;

/**
 * Page `page` (1-based) of all indexable domains in A–Z order, so every review page is linked from the
 * site. Returns { domains, pageCount }; an empty list when the database is unavailable.
 */
export async function getAllDomainsPage(page = 1) {
  "use cache";
  cacheTag(SITEMAP_TAG);
  cacheLife("hours");
  if (!isAdminConfigured()) return { domains: [], pageCount: 0 };
  try {
    const [total, domains] = await Promise.all([
      countIndexableDomains(),
      listIndexableDomainsAlphabetical({ offset: (page - 1) * DOMAINS_PER_LIST_PAGE, limit: DOMAINS_PER_LIST_PAGE }),
    ]);
    return { domains, pageCount: Math.ceil(total / DOMAINS_PER_LIST_PAGE) };
  } catch (error) {
    console.error("[sitemaps] A-Z list failed:", error?.message);
    return { domains: [], pageCount: 0 };
  }
}

const XML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
const escapeXml = (value) => String(value).replace(/[&<>"']/g, (char) => XML_ESCAPES[char]);

const validDate = (value) => (value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null);

export function domainSitemapXml(entries) {
  const urls = entries
    .map((entry) => {
      const lastmod = validDate(entry.scannedAt);
      return `<url><loc>${escapeXml(absoluteUrl(reviewPath(entry.key)))}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`;
}

export function sitemapIndexXml(paths) {
  const items = paths.map((path) => `<sitemap><loc>${escapeXml(absoluteUrl(path))}</loc></sitemap>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items}</sitemapindex>\n`;
}

export function xmlResponse(body, status = 200) {
  return new Response(body, {
    status,
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
