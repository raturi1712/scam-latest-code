import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pickRelatedReviews } from "../lib/seo/related-reviews.js";
import {
  buildDomainProfile,
  buildKeyFindings,
  buildPositives,
  buildReviewRecommendations,
  dmarcMeaning,
  parseDmarc,
  parseSpf,
  registryStatusMeaning,
  reviewLead,
  reviewSummaryLine,
  spfMeaning,
} from "../lib/seo/review-facts.js";
import { reviewQuestions, reviewSeoText } from "../lib/seo/review-seo.js";

/** Real saved public scans (the data their review pages already show). */
const fixture = (key) => JSON.parse(readFileSync(new URL(`./fixtures/review-scans/${key}.json`, import.meta.url), "utf8"));
const weasts = fixture("weasts.com"); // Medium Risk Shopify shop
const kuricares = fixture("kuricares.com"); // Low Risk, one minor note
const cinehd = fixture("cinehd.vc"); // registry without a public lookup
const infosys = fixture("infosys.com"); // page blocked to automated visitors, long SPF record
const example = fixture("example.com"); // past malware listing

const section = (profile, id) => profile.find((item) => item.id === id);
const rowValue = (sec, label) => sec?.rows.find((row) => row.label === label)?.value ?? null;
const allText = (profile) => profile.flatMap((sec) => [sec.intro, ...sec.rows.flatMap((row) => [row.label, row.value, row.note])]).filter(Boolean).join(" ");

/* ---------- Parsers ---------- */

test("SPF and DMARC are read from the record text, with their standard meanings", () => {
  assert.deepEqual(parseSpf("v=spf1 include:_spf.example.net ~all"), { state: "published", qualifier: "~", includes: 1, truncated: false });
  assert.equal(parseSpf("v=spf1 -all").qualifier, "-");
  assert.equal(parseSpf("Not published").state, "missing");
  assert.equal(parseSpf("Could not be looked up (timed out)").state, "unknown");
  assert.match(spfMeaning(parseSpf("v=spf1 -all")), /should be rejected/);

  assert.deepEqual(parseDmarc("v=DMARC1; p=quarantine; pct=50"), { state: "published", policy: "quarantine", pct: 50 });
  assert.equal(parseDmarc("v=DMARC1;p=reject;sp=reject").policy, "reject");
  assert.match(dmarcMeaning(parseDmarc("v=DMARC1; p=none;")), /monitoring only/);
  assert.match(dmarcMeaning(parseDmarc("v=DMARC1; p=quarantine; pct=50")), /for 50% of such email/);
  assert.match(dmarcMeaning(parseDmarc("Not published")), /No DMARC record/);
});

test("an SPF record cut off by the scanner's 160-character limit is not described as having no rule", () => {
  const spf = parseSpf(`v=spf1 ${"ip4:203.0.113.10 ".repeat(10)}`.slice(0, 160));
  assert.equal(spf.truncated, true);
  assert.match(spfMeaning(spf), /longer than the part ScamMentor saves/);
  const email = section(buildDomainProfile(infosys, "infosys.com"), "email");
  assert.doesNotMatch(email.rows.find((row) => row.label === "SPF").note, /no rule/);
});

test("registry status codes get their EPP meaning in any spelling; unknown codes get none", () => {
  assert.match(registryStatusMeaning("client transfer prohibited"), /registrar blocks moving/);
  assert.equal(registryStatusMeaning("clientTransferProhibited"), registryStatusMeaning("client transfer prohibited"));
  assert.match(registryStatusMeaning("serverHold"), /does not resolve/);
  assert.equal(registryStatusMeaning("something new"), null);
});

/* ---------- Domain profile ---------- */

test("the profile states the domain's own recorded facts", () => {
  const profile = buildDomainProfile(weasts, "weasts.com");
  const registration = section(profile, "registration");
  assert.match(registration.intro, /weasts\.com was registered on 11 Apr 2020 through Alibaba Cloud Computing/);
  assert.equal(rowValue(registration, "Paid up until"), "11 Apr 2027");
  assert.equal(rowValue(section(profile, "certificate"), "Issued by"), "Let's Encrypt");
  assert.equal(rowValue(section(profile, "hosting"), "Network owner"), "Shopify, Inc.");
  assert.equal(rowValue(section(profile, "dns"), "Name servers"), "vip1.alidns.com and vip2.alidns.com");
  assert.match(section(profile, "email").intro, /DMARC policy is "none"/);
  assert.match(section(profile, "shop").intro, /online shop built on Shopify.*3 of its policy pages/);
  assert.equal(rowValue(section(profile, "reputation"), "Tranco popularity rank"), "#1,418,579");
});

