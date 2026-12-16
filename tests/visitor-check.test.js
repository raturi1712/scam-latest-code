import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { networkPrefix } from "../lib/scanner/checks/community-reports.js";
import { decidePublish, evaluatePublishQuota, PUBLISH_LIMITS, verifyVisitorOrigin } from "../lib/server/visitor-check.js";

/**
 * Phase 5E: a scan is always returned and saved to history, but it only becomes a public review when
 * the request comes from the site itself (A) and, for a new review, a daily slot is free (B).
 */

const SITE = "www.scammentor.com";
const headers = (values) => new Headers(values);
const browser = (extra = {}) => headers({ origin: `https://${SITE}`, host: SITE, "sec-fetch-site": "same-origin", ...extra });
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** An in-memory stand-in for consumePublishQuota: the same counting rule, per visitor and per day. */
function memoryQuota(limits = PUBLISH_LIMITS) {
  const visitors = new Map();
  let global = 0;
  return (visitor) => async () => {
    const result = evaluatePublishQuota({ visitorCount: visitors.get(visitor) || 0, globalCount: global }, limits);
    if (result.allowed) {
      visitors.set(visitor, (visitors.get(visitor) || 0) + 1);
      global += 1;
    }
    return result;
  };
}

/* ---------- A. Same origin ---------- */

test("verified: the site's own scanner (same Origin, same-origin fetch)", () => {
  assert.deepEqual(verifyVisitorOrigin(browser()), { verified: true, reason: "same-origin" });
  // Behind Vercel the public host is in x-forwarded-host.
  assert.equal(verifyVisitorOrigin(headers({ origin: `https://${SITE}`, host: "internal.vercel.app", "x-forwarded-host": SITE })).verified, true);
  // Local development.
  assert.equal(verifyVisitorOrigin(headers({ origin: "http://localhost:3000", host: "localhost:3000" })).verified, true);
});

test("missing Origin: API clients and scripts can scan but are not verified", () => {
  assert.deepEqual(verifyVisitorOrigin(headers({ host: SITE })), { verified: false, reason: "missing-origin" });
  assert.deepEqual(verifyVisitorOrigin(headers({})), { verified: false, reason: "missing-origin" });
  assert.deepEqual(verifyVisitorOrigin(undefined), { verified: false, reason: "missing-origin" });
});

test("forged or foreign Origin is not verified", () => {
  const cases = [
    [{ origin: "https://evil.example", host: SITE }, "cross-site-origin"],
    [{ origin: `https://${SITE}.evil.example`, host: SITE }, "cross-site-origin"],
    [{ origin: "https://scammentor.com", host: SITE }, "cross-site-origin"],
    [{ origin: `https://${SITE}:8443`, host: SITE }, "cross-site-origin"],
    [{ origin: `ftp://${SITE}`, host: SITE }, "cross-site-origin"],
    [{ origin: `https://${SITE}` }, "cross-site-origin"],
    [{ origin: "null", host: SITE }, "invalid-origin"],
    [{ origin: "not a url", host: SITE }, "invalid-origin"],
    // The right Origin, but the browser says the request came from another site.
    [{ origin: `https://${SITE}`, host: SITE, "sec-fetch-site": "cross-site" }, "cross-site-fetch"],
    [{ origin: `https://${SITE}`, host: SITE, "sec-fetch-site": "same-site" }, "cross-site-fetch"],
  ];
  for (const [values, reason] of cases) assert.deepEqual(verifyVisitorOrigin(headers(values)), { verified: false, reason }, JSON.stringify(values));
});

test("a script that copies the site's Origin passes check A, so check B caps what it can create", async () => {
  const forged = headers({ origin: `https://${SITE}`, host: SITE }); // no sec-fetch-site: not a browser
  const verification = verifyVisitorOrigin(forged);
  assert.equal(verification.verified, true, "the Origin header alone cannot be proven genuine");
  const quota = memoryQuota()("203.0.113.9");
  const outcomes = [];
  for (let i = 0; i < PUBLISH_LIMITS.perVisitorDaily + 5; i += 1) outcomes.push(await decidePublish({ verification, isNewReview: true, consumeQuota: quota }));
  assert.equal(outcomes.filter((outcome) => outcome.publish).length, PUBLISH_LIMITS.perVisitorDaily);
  assert.deepEqual(outcomes.at(-1), { publish: false, reason: "visitor-limit" });
});

