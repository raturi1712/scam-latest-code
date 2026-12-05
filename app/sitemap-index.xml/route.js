import { getDomainSitemapCount, sitemapIndexXml, xmlResponse } from "@/lib/server/sitemaps";

/** /sitemap-index.xml: lists the fixed-page sitemap and every domain review sitemap. Referenced from robots.txt. */
export async function GET() {
  const count = await getDomainSitemapCount();
  const paths = ["/sitemap.xml", ...Array.from({ length: count }, (_, index) => `/sitemaps/domains-${index}.xml`)];
  return xmlResponse(sitemapIndexXml(paths));
}