test("a check that could not run is reported as not checked, never with invented values", () => {
  const profile = buildDomainProfile(cinehd, "cinehd.vc");
  const registration = section(profile, "registration");
  assert.match(registration.intro, /could not be checked: the registry for \.vc does not offer a public RDAP lookup/);
  assert.equal(rowValue(registration, "Registered"), null);
  assert.equal(rowValue(registration, "Registrar"), null);

  const page = section(buildDomainProfile(infosys, "infosys.com"), "page");
  assert.match(page.intro, /refused to show its page/);
  assert.equal(rowValue(page, "Password field"), null, "a blocked page says nothing about its forms");
});

test("the site's own page title is shown only when the real page was read", () => {
  assert.match(section(buildDomainProfile(kuricares, "kuricares.com"), "page").intro, /title is "Kuri \| Fastest Growing Lip Care Brand/);
  assert.doesNotMatch(allText(buildDomainProfile(infosys, "infosys.com")), /title is/);
});

test("non-shops get no shop section, and empty values drop their rows instead of being filled in", () => {
  const profile = buildDomainProfile(kuricares, "kuricares.com");
  assert.equal(section(profile, "shop"), undefined);
  for (const sec of profile) for (const row of sec.rows) assert.ok(row.value && row.value !== "undefined" && row.value !== "null", `${sec.id}/${row.label}`);
});

test("older scans that kept facts only as evidence rows still produce a profile", () => {
  const legacy = structuredClone(weasts);
  for (const check of legacy.checks) delete check.data;
  const registration = section(buildDomainProfile(legacy, "weasts.com"), "registration");
  assert.equal(rowValue(registration, "Registrar"), "Alibaba Cloud Computing (Beijing) Co., Ltd.");
  assert.match(rowValue(registration, "Registered"), /11 Apr 2020/);
  assert.doesNotThrow(() => buildDomainProfile({ checks: [], scannedAt: "2026-01-01T00:00:00Z" }, "empty.com"));
  assert.deepEqual(buildDomainProfile({ checks: [] }, "empty.com"), []);
});

/* ---------- Findings, highlights and advice ---------- */

test("key findings follow the score breakdown, strongest first, with the evidence behind each", () => {
  const { concerns, unverified } = buildKeyFindings(weasts);
  assert.deepEqual(concerns.map((item) => item.code), ["shop-no-company", "shop-dropship", "shop-hard-refunds", "low-traffic"]);
  assert.deepEqual(concerns[0].evidence.map((item) => item.label), ["Company details", "Company named in policies", "Policy pages read"]);
  assert.equal(concerns[0].impact, "moderate");
  assert.equal(concerns[3].supporting, true);
  assert.deepEqual(unverified, []);

  const blocked = buildKeyFindings(infosys);
  assert.deepEqual(blocked.concerns, []);
  assert.deepEqual(blocked.unverified.map((item) => item.checkId), ["content", "shop"]);
});

test("good signs come only from checks that passed, with their real values", () => {
  const texts = buildPositives(weasts, "weasts.com").map((item) => item.text);
  assert.ok(texts.includes("Registered 6 years and 7 months ago, on 11 Apr 2020"));
  assert.ok(texts.some((text) => /Let's Encrypt, until 27 Feb 2027/.test(text)));
  assert.ok(!texts.some((text) => /shop/i.test(text)), "the shop check warned, so it is no good sign");
  // .vc registration could not be checked: no age claim at all.
  assert.ok(!buildPositives(cinehd, "cinehd.vc").some((item) => item.id === "domain-age"));
  assert.ok(!buildPositives(example, "example.com").some((item) => item.id === "threat-lists"));
});

test("the lead and summary name what decided the result, and never call a warned site clean", () => {
  assert.match(reviewLead("weasts.com", weasts, "weasts.com"), /12 of 12 checks completed.*Alibaba Cloud Computing \(Beijing\) Co\., Ltd\. The site.*Shopify.*strongest of 4 findings.*does not say who runs it/);
  assert.doesNotMatch(reviewLead("weasts.com", weasts, "weasts.com"), /\.\./);
  assert.match(reviewLead("cinehd.vc", cinehd, "cinehd.vc"), /registration date could not be checked/);
  assert.match(reviewSummaryLine("weasts.com", weasts), /may be legitimate.*main concern: the shop does not say who runs it/);
  assert.match(reviewSummaryLine("infosys.com", infosys), /none of the checks that ran found a warning sign/);
  assert.match(reviewSummaryLine("example.com", example), /spread malware in the past/);
  const high = { ...weasts, level: "high" };
  assert.match(reviewSummaryLine("weasts.com", high), /not to use it/);
});

test("recommendations come from this site's findings and facts; stored recommendations are untouched", () => {
  const before = structuredClone(weasts.recommendations);
  const advice = buildReviewRecommendations(weasts, "weasts.com");
  assert.match(advice[0], /does not say who runs it/);
  assert.ok(advice.some((text) => /DMARC policy "none".*@weasts\.com/.test(text)));
  assert.ok(advice.some((text) => /card or PayPal payment/.test(text)));
  assert.ok(advice.length <= 7);
  assert.deepEqual(weasts.recommendations, before);

  assert.ok(buildReviewRecommendations(cinehd, "cinehd.vc").some((text) => /Rescan cinehd\.vc later: Domain registration could not be checked/.test(text)));
  // example.com publishes DMARC p=reject: no email advice.
  assert.ok(!buildReviewRecommendations(example, "example.com").some((text) => /DMARC/.test(text)));
  const high = buildReviewRecommendations({ ...weasts, level: "high" }, "weasts.com");
  assert.match(high[0], /Do not sign in, pay or download anything on www\.weasts\.com/);
  assert.match(high.at(-1), /report weasts\.com/);
});

/* ---------- Search text and questions ---------- */

test("descriptions add a fact of the site only when it fits whole", () => {
  for (const [key, scan] of [["weasts.com", weasts], ["kuricares.com", kuricares], ["infosys.com", infosys], ["cinehd.vc", cinehd]]) {
    const { description } = reviewSeoText(key, scan);
    assert.ok(description.length <= 160, `${key}: ${description.length}`);
    assert.doesNotMatch(description, /…$/);
  }
  assert.match(reviewSeoText("weasts.com", weasts).description, /Online shop on Shopify\./);
});

test("extra questions appear only when the scan can answer them", () => {
  const questions = (key, scan) => reviewQuestions(key, scan).map((item) => item.question);
  assert.deepEqual(questions("weasts.com", weasts).slice(0, 3), ["Is weasts.com legit?", "Is weasts.com safe to use?", "Are there complaints about weasts.com?"]);
  assert.ok(questions("weasts.com", weasts).includes("Is weasts.com an online shop?"));
  assert.ok(!questions("infosys.com", infosys).includes("Is infosys.com an online shop?"), "the shop check could not run");

  const owner = reviewQuestions("weasts.com", weasts).find((item) => item.question === "Who is behind weasts.com?");
  assert.match(owner.answer, /registered through Alibaba Cloud Computing \(Beijing\) Co\., Ltd\., the company it was bought from, which is not necessarily the owner/);
  assert.match(owner.answer, /ScamMentor does not verify who owns a website/);

  const email = reviewQuestions("example.com", example).find((item) => /spoofing/.test(item.question));
  assert.match(email.answer, /hard fail.*Policy "reject"/);
});

/* ---------- Related reviews ---------- */

test("related reviews prefer the same TLD and level, never include the page itself, and are stable", () => {
  const recent = [
    { key: "a.org", level: "safe" },
    { key: "b.com", level: "medium" },
    { key: "c.com", level: "safe" },
    { key: "weasts.com", level: "medium" },
    { key: "d.vc", level: "medium" },
  ];
  const picked = pickRelatedReviews("weasts.com", "medium", recent, 3).map((item) => item.key);
  assert.deepEqual(picked, ["b.com", "c.com", "d.vc"]);
  assert.deepEqual(pickRelatedReviews("weasts.com", "medium", recent, 3).map((item) => item.key), picked);
  assert.deepEqual(pickRelatedReviews("x.com", "safe", null), []);
});
