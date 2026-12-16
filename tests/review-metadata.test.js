import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { domainKeyFromParam, siteVisitUrl } from "../lib/domains/review.js";
import { blocklistSources, buildDomainProfile, countryName, listWords, reviewTrust } from "../lib/seo/review-facts.js";
import { MAX_TITLE, reviewPageDates, reviewQuestions, reviewRobots, reviewSeoText, reviewTitle } from "../lib/seo/review-seo.js";

/**
 * Regression tests for the Phase 4 audit of review-page metadata, Q&A and structured data. Each test
 * names the audit finding it guards. Fixtures are real saved public scans.
 */
const fixture = (key) => JSON.parse(readFileSync(new URL(`./fixtures/review-scans/${key}.json`, import.meta.url), "utf8"));
const weasts = fixture("weasts.com"); // Medium Risk shop: 4 findings in 2 checks
const example = fixture("example.com"); // Low Risk with a past URLhaus malware listing
const infosys = fixture("infosys.com"); // 2 checks could not run; scanned at www.
const cinehd = fixture("cinehd.vc"); // registration unavailable; network registered in PL
const kuricares = fixture("kuricares.com"); // registrar "HOSTINGER operations, UAB"; hosted on Vercel
const aays = fixture("aaysanalytics.com"); // site lives on www.

const description = (key, scan) => reviewSeoText(key, scan).description;
const answer = (key, scan, pattern) => reviewQuestions(key, scan).find((item) => pattern.test(item.question))?.answer;

/* ---------- Titles ---------- */

test("title: carries the scan's own trust score, without the site suffix", () => {
  assert.equal(reviewTitle("weasts.com", weasts), "weasts.com Review: Legit or Scam? Trust Score 67/100");
  assert.equal(reviewTitle("infosys.com", infosys), "infosys.com Review: Legit or Scam? Trust Score 100/100");
  assert.equal(reviewSeoText("weasts.com", weasts).title, reviewTitle("weasts.com", weasts));
  assert.doesNotMatch(reviewTitle("weasts.com", weasts), /ScamMentor/);
});

test("title: a missing score is never invented or defaulted", () => {
  for (const score of [undefined, null, "", "n/a", Number.NaN]) {
    const scan = { ...weasts, score };
    assert.equal(reviewTrust(scan), null, String(score));
    assert.equal(reviewTitle("weasts.com", scan), "weasts.com Review: Legit or Scam?");
    assert.doesNotMatch(reviewSeoText("weasts.com", scan).description, /\/100/);
    assert.doesNotMatch(answer("weasts.com", scan, /safe to use/), /\/100/);
  }
  assert.equal(reviewTitle("never-checked.com", null), "never-checked.com Review: Legit or Scam?");
  assert.equal(reviewTrust({ score: 0 }), 100, "a real score of 0 risk is 100 trust, not missing");
});

test("title: stays concise for long domain names and keeps the score", () => {
  const name = "a-very-long-domain-name-for-a-small-online-shop.example";
  const title = reviewTitle(name, weasts);
  assert.equal(title, `${name} Review: Trust Score 67/100`);
  assert.ok(reviewTitle("weasts.com", weasts).length <= MAX_TITLE);
});

/* ---------- 1. Counts ---------- */

test("1. counts are findings, matching the key findings list, not the number of checks", () => {
  assert.match(description("weasts.com", weasts), /4 warning signs found/);
  assert.doesNotMatch(description("weasts.com", weasts), /2 warning signs/);
  assert.match(answer("weasts.com", weasts, /legit/), /found 4 warning signs in 2 checks \(Online shop checks, Website popularity\)/);
  assert.match(answer("weasts.com", weasts, /safe to use/), /4 findings lowered the score/);
  // The shop answer counts the shop's own findings, consistent with the above.
  assert.match(answer("weasts.com", weasts, /online shop/), /found 3 warning signs/);
});

/* ---------- 2. Partial scans ---------- */

test("2. checks that could not run are mentioned in the description", () => {
  assert.match(description("infosys.com", infosys), /Not checked: page content and online shop checks\./);
  assert.match(description("cinehd.vc", cinehd), /Not checked: domain registration\./);
  assert.doesNotMatch(description("weasts.com", weasts), /Not checked/);
  assert.match(answer("infosys.com", infosys, /safe to use/), /2 could not be verified this time \(Page content, Online shop checks\)/);
});

/* ---------- 3. Findings on a Low Risk result ---------- */

test("3. a Low Risk result still names its findings", () => {
  assert.match(description("example.com", example), /Low Risk\)\. No major risk signals found; 1 finding to note \(phishing and malware lists\)\./);
  assert.match(answer("example.com", example, /legit/), /Minor notes that did not change the verdict: example\.com spread malware in the past, according to URLhaus \(now offline\)\./);
  assert.match(answer("example.com", example, /safe to use/), /1 finding lowered the score/);
  // A clean Low Risk result keeps the plain line.
  assert.match(description("infosys.com", infosys), /No major risk signals found\. Not checked/);
});

