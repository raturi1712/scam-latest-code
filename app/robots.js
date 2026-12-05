import { SITE_URL } from "@/lib/site";

/**
 * robots.txt. Review pages and the public site are open to crawlers. The API, the admin area and
 * scanner URLs that carry a link to scan (/check?url=...) are not: a crawler following them would
 * start scans and index duplicate, visitor-specific results.
 */
export default function robots() {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/admin", "/check?", "/report-website?"],
      },
    ],
    sitemap: [`${SITE_URL}/sitemap-index.xml`],
    host: SITE_URL,
  };
}