/* ---------- B. Daily limits ---------- */

test("daily limits: per visitor and for the whole site, at their boundaries", () => {
  assert.deepEqual(PUBLISH_LIMITS, { perVisitorDaily: 20, globalDaily: 300 });
  assert.deepEqual(evaluatePublishQuota({ visitorCount: 0, globalCount: 0 }), { allowed: true, reason: "within-limits" });
  assert.deepEqual(evaluatePublishQuota({ visitorCount: 19, globalCount: 0 }), { allowed: true, reason: "within-limits" });
  assert.deepEqual(evaluatePublishQuota({ visitorCount: 20, globalCount: 0 }), { allowed: false, reason: "visitor-limit" });
  assert.deepEqual(evaluatePublishQuota({ visitorCount: 0, globalCount: 299 }), { allowed: true, reason: "within-limits" });
  assert.deepEqual(evaluatePublishQuota({ visitorCount: 0, globalCount: 300 }), { allowed: false, reason: "global-limit" });
  assert.deepEqual(evaluatePublishQuota({ visitorCount: 25, globalCount: 300 }), { allowed: false, reason: "global-limit" });
  assert.deepEqual(evaluatePublishQuota(), { allowed: true, reason: "within-limits" });
});

test("rate limit: the global cap stops new reviews from every visitor once reached", async () => {
  const quotas = memoryQuota({ perVisitorDaily: 2, globalDaily: 3 });
  const verification = { verified: true, reason: "same-origin" };
  const publish = (visitor) => decidePublish({ verification, isNewReview: true, consumeQuota: quotas(visitor) });
  assert.equal((await publish("a")).publish, true);
  assert.equal((await publish("a")).publish, true);
  assert.deepEqual(await publish("a"), { publish: false, reason: "visitor-limit" });
  assert.equal((await publish("b")).publish, true);
  assert.deepEqual(await publish("c"), { publish: false, reason: "global-limit" });
  // Refreshing an existing review takes no slot, so it still works.
  assert.deepEqual(await decidePublish({ verification, isNewReview: false, consumeQuota: quotas("c") }), { publish: true, reason: "update" });
});

/* ---------- The publish decision ---------- */

test("unverified requests publish nothing and take no slot", async () => {
  let calls = 0;
  const consumeQuota = async () => {
    calls += 1;
    return { allowed: true };
  };
  for (const reason of ["missing-origin", "invalid-origin", "cross-site-origin", "cross-site-fetch"]) {
    for (const isNewReview of [true, false]) {
      assert.deepEqual(await decidePublish({ verification: { verified: false, reason }, isNewReview, consumeQuota }), { publish: false, reason });
    }
  }
  assert.deepEqual(await decidePublish({ verification: undefined, isNewReview: true, consumeQuota }), { publish: false, reason: "unverified" });
  assert.equal(calls, 0);
});

test("verified requests: a new review takes one slot, an update takes none", async () => {
  let calls = 0;
  const consumeQuota = async () => {
    calls += 1;
    return { allowed: true, reason: "within-limits" };
  };
  const verification = verifyVisitorOrigin(browser());
  assert.deepEqual(await decidePublish({ verification, isNewReview: true, consumeQuota }), { publish: true, reason: "new" });
  assert.equal(calls, 1);
  assert.deepEqual(await decidePublish({ verification, isNewReview: false, consumeQuota }), { publish: true, reason: "update" });
  assert.equal(calls, 1);
});

