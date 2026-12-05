import assert from "node:assert/strict";
import { test } from "node:test";
import { gradeCommunityReports, pointsForReporters } from "../lib/scanner/checks/community-reports.js";
import { clearTrancoCacheForTesting, gradePopularity, latestRank, lookupTrancoRank } from "../lib/scanner/checks/popularity.js";
import {
  gradeThreatLists,
  hostCandidates,
  lookupUrlhaus,
  matchPhishingList,
  parseHostList,
} from "../lib/scanner/checks/threat-lists.js";
import { scoreChecks } from "../lib/scoring/risk-score.js";

const DAY = 86_400_000;
const target = (hostname, registrableDomain) => ({ hostname, registrableDomain, href: `https://${hostname}/` });

/* ---------- Phishing.Database ---------- */

test("host list parsing ignores blanks and comments and lower-cases entries", () => {
  const hosts = parseHostList("# header\nEvil.example.com\r\n\n  bad.test  \n");
  assert.deepEqual([...hosts], ["evil.example.com", "bad.test"]);
});

test("host candidates walk up to the registrable domain and no further", () => {
  assert.deepEqual(hostCandidates("a.b.example.co.uk", "example.co.uk"), ["a.b.example.co.uk", "b.example.co.uk", "example.co.uk"]);
  assert.deepEqual(hostCandidates("example.com", "example.com"), ["example.com"]);
});

test("phishing list: a parent entry covers subdomains, a subdomain entry never covers its parent", () => {
  const hosts = new Set(["evil.com", "login.shop.com"]);
  assert.equal(matchPhishingList(hosts, target("secure.evil.com", "evil.com")), "evil.com");
  assert.equal(matchPhishingList(hosts, target("login.shop.com", "shop.com")), "login.shop.com");
  assert.equal(matchPhishingList(hosts, target("shop.com", "shop.com")), null);
  assert.equal(matchPhishingList(null, target("evil.com", "evil.com")), null);
});

test("phishing list: official brand hosts such as docs.google.com are never flagged by host", () => {
  const hosts = new Set(["docs.google.com", "sites.google.com"]);
  assert.equal(matchPhishingList(hosts, target("docs.google.com", "google.com")), null);
});

/* ---------- URLhaus ---------- */

test("URLhaus: no key means not consulted, and failures are unknown rather than clean", async () => {
  assert.equal(await lookupUrlhaus("example.com", ""), null);
  const reply = (data, ok = true) => async () => ({ ok, status: ok ? 200 : 500, data });
  assert.equal(await lookupUrlhaus("example.com", "k", { request: reply(null, false) }), null);
  assert.equal(await lookupUrlhaus("example.com", "k", { request: reply({ query_status: "unknown_auth_key" }) }), null);
  assert.deepEqual(await lookupUrlhaus("example.com", "k", { request: reply({ query_status: "no_results" }) }), {
    listed: false,
    online: 0,
    total: 0,
    threats: [],
  });
});

test("URLhaus: live malware is counted separately from past listings", async () => {
  const request = async () => ({
    ok: true,
    status: 200,
    data: {
      query_status: "ok",
      url_count: "3",
      urls: [
        { url_status: "online", threat: "malware_download" },
        { url_status: "offline", threat: "malware_download" },
        { url_status: "offline", threat: "malware_download" },
      ],
    },
  });
  assert.deepEqual(await lookupUrlhaus("bad.test", "k", { request }), {
    listed: true,
    online: 1,
    total: 3,
    threats: ["malware_download"],
  });
});

/* ---------- Grading the lists ---------- */

test("threat lists: clean on both lists passes with zero points", () => {
  const check = gradeThreatLists({
    target: target("example.com", "example.com"),
    phishingAvailable: true,
    phishingMatch: null,
    urlhaus: { listed: false, online: 0, total: 0, threats: [] },
    urlhausConfigured: true,
  });
  assert.equal(check.status, "pass");
  assert.equal(check.findings.length, 0);
});

