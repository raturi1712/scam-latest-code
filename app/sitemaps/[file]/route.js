import { getSitemaps, sitemapUnavailable, xmlResponse } from "@/lib/server/sitemaps";
import { domainSitemapIndex, urlsetXml } from "@/lib/seo/sitemap-xml";

/** /sitemaps/domains-{n}.xml: domain review pages, DOMAINS_PER_SITEMAP (5,000) per file, first seen first. */
export async function GET(_request, { params }) {
  const index = domainSitemapIndex((await params).file);
  let shards;
  try {
    ({ shards } = await getSitemaps());
  } catch (error) {
    return sitemapUnavailable(error);
  }
  if (index === null || index >= shards.length) {
    return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return xmlResponse(urlsetXml(shards[index]));
}
