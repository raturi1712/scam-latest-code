import assert from "node:assert/strict";
import { test } from "node:test";
import {
  domainKeyFromParam,
  domainKeyFromTarget,
  indexabilityReasons,
  isFreshReview,
  isIndexableScan,
  isReservedExampleDomain,
  isRootTarget,
  RESERVED_EXAMPLE_DOMAINS,
  reviewPath,
  reviewStatus,
  SHORT_REVIEW_TTL_MS,
  siteVisitUrl,
  STABLE_REVIEW_TTL_MS,
  stripUrlQueries,
  toPublicScan,
} from "../lib/domains/review.js";
import { makeCheck } from "../lib/scanner/checks/check.js";
import { rescoreScan, withCommunityReports } from "../lib/scanner/index.js";
import { normalizeUrl } from "../lib/scanner/url.js";

const DAY = 86_400_000;

/* ---------- Domain keys ---------- */

test("domain keys are the lowercase hostname without www.", () => {
  assert.equal(domainKeyFromTarget(normalizeUrl("WWW.Weasts.com")), "weasts.com");
  assert.equal(domainKeyFromTarget(normalizeUrl("https://shop.example.co.uk/path?q=1")), "shop.example.co.uk");
  assert.equal(domainKeyFromTarget(normalizeUrl("www.co.uk")), "www.co.uk", "www. is kept when the rest is only a suffix");
  assert.equal(domainKeyFromTarget(normalizeUrl("http://93.184.216.34/")), null, "raw IP addresses have no review");
});

test("URL segments: valid domains map to their key, anything else is rejected", () => {
  assert.equal(domainKeyFromParam("weasts.com"), "weasts.com");
  assert.equal(domainKeyFromParam("Www.Weasts.COM"), "weasts.com");
  assert.equal(domainKeyFromParam("b%C3%BCcher.de"), "xn--bcher-kva.de", "IDNs become punycode");
  for (const bad of ["", "localhost", "weasts", "weasts.com:8080", "a@b.com", "foo.local", "10.0.0.1", "weasts.com%2Fx", "%E0%A4%A", "x".repeat(400)]) {
    assert.equal(domainKeyFromParam(bad), null, bad);
  }
  assert.equal(reviewPath("weasts.com"), "/check-website/weasts.com");
});

test("only a bare-domain scan can become a review", () => {
  assert.equal(isRootTarget(normalizeUrl("weasts.com")), true);
  assert.equal(isRootTarget(normalizeUrl("https://weasts.com/")), true);
  assert.equal(isRootTarget(normalizeUrl("https://weasts.com/login")), false);
  assert.equal(isRootTarget(normalizeUrl("https://weasts.com/?ref=x")), false);
  assert.equal(isRootTarget(normalizeUrl("https://weasts.com:8443/")), false);
});

/* ---------- Freshness, status and indexing ---------- */

const check = (id, status, extra = {}) => ({ id, title: id, status, findings: [], evidence: [], ...extra });

function sampleScan({ level = "safe", scannedAt = new Date().toISOString(), core = "pass", dns = "pass", http = "info", domain = "weasts.com" } = {}) {
  return {
    version: 2,
    url: `https://${domain}/`,
    finalUrl: `https://${domain}/`,
    inputUrl: domain.toUpperCase(),
    hostname: domain,
    domain,
    level,
    score: level === "safe" ? 5 : 60,
    scannedAt,
    coverage: { unavailable: [] },
    checks: [
      check("domain-age", core, { core: true }),
      check("ssl", "pass", { core: true }),
      check("dns", dns, { core: true }),
      check("http", http),
    ],
  };
}

test("a complete Low Risk review is reused for a week, anything else for a day", () => {
  const now = Date.now();
  const safe = sampleScan({ scannedAt: new Date(now - 3 * DAY).toISOString() });
  assert.equal(isFreshReview(safe, { now, version: 2 }), true);
  assert.equal(isFreshReview(safe, { now: now + STABLE_REVIEW_TTL_MS, version: 2 }), false);

  const risky = sampleScan({ level: "high", scannedAt: new Date(now - 2 * 3_600_000).toISOString() });
  assert.equal(isFreshReview(risky, { now, version: 2 }), true);
  assert.equal(isFreshReview(risky, { now: now + SHORT_REVIEW_TTL_MS, version: 2 }), false);

  const incomplete = sampleScan({ core: "unavailable", scannedAt: new Date(now - 2 * DAY).toISOString() });
  assert.equal(isFreshReview(incomplete, { now, version: 2 }), false, "a missing core check shortens reuse to a day");
  assert.equal(isFreshReview(safe, { now, version: 3 }), false, "results from an older scanner are never reused");
});