test("threat lists: a phishing match or live malware is strong evidence", () => {
  const phishing = gradeThreatLists({
    target: target("evil.com", "evil.com"),
    phishingAvailable: true,
    phishingMatch: "evil.com",
    urlhaus: null,
    urlhausConfigured: false,
  });
  assert.equal(phishing.status, "fail");
  assert.deepEqual(phishing.findings.map((f) => [f.code, f.points]), [["phishing-listed", 70]]);

  const malware = gradeThreatLists({
    target: target("bad.test", "bad.test"),
    phishingAvailable: false,
    urlhaus: { listed: true, online: 2, total: 2, threats: [] },
    urlhausConfigured: true,
  });
  assert.deepEqual(malware.findings.map((f) => [f.code, f.points]), [["malware-listed", 70]]);

  const past = gradeThreatLists({
    target: target("old.test", "old.test"),
    phishingAvailable: true,
    phishingMatch: null,
    urlhaus: { listed: true, online: 0, total: 4, threats: [] },
    urlhausConfigured: true,
  });
  assert.deepEqual(past.findings.map((f) => [f.code, f.points]), [["malware-history", 15]]);
});

test("threat lists: URLhaus records on big shared platforms are shown but never scored", () => {
  const check = gradeThreatLists({
    target: target("www.google.com", "google.com"),
    phishingAvailable: true,
    phishingMatch: null,
    urlhaus: { listed: true, online: 1, total: 4, threats: [] },
    urlhausConfigured: true,
  });
  assert.equal(check.status, "pass");
  assert.equal(check.findings.length, 0);
});

test("threat lists: when neither list answered the check is unavailable, never a pass", () => {
  const check = gradeThreatLists({
    target: target("example.com", "example.com"),
    phishingAvailable: false,
    urlhaus: null,
    urlhausConfigured: true,
  });
  assert.equal(check.status, "unavailable");
  assert.equal(scoreChecks([check]).score, 0);
});

test("threat lists: phishing plus live malware on one site is one confirmed threat (High Risk)", () => {
  const check = gradeThreatLists({
    target: target("evil.com", "evil.com"),
    phishingAvailable: true,
    phishingMatch: "evil.com",
    urlhaus: { listed: true, online: 1, total: 1, threats: [] },
    urlhausConfigured: true,
  });
  const result = scoreChecks([check]);
  assert.equal(result.score, 90);
  assert.equal(result.breakdown[0].reasons.length, 1);
  assert.equal(result.corroborations.length, 1);
});

/* ---------- Tranco popularity ---------- */

test("tranco: the most recent rank wins and an empty answer means not ranked", () => {
  assert.equal(latestRank({ ranks: [{ date: "2026-01-01", rank: 900 }, { date: "2026-01-03", rank: 700 }] }), 700);
  assert.equal(latestRank({ ranks: [] }), null);
  assert.equal(latestRank(null), null);
});

test("popularity: popular sites pass, mid-ranked sites are informational, unranked sites get a small caution", () => {
  assert.equal(gradePopularity("google.com", { rank: 1 }).status, "pass");
  assert.equal(gradePopularity("mid.com", { rank: 400_000 }).status, "info");
  const low = gradePopularity("weasts.com", { rank: 1_457_761 });
  assert.equal(low.status, "warn");
  assert.deepEqual(low.findings.map((f) => [f.code, f.points]), [["low-traffic", 5]]);
  assert.equal(gradePopularity("new.com", { rank: null }).findings[0].code, "low-traffic");
  assert.equal(gradePopularity("x.com", undefined).status, "unavailable");
});

test("popularity on its own can never move a site out of Low Risk", () => {
  assert.equal(scoreChecks([gradePopularity("tiny.shop", { rank: null })]).level, "safe");
});

test("tranco: answers are cached and a 429 backs off without counting as unranked", async () => {
  clearTrancoCacheForTesting();
  let calls = 0;
  const ok = async () => {
    calls += 1;
    return { ok: true, status: 200, data: { ranks: [{ date: "2026-01-01", rank: 42 }] } };
  };
  assert.deepEqual(await lookupTrancoRank("Cached.com", { request: ok, now: 1000 }), { rank: 42 });
  assert.deepEqual(await lookupTrancoRank("cached.com", { request: ok, now: 2000 }), { rank: 42 });
  assert.equal(calls, 1);

  const limited = async () => ({ ok: false, status: 429, data: null });
  assert.equal(await lookupTrancoRank("other.com", { request: limited, now: 5000 }), undefined);
  assert.equal(await lookupTrancoRank("third.com", { request: ok, now: 6000 }), undefined, "still backing off");
  assert.deepEqual(await lookupTrancoRank("third.com", { request: ok, now: 5000 + 61_000 }), { rank: 42 });
  clearTrancoCacheForTesting();
});

/* ---------- Community reports ---------- */

test("community reports: points need several different reporters", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(pointsForReporters), [0, 0, 10, 20, 20, 30, 30]);
});

