/**
 * Which other reviews a review page links to. Candidates are recently checked domains; the ones that
 * share something real with this domain come first (the same top-level domain, then the same risk
 * level), and ties are ordered by a stable hash of both keys. Each page therefore links to its own
 * selection instead of every page carrying the same list, and the order never changes between renders.
 *
 * Pure: no database. `recent` is what lib/server/sitemaps.js getRecentDomains returns.
 */

/** The last label of a domain key ("com" for weasts.com, "uk" for example.co.uk). */
const tld = (key) => String(key).split(".").pop();

/** FNV-1a: a small, stable string hash. */
function hash(text) {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value;
}

export function pickRelatedReviews(key, level, recent, limit = 8) {
  return (Array.isArray(recent) ? recent : [])
    .filter((domain) => domain?.key && domain.key !== key)
    .map((domain) => ({
      domain,
      rank: (tld(domain.key) === tld(key) ? 2 : 0) + (level && domain.level === level ? 1 : 0),
      tie: hash(`${key}|${domain.key}`),
    }))
    .sort((a, b) => b.rank - a.rank || a.tie - b.tie)
    .slice(0, limit)
    .map(({ domain }) => domain);
}
