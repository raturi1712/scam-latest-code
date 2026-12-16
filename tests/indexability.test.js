import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import {
  ESTABLISHED_MAX_RANK,
  ESTABLISHED_MIN_AGE_DAYS,
  httpStatusOf,
  indexabilityReasons,
  isEstablished,
  isIndexableScan,
  MIN_READABLE_TEXT,
  parkedSignals,
  usesParkingNameservers,
} from "../lib/domains/review.js";
import { checkContent } from "../lib/scanner/checks/content.js";
import { makeCheck } from "../lib/scanner/checks/check.js";
import { rescoreScan } from "../lib/scanner/index.js";
import { normalizeUrl } from "../lib/scanner/url.js";

/**
 * Phase 5D: which review pages may be indexed, from the page facts recorded in Phase 5C. Every rule
 * is about search value only: none changes a score or a risk level.
 */

const fixture = (key) => JSON.parse(readFileSync(new URL(`./fixtures/review-scans/${key}.json`, import.meta.url), "utf8"));
const FIXTURES = readdirSync(new URL("./fixtures/review-scans/", import.meta.url)).map((file) => file.replace(/\.json$/, ""));

/**
 * A scan of `domain` with all four core checks run. Options:
 * - status: the HTTP status; content: the content check's data (null: an older scan without it);
 * - contentCheck: a whole content check instead (false: none at all);
 * - nameServers, rank (Tranco), ageDays, ageCheck ("pass" or "unavailable").
 */
function scan({ domain = "shop-site.com", status = 200, content = { access: "ok", textLength: 5000, parkedSignals: [], parkingService: null, defaultPage: null }, contentCheck, nameServers = "ns1.host.net, ns2.host.net", rank = null, ageDays = 30, ageCheck = "pass" } = {}) {
  const checks = [
    makeCheck({ id: "domain-age", title: "Domain age", core: true, status: ageCheck, data: ageCheck === "pass" ? { ageDays } : null }),
    makeCheck({ id: "ssl", title: "SSL", core: true, status: "pass" }),
    makeCheck({ id: "dns", title: "DNS", core: true, status: "pass", evidence: [{ label: "Name servers", value: nameServers }] }),
    makeCheck({ id: "http", title: "HTTP", core: true, status: status >= 400 ? "info" : "pass", evidence: [{ label: "Status", value: `HTTP ${status}` }] }),
    makeCheck({ id: "popularity", title: "Popularity", status: rank ? "pass" : "warn", data: { optional: true, rank } }),
  ];
  if (contentCheck !== false) {
    checks.push(contentCheck || makeCheck({ id: "content", title: "Page content signals", status: content?.access && content.access !== "ok" ? "unavailable" : "pass", data: content }));
  }
  return { domain, hostname: domain, url: `https://${domain}/`, level: "safe", score: 5, checks };
}

const readable = (extra = {}) => ({ access: "ok", textLength: 5000, parkedSignals: [], parkingService: null, defaultPage: null, ...extra });
const unreadable = (access, extra = {}) => ({ access, provider: null, textLength: 40, parkedSignals: [], parkingService: null, defaultPage: null, ...extra });

/* ---------- The live records and saved fixtures ---------- */

test("the saved fixtures keep their result: only example.com is excluded, as a reserved domain", () => {
  const expected = { "aaysanalytics.com": [], "cinehd.vc": [], "example.com": ["reserved-domain"], "infosys.com": [], "kuricares.com": [], "weasts.com": [] };
  assert.deepEqual(FIXTURES.sort(), Object.keys(expected).sort());
  for (const key of FIXTURES) assert.deepEqual(indexabilityReasons(fixture(key), { key }), expected[key], key);
});

test("kuricares.com stays indexable: Hostinger's dns-parking.com name servers are not a parking service", () => {
  const kuri = fixture("kuricares.com");
  assert.match(kuri.checks.find((check) => check.id === "dns").evidence.find((item) => item.label === "Name servers").value, /dns-parking\.com/);
  assert.equal(usesParkingNameservers(kuri), false);
  assert.equal(isIndexableScan(kuri), true);
  // Even rescanned with the new facts and a small page, a Hostinger site is never "parked" by name servers.
  assert.deepEqual(indexabilityReasons(scan({ nameServers: "ns1.dns-parking.com, ns2.dns-parking.com" })), []);
});

