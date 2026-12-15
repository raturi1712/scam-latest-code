import assert from "node:assert/strict";
import { test } from "node:test";
import { ageWords, classifyEvidence, reviewQuestions, reviewSeoText } from "../lib/seo/review-seo.js";

const scan = (checks, extra = {}) => ({ score: 5, level: "safe", levelLabel: "Low Risk", scannedAt: "2026-12-08T10:00:00Z", checks, ...extra });
const clean = scan([
  { id: "domain-age", status: "pass", data: { ageDays: 800 } },
  { id: "ssl", status: "pass", summary: "Valid certificate" },
  { id: "safe-browsing", status: "pass" },
  { id: "dns", status: "pass" },
  { id: "virustotal", status: "unavailable" },
  { id: "ip", status: "info" },
]);

test("ageWords picks a readable unit", () => {
  assert.equal(ageWords(800), "2 years");
  assert.equal(ageWords(90), "3 months");
  assert.equal(ageWords(1), "1 day");
  assert.equal(ageWords(null), null);
});

test("the description is built from the scan's real result and stays snippet-sized", () => {
  const { title, description } = reviewSeoText("kuricares.com", clean);
  assert.equal(title, "kuricares.com Review: Legit or Scam? Trust Score 95/100");
  assert.match(description, /trust score of 95\/100 \(Low Risk\)/);
  assert.match(description, /registered 2 years ago/);
  assert.match(description, /No major risk signals found/);
  assert.ok(description.length <= 160);
});

test("pages without a scan get a generic description that claims no result", () => {
  const { description } = reviewSeoText("new.com", null);
  assert.match(description, /has not been checked yet/);
});

test("evidence separates blocklist hits, warnings, unverified checks and passes; skipped add-ons are left out", () => {
  const groups = classifyEvidence(
    scan([
      { id: "safe-browsing", status: "fail" },
      { id: "ssl", status: "warn" },
      { id: "dns", status: "unavailable" },
      { id: "domain-age", status: "pass" },
      { id: "virustotal", status: "skipped" },
      { id: "ip", status: "fail" },
    ]),
  );
  assert.deepEqual(groups.listed.map((c) => c.id), ["safe-browsing"]);
  assert.deepEqual(groups.warnings.map((c) => c.id), ["ssl"]);
  assert.deepEqual(groups.unverified.map((c) => c.id), ["dns"]);
  assert.deepEqual(groups.passed.map((c) => c.id), ["domain-age"]);
});

test("answers never call a site a scam without a listing, and never call it safe when it is listed", () => {
  const [legit] = reviewQuestions("a.com", clean);
  assert.doesNotMatch(legit.answer, /scam/i);
  const listed = reviewQuestions("b.com", scan([{ id: "threat-lists", status: "fail" }], { score: 80, level: "high" }));
  assert.match(listed[0].answer, /flagged by Phishing and malware lists/);
  assert.doesNotMatch(listed[0].answer, /legitimate site/);
});

test("the complaints answer reports the real community count", () => {
  assert.match(reviewQuestions("a.com", clean, { reports: 0 })[2].answer, /Nobody has reported/);
  assert.match(reviewQuestions("a.com", clean, { reports: 2 })[2].answer, /received 2 community reports/);
});

test("a Low Risk site with a minor note is not described as unconfirmed", () => {
  const minor = scan([...clean.checks, { id: "popularity", status: "warn" }]);
  assert.match(reviewSeoText("k.com", minor).description, /No major risk signals found/);
  assert.match(reviewQuestions("k.com", minor)[0].answer, /points towards a legitimate site.*Minor notes.*Website popularity/);
  const medium = scan(minor.checks, { score: 30, level: "medium" });
  assert.match(reviewQuestions("k.com", medium)[0].answer, /could not confirm/);
});