test("community reports: one person reporting many times counts once, and old reports expire", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const same = Array.from({ length: 6 }, () => ({ reporter: "ip:a", createdAt: now - DAY }));
  const single = gradeCommunityReports("shop.test", same, now);
  assert.equal(single.status, "info");
  assert.equal(single.findings.length, 0);

  const old = ["a", "b", "c"].map((r) => ({ reporter: `ip:${r}`, createdAt: now - 200 * DAY }));
  assert.equal(gradeCommunityReports("shop.test", old, now).status, "pass");

  const recent = ["a", "b", "c"].map((r) => ({ reporter: `ip:${r}`, createdAt: now - 10 * DAY }));
  const flagged = gradeCommunityReports("shop.test", recent, now);
  assert.deepEqual(flagged.findings.map((f) => [f.code, f.points]), [["community-reported", 20]]);
});

/* ---------- Scoring rules ---------- */

import { CRITICAL_FLOOR, SUPPORTING_CAP } from "../lib/scoring/risk-score.js";
import { resolveLevelId, withCurrentLevel } from "../lib/scoring/levels.js";
import { inspectPolicies, inspectShop, longestDelivery, maxDiscount, mergePolicies, policyLinks, visibleText } from "../lib/scanner/checks/shop.js";

const finding = (code, points, label = code) => ({ code, label, points });
const scored = (id, status, findings) => ({ id, title: id, core: false, status, findings });

test("the same threat flagged by several providers is counted once, the rest corroborate", () => {
  const result = scoreChecks([
    scored("safe-browsing", "fail", [finding("blocklisted", 80)]),
    scored("threat-lists", "fail", [finding("phishing-listed", 70), finding("malware-listed", 70)]),
    scored("virustotal", "fail", [finding("virustotal-malicious", 60)]),
  ]);
  assert.equal(result.breakdown.length, 1);
  assert.equal(result.breakdown[0].checkId, "safe-browsing");
  assert.deepEqual(result.corroborations.map((entry) => entry.code).sort(), ["malware-listed", "phishing-listed", "virustotal-malicious"]);
  assert.equal(result.score, CRITICAL_FLOOR);
});

test("confirmed phishing or malware always lands in High Risk, however little else was found", () => {
  const phishing = scoreChecks([scored("threat-lists", "fail", [finding("phishing-listed", 70)])]);
  assert.equal(phishing.score, CRITICAL_FLOOR);
  assert.equal(phishing.level, "high");
  assert.equal(phishing.critical, true);
  assert.deepEqual(phishing.override, { code: "phishing-listed", label: "phishing-listed", from: 70, to: CRITICAL_FLOOR });

  // One VirusTotal vendor is not confirmation; two or more are.
  assert.equal(scoreChecks([scored("virustotal", "warn", [finding("virustotal-malicious", 25)])]).critical, false);
  assert.equal(scoreChecks([scored("virustotal", "fail", [finding("virustotal-malicious", 40)])]).critical, true);
  // A past (offline) malware listing is a warning, not a confirmed live threat.
  assert.equal(scoreChecks([scored("threat-lists", "warn", [finding("malware-history", 15)])]).critical, false);
});

test("domain age and popularity are supporting signals: together capped, never more than Low Risk", () => {
  const result = scoreChecks([
    scored("domain-age", "warn", [finding("domain-new", 18)]),
    scored("popularity", "warn", [finding("low-traffic", 5)]),
  ]);
  assert.equal(result.score, SUPPORTING_CAP);
  assert.equal(result.level, "safe");
  assert.equal(result.supportingLimited, true);
  assert.ok(result.breakdown.flatMap((item) => item.reasons).every((reason) => reason.supporting));

  // With real evidence next to them they still count, within the cap.
  const withShop = scoreChecks([
    scored("popularity", "warn", [finding("low-traffic", 5)]),
    scored("shop", "warn", [finding("shop-no-company", 10), finding("shop-internal-reviews", 5)]),
  ]);
  assert.equal(withShop.score, 20);
  assert.equal(withShop.level, "medium");
});

test("an API failure never adds points, and the score stays between 0 and 100", () => {
  const failed = scoreChecks([
    scored("safe-browsing", "unavailable", []),
    scored("threat-lists", "unavailable", []),
    scored("popularity", "unavailable", []),
    scored("community-reports", "unavailable", []),
  ]);
  assert.equal(failed.score, 0);
  const huge = scoreChecks([
    scored("impersonation", "fail", [finding("brand-homoglyph", 40)]),
    scored("url-patterns", "fail", [finding("ip-host", 25), finding("punycode", 15), finding("risky-download", 15)]),
    scored("content", "fail", [finding("brand-login-page", 30), finding("password-over-http", 25)]),
  ]);
  assert.equal(huge.score, 100);
});

