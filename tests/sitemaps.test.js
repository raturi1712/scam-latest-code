import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewPath } from "../lib/domains/review.js";
import {
  buildSitemaps,
  canonicalOrigin,
  chunk,
  DOMAINS_PER_SITEMAP,
  domainSitemapIndex,
  domainSitemapPath,
  escapeXml,
  MAX_URLS_PER_FILE,
  SITEMAP_NS,
  sitemapChanged,
  sitemapIndexXml,
  STATIC_PAGES,
  urlsetXml,
  w3cDate,
} from "../lib/seo/sitemap-xml.js";

const SITE = "https://www.scammentor.com";
const NOW = Date.parse("2026-12-07T12:00:00.000Z");
const build = (domains, siteUrl = SITE) => buildSitemaps({ domains, reviewPath, siteUrl, now: NOW });
const domain = (key, scannedAt = "2026-12-05T13:44:08.024Z") => ({ key, scannedAt });
const locs = (entries) => entries.map((entry) => entry.loc);
const allDomainLocs = (sitemaps) => sitemaps.shards.flatMap(locs);

/* ---------- Structure ---------- */

test("the index lists the static sitemap first, then every domain sitemap", () => {
  const sitemaps = build([domain("example.com"), domain("weasts.com")]);
  assert.deepEqual(locs(sitemaps.index), [`${SITE}/sitemap-static.xml`, `${SITE}/sitemaps/domains-0.xml`]);
  assert.equal(sitemaps.shards.length, 1);
});

test("with no reviews the index lists only the static sitemap", () => {
  const sitemaps = build([]);
  assert.deepEqual(locs(sitemaps.index), [`${SITE}/sitemap-static.xml`]);
  assert.deepEqual(sitemaps.shards, []);
});

test("the static sitemap keeps every fixed page", () => {
  const { staticEntries } = build([]);
  assert.deepEqual(locs(staticEntries), [
    `${SITE}/`,
    `${SITE}/check`,
    `${SITE}/check-website`,
    `${SITE}/report-website`,
    `${SITE}/about-us`,
    `${SITE}/contact-us`,
    `${SITE}/privacy-policy`,
    `${SITE}/terms-and-conditions`,
    `${SITE}/disclaimer`,
  ]);
  assert.equal(staticEntries.length, STATIC_PAGES.length);
});

test("domain sitemaps hold 5,000 reviews each and a new file starts automatically", () => {
  assert.equal(DOMAINS_PER_SITEMAP, 5_000);
  const domains = Array.from({ length: 10_001 }, (_, i) => domain(`site${i}.com`));
  const sitemaps = build(domains);
  assert.deepEqual(
    sitemaps.shards.map((shard) => shard.length),
    [5_000, 5_000, 1],
  );
  assert.deepEqual(locs(sitemaps.index).slice(1), [0, 1, 2].map((i) => `${SITE}${domainSitemapPath(i)}`));
  assert.equal(sitemaps.shards[2][0].loc, `${SITE}/check-website/site10000.com`, "order is kept across files");
});

test("exactly 5,000 reviews fit in one file", () => {
  const sitemaps = build(Array.from({ length: 5_000 }, (_, i) => domain(`site${i}.com`)));
  assert.equal(sitemaps.shards.length, 1);
});

test("chunk splits into consecutive pieces", () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([], 2), []);
});

/* ---------- URLs ---------- */

