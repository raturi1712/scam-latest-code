import { reviewPath } from "@/lib/domains/review";
import { getRecentDomains } from "@/lib/server/sitemaps";
import { absoluteUrl, SITE_NAME } from "@/lib/site";

/**
 * /llms.txt (https://llmstxt.org): a short Markdown guide for AI assistants and their crawlers,
 * saying what the site is and which pages matter, with links to recent website reviews.
 */
export async function GET() {
  let recent = [];
  try {
    recent = await getRecentDomains(30);
  } catch {
    recent = [];
  }

  const lines = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_NAME} is a free website safety checker. It scans any website or link and explains in plain words whether it is safe, suspicious or likely a scam, using domain age, SSL, DNS, redirects, look-alike domains, blocklists and community scam reports.`,
    "",
    "Every website checked on the site gets a public review page at /check-website/{domain}, with its trust score, the evidence behind it and any community reports. Reviews are refreshed as sites are checked again.",
    "",
    "## Main pages",
    "",
    `- [Check a website](${absoluteUrl("/check")}): scan any link for scam and phishing signs`,
    `- [Website reviews](${absoluteUrl("/check-website")}): directory of recently checked websites`,
    `- [Report a website](${absoluteUrl("/report-website")}): report a scam website to warn others`,
    `- [How we check websites](${absoluteUrl("/how-we-check-websites")}): the checks, how the trust score is calculated and how community reports are counted`,
    "",
    "## Website reviews",
    "",
    `Review pages follow the pattern ${absoluteUrl("/check-website/example.com")}. All of them are listed in the sitemap: ${absoluteUrl("/sitemap.xml")}`,
    "",
    ...(recent.length
      ? ["## Recently checked websites", "", ...recent.map((entry) => `- [Is ${entry.hostname} a scam or legit?](${absoluteUrl(reviewPath(entry.key))})`), ""]
      : []),
  ];

  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