test("scans saved under the old four levels read as the new three", () => {
  assert.equal(resolveLevelId("low", 16), "safe");
  assert.equal(resolveLevelId("low", 30), "medium");
  assert.equal(resolveLevelId("suspicious", 55), "high");
  assert.equal(resolveLevelId("suspicious", undefined), "medium");
  assert.equal(resolveLevelId("high", 70), "high");
  assert.deepEqual(withCurrentLevel({ level: "suspicious", levelLabel: "Suspicious", score: 40 }), { level: "medium", levelLabel: "Medium Risk", score: 40 });
});

/* ---------- Fake online shop ---------- */

const shopPage = (body) => `<html><head><script src="https://cdn.shopify.com/s/x.js"></script></head><body>${body}</body></html>`;
const codesOf = (result) => result.findings.map((item) => item.code).sort();

test("shop detection: shops are judged, ordinary pages are not", () => {
  assert.equal(inspectShop("<html><body><h1>News</h1><p>Today's headlines</p></body></html>").isShop, false);
  const generic = "<p>Add to cart</p><p>$19.99</p><p>$24.99</p><p>$9.50</p><p>Contact: Shop Ltd, phone +44 20 7946 0958</p><a href='/refund'>Refunds</a>";
  assert.equal(inspectShop(`<html><body>${generic}</body></html>`).isShop, true);
});

test("shop: a fake-looking shop collects several warning signs", () => {
  const result = inspectShop(
    shopPage(
      "<h2>MEGA SALE up to 90% OFF</h2><p>Only 3 left! Hurry, sale ends in 2 hours</p><p>Pay with Bitcoin or Western Union</p><p>Contact us: bestdeals@gmail.com</p><div class='loox-rating'></div><p>All sales are final.</p>",
    ),
  );
  assert.deepEqual(codesOf(result), [
    "shop-free-email",
    "shop-huge-discount",
    "shop-no-company",
    "shop-no-refunds",
    "shop-pressure",
    "shop-risky-payment-only",
  ]);
  // Shop-run review apps (here Loox) are shown, but are not scored: honest shops use them too.
  assert.match(result.signals.find((item) => item.label === "Reviews").value, /Loox.*run by the shop itself/);
});

test("shop: an honest shop with company details, card payments, independent reviews and a refund policy is clean", () => {
  const result = inspectShop(
    shopPage(
      "<p>Summer sale: 20% off</p><p>We accept Visa, Mastercard and PayPal</p><script src='https://widget.trustpilot.com/bootstrap/v5/tp.widget.bootstrap.min.js'></script><div class='yotpo'></div><footer>Acme Goods Ltd, 12 High Street, London. Company number 01234567. <a href='/policies/refund-policy'>Refund policy</a></footer>",
    ),
  );
  assert.deepEqual(result.findings, []);
});

test("shop: 'non-refundable' fees and extra crypto next to cards are not treated as no-refund or crypto-only", () => {
  const result = inspectShop(
    shopPage("<p>Visa, PayPal and Bitcoin accepted</p><p>Shipping fees are non-refundable.</p><p>Acme LLC</p><a href='/returns'>Returns &amp; Refunds</a>"),
  );
  assert.deepEqual(codesOf(result), ["shop-crypto-payment"]);
});

test("shop: when the page was cut off, missing details are not verified and add nothing", () => {
  const result = inspectShop(shopPage("<p>Great products</p>"), { truncated: true });
  assert.equal(result.findings.some((item) => item.code === "shop-no-company" || item.code === "shop-no-refund-policy"), false);
  assert.ok(result.signals.some((item) => item.value.startsWith("Not verified")));
});

test("shop helpers: visible text ignores scripts, discounts read the biggest realistic percentage", () => {
  assert.equal(visibleText("<script>var x='90% off'</script><p>Hello&amp;bye</p>"), "Hello&bye");
  assert.equal(maxDiscount("Save 30% today, up to 75% off selected items"), 75);
  assert.equal(maxDiscount("100% cotton, 4.9 / 5.0"), 0);
});

/* ---------- Genuine community reports ---------- */

import { genuineReports, isProtectedSite, networkPrefix } from "../lib/scanner/checks/community-reports.js";

