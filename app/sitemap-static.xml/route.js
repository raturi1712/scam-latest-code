import { getSitemaps, sitemapUnavailable, xmlResponse } from "@/lib/server/sitemaps";
import { urlsetXml } from "@/lib/seo/sitemap-xml";

/** /sitemap-static.xml: the site's fixed pages (see STATIC_PAGES in lib/seo/sitemap-xml.js). */
export async function GET() {
  try {
    const { staticEntries } = await getSitemaps();
    return xmlResponse(urlsetXml(staticEntries));
  } catch (error) {
    return sitemapUnavailable(error);
  }
}
