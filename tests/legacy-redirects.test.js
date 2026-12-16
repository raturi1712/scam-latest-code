import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { domainKeyFromParam } from "../lib/domains/review.js";
import {
  LEGACY_ARCHIVES,
  LEGACY_COMMUNITY_THREADS,
  LEGACY_HOME_PAGES,
  LEGACY_REVIEW_POSTS,
  legacyRedirects,
} from "../lib/seo/legacy-redirects.js";

/** Top-level paths of the previous site, from its archived URLs (web.archive.org). */
const LEGACY_SLUGS = JSON.parse(readFileSync(new URL("./fixtures/legacy-site-slugs.json", import.meta.url), "utf8"));

/** Old pages that exist again on the current site at the same address, so they need no redirect. */
const SAME_ADDRESS = ["about-us", "contact-us", "privacy-policy", "disclaimer"];

/** Where a path is sent, using the same matching as Next.js for these simple rules: "/x/:rest*" matches /x and /x/anything. */
function resolve(path) {
  const clean = path.replace(/\/+$/, "") || "/";
  for (const { source, destination } of legacyRedirects()) {
    const base = source.replace(/\/:rest\*$/, "");
    if (clean === base || clean.startsWith(`${base}/`)) return destination;
  }
  return null;
}

test("every page of the previous site is redirected or exists again", () => {
  assert.ok(LEGACY_SLUGS.length >= 130);
  const missing = LEGACY_SLUGS.filter((slug) => resolve(`/${slug}`) === null && !SAME_ADDRESS.includes(slug));
  assert.deepEqual(missing, []);
});

test("old About, Contact, Privacy Policy and Disclaimer pages are not redirected: the new pages use the same addresses", () => {
  for (const slug of SAME_ADDRESS) {
    assert.equal(resolve(`/${slug}`), null);
  }
});

test("current pages are never treated as old ones", () => {
  for (const path of ["/", "/check", "/check-website", "/check-website/weasts.com", "/report-website", "/about-us", "/contact-us", "/privacy-policy", "/terms-and-conditions", "/disclaimer", "/api/scan", "/sitemap.xml"]) {
    assert.equal(resolve(path), null, path);
  }
});

test("review posts go to the reviewed website's page", () => {
  assert.equal(resolve("/addmecart-com-review-is-it-safe-or-risky-to-shop-here/"), "/check-website/addmecart.com");
  assert.equal(resolve("/is-raeroice-com-a-good-website-raeroice-com-review-2025"), "/check-website/raeroice.com");
  assert.equal(resolve("/lune-london-co-uk-review-clean-fashion-store-on-the-surface-but-worth-a-closer-look"), "/check-website/lune-london.co.uk");
  assert.equal(resolve("/emilyandrose-toronto-com-review-a-charming-boutique-or-a-carefully-built-online-store"), "/check-website/emilyandrose-toronto.com");
  assert.equal(resolve("/strwear-store-review-legit-fashion-store-or-risky-website"), "/check-website/strwear.store");
});

test("attachment pages under a post follow the post", () => {
  assert.equal(
    resolve("/amerohome-com-review-legit-home-store-or-another-risky-website/screenshot-2026-02-18-122512/"),
    "/check-website/amerohome.com",
  );
  assert.equal(resolve("/336-2/screenshot-2024-11-25-144451/"), "/");
});

test("articles and info pages go home, archives go to the reviews directory", () => {
  assert.equal(resolve("/sample-page/"), "/");
  assert.equal(resolve("/terms-conditions/"), "/terms-and-conditions", "the old terms page goes to the new terms page");
  assert.equal(resolve("/10-tips-to-stay-safe-and-secure-while-shopping-online/"), "/");
  assert.equal(resolve("/category/store-review/page/3/"), "/check-website");
  assert.equal(resolve("/author/admin1/page/2/"), "/check-website");
  assert.equal(resolve("/2025/11/"), "/check-website");
  assert.equal(resolve("/community/crypto-scams/"), "/check-website");
});