test("only pages with real results are indexable", () => {
  assert.equal(isIndexableScan(sampleScan()), true);
  assert.equal(isIndexableScan(sampleScan({ core: "unavailable" })), true, "one missing core check is still a useful page");
  assert.equal(isIndexableScan(sampleScan({ dns: "unavailable" })), false, "the domain does not resolve");
  assert.equal(isIndexableScan(sampleScan({ http: "unavailable" })), false, "the site never answered");
  assert.equal(isIndexableScan(sampleScan({ domain: "bit.ly" })), false, "link shorteners describe someone else's site");
  assert.equal(reviewStatus(sampleScan()), "complete");
  assert.equal(reviewStatus({ coverage: { unavailable: ["ssl"] } }), "partial");
});

test("the reserved example domains and their subdomains are never indexable", () => {
  assert.deepEqual(RESERVED_EXAMPLE_DOMAINS, ["example.com", "example.net", "example.org"]);
  for (const domain of ["example.com", "example.net", "example.org"]) {
    assert.equal(isIndexableScan(sampleScan({ domain })), false, domain);
    assert.deepEqual(indexabilityReasons(sampleScan({ domain })), ["reserved-domain"], domain);
  }
  // A subdomain: the scan's hostname is the subdomain, its registrable domain the reserved one.
  for (const [hostname, domain] of [["www.example.com", "example.com"], ["sub.example.org", "example.org"], ["a.b.example.net", "example.net"]]) {
    assert.equal(isIndexableScan({ ...sampleScan({ domain }), hostname }), false, hostname);
    assert.equal(isIndexableScan({ ...sampleScan({ domain: hostname }), domain: hostname }), false, `${hostname} as its own domain`);
  }
  assert.deepEqual(indexabilityReasons(sampleScan(), { key: "docs.example.com" }), ["reserved-domain"], "the review key is checked too");
  assert.equal(isReservedExampleDomain("EXAMPLE.COM."), true, "case and a trailing dot do not matter");
});

test("domains that only look like the reserved example domains stay indexable", () => {
  for (const domain of ["example.co.uk", "myexample.com", "example.com.au", "example.io", "examples.com", "example-shop.com", "notexample.org", "example.network"]) {
    assert.equal(isReservedExampleDomain(domain), false, domain);
    assert.equal(isIndexableScan(sampleScan({ domain })), true, domain);
    assert.deepEqual(indexabilityReasons(sampleScan({ domain })), [], domain);
  }
  assert.equal(isReservedExampleDomain(undefined), false);
  assert.equal(isReservedExampleDomain(""), false);
});

test("indexabilityReasons names every reason today's rule excludes a page for", () => {
  assert.deepEqual(indexabilityReasons(sampleScan()), []);
  assert.deepEqual(indexabilityReasons(null), ["no-scan"]);
  assert.deepEqual(indexabilityReasons({ domain: "weasts.com" }), ["no-scan"]);
  assert.deepEqual(indexabilityReasons(sampleScan({ domain: "bit.ly" })), ["shortener"]);
  assert.deepEqual(indexabilityReasons(sampleScan({ dns: "unavailable" })), ["dns-not-run"]);
  assert.deepEqual(indexabilityReasons(sampleScan({ dns: "unavailable", core: "unavailable" })), ["dns-not-run", "core-missing"]);
  assert.deepEqual(indexabilityReasons(sampleScan({ http: "skipped" })), ["http-not-run"]);
  assert.deepEqual(indexabilityReasons(sampleScan({ core: "unavailable" })), [], "one missing core check is allowed");
  assert.deepEqual(indexabilityReasons(sampleScan({ domain: "example.com", http: "unavailable" })), ["http-not-run", "reserved-domain"]);
});

/* ---------- Public projection ---------- */