test("infosys.com stays indexable: it blocks the scanner (403) but is established", () => {
  const infosys = fixture("infosys.com");
  assert.equal(httpStatusOf(infosys), 403);
  assert.equal(infosys.checks.find((check) => check.id === "content").data.access, "blocked");
  assert.equal(isEstablished(infosys), true);
  assert.deepEqual(indexabilityReasons(infosys, { key: "infosys.com" }), []);
});

test("scans saved before the page facts existed are judged by the earlier rules", () => {
  // A readable page saved without content data: no page rule can apply.
  assert.deepEqual(indexabilityReasons(scan({ content: null })), []);
  assert.deepEqual(indexabilityReasons(scan({ contentCheck: false })), []);
  // A page without textLength (only access) is not treated as empty.
  assert.deepEqual(indexabilityReasons(scan({ content: { access: "ok" } })), []);
  // Scans without HTTP status evidence: no status rule applies.
  const noStatus = scan();
  noStatus.checks.find((check) => check.id === "http").evidence = [];
  assert.equal(httpStatusOf(noStatus), null);
  assert.deepEqual(indexabilityReasons(noStatus), []);
});

test("the rules never change a scan, its score or its risk level", () => {
  for (const key of FIXTURES) {
    const saved = fixture(key);
    const copy = structuredClone(saved);
    indexabilityReasons(copy, { key });
    assert.deepEqual(copy, saved, key);
    assert.deepEqual([rescoreScan(copy).score, rescoreScan(copy).level], [rescoreScan(saved).score, rescoreScan(saved).level], key);
  }
});

/* ---------- Parked and for-sale domains ---------- */

test("a parked domain needs two independent signals, one of them from the page", () => {
  const parked = (content, options) => indexabilityReasons(scan({ content, ...options }));
  assert.deepEqual(parked(readable({ parkedSignals: ["parking-service", "for-sale-text"] })), ["parked"]);
  assert.deepEqual(parked(readable({ parkedSignals: ["marketplace-redirect", "for-sale-text"] })), ["parked"]);
  assert.deepEqual(parked(readable({ parkedSignals: ["for-sale-text"] }), { nameServers: "ns1.sedoparking.com, ns2.sedoparking.com" }), ["parked"]);
  assert.deepEqual(parked(readable({ parkedSignals: ["for-sale-text"], textLength: 80 })), ["parked"], "for-sale text on an almost empty page");
  // One signal is never enough.
  assert.deepEqual(parked(readable({ parkedSignals: ["parking-service"] })), []);
  assert.deepEqual(parked(readable({ parkedSignals: ["for-sale-text"] })), []);
  assert.deepEqual(parked(readable({ parkedSignals: ["marketplace-redirect"] })), []);
});

test("name servers alone, or with an empty page, never make a domain parked", () => {
  const sedo = { nameServers: "ns1.sedoparking.com, ns2.sedoparking.com" };
  assert.deepEqual(indexabilityReasons(scan({ ...sedo })), [], "a real page on parking name servers");
  assert.deepEqual(parkedSignals(scan({ ...sedo, content: readable({ textLength: 50 }) })), ["parking-nameservers", "thin-page"]);
  assert.deepEqual(indexabilityReasons(scan({ ...sedo, content: readable({ textLength: 50 }) })), ["no-content"], "empty, but not called parked");
  assert.deepEqual(indexabilityReasons(scan({ ...sedo, content: null })), [], "an older scan: name servers are its only signal");
});

test("parking name servers are matched by domain, not by look-alike names", () => {
  assert.equal(usesParkingNameservers(scan({ nameServers: "NS1.BODIS.COM., ns2.bodis.com" })), true);
  assert.equal(usesParkingNameservers(scan({ nameServers: "ns1.parkingcrew.net" })), true);
  for (const servers of ["ns1.notsedoparking.com", "ns1.dns-parking.com, ns2.dns-parking.com", "ns01.domaincontrol.com", "dns1.registrar-servers.com", "ns1.dan.com.evil.net"]) {
    assert.equal(usesParkingNameservers(scan({ nameServers: servers })), false, servers);
  }
});

