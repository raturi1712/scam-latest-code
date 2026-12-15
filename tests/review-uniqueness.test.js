import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { jaccard, shingles, summarize, words } from "../scripts/similarity-lib.mjs";
import { buildDomainProfile, buildKeyFindings, buildPositives, buildReviewRecommendations, reviewLead, reviewSummaryLine } from "../lib/seo/review-facts.js";
import { reviewQuestions, reviewSeoText } from "../lib/seo/review-seo.js";

/**
 * Guard against templates creeping back into the review pages. The SEO audit measured 51–77% of
 * five-word phrases shared between review pages; this builds every piece of domain-specific text a
 * review shows (from the same pure functions the page uses) for real saved scans, and checks that two
 * reviews never share more than MAX_PAIR of their phrases.
 *
 * The bounds sit a little above what the fixtures produce today (mean 16.6%, worst pair 29.8%), so it fails when a change makes
 * reviews read alike, not when a sentence is reworded.
 */
const MAX_PAIR = 0.35;
const MAX_MEAN = 0.2;

const dir = new URL("./fixtures/review-scans/", import.meta.url);
const reviews = readdirSync(dir)
  .filter((file) => file.endsWith(".json"))
  .map((file) => {
    const key = file.replace(/\.json$/, "");
    const scan = JSON.parse(readFileSync(new URL(file, dir), "utf8"));
    const { concerns, unverified } = buildKeyFindings(scan);
    const text = [
      reviewSeoText(key, scan).description,
      reviewSummaryLine(key, scan),
      ...buildPositives(scan, key).map((item) => item.text),
      reviewLead(key, scan, key),
      ...concerns.flatMap((item) => [item.text, ...item.evidence.map((e) => `${e.label} ${e.value}`), item.advice]),
      ...unverified.map((item) => `${item.checkName} ${item.reason}`),
      ...buildDomainProfile(scan, key).flatMap((sec) => [sec.title, sec.intro, ...sec.rows.flatMap((row) => [row.label, row.value, row.note])]),
      ...reviewQuestions(key, scan).flatMap((item) => [item.question, item.answer]),
      ...buildReviewRecommendations(scan, key),
    ]
      .filter(Boolean)
      .join(" ");
    return { key, set: shingles(words(text)) };
  });

test("review texts built from different scans share few five-word phrases", () => {
  assert.ok(reviews.length >= 5, "the fixtures cover several kinds of site");
  const pairs = [];
  for (let i = 0; i < reviews.length; i += 1) {
    for (let j = i + 1; j < reviews.length; j += 1) pairs.push({ pair: `${reviews[i].key} ~ ${reviews[j].key}`, value: jaccard(reviews[i].set, reviews[j].set) });
  }
  const stats = summarize(pairs.map((item) => item.value));
  if (process.env.SHOW_SIMILARITY) console.log(stats, pairs.sort((a, b) => b.value - a.value).slice(0, 3));
  for (const { pair, value } of pairs) assert.ok(value <= MAX_PAIR, `${pair}: ${(value * 100).toFixed(1)}% shared`);
  assert.ok(stats.mean <= MAX_MEAN, `mean ${(stats.mean * 100).toFixed(1)}%`);
});

test("the similarity measure itself behaves", () => {
  const a = shingles(words("one two three four five six seven"));
  assert.equal(jaccard(a, a), 1);
  assert.equal(jaccard(a, shingles(words("eight nine ten eleven twelve"))), 0);
  assert.equal(jaccard(new Set(), new Set()), 0);
});
