import assert from "node:assert/strict";
import { test } from "node:test";
import {
  domainKeyFromParam,
  domainKeyFromTarget,
  isFreshReview,
  isIndexableScan,
  isRootTarget,
  reviewPath,
  reviewStatus,
  SHORT_REVIEW_TTL_MS,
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