test("verification service failure: nothing is published, nothing throws", async () => {
  const verification = verifyVisitorOrigin(browser());
  const down = async () => {
    throw new Error("14 UNAVAILABLE: Firestore unreachable");
  };
  assert.deepEqual(await decidePublish({ verification, isNewReview: true, consumeQuota: down }), { publish: false, reason: "verification-unavailable" });
  const throwsSync = () => {
    throw new Error("Firebase Admin credentials are not configured.");
  };
  assert.deepEqual(await decidePublish({ verification, isNewReview: true, consumeQuota: throwsSync }), { publish: false, reason: "verification-unavailable" });
  assert.deepEqual(await decidePublish({ verification, isNewReview: true }), { publish: false, reason: "verification-unavailable" });
  assert.deepEqual(await decidePublish({ verification, isNewReview: true, consumeQuota: async () => undefined }), { publish: false, reason: "limit" });
});

/* ---------- Wiring (these modules import Next.js and Firestore, so their source is checked) ---------- */

test("the scan route verifies, scans regardless, publishes only on a positive decision, and always saves history", () => {
  const route = source("app/api/scan/route.js");
  assert.match(route, /const verification = verifyVisitorOrigin\(request\.headers\);/);
  // The scan itself runs before and independently of the decision.
  assert.ok(route.indexOf("scanWebsite(url") < route.indexOf("decidePublish("), "scan first, then decide");
  assert.match(route, /const decision = await decidePublish\(\{ verification, isNewReview: !record, consumeQuota \}\);\s*if \(decision\.publish\) \{\s*try \{\s*await saveDomainReview\(key, scan\);/);
  // saveDomainReview is reached only inside the decision.
  assert.equal(route.match(/saveDomainReview\(key, scan\)/g).length, 1);
  // Deep links: the background review only for verified visitors, with the same quota.
  assert.match(route, /\} else if \(persist && key && !record && verification\.verified\) \{\s*after\(\(\) => buildReviewInBackground\(key, \{ consumeQuota \}\)\);/);
  assert.match(route, /const consumeQuota = \(\) => consumePublishQuota\(ip, PUBLISH_LIMITS\);/);
  // Private history is saved whatever the decision.
  assert.match(route, /\r?\n {2}const id = await saveHistory\(user, scan, ip\);\r?\n {2}return \{ payload:/);
  // Cached-review reuse is unchanged: no decision before the cached answer.
  const cached = route.slice(route.indexOf("// 1. A recent saved review"), route.indexOf("// 2. Scan and publish"));
  assert.doesNotMatch(cached, /decidePublish|verification/);
  assert.match(cached, /cached: true, reviewPath: reviewPath\(key\)/);
  // Cross-site browser requests are still refused before anything runs, as before.
  assert.match(route, /if \(!isSameOrigin\(request\)\) \{\s*return errorResponse\(403, "forbidden"/);
});

test("the background review takes a slot only for a domain without a review, before scanning", () => {
  const reviews = source("lib/server/domain-reviews.js");
  const body = reviews.slice(reviews.indexOf("export async function buildReviewInBackground"));
  assert.match(body, /export async function buildReviewInBackground\(key, \{ consumeQuota \} = \{\}\)/);
  const order = ["if (await getDomainRecord(key)) return;", "decidePublish({ verification: { verified: true }, isNewReview: true, consumeQuota })", "if (!decision.publish) return;", "scanWebsite("];
  const positions = order.map((text) => body.indexOf(text));
  assert.ok(positions.every((position) => position >= 0), JSON.stringify(positions));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, "existing review check, then slot, then scan");
});

test("the Firestore counter hashes the IP, counts per visitor and per site, and writes only when allowed", () => {
  const repo = source("lib/server/repositories.js");
  const body = repo.slice(repo.indexOf("export async function consumePublishQuota"), repo.indexOf("/* ---------- Moderation"));
  assert.match(body, /doc\(`publish_\$\{hashIp\(networkPrefix\(ip\) \|\| ip\)\}_\$\{day\}`\)/);
  assert.match(body, /doc\(`publish_all_\$\{day\}`\)/);
  assert.match(body, /db\.runTransaction\(/);
  assert.match(body, /const result = evaluatePublishQuota\(counts, limits\);\s*if \(!result\.allowed\) return result;/);
  assert.equal(body.match(/transaction\.set\(/g).length, 2);
  assert.doesNotMatch(body, /\bip\b[^)]*\}\s*,\s*\{ merge/, "the raw IP is never stored");
});

/* ---------- Per-network visitor limit ---------- */

/** What consumePublishQuota counts a visitor by: the expression in lib/server/repositories.js (checked below). */
const visitorBucket = (ip) => networkPrefix(ip) || ip;

test("the per-visitor counter is keyed by network: exactly the expression used in consumePublishQuota", () => {
  const repo = source("lib/server/repositories.js");
  const body = repo.slice(repo.indexOf("export async function consumePublishQuota"), repo.indexOf("/* ---------- Moderation"));
  assert.match(body, /hashIp\(networkPrefix\(ip\) \|\| ip\)/);
  assert.doesNotMatch(body, /hashIp\(ip\)/, "never keyed by the bare address");
  assert.match(repo, /^\s*networkPrefix,$/m, "the existing helper from community-reports.js is imported");
});

test("IPv6: different addresses in the same /48 share one quota; another /48 has its own", () => {
  const sameNetwork = ["2001:db8:abcd::1", "2001:db8:abcd:12::1", "2001:0db8:abcd:ffff:1:2:3:4", "2001:db8:abcd:9999:aaaa:bbbb:cccc:dddd"];
  assert.deepEqual(new Set(sameNetwork.map(visitorBucket)), new Set(["2001:db8:abcd::/48"]));
  assert.notEqual(visitorBucket("2001:db8:abce::1"), visitorBucket("2001:db8:abcd::1"));
  assert.notEqual(visitorBucket("2001:db9:abcd::1"), visitorBucket("2001:db8:abcd::1"));
});

test("IPv4: addresses in the same /24 share one quota; IPv4-mapped IPv6 counts as IPv4", () => {
  assert.equal(visitorBucket("203.0.113.5"), "203.0.113.0/24");
  assert.equal(visitorBucket("203.0.113.250"), visitorBucket("203.0.113.5"));
  assert.equal(visitorBucket("::ffff:203.0.113.77"), visitorBucket("203.0.113.5"));
  assert.notEqual(visitorBucket("203.0.114.5"), visitorBucket("203.0.113.5"));
});

test("fallback: without a recognisable network the address itself is the key", () => {
  // clientIp() answers "unknown" when no address is available: all such requests share one bucket.
  assert.equal(visitorBucket("unknown"), "unknown");
  assert.equal(visitorBucket("not-an-ip"), "not-an-ip");
  assert.equal(visitorBucket("2001:db8::zz"), "2001:db8::zz");
  assert.equal(visitorBucket("1.2.3"), "1.2.3");
  assert.equal(visitorBucket(""), "");
});

test("rotating IPv6 addresses within one /48 cannot exceed 20 new reviews a day; the sitewide cap is unchanged", async () => {
  assert.deepEqual(PUBLISH_LIMITS, { perVisitorDaily: 20, globalDaily: 300 });
  const quotas = memoryQuota();
  const verification = { verified: true, reason: "same-origin" };
  const publishFrom = (ip) => decidePublish({ verification, isNewReview: true, consumeQuota: quotas(visitorBucket(ip)) });
  const outcomes = [];
  for (let i = 1; i <= 25; i += 1) outcomes.push(await publishFrom(`2001:db8:abcd:${i.toString(16)}::${i.toString(16)}`));
  assert.equal(outcomes.filter((outcome) => outcome.publish).length, 20);
  assert.deepEqual(outcomes.at(-1), { publish: false, reason: "visitor-limit" });
  // The same rotation within one IPv4 /24.
  const v4 = [];
  for (let i = 1; i <= 21; i += 1) v4.push(await publishFrom(`198.51.100.${i}`));
  assert.equal(v4.filter((outcome) => outcome.publish).length, 20);
  // Another network is not affected.
  assert.equal((await publishFrom("2001:db8:ffff::1")).publish, true);
});
