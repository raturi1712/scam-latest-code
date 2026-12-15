#!/usr/bin/env node
/**
 * Measure how alike the public review pages are, the way SEO duplicate-content tools do: the share of
 * five-word phrases ("shingles") that two pages have in common (Jaccard similarity).
 *
 * Usage:
 *   node scripts/measure-similarity.mjs [baseUrl] [--count 20] [--domains a.com,b.com] [--json out.json]
 *                                       [--with-layout] [--dump dir]
 *
 * --with-layout keeps the site header and footer (closer to what whole-page audit tools count).
 * --dump writes each page's extracted words to dir/{domain}.txt.
 *
 * baseUrl defaults to http://localhost:3000. Without --domains, the first --count domains of the first
 * domain sitemap are used. Only the page's own content is compared: scripts, styles, the site header and
 * the site footer are removed first, because every page shares them by design.
 *
 * Read-only: it only downloads pages. It never starts a scan.
 */

import { writeFile } from "node:fs/promises";
import { pageWords, shingles, jaccard, summarize } from "./similarity-lib.mjs";

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? null : args[index + 1];
};
const base = (args.find((arg) => /^https?:\/\//.test(arg)) || "http://localhost:3000").replace(/\/+$/, "");
const count = Number(option("count") || 20);
const outFile = option("json");
const withLayout = args.includes("--with-layout");
const dumpDir = option("dump");

async function fetchText(url) {
  const response = await fetch(url, { headers: { "User-Agent": "ScamMentor-similarity-check/1.0" }, redirect: "follow" });
  if (!response.ok) throw new Error(`${url} answered HTTP ${response.status}`);
  return response.text();
}

async function pickDomains() {
  const listed = option("domains");
  if (listed) return listed.split(",").map((domain) => domain.trim()).filter(Boolean);
  const xml = await fetchText(`${base}/sitemaps/domains-0.xml`);
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  return urls.map((url) => decodeURIComponent(new URL(url).pathname.split("/").pop())).slice(0, count);
}

const domains = await pickDomains();
const pages = [];
for (const domain of domains) {
  try {
    const html = await fetchText(`${base}/check-website/${encodeURIComponent(domain)}`);
    const words = pageWords(html, { withLayout });
    if (dumpDir) await writeFile(`${dumpDir}/${domain}.txt`, words.join(" "));
    pages.push({ domain, words: words.length, set: shingles(words) });
  } catch (error) {
    console.error(`skip ${domain}: ${error.message}`);
  }
}

const pairs = [];
for (let i = 0; i < pages.length; i += 1) {
  for (let j = i + 1; j < pages.length; j += 1) {
    pairs.push({ a: pages[i].domain, b: pages[j].domain, similarity: jaccard(pages[i].set, pages[j].set) });
  }
}
const stats = summarize(pairs.map((pair) => pair.similarity));
const report = {
  base,
  measuredAt: new Date().toISOString(),
  pages: pages.map(({ domain, words, set }) => ({ domain, words, shingles: set.size })),
  pairs: pairs.length,
  similarity: stats,
  mostSimilar: [...pairs].sort((x, y) => y.similarity - x.similarity).slice(0, 5),
};

const pct = (value) => `${(value * 100).toFixed(1)}%`;
console.log(`Pages: ${pages.length}  pairs: ${pairs.length}  avg words/page: ${Math.round(pages.reduce((s, p) => s + p.words, 0) / (pages.length || 1))}`);
console.log(`5-word shingle similarity  mean ${pct(stats.mean)}  median ${pct(stats.median)}  p90 ${pct(stats.p90)}  min ${pct(stats.min)}  max ${pct(stats.max)}`);
for (const pair of report.mostSimilar) console.log(`  ${pct(pair.similarity)}  ${pair.a} ~ ${pair.b}`);
if (outFile) await writeFile(outFile, JSON.stringify(report, null, 2));