test("a parked JavaScript lander is excluded even on an old, established domain", () => {
  const lander = unreadable("script-only", { parkedSignals: ["parking-service"], parkingService: "GoDaddy parking" });
  const established = { rank: 5000, ageDays: 4000 };
  assert.deepEqual(indexabilityReasons(scan({ content: lander, nameServers: "ns1.above.com", ...established })), ["parked"]);
  // Without a second signal it is just an unread page of an established site.
  assert.deepEqual(indexabilityReasons(scan({ content: lander, ...established })), []);
});

/* ---------- Readable pages with no content ---------- */

test("a readable page with too little text has nothing to review", () => {
  assert.equal(MIN_READABLE_TEXT, 200);
  assert.deepEqual(indexabilityReasons(scan({ content: readable({ textLength: 0 }) })), ["no-content"]);
  assert.deepEqual(indexabilityReasons(scan({ content: readable({ textLength: MIN_READABLE_TEXT - 1 }) })), ["no-content"]);
  assert.deepEqual(indexabilityReasons(scan({ content: readable({ textLength: MIN_READABLE_TEXT }) })), []);
  // Established sites are not exempt: a readable empty page is empty whoever owns it.
  assert.deepEqual(indexabilityReasons(scan({ content: readable({ textLength: 20 }), rank: 10 })), ["no-content"]);
});

test("a web server's or hosting panel's default page is not a published site", () => {
  for (const defaultPage of ["nginx", "apache", "iis", "cpanel", "plesk", "directory-listing", "coming-soon"]) {
    assert.deepEqual(indexabilityReasons(scan({ content: readable({ defaultPage, textLength: 900 }) })), ["default-page"], defaultPage);
  }
});

/* ---------- Pages the scanner could not read ---------- */

test("a JavaScript-only page is unknown, not empty: established sites stay indexable", () => {
  const js = unreadable("script-only");
  assert.deepEqual(indexabilityReasons(scan({ content: js, rank: 120_000 })), []);
  assert.deepEqual(indexabilityReasons(scan({ content: js, ageDays: 3000 })), []);
  assert.deepEqual(indexabilityReasons(scan({ content: js, ageDays: 20 })), ["content-unverified"]);
  assert.ok(!indexabilityReasons(scan({ content: js, ageDays: 20 })).includes("no-content"), "never called empty");
});

test("the established-site exception: top million or one year old, with every core check run", () => {
  const blocked = unreadable("blocked");
  const reasons = (options) => indexabilityReasons(scan({ status: 403, content: blocked, ...options }));
  assert.equal(ESTABLISHED_MAX_RANK, 1_000_000);
  assert.equal(ESTABLISHED_MIN_AGE_DAYS, 365);
  assert.deepEqual(reasons({ rank: ESTABLISHED_MAX_RANK }), []);
  assert.deepEqual(reasons({ rank: ESTABLISHED_MAX_RANK + 1 }), ["content-unverified"]);
  assert.deepEqual(reasons({ ageDays: ESTABLISHED_MIN_AGE_DAYS }), []);
  assert.deepEqual(reasons({ ageDays: ESTABLISHED_MIN_AGE_DAYS - 1 }), ["content-unverified"]);
  assert.deepEqual(reasons({ rank: null, ageDays: 10 }), ["content-unverified"]);
  // A missing core check (here the registration date) means not established, even with a rank.
  assert.deepEqual(reasons({ rank: 500, ageCheck: "unavailable" }), ["content-unverified"]);
});