test("3. descriptions stay whole sentences within 160 characters", () => {
  for (const [key, scan] of [["weasts.com", weasts], ["example.com", example], ["infosys.com", infosys], ["cinehd.vc", cinehd], ["kuricares.com", kuricares], ["aaysanalytics.com", aays]]) {
    const text = description(key, scan);
    assert.ok(text.length <= 160, `${key}: ${text.length}`);
    assert.match(text, /\.$/, key);
    assert.doesNotMatch(text, /…|\.\./, key);
  }
});

/* ---------- 4. No hosting in descriptions ---------- */

test("4. meta descriptions do not name the hosting network", () => {
  assert.doesNotMatch(description("cinehd.vc", cinehd), /GHOSTNET|Hosted/);
  assert.doesNotMatch(description("kuricares.com", kuricares), /Vercel|Hosted/);
  assert.doesNotMatch(description("infosys.com", infosys), /Akamai|Hosted/);
});

/* ---------- 5. Exact names ---------- */

test("5. registrar and company names keep their punctuation and suffixes", () => {
  assert.match(answer("weasts.com", weasts, /behind/), /registered through Alibaba Cloud Computing \(Beijing\) Co\., Ltd\., the company/);
  assert.match(answer("infosys.com", infosys, /legit/), /through CSC Corporate Domains, Inc\., and it is not listed/);
  assert.match(answer("kuricares.com", kuricares, /behind/), /through HOSTINGER operations, UAB, the company/);
  assert.match(answer("weasts.com", weasts, /hosted/), /on the Shopify, Inc\. network/);
  // A clean scan leaves room for the registrar in the description; its own full stop is kept, not doubled.
  const clean = { score: 0, level: "safe", levelLabel: "Low Risk", scannedAt: "2026-12-07T00:00:00Z", breakdown: [], checks: [{ id: "domain-age", status: "pass", data: { registrar: "MarkMonitor Inc.", ageDays: 9000 } }] };
  assert.equal(description("w.org", clean), "w.org has a ScamMentor trust score of 100/100 (Low Risk). No major risk signals found. Domain registered 24 years ago. Registrar: MarkMonitor Inc.");
});

/* ---------- 6. Withheld owner details ---------- */

