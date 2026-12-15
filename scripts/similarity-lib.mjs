/**
 * Text similarity helpers shared by scripts/measure-similarity.mjs and tests/review-uniqueness.test.js.
 * Pure: no network, no file access.
 */

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", "#x27": "'" };

/** The visible words of a review page's HTML, without scripts, styles, the site header and the site footer. */
export function pageWords(html, { withLayout = false } = {}) {
  let body = String(html);
  const start = body.search(/<body[\s>]/i);
  if (start !== -1) body = body.slice(start);
  body = body
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");
  if (withLayout) return words(body.replace(/<[^>]+>/g, " "));
  body = body
    // The site's own header and footer are the first <header> and the last <footer> of the layout.
    .replace(/<header[^>]*class="[^"]*sticky[\s\S]*?<\/header>/i, " ")
    .replace(/<footer[\s\S]*<\/footer>/i, " ");
  return words(body.replace(/<[^>]+>/g, " "));
}

/** Lowercase words of a plain text, with HTML entities decoded and punctuation removed. */
export function words(text) {
  return String(text)
    .replace(/&(#?\w+);/g, (match, name) => ENTITIES[name.toLowerCase()] ?? " ")
    .toLowerCase()
    .split(/[^\p{L}\p{N}.\-/#%]+/u)
    .map((word) => word.replace(/^[.\-/]+|[.\-/]+$/g, ""))
    .filter(Boolean);
}

/** The set of n-word phrases of a word list. */
export function shingles(list, size = 5) {
  const out = new Set();
  for (let index = 0; index + size <= list.length; index += 1) out.add(list.slice(index, index + size).join(" "));
  return out;
}

/** Shared phrases divided by all distinct phrases of both pages (0 = nothing in common, 1 = identical). */
export function jaccard(a, b) {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const item of small) if (large.has(item)) shared += 1;
  return shared / (a.size + b.size - shared);
}

export function summarize(values) {
  if (values.length === 0) return { mean: 0, median: 0, p90: 0, min: 0, max: 0 };
  const sorted = [...values].sort((x, y) => x - y);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return { mean: values.reduce((sum, v) => sum + v, 0) / values.length, median: at(0.5), p90: at(0.9), min: sorted[0], max: sorted[sorted.length - 1] };
}
