import { getSitemaps, sitemapUnavailable, xmlResponse } from "@/lib/server/sitemaps";
import { sitemapIndexXml } from "@/lib/seo/sitemap-xml";

/**
 * /sitemap.xml: the sitemap index. Lists /sitemap-static.xml and every /sitemaps/domains-{n}.xml,
 * each with the date its newest URL changed. Referenced from robots.txt; submit this URL to search engines.
 */
export async function GET() {
  try {
    const { index } = await getSitemaps();
    return xmlResponse(sitemapIndexXml(index));
  } catch (error) {
    return sitemapUnavailable(error);
  }
}
