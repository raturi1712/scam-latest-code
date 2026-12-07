import { cacheLife, cacheTag } from "next/cache";
import { isAdminConfigured } from "@/lib/firebase/admin";
import { reviewPath } from "@/lib/domains/review";
import { SITEMAP_TAG } from "@/lib/server/domain-reviews";
import { countIndexableDomains, listAllIndexableDomains, listIndexableDomainsAlphabetical, listRecentDomains } from "@/lib/server/repositories";
import { buildSitemaps } from "@/lib/seo/sitemap-xml";
import { SITE_URL } from "@/lib/site";

/**
 * Data for the XML sitemaps (see lib/seo/sitemap-xml.js for the format) and the public review lists.
 * Everything is cached and refreshed through SITEMAP_TAG whenever an indexable review is saved, so a
 * crawler fetching the sitemaps does not re-read the database each time.
 */

/**
 * The sitemap index, the static sitemap and every domain sitemap, built from one read of all
 * indexable domains. Throws when the database cannot be read (the routes answer 503 then).
 */
export async function getSitemaps() {
  "use cache";
  cacheTag(SITEMAP_TAG);
  cacheLife("hours");
  const domains = isAdminConfigured() ? await listAllIndexableDomains() : [];
  return buildSitemaps({ domains, reviewPath, siteUrl: SITE_URL });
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

export function xmlResponse(body, status = 200) {
  return new Response(body, {
    status,
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
  });
}

/** Answer for a sitemap that cannot be built right now: crawlers retry later instead of dropping URLs. */
export function sitemapUnavailable(error) {
  console.error("[sitemaps] build failed:", error?.message);
  return new Response("Sitemap temporarily unavailable", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "600" } });
}