test("a forum thread about one website goes to that website's page", () => {
  assert.equal(resolve("/community/online-shopping-scams/is-lumenpick-com-a-good-website/"), "/check-website/lumenpick.com");
  assert.equal(resolve("/community/online-shopping-scams/"), "/check-website", "the rest of the forum still goes to the directory");
});

test("every target domain is a valid review page address in its canonical form", () => {
  const domains = [...Object.values(LEGACY_REVIEW_POSTS), ...Object.values(LEGACY_COMMUNITY_THREADS)];
  const invalid = domains.filter((domain) => domainKeyFromParam(domain) !== domain);
  assert.deepEqual(invalid, [], "the review page would 404 or redirect a second time");
});

test("no old path is listed twice", () => {
  const slugs = [...Object.keys(LEGACY_REVIEW_POSTS), ...LEGACY_HOME_PAGES, ...LEGACY_ARCHIVES];
  assert.equal(new Set(slugs).size, slugs.length);
  const sources = legacyRedirects().map((rule) => rule.source);
  assert.equal(new Set(sources).size, sources.length);
});

test("no redirect hides a page of the current site", () => {
  const appDir = new URL("../app/", import.meta.url);
  const current = new Set(["check", "check-website", "report-website", "admin", "api", "sitemaps", "_next"]);
  for (const entry of readdirSync(appDir, { withFileTypes: true })) {
    if (entry.isDirectory() && !entry.name.startsWith("(")) current.add(entry.name);
  }
  for (const group of readdirSync(appDir, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name.startsWith("("))) {
    for (const entry of readdirSync(new URL(`${group.name}/`, appDir), { withFileTypes: true })) if (entry.isDirectory()) current.add(entry.name);
  }
  const clashes = legacyRedirects().map((rule) => rule.source.split("/")[1]).filter((slug) => current.has(slug));
  assert.deepEqual(clashes, []);
});

test("all redirects are permanent and point inside the site", () => {
  for (const rule of legacyRedirects()) {
    assert.equal(rule.permanent, true);
    assert.match(rule.destination, /^\/(check-website(\/[a-z0-9.-]+)?|terms-and-conditions)?$/);
    assert.match(rule.source, /^\/[a-z0-9_./-]+\/:rest\*$/);
  }
});

test("the legacy redirects are unchanged: 134 permanent rules, served as-is by next.config.mjs", async () => {
  const rules = legacyRedirects();
  assert.equal(rules.length, 134);
  assert.equal(Object.keys(LEGACY_REVIEW_POSTS).length, 94);
  assert.equal(Object.keys(LEGACY_COMMUNITY_THREADS).length, 1);
  assert.equal(new Set([...Object.values(LEGACY_REVIEW_POSTS), ...Object.values(LEGACY_COMMUNITY_THREADS)]).size, 84);

  // next.config.mjs passes every legacy rule through untouched, so each one is a permanent (308) redirect.
  const { default: nextConfig } = await import("../next.config.mjs");
  const served = await nextConfig.redirects();
  for (const rule of rules) {
    const match = served.find((entry) => entry.source === rule.source);
    assert.deepEqual(match, rule, rule.source);
    assert.equal(match.permanent, true, rule.source);
    assert.equal(match.statusCode, undefined, `${rule.source} must not override the 308 status`);
  }
});

test("old review posts for domains that were never checked still go to their review page, not elsewhere", () => {
  assert.equal(resolve("/is-raeroice-com-a-good-website-raeroice-com-review-2025/"), "/check-website/raeroice.com");
  assert.equal(resolve("/coachics-is-not-a-trusted-website-coachics-com-real-review/"), "/check-website/coachics.com");
  assert.equal(resolve("/community/"), "/check-website");
  assert.equal(resolve("/community/online-shopping-scams/is-lumenpick-com-a-good-website/"), "/check-website/lumenpick.com");
});