test("every URL is absolute https on the canonical www origin", () => {
  const sitemaps = build([domain("example.com")]);
  const all = [...locs(sitemaps.index), ...locs(sitemaps.staticEntries), ...allDomainLocs(sitemaps)];
  for (const loc of all) assert.match(loc, /^https:\/\/www\.scammentor\.com\//);
});

test("the origin is forced to https and loses any trailing slash or path", () => {
  assert.equal(canonicalOrigin("http://www.scammentor.com/"), SITE);
  assert.equal(canonicalOrigin("https://www.scammentor.com/some/path"), SITE);
  assert.deepEqual(locs(build([domain("example.com")], "http://www.scammentor.com/").shards[0]), [`${SITE}/check-website/example.com`]);
});

test("the default site URL is the https www origin", async () => {
  const previous = process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.NEXT_PUBLIC_SITE_URL;
  try {
    const { SITE_URL } = await import(`../lib/site.js?fresh=${Date.now()}`);
    assert.equal(SITE_URL, SITE);
  } finally {
    if (previous !== undefined) process.env.NEXT_PUBLIC_SITE_URL = previous;
  }
});

test("internationalized domains are listed with their ASCII (punycode) review URL", () => {
  const sitemaps = build([domain("xn--bcher-kva.de")]);
  assert.equal(sitemaps.shards[0][0].loc, `${SITE}/check-website/xn--bcher-kva.de`);
});

/* ---------- Duplicates ---------- */

test("a domain listed twice by the database appears once", () => {
  const sitemaps = build([domain("example.com"), domain("weasts.com"), domain("example.com")]);
  assert.deepEqual(allDomainLocs(sitemaps), [`${SITE}/check-website/example.com`, `${SITE}/check-website/weasts.com`]);
});

test("the XML writers drop duplicate locs", () => {
  const xml = urlsetXml([{ loc: `${SITE}/a` }, { loc: `${SITE}/a` }, { loc: `${SITE}/b` }]);
  assert.equal(xml.match(/<url>/g).length, 2);
  const index = sitemapIndexXml([{ loc: `${SITE}/s.xml` }, { loc: `${SITE}/s.xml` }]);
  assert.equal(index.match(/<sitemap>/g).length, 1);
});

test("no file holds more than 50,000 URLs", () => {
  const entries = Array.from({ length: MAX_URLS_PER_FILE + 5 }, (_, i) => ({ loc: `${SITE}/p${i}` }));
  assert.equal(urlsetXml(entries).match(/<url>/g).length, MAX_URLS_PER_FILE);
});

/* ---------- lastmod ---------- */

test("each review's lastmod is its scan date", () => {
  const { shards } = build([domain("example.com", "2026-12-05T13:44:16.822Z")]);
  assert.equal(shards[0][0].lastmod, "2026-12-05T13:44:16.822Z");
});

test("a domain sitemap's lastmod in the index is its newest review", () => {
  const sitemaps = build([domain("a.com", "2026-12-01T00:00:00.000Z"), domain("b.com", "2026-12-06T08:00:00.000Z"), domain("c.com", "2026-12-03T00:00:00.000Z")]);
  assert.equal(sitemaps.index[1].lastmod, "2026-12-06T08:00:00.000Z");
});

test("only /check-website gets a lastmod in the static sitemap: the newest review", () => {
  const sitemaps = build([domain("a.com", "2026-12-01T00:00:00.000Z"), domain("b.com", "2026-12-06T08:00:00.000Z")]);
  const byLoc = Object.fromEntries(sitemaps.staticEntries.map((entry) => [entry.loc, entry.lastmod]));
  assert.equal(byLoc[`${SITE}/check-website`], "2026-12-06T08:00:00.000Z");
  assert.equal(byLoc[`${SITE}/`], null);
  assert.equal(byLoc[`${SITE}/check`], null);
  assert.equal(byLoc[`${SITE}/report-website`], null);
  assert.equal(sitemaps.index[0].lastmod, "2026-12-06T08:00:00.000Z");
});

test("with no reviews no static lastmod is claimed", () => {
  const sitemaps = build([]);
  assert.ok(sitemaps.staticEntries.every((entry) => entry.lastmod === null));
  assert.equal(sitemaps.index[0].lastmod, null);
});

test("missing, invalid and future scan dates give no lastmod", () => {
  assert.equal(w3cDate(null, NOW), null);
  assert.equal(w3cDate("", NOW), null);
  assert.equal(w3cDate("not a date", NOW), null);
  assert.equal(w3cDate("2030-01-01T00:00:00Z", NOW), null);
  assert.equal(w3cDate("2026-12-05T13:44:08.024Z", NOW), "2026-12-05T13:44:08.024Z");
  assert.equal(w3cDate(Date.parse("2026-12-05T00:00:00Z"), NOW), "2026-12-05T00:00:00.000Z");
  const { shards } = build([domain("example.com", "garbage")]);
  assert.equal(shards[0][0].lastmod, null);
  assert.doesNotMatch(urlsetXml(shards[0]), /<lastmod>/);
});

/* ---------- Refresh scenarios ---------- */

test("rescan: the review keeps its place and URL, and its lastmod moves forward", () => {
  const before = build([domain("a.com", "2026-12-01T00:00:00.000Z"), domain("weasts.com", "2026-12-02T00:00:00.000Z")]);
  const after = build([domain("a.com", "2026-12-01T00:00:00.000Z"), domain("weasts.com", "2026-12-07T09:30:00.000Z")]);
  assert.deepEqual(allDomainLocs(after), allDomainLocs(before));
  assert.equal(after.shards[0][1].lastmod, "2026-12-07T09:30:00.000Z");
  assert.equal(after.index[1].lastmod, "2026-12-07T09:30:00.000Z", "the index shows the file changed");
  assert.equal(after.staticEntries.find((entry) => entry.loc.endsWith("/check-website")).lastmod, "2026-12-07T09:30:00.000Z");
  assert.equal(sitemapChanged({ indexable: true, wasIndexable: true }), true, "a rescan of an indexable review refreshes the sitemaps");
});

test("newly eligible: the review is appended to the last file and the index updates", () => {
  const existing = Array.from({ length: DOMAINS_PER_SITEMAP }, (_, i) => domain(`site${i}.com`, "2026-12-01T00:00:00.000Z"));
  const before = build(existing);
  const after = build([...existing, domain("new-site.com", "2026-12-07T10:00:00.000Z")]);
  assert.equal(before.shards.length, 1);
  assert.equal(after.shards.length, 2, "a full file is never changed; the new review starts the next one");
  assert.deepEqual(after.shards[0], before.shards[0]);
  assert.deepEqual(after.shards[1], [{ loc: `${SITE}/check-website/new-site.com`, lastmod: "2026-12-07T10:00:00.000Z" }]);
  assert.equal(after.index.at(-1).loc, `${SITE}/sitemaps/domains-1.xml`);
  assert.equal(sitemapChanged({ indexable: true, wasIndexable: false }), true);
});

test("no longer eligible: the review disappears from every sitemap", () => {
  const before = build([domain("a.com"), domain("weasts.com"), domain("c.com")]);
  const after = build([domain("a.com"), domain("c.com")]);
  assert.ok(allDomainLocs(before).includes(`${SITE}/check-website/weasts.com`));
  assert.ok(!allDomainLocs(after).includes(`${SITE}/check-website/weasts.com`));
  assert.doesNotMatch(urlsetXml(after.shards[0]), /weasts\.com/);
  assert.equal(sitemapChanged({ indexable: false, wasIndexable: true }), true);
});

test("the last review becoming ineligible removes its file from the index", () => {
  const after = build([]);
  assert.deepEqual(locs(after.index), [`${SITE}/sitemap-static.xml`]);
});

test("a review that was never eligible does not refresh the sitemaps", () => {
  assert.equal(sitemapChanged({ indexable: false, wasIndexable: false }), false);
  assert.equal(sitemapChanged({}), false);
});

/* ---------- XML ---------- */

test("the urlset follows the sitemaps.org 0.9 format", () => {
  const xml = urlsetXml([{ loc: `${SITE}/check-website/example.com`, lastmod: "2026-12-05T13:44:16.822Z" }, { loc: `${SITE}/` }]);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n'));
  assert.ok(xml.includes(`<urlset xmlns="${SITEMAP_NS}">`));
  assert.ok(xml.includes(`<url><loc>${SITE}/check-website/example.com</loc><lastmod>2026-12-05T13:44:16.822Z</lastmod></url>`));
  assert.ok(xml.includes(`<url><loc>${SITE}/</loc></url>`), "no empty lastmod element");
  assert.ok(xml.trimEnd().endsWith("</urlset>"));
  assert.doesNotMatch(xml, /changefreq|priority/);
});

test("the sitemap index follows the sitemaps.org 0.9 format", () => {
  const xml = sitemapIndexXml(build([domain("example.com", "2026-12-05T13:44:16.822Z")]).index);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n'));
  assert.ok(xml.includes(`<sitemapindex xmlns="${SITEMAP_NS}">`));
  assert.ok(xml.includes(`<sitemap><loc>${SITE}/sitemap-static.xml</loc><lastmod>2026-12-05T13:44:16.822Z</lastmod></sitemap>`));
  assert.ok(xml.includes(`<sitemap><loc>${SITE}/sitemaps/domains-0.xml</loc><lastmod>2026-12-05T13:44:16.822Z</lastmod></sitemap>`));
  assert.ok(xml.trimEnd().endsWith("</sitemapindex>"));
});

test("an empty urlset is still a valid document", () => {
  assert.equal(urlsetXml([]), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="${SITEMAP_NS}">\n</urlset>\n`);
});

test("special characters are XML-escaped", () => {
  assert.equal(escapeXml(`a&b<c>d"e'f`), "a&amp;b&lt;c&gt;d&quot;e&apos;f");
  const xml = urlsetXml([{ loc: `${SITE}/x?a=1&b=2` }]);
  assert.ok(xml.includes(`<loc>${SITE}/x?a=1&amp;b=2</loc>`));
});

test("domain sitemap file names are parsed strictly", () => {
  assert.equal(domainSitemapIndex("domains-0.xml"), 0);
  assert.equal(domainSitemapIndex("domains-12.xml"), 12);
  assert.equal(domainSitemapIndex("domains-01.xml"), null, "no leading zeros: one URL per file");
  assert.equal(domainSitemapIndex("domains--1.xml"), null);
  assert.equal(domainSitemapIndex("domains-a.xml"), null);
  assert.equal(domainSitemapIndex("domains-0.xml.gz"), null);
  assert.equal(domainSitemapIndex(undefined), null);
});