test("network prefix: one home or office connection is one network", () => {
  assert.equal(networkPrefix("203.0.113.45"), "203.0.113.0/24");
  assert.equal(networkPrefix("203.0.113.200"), "203.0.113.0/24");
  assert.equal(networkPrefix("::ffff:203.0.113.9"), "203.0.113.0/24");
  assert.equal(networkPrefix("2001:db8:abcd:12::1"), "2001:db8:abcd::/48");
  assert.equal(networkPrefix("2001:0db8:abcd:ffff:1:2:3:4"), "2001:db8:abcd::/48");
  assert.equal(networkPrefix("unknown"), null);
  assert.equal(networkPrefix(""), null);
});

test("genuine reports: same network counts once, rejected reports and old reports never count", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const recent = now - 5 * DAY;
  const reports = [
    { reporter: "ip:a", network: "net:home", createdAt: recent, status: "new" },
    { reporter: "ip:b", network: "net:home", createdAt: recent, status: "new" }, // second device, same Wi-Fi
    { reporter: "ip:c", network: "net:office", createdAt: recent, status: "rejected" },
    { reporter: "ip:d", network: "net:old", createdAt: now - 400 * DAY, status: "new" },
  ];
  const result = genuineReports(reports, now);
  assert.equal(result.reporters, 1);
  assert.equal(result.genuine.length, 2);
  assert.equal(gradeCommunityReports("shop.test", reports, now).findings.length, 0, "one network is one reporter: not enough");

  const three = ["x", "y", "z"].map((n) => ({ reporter: `ip:${n}`, network: `net:${n}`, createdAt: recent, status: "new" }));
  assert.deepEqual(gradeCommunityReports("shop.test", three, now).findings.map((f) => f.points), [20]);
});

test("genuine reports: a moderator-verified report lifts even a single report to the 3-reporter level", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const verified = [{ reporter: "ip:a", network: "net:a", createdAt: now - DAY, status: "verified" }];
  const check = gradeCommunityReports("scam.test", verified, now);
  assert.equal(check.findings[0].points, 20);
  assert.match(check.findings[0].label, /moderators confirmed/);
  assert.equal(check.data.verified, true);
});

test("genuine reports: popular and official sites cannot be brought down by reports", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const many = Array.from({ length: 8 }, (_, i) => ({ reporter: `ip:${i}`, network: `net:${i}`, createdAt: now - DAY, status: "new" }));
  const check = gradeCommunityReports("google.com", many, now, { protectedSite: true });
  assert.equal(check.status, "info");
  assert.equal(check.findings.length, 0);

  assert.equal(isProtectedSite(target("www.google.com", "google.com"), null), true);
  assert.equal(isProtectedSite(target("bigsite.test", "bigsite.test"), { data: { rank: 900 } }), true);
  assert.equal(isProtectedSite(target("small.test", "small.test"), { data: { rank: 250_000 } }), false);
  assert.equal(isProtectedSite(target("small.test", "small.test"), { data: { rank: null } }), false);
});

/* ---------- Shop policy pages ---------- */

const policy = (path, text) => ({ path, text });

test("shop policies: drop-shipping, limited refunds and anonymous terms are found", () => {
  const result = inspectPolicies([
    policy("/policies/refund-policy", "Please be noted: The return address is not the 'ship from' address of the package you received. If your order contains multiple items, we will ONLY refund for the defective part, not the whole order."),
    policy("/policies/terms-of-service", "This website is operated by example.com. Including but not limited to copyright laws."),
  ]);
  assert.deepEqual(result.findings.map((item) => item.code).sort(), ["shop-dropship", "shop-hard-refunds"]);
  assert.equal(result.identity, false, "'not limited to' is not a company name");
  assert.equal(result.refundPolicy, true);
});

test("shop policies: a named company clears the home-page warning; none found makes it stronger", () => {
  const home = inspectShop(shopPage("<p>Lovely shoes</p><button>Add to cart</button>"));
  assert.ok(home.findings.some((item) => item.code === "shop-no-company"));

  const named = inspectPolicies([policy("/policies/terms-of-service", "This website is operated by AB DNAM LLC, a Delaware company.")]);
  assert.equal(named.identity, true);
  const cleared = mergePolicies(home, { pages: 1, ...named });
  assert.equal(cleared.findings.some((item) => item.code === "shop-no-company"), false);
  assert.equal(cleared.findings.some((item) => item.code === "shop-no-refund-policy"), true);

  const anonymous = mergePolicies(home, { pages: 1, ...inspectPolicies([policy("/policies/refund-policy", "Our return policy lasts 30 days.")]) });
  assert.equal(anonymous.findings.find((item) => item.code === "shop-no-company").points, 15);
  assert.equal(anonymous.findings.some((item) => item.code === "shop-no-refund-policy"), false);

  assert.equal(mergePolicies(home, null), home, "no policy pages read: the home-page result stands");
});

