import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { ESTABLISHED_MAX_RANK, ESTABLISHED_MIN_AGE_DAYS, MIN_READABLE_TEXT, RESERVED_EXAMPLE_DOMAINS } from "../lib/domains/review.js";
import { networkPrefix } from "../lib/scanner/checks/community-reports.js";
import { PUBLISH_LIMITS } from "../lib/server/visitor-check.js";

/**
 * /how-we-check-websites explains the search-eligibility rules and publishing safeguards. Its numbers
 * must come from the code that applies them, and some statements must never be lost: that not being
 * indexed is not a verdict of fraud, and that the Origin check does not identify anyone.
 */

const page = readFileSync(new URL("../app/(marketing)/how-we-check-websites/page.js", import.meta.url), "utf8");
/** The page's wording: JSX tags and {" "} spacers removed, entities decoded, whitespace collapsed. */
const text = page
  .replace(/<[^>]+>/g, " ")
  .replace(/\{" "\}/g, " ")
  .replace(/&apos;/g, "'")
  .replace(/&ldquo;|&rdquo;/g, '"')
  .replace(/\s+/g, " ")
  .replace(/ ([.,;:)])/g, "$1");
const BUILT = new URL("../.next/server/app/how-we-check-websites.html", import.meta.url);

test("the new sections are linked from the page's table of contents", () => {
  for (const id of ["search", "publishing"]) {
    assert.match(page, new RegExp(`\\{ id: "${id}", label: "[^"]+" \\}`), id);
    assert.match(page, new RegExp(`id="${id}" aria-labelledby="${id}-heading"`), id);
  }
});

test("every number is read from the code that applies it", () => {
  for (const expression of [
    "{PUBLISH_LIMITS.perVisitorDaily}",
    "{PUBLISH_LIMITS.globalDaily}",
    "{MIN_READABLE_TEXT}",
    'ESTABLISHED_MAX_RANK.toLocaleString("en-US")',
    "{ESTABLISHED_MIN_AGE_DAYS}",
    'RESERVED_EXAMPLE_DOMAINS.join(", ")',
  ]) {
    assert.ok(page.includes(expression), expression);
  }
  // No limit or threshold is typed in by hand.
  assert.doesNotMatch(text, /\b(20|300) new\b|\b200 characters\b|1,000,000|\b365 days\b/);
});

test("the network grouping described matches networkPrefix: /24 for IPv4, /48 for IPv6", () => {
  assert.match(networkPrefix("203.0.113.5"), /\/24$/);
  assert.match(networkPrefix("2001:db8:abcd:12::1"), /\/48$/);
  assert.match(text, /share their first three numbers \(a \/24 range\)/);
  assert.match(text, /share their first 48 bits \(a \/48 range\)/);
  assert.match(text, /salted, one-way hash/);
});

test("not being in search results is said not to mean fraud, and never changes the score", () => {
  assert.match(text, /Not being in search results does not mean a website is a scam\./);
  assert.match(text, /They never change the trust score or the risk level/);
  assert.match(text, /the content is unknown, not empty, and it is not held against the site/);
});

test("the Origin check is described as where a request came from, never as identity or proof", () => {
  assert.match(text, /This only shows where a request says it was sent from\. It does not identify you, and it cannot prove that a request came from a real person/);
  assert.doesNotMatch(text, /\bproves?\b(?! that a request came)|\bverif(y|ies|ied) (who|your identity)|confirms? who you are/i);
});

test("every reason a review can be kept out of search is explained", () => {
  const explained = {
    "dns-not-run / http-not-run / core-missing / shortener": /The site could not be checked\..*more than one of the core checks.*Link shorteners/,
    "reserved-domain": /It is a reserved example domain\./,
    parked: /The domain is parked or offered for sale\. This needs at least two independent signs, and at least one must come from the page itself/,
    "parked (name servers)": /parking service's name servers, or a page that is almost empty, supports that conclusion but never decides it alone/,
    "no-content": /The page has almost no readable text\./,
    "default-page": /The page is a default page\./,
    "site-error": /\(HTTP 404 or 410\), or the server answered with an error \(HTTP 5xx\) and the site is not an established one/,
    "content-unverified": /The page could not be read and the site is not established\./,
    "not-a-page": /The address is not a web page\./,
  };
  for (const [reason, pattern] of Object.entries(explained)) assert.match(text, pattern, reason);
});

test("the publishing safeguards match the implementation", () => {
  assert.match(text, /Scans sent without that information.*still get their result but publish nothing; requests sent from another website are refused/);
  assert.match(text, /new public reviews can be created from one network each day, and at most .* across the whole site/);
  assert.match(text, /Refreshing a review uses no new-review slot\./);
  assert.match(text, /counts as a new review/);
  assert.match(text, /the scan still works, but no new review is created until they can/);
});

test("the built page shows the current values", { skip: !existsSync(BUILT) && "no production build" }, () => {
  const html = readFileSync(BUILT, "utf8").replace(/<!-- -->/g, "");
  assert.ok(html.includes(`At most ${PUBLISH_LIMITS.perVisitorDaily} new`));
  assert.ok(html.includes(`at most ${PUBLISH_LIMITS.globalDaily} across the whole site`));
  assert.ok(html.includes(`fewer than ${MIN_READABLE_TEXT} characters`));
  assert.ok(html.includes(`the ${ESTABLISHED_MAX_RANK.toLocaleString("en-US")} most visited websites`));
  assert.ok(html.includes(`at least ${ESTABLISHED_MIN_AGE_DAYS} days ago`));
  assert.ok(html.includes(RESERVED_EXAMPLE_DOMAINS.join(", ")));
  assert.ok(html.includes("Not being in search results does not mean a website is a scam."));
});