test("6. redacted owner details are described as withheld, not as a privacy service", () => {
  const redacted = { ...infosys, checks: infosys.checks.map((c) => (c.id === "domain-age" ? { ...c, data: { ...c.data, privacyProtected: true } } : c)) };
  assert.match(answer("infosys.com", redacted, /behind/), /The owner's details are withheld from the public registration record\./);
  const registration = buildDomainProfile(redacted, "infosys.com").find((s) => s.id === "registration");
  assert.equal(registration.rows.find((row) => row.label === "Owner details").value, "Withheld from the public record");
  const all = JSON.stringify([reviewQuestions("infosys.com", redacted), buildDomainProfile(redacted, "infosys.com")]);
  assert.doesNotMatch(all, /privacy service/i);
});

/* ---------- 7. Hosting answers name the scanned host ---------- */

test("7. the hosting answer identifies the host the scan actually reached", () => {
  assert.match(answer("infosys.com", infosys, /hosted/), /^infosys\.com \(checked at www\.infosys\.com\) is served from the IP address 23\.63\.103\.103 on the Akamai Technologies, Inc\. network/);
  assert.match(answer("aaysanalytics.com", aays, /hosted/), /checked at www\.aaysanalytics\.com/);
  // A site scanned on its bare domain is not given a "checked at" note.
  assert.match(answer("cinehd.vc", cinehd, /hosted/), /^cinehd\.vc is served from the IP address 87\.239\.135\.30/);
  assert.match(answer("cinehd.vc", cinehd, /hosted/), /registered in Poland \(PL\)/);
  assert.equal(countryName("pl"), "Poland (PL)");
  assert.equal(countryName("Europe"), "Europe");
});

/* ---------- 8. Named blocklists ---------- */

test("8. answers name the blocklists that answered, with 'or' in a negative statement", () => {
  assert.match(answer("infosys.com", infosys, /legit/), /not listed by Google Safe Browsing, Phishing\.Database or URLhaus\./);
  // example.com: URLhaus recorded past malware, so it is not called clean on URLhaus.
  assert.match(answer("example.com", example, /legit/), /not listed by Google Safe Browsing or Phishing\.Database\./);
  assert.deepEqual(blocklistSources(example), { clear: ["Google Safe Browsing", "Phishing.Database"], listed: [], past: ["URLhaus"] });
  assert.equal(listWords(["a", "b", "c"], 4, "or"), "a, b or c");
});

test("8. URLhaus records the scanner did not count (shared platforms) are neither clean nor listed", () => {
  const platform = { ...weasts, checks: weasts.checks.map((c) => (c.id === "threat-lists" ? { ...c, evidence: [{ label: "Phishing.Database", value: "Not listed" }, { label: "URLhaus", value: "66552 malware address(es) recorded, 72 still online" }], findings: [] } : c)) };
  assert.deepEqual(blocklistSources(platform), { clear: ["Google Safe Browsing", "Phishing.Database"], listed: [], past: [] });
  const row = buildDomainProfile(platform, "weasts.com").find((s) => s.id === "reputation").rows.find((r) => r.label === "URLhaus");
  assert.match(row.note, /not counted against the site/);
});

test("8. a current listing is attributed to the named list that made it", () => {
  const listed = {
    ...weasts,
    level: "high",
    score: 90,
    checks: weasts.checks.map((c) =>
      c.id === "threat-lists"
        ? { ...c, status: "fail", evidence: [{ label: "Phishing.Database", value: "Listed (weasts.com)" }, { label: "URLhaus", value: "Not listed" }], findings: [{ code: "phishing-listed", label: "weasts.com is on the Phishing.Database list of active phishing sites", points: 70 }] }
        : c,
    ),
  };
  assert.match(description("weasts.com", listed), /Flagged by Phishing\.Database\./);
  assert.match(answer("weasts.com", listed, /legit/), /has been flagged by Phishing\.Database\./);
});

/* ---------- 9. Wording and capitalization ---------- */

test("9. recorded values keep their capitalization, such as PayPal", () => {
  const shop = answer("weasts.com", weasts, /online shop/);
  assert.match(shop, /payment methods: Card or PayPal mentioned; refund policy: Found/);
  assert.doesNotMatch(shop, /paypal/);
  assert.match(answer("weasts.com", weasts, /behind/), /Company details on the shop's own pages: Only email\./);
  assert.doesNotMatch(answer("weasts.com", weasts, /behind/), /only email as company details/);
});

/* ---------- 10. JSON-LD dates ---------- */

test("10. datePublished is never later than dateModified", () => {
  // The saved record of aaysanalytics.com: first saved 0.19 s after its scan finished.
  assert.deepEqual(reviewPageDates(Date.parse("2026-12-05T14:06:46.089Z"), "2026-12-05T14:06:45.898Z"), {
    datePublished: "2026-12-05T14:06:45.898Z",
    dateModified: "2026-12-05T14:06:46.089Z",
  });
  // A later rescan: published at first save, modified at the new scan.
  assert.deepEqual(reviewPageDates(Date.parse("2026-12-05T13:44:09.637Z"), "2026-12-07T07:49:45.801Z"), {
    datePublished: "2026-12-05T13:44:09.637Z",
    dateModified: "2026-12-07T07:49:45.801Z",
  });
  assert.deepEqual(reviewPageDates(null, "2026-12-07T07:49:45.801Z"), { datePublished: "2026-12-07T07:49:45.801Z", dateModified: "2026-12-07T07:49:45.801Z" });
  assert.deepEqual(reviewPageDates(null, "not a date"), {});
});

/* ---------- 11. JSON-LD about.url ---------- */

test("11. the reviewed website's URL in JSON-LD is the address the scan reached", () => {
  // page.js sets about.url to siteVisitUrl(key, scan), the same address "Visit site" opens.
  assert.equal(siteVisitUrl("aaysanalytics.com", aays), "https://www.aaysanalytics.com/");
  assert.equal(siteVisitUrl("infosys.com", infosys), "https://www.infosys.com/");
  assert.equal(siteVisitUrl("cinehd.vc", cinehd), "https://cinehd.vc/");
  const page = readFileSync(new URL("../app/(marketing)/check-website/[domain]/page.js", import.meta.url), "utf8");
  assert.match(page, /about: \{ "@type": "WebSite", name, url: siteVisitUrl\(key, review\.scan\) \}/);
  assert.match(page, /title: \{ absolute: title \}/);
  assert.doesNotMatch(page, /\$\{title\} \| \$\{SITE_NAME\}/);
});

test("a review page that is not indexable, including a never-checked domain, is noindex but followed", () => {
  assert.deepEqual(reviewRobots(false), { index: false, follow: true });
  assert.deepEqual(reviewRobots(undefined), { index: false, follow: true });
  assert.deepEqual(reviewRobots(true), {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-snippet": -1, "max-image-preview": "large" },
  });

  // A never-checked domain has no review (null): its page renders the "check it now" offer with status
  // 200 (proxy.js lets every valid domain through) and is not indexable.
  const page = readFileSync(new URL("../app/(marketing)/check-website/[domain]/page.js", import.meta.url), "utf8");
  assert.match(page, /const indexable = Boolean\(review\?\.indexable\);/);
  assert.match(page, /robots: reviewRobots\(indexable\),/);
  assert.match(page, /if \(!review\) \{[\s\S]*?<CheckDomainNow /);
  assert.equal(domainKeyFromParam("raeroice.com"), "raeroice.com");
  assert.equal(domainKeyFromParam("coachics.com"), "coachics.com");
  const proxy = readFileSync(new URL("../proxy.js", import.meta.url), "utf8");
  assert.match(proxy, /return NextResponse\.next\(\);\r?\n\}/, "a valid domain is passed through to the page, not answered with 404");
});
