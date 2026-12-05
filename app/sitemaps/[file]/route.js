import { domainSitemapXml, getDomainSitemapCount, getDomainSitemapEntries, xmlResponse } from "@/lib/server/sitemaps";

/** /sitemaps/domains-{n}.xml: up to 50,000 indexable domain review pages. */
export async function GET(_request, { params }) {
  const { file } = await params;
  const match = /^domains-(\d{1,6})\.xml$/.exec(file || "");
  const index = match ? Number(match[1]) : -1;
  if (index < 0 || index >= (await getDomainSitemapCount())) {
    return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  try {
    return xmlResponse(domainSitemapXml(await getDomainSitemapEntries(index)));
  } catch (error) {
    console.error("[sitemaps] shard failed:", error?.message);
    return new Response("Sitemap temporarily unavailable", { status: 503, headers: { "Retry-After": "600" } });
  }
}
