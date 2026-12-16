import { parse as parseDomain } from "tldts";
import { DOMAIN_MARKETPLACE_HOSTS, FOR_SALE_TEXT, PARKING_PAGE_MARKERS, SERVER_DEFAULT_PAGES } from "../data/lists.js";
import { visibleText } from "./shop.js";

/**
 * Facts about whether a readable page is a real site, a parked or for-sale domain, or a web server's
 * default page. Pure: reads the HTML and the address that answered.
 *
 * These are descriptions only. They add no findings and no points, and they decide nothing on their
 * own: whether a review page may be indexed is decided later from them (lib/domains/review.js), so
 * the thresholds can change without rescanning. A parked domain is not a sign of a scam.
 *
 * Returns { textLength, parkedSignals, parkingService, defaultPage }:
 * - textLength: characters of visible text (scripts, styles and tags removed);
 * - parkedSignals: independent signals, each listed once:
 *     "parking-service"       the page is served by a parking or for-sale service (PARKING_PAGE_MARKERS)
 *     "for-sale-text"         the visible text offers the domain for sale or says it is parked
 *     "marketplace-redirect"  the site answered from a domain marketplace (DOMAIN_MARKETPLACE_HOSTS)
 * - parkingService: the name of the recognised service, or null;
 * - defaultPage: which server or hosting-panel default page it is ("nginx", "apache"...), or null.
 */
export function pageSignals(html, target) {
  const body = String(html || "");
  const head = body.slice(0, 200_000);
  const text = visibleText(head);
  const parkedSignals = [];

  const service = PARKING_PAGE_MARKERS.find(([, pattern]) => pattern.test(head));
  if (service) parkedSignals.push("parking-service");
  if (FOR_SALE_TEXT.test(text.slice(0, 20_000))) parkedSignals.push("for-sale-text");

  const answeredFrom = target?.hostname ? parseDomain(target.hostname).domain || target.hostname : null;
  if (answeredFrom && DOMAIN_MARKETPLACE_HOSTS.has(answeredFrom)) parkedSignals.push("marketplace-redirect");

  return {
    textLength: text.length,
    parkedSignals,
    parkingService: service?.[0] || null,
    defaultPage: SERVER_DEFAULT_PAGES.find(([, pattern]) => pattern.test(head))?.[0] || null,
  };
}