test("shop policies: long delivery estimates count, return windows do not", () => {
  assert.equal(longestDelivery("Standard shipping: delivery takes 7-20 business days."), 20);
  assert.equal(longestDelivery("Estimated delivery time 2-4 weeks."), 28);
  assert.equal(longestDelivery("You may return items within 14-30 days of delivery."), 0);
  assert.equal(longestDelivery("Orders are processed in 1-2 business days. Delivery in 3-5 business days."), 5);
  const slow = inspectPolicies([policy("/policies/shipping-policy", "Shipping time: delivery takes 15-25 business days.")]);
  assert.deepEqual(slow.findings.map((item) => item.code), ["shop-slow-delivery"]);
});

test("shop policies: same-site policy links are found on non-Shopify shops", () => {
  const html = `<a href="/returns">Returns</a><a href="https://other.com/terms">x</a><a href="/shipping-info">Shipping</a><a href="/cart">Cart</a>`;
  assert.deepEqual(policyLinks(html, "https://shop.example/"), ["/returns", "/shipping-info"]);
});

/* ---------- Independent reporters, burst holds and the public summary ---------- */

import { countReporters, MAX_REPORTERS_PER_NETWORK, summarizeCommunity } from "../lib/scanner/checks/community-reports.js";

test("independent reporters: verified accounts count individually, at most two per network", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const at = now - DAY;
  // Five verified accounts on one university network: real people, but one network.
  const campus = ["a", "b", "c", "d", "e"].map((n) => ({ reporter: `uid:${n}`, verifiedAccount: true, network: "net:campus", createdAt: at, status: "new" }));
  assert.equal(countReporters(campus), MAX_REPORTERS_PER_NETWORK);
  // Unverified accounts on one network are still one reporter, like anonymous visitors.
  const unverified = ["a", "b", "c"].map((n) => ({ reporter: `uid:${n}`, verifiedAccount: false, network: "net:home", createdAt: at, status: "new" }));
  assert.equal(countReporters(unverified), 1);
  // Verified accounts on different networks each count.
  const spread = ["a", "b", "c", "d", "e"].map((n) => ({ reporter: `uid:${n}`, verifiedAccount: true, network: `net:${n}`, createdAt: at, status: "new" }));
  assert.equal(countReporters(spread), 5);
  assert.deepEqual(gradeCommunityReports("shop.test", spread, now).findings.map((f) => f.points), [30]);
});

test("burst holds: held reports count only once a moderator verifies them", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const held = ["a", "b", "c", "d"].map((n) => ({ reporter: `ip:${n}`, network: `net:${n}`, createdAt: now - DAY, status: "new", held: true }));
  const result = genuineReports(held, now);
  assert.equal(result.reporters, 0);
  assert.equal(result.held, 4);
  assert.equal(gradeCommunityReports("shop.test", held, now).findings.length, 0);

  const oneVerified = [{ ...held[0], status: "verified" }, ...held.slice(1)];
  assert.deepEqual(gradeCommunityReports("shop.test", oneVerified, now).findings.map((f) => f.points), [20], "a verified report counts at least -20");
});

test("public summary: counts by category and reason, never rejected or old reports", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const reports = [
    { reporter: "ip:a", network: "net:a", createdAt: now - DAY, status: "new", category: "fake-store", reason: "lost-money" },
    { reporter: "ip:b", network: "net:b", createdAt: now - DAY, status: "verified", category: "fake-store", reason: "looks-fake" },
    { reporter: "ip:c", network: "net:c", createdAt: now - DAY, status: "rejected", category: "phishing", reason: "other" },
    { reporter: "ip:d", network: "net:d", createdAt: now - 400 * DAY, status: "new", category: "phishing", reason: "other" },
  ];
  const summary = summarizeCommunity(reports, now);
  assert.equal(summary.recentReports, 2);
  assert.equal(summary.reporters, 2);
  assert.equal(summary.verified, true);
  assert.deepEqual(summary.categories, [{ value: "fake-store", label: "Fake online store", count: 2 }]);
  assert.deepEqual(summary.reasons.map((r) => [r.value, r.count]), [["lost-money", 1], ["looks-fake", 1]], "ties are ordered by label");
});