test("bot protection and challenges are unknown content, never a site error", () => {
  const cloudflare = unreadable("challenge", { provider: "Cloudflare" });
  assert.deepEqual(indexabilityReasons(scan({ status: 503, content: cloudflare, rank: 900 })), [], "a Cloudflare 503 challenge on an established site");
  assert.deepEqual(indexabilityReasons(scan({ status: 503, content: cloudflare })), ["content-unverified"]);
  assert.deepEqual(indexabilityReasons(scan({ status: 403, content: unreadable("blocked"), ageDays: 800 })), []);
  assert.deepEqual(indexabilityReasons(scan({ status: 429, content: unreadable("error"), ageDays: 800 })), []);
  assert.deepEqual(indexabilityReasons(scan({ status: 401, content: unreadable("error") })), ["content-unverified"]);
  assert.deepEqual(indexabilityReasons(scan({ status: 404, content: unreadable("error", { provider: "Cloudflare" }), ageDays: 800 })), [], "a 404 behind bot protection is not trusted as missing");
});

/* ---------- HTTP errors ---------- */

test("a home page that does not exist (404, 410) is excluded, established or not", () => {
  for (const status of [404, 410]) {
    assert.deepEqual(indexabilityReasons(scan({ status, content: unreadable("error") })), ["site-error"], String(status));
    assert.deepEqual(indexabilityReasons(scan({ status, content: unreadable("error"), rank: 50, ageDays: 9000 })), ["site-error"], `${status} established`);
  }
});

test("a server error (5xx) excludes only a site that is not established", () => {
  for (const status of [500, 502, 503, 504]) {
    assert.deepEqual(indexabilityReasons(scan({ status, content: unreadable("error") })), ["site-error"], String(status));
    assert.deepEqual(indexabilityReasons(scan({ status, content: unreadable("error"), ageDays: 2000 })), [], `${status} on an established site`);
  }
  // An older scan with a 5xx status and no content data.
  assert.deepEqual(indexabilityReasons(scan({ status: 500, content: null })), ["site-error"]);
});

test("ordinary answers are not errors", () => {
  for (const status of [200, 203, 301]) assert.deepEqual(indexabilityReasons(scan({ status })), [], String(status));
});

/* ---------- Not a web page ---------- */

test("an address that answers with a file or data is not a page", () => {
  const response = { status: 200, headers: { "content-type": "application/pdf" }, body: "%PDF-1.7" };
  const contentCheck = checkContent({ final: { target: normalizeUrl("https://files-site.com/"), response } });
  assert.equal(contentCheck.status, "info");
  assert.deepEqual(indexabilityReasons(scan({ contentCheck })), ["not-a-page"]);
  // A readable page that was simply not HTML-heavy is still a page.
  assert.deepEqual(indexabilityReasons(scan({ content: readable() })), []);
});

/* ---------- Reasons combine with the earlier rules ---------- */

test("page reasons are added to the earlier ones, and only when the site answered", () => {
  assert.deepEqual(indexabilityReasons(scan({ domain: "example.org", content: readable({ textLength: 10 }) })), ["reserved-domain", "no-content"]);
  const noAnswer = scan({ content: readable({ textLength: 10 }) });
  noAnswer.checks.find((check) => check.id === "http").status = "unavailable";
  assert.deepEqual(indexabilityReasons(noAnswer), ["http-not-run"]);
});

/* ---------- Saving ---------- */

test("saving a review stores why it is not indexable in the additive indexReasons field", () => {
  const save = readFileSync(new URL("../lib/server/domain-reviews.js", import.meta.url), "utf8");
  assert.match(save, /const indexReasons = indexabilityReasons\(publicScan, \{ key \}\);/);
  assert.match(save, /const indexable = indexReasons\.length === 0;/);
  assert.match(save, /saveDomainRecord\(key, publicScan, \{ indexable, indexReasons, status: reviewStatus\(publicScan\) \}\)/);
  const repo = readFileSync(new URL("../lib/server/repositories.js", import.meta.url), "utf8");
  assert.match(repo, /saveDomainRecord\(key, scan, \{ indexable, indexReasons = \[\], status \}\)/);
  assert.match(repo, /indexReasons: Array\.isArray\(indexReasons\) \? indexReasons\.map\(String\) : \[\],/);
  assert.match(repo, /\{ merge: true \}/, "a merge write: every other field of the record is kept");
});
