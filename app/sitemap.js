import { absoluteUrl } from "@/lib/site";

/** /sitemap.xml: the site's fixed pages. Domain review pages are listed in /sitemaps/domains-{n}.xml (see /sitemap-index.xml). */
export default function sitemap() {
  return [
    { url: absoluteUrl("/"), changeFrequency: "weekly", priority: 1 },
    { url: absoluteUrl("/check"), changeFrequency: "monthly", priority: 0.9 },
    { url: absoluteUrl("/check-website"), changeFrequency: "daily", priority: 0.8 },
    { url: absoluteUrl("/report-website"), changeFrequency: "monthly", priority: 0.6 },
  ];
}
