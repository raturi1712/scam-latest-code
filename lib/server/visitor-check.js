/**
 * Who may publish a public website review. A scan always runs and is always saved to the private
 * history; it only becomes (or refreshes) the domain's public review at /check-website/{domain} when
 * the request passes these checks:
 *
 * A. Same origin: the request carries an Origin header for this site, as a browser does when the
 *    site's own scanner sends it. API clients and scripts that send no Origin, another site's origin
 *    or a cross-site fetch get their scan result, but publish nothing.
 * B. Daily limits that hold across every server instance (counted in Firestore by lib/server/repositories.js
 *    consumePublishQuota): new public reviews per visitor (salted IP hash) per day, and for the whole
 *    site per day. They cap what a script that copies the Origin header could create.
 *
 * Fails safe: if the limits cannot be checked (database unavailable), nothing is published; the scan
 * itself is unaffected. Pure: no database, no Next.js, so the tests can load it directly.
 */

/** New public reviews allowed per day: per visitor (IP hash) and for the whole site. */
export const PUBLISH_LIMITS = { perVisitorDaily: 20, globalDaily: 300 };

/**
 * Check A for a request's headers (anything with get(name)). Returns { verified, reason }; reason is
 * "same-origin" when verified, otherwise "missing-origin", "invalid-origin", "cross-site-origin" or
 * "cross-site-fetch".
 */
export function verifyVisitorOrigin(headers) {
  const origin = headers?.get?.("origin");
  if (!origin) return { verified: false, reason: "missing-origin" };
  let url;
  try {
    url = new URL(origin);
  } catch {
    return { verified: false, reason: "invalid-origin" }; // includes the opaque origin "null"
  }
  const host = headers.get("x-forwarded-host") || headers.get("host");
  if ((url.protocol !== "https:" && url.protocol !== "http:") || !host || url.host !== host) {
    return { verified: false, reason: "cross-site-origin" };
  }
  // Browsers also say where a request came from; when they do, it must be this site.
  const fetchSite = headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return { verified: false, reason: "cross-site-fetch" };
  return { verified: true, reason: "same-origin" };
}

/**
 * Check B for the counts already used today. Returns { allowed, reason }: "within-limits",
 * "visitor-limit" or "global-limit".
 */
export function evaluatePublishQuota({ visitorCount = 0, globalCount = 0 } = {}, limits = PUBLISH_LIMITS) {
  if (globalCount >= limits.globalDaily) return { allowed: false, reason: "global-limit" };
  if (visitorCount >= limits.perVisitorDaily) return { allowed: false, reason: "visitor-limit" };
  return { allowed: true, reason: "within-limits" };
}

/**
 * Whether this scan may be published as the domain's public review. Returns { publish, reason }.
 * - unverified (check A failed): never; reason is check A's;
 * - an update of an existing review: published once verified (no new page is created);
 * - a new review: also needs a daily slot from `consumeQuota` (an async function returning
 *   { allowed, reason }, which counts the slot when allowed). When it is missing or fails, nothing is
 *   published ("verification-unavailable").
 */
export async function decidePublish({ verification, isNewReview, consumeQuota }) {
  if (!verification?.verified) return { publish: false, reason: verification?.reason || "unverified" };
  if (!isNewReview) return { publish: true, reason: "update" };
  if (typeof consumeQuota !== "function") return { publish: false, reason: "verification-unavailable" };
  let quota;
  try {
    quota = await consumeQuota();
  } catch {
    return { publish: false, reason: "verification-unavailable" };
  }
  if (!quota?.allowed) return { publish: false, reason: quota?.reason || "limit" };
  return { publish: true, reason: "new" };
}