test("the public scan drops the visitor's input, query strings and history id", () => {
  assert.equal(stripUrlQueries("Hop 1 · https://a.com/login?token=abc#x then http://b.com/?e=me@x.com"), "Hop 1 · https://a.com/login then http://b.com/");
  const scan = {
    ...sampleScan(),
    id: "abc123",
    inputUrl: "weasts.com/?session=secret",
    checks: [check("redirects", "pass", { evidence: [{ label: "Hop 1", value: "https://weasts.com/?sid=123" }] })],
  };
  const clean = toPublicScan(scan);
  assert.equal(clean.id, undefined);
  assert.equal(clean.inputUrl, "https://weasts.com/");
  assert.equal(clean.checks[0].evidence[0].value, "https://weasts.com/");
  assert.equal(scan.checks[0].evidence[0].value, "https://weasts.com/?sid=123", "the original is not modified");
});

/* ---------- Rescoring a saved scan with new community reports ---------- */

test("new community reports rescore a saved scan through the normal scoring engine", async () => {
  const saved = rescoreScan({
    ...sampleScan(),
    checks: [makeCheck({ id: "dns", title: "DNS", status: "pass", summary: "ok", core: true }), makeCheck({ id: "community-reports", title: "Community reports", status: "pass", summary: "none" })],
  });
  assert.equal(saved.score, 0);
  assert.equal(saved.level, "safe");

  const now = Date.now();
  const reports = [1, 2, 3].map((n) => ({ reporter: `ip:${n}`, network: `net:${n}`, status: "new", createdAt: now - DAY }));
  const updated = await withCommunityReports(saved, async () => reports);
  assert.equal(updated.score, 20, "three independent reporters add 20 risk points (trust -20)");
  assert.equal(updated.level, "medium");
  assert.ok(updated.breakdown.some((item) => item.checkId === "community-reports"));
  assert.ok(updated.recommendations.length > 0);

  assert.equal(await withCommunityReports(saved, undefined), saved, "no lookup: unchanged");
  const failing = await withCommunityReports(saved, async () => {
    throw new Error("down");
  });
  assert.equal(failing.score, saved.score, "a failed lookup keeps the saved result");
});

/* ---------- "Visit site" link ---------- */

test("Visit site opens the address the scan reached: aaysanalytics.com lives on www", () => {
  // The saved review of aaysanalytics.com was scanned at, and answered from, https://www.aaysanalytics.com/.
  const scan = { url: "https://www.aaysanalytics.com/", finalUrl: "https://www.aaysanalytics.com/" };
  assert.equal(siteVisitUrl("aaysanalytics.com", scan), "https://www.aaysanalytics.com/");
  assert.notEqual(siteVisitUrl("aaysanalytics.com", scan), "https://aaysanalytics.com/https://www.aaysanalytics.com/");
});

test("Visit site never repeats or mixes schemes, and keeps only the home page", () => {
  const visit = (finalUrl, key = "example.com") => siteVisitUrl(key, { finalUrl });
  assert.equal(visit("https://https://www.example.com/"), "https://www.example.com/");
  assert.equal(visit("https://http://example.com"), "http://example.com/");
  assert.equal(visit("www.example.com"), "https://www.example.com/");
  assert.equal(visit("  HTTPS://WWW.Example.COM/shop/item?x=1#top  "), "https://www.example.com/");
  assert.equal(visit("http://example.com/"), "http://example.com/", "a site that only answers over HTTP is linked as such");
  for (const url of [visit("https://https://www.example.com/"), visit("www.example.com")]) {
    assert.equal(url.match(/https?:\/\//g).length, 1, url);
  }
});

test("Visit site falls back to the reviewed domain, never to another site or a non-web scheme", () => {
  // Redirected away to a different site: the link still names the reviewed domain.
  assert.equal(siteVisitUrl("old-shop.com", { url: "https://old-shop.com/", finalUrl: "https://new-shop.net/" }), "https://old-shop.com/");
  assert.equal(siteVisitUrl("evil.com", { finalUrl: "https://evil.com.attacker.net/" }), "https://evil.com/");
  assert.equal(siteVisitUrl("example.com", { finalUrl: "javascript:alert(1)" }), "https://example.com/");
  assert.equal(siteVisitUrl("example.com", { finalUrl: "ftp://example.com/" }), "https://example.com/");
  assert.equal(siteVisitUrl("example.com", {}), "https://example.com/");
  assert.equal(siteVisitUrl("example.com", null), "https://example.com/");
  // An international domain is linked in its ASCII form, which every browser opens.
  assert.equal(siteVisitUrl("xn--bcher-kva.example", { finalUrl: "https://www.bücher.example/" }), "https://www.xn--bcher-kva.example/");
});
