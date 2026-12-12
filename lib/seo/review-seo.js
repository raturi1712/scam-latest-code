import { CHECK_INFO, isOptionalCheck } from "../scanner/check-info.js";
import { getLevel, trustScore } from "../scoring/levels.js";

/**
 * Search text and plain-language answers for a public review page (/check-website/{domain}), built
 * only from the saved scan. Pure: no database, no React, so the tests load it directly.
 *
 * Nothing here invents facts: every sentence is derived from a check result, and a check that did
 * not run is reported as "could not be verified", never as safe.
 */

/** Checks whose failure means an independent security list has flagged the site. */
const LISTING_CHECKS = new Set(["safe-browsing", "threat-lists", "virustotal"]);

const DAY_MS = 86_400_000;
const MAX_DESCRIPTION = 160;

const label = (check) => CHECK_INFO[check.id]?.label || check.title || check.id;
const normalStatus = (status) => (status === "skipped" ? "unavailable" : status);

function checksOf(scan) {
  return Array.isArray(scan?.checks) ? scan.checks.map((check) => ({ ...check, status: normalStatus(check.status) })) : [];
}

/** "3 years", "5 months", "12 days" from a day count, or null. */
export function ageWords(days) {
  if (!Number.isFinite(days) || days < 0) return null;
  const plural = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (days >= 365) return plural(Math.floor(days / 365), "year");
  if (days >= 60) return plural(Math.floor(days / 30), "month");
  return plural(Math.floor(days), "day");
}

/** Age of the domain in days at the time of the scan, from the registration check, or null. */
export function domainAgeDays(scan) {
  const check = checksOf(scan).find((item) => item.id === "domain-age");
  const data = check?.data || {};
  if (Number.isFinite(data.ageDays)) return data.ageDays;
  const registered = Date.parse(data.registered);
  const scanned = Date.parse(scan?.scannedAt);
  return Number.isFinite(registered) && Number.isFinite(scanned) ? Math.max(0, Math.floor((scanned - registered) / DAY_MS)) : null;
}

/**
 * Sort every check that ran or should have run into what a reader needs to tell apart:
 * - listed:     an independent blocklist or several community reporters flagged the site
 * - warnings:   technical warning signs found by our own checks (not proof of fraud)
 * - unverified: checks that could not complete, so they say nothing either way
 * - passed:     checks that found nothing wrong
 * Optional add-ons that did not run are left out: they were never part of this scan.
 */
export function classifyEvidence(scan) {
  const groups = { listed: [], warnings: [], unverified: [], passed: [] };
  for (const check of checksOf(scan)) {
    if (CHECK_INFO[check.id]?.tier === "technical") continue;
    if (check.status === "unavailable") {
      if (!isOptionalCheck(check.id)) groups.unverified.push(check);
    } else if (check.status === "fail" && (LISTING_CHECKS.has(check.id) || check.id === "community-reports")) {
      groups.listed.push(check);
    } else if (check.status === "fail" || check.status === "warn") {
      groups.warnings.push(check);
    } else if (check.status === "pass") {
      groups.passed.push(check);
    }
  }
  return groups;
}

function clip(text, max = MAX_DESCRIPTION) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/**
 * Title and meta description for a review. The title answers the question people search for; the
 * description states this site's actual result so each page's snippet is unique. Without a saved
 * scan (a "check it now" page, never indexed) it falls back to a generic description.
 */
export function reviewSeoText(name, scan) {
  const title = `${name} Reviews: Is It Legit or a Scam?`;
  if (!scan) {
    return { title, description: clip(`${name} has not been checked yet. Run a free ScamMentor check to see its trust score, domain age, SSL certificate and blocklist results.`) };
  }

  const trust = trustScore(scan.score);
  const levelLabel = scan.levelLabel || getLevel(scan.level)?.label || "unrated";
  const { listed, warnings } = classifyEvidence(scan);
  const age = ageWords(domainAgeDays(scan));

  const parts = [`${name} has a ScamMentor trust score of ${trust}/100 (${levelLabel}).`];
  if (age) parts.push(`Domain registered ${age} ago.`);
  if (listed.length) parts.push(`Flagged by ${listed.map(label).join(", ")}.`);
  else if (warnings.length && scan.level !== "safe") parts.push(`${warnings.length} warning sign${warnings.length === 1 ? "" : "s"} found.`);
  else parts.push("No major risk signals found.");
  // The closing pointer is added only when it fits whole, so the snippet never ends mid-phrase.
  const base = parts.join(" ");
  const full = `${base} See SSL, DNS and blocklist results.`;
  return { title, description: full.length <= MAX_DESCRIPTION ? full : clip(base) };
}

/**
 * Short answers to the questions people search for about a site, each built from the scan's results.
 * Returns [{ question, answer }].
 */
export function reviewQuestions(name, scan, { reports = 0 } = {}) {
  const { listed, warnings, unverified, passed } = classifyEvidence(scan);
  const trust = trustScore(scan.score);
  const age = ageWords(domainAgeDays(scan));
  const names = (checks) => checks.map(label).join(", ");
  const ssl = checksOf(scan).find((check) => check.id === "ssl");

  let legit;
  if (listed.length) {
    legit = `${name} has been flagged by ${names(listed)}. That is a strong warning sign: we advise you not to sign in, share personal details or pay on this site.`;
  } else if (warnings.length && scan.level !== "safe") {
    legit = `We could not confirm that ${name} is legitimate. It is not on the blocklists we checked, but our checks found ${warnings.length} warning sign${warnings.length === 1 ? "" : "s"} (${names(warnings)}). Warning signs are not proof of a scam, so look at the details below before trusting it.`;
  } else {
    const notes = warnings.length ? ` Minor notes that did not change the verdict: ${names(warnings)}.` : "";
    legit = `Our checks found no major risk signals for ${name}${age ? `, a domain registered ${age} ago` : ""}, and it is not on the blocklists we checked. That points towards a legitimate site, but automated checks cannot confirm who runs a business or whether it delivers what it sells.${notes}`;
  }

  let safe = `${name} has a trust score of ${trust}/100.`;
  if (ssl?.status === "pass") safe += " Its connection is encrypted with a valid SSL certificate, which protects data in transit but does not by itself prove the site is honest.";
  else if (ssl && ssl.status !== "unavailable") safe += ` Its SSL check reported: ${ssl.summary || "a problem with the certificate"}.`;
  safe += ` ${passed.length} check${passed.length === 1 ? "" : "s"} passed`;
  safe += unverified.length ? `, and ${unverified.length} could not be verified this time (${names(unverified)}).` : ".";

  const complaints =
    reports > 0
      ? `ScamMentor has received ${reports} community report${reports === 1 ? "" : "s"} about ${name} in the last 6 months. Reports are submitted by visitors and are not independently verified unless several people send them or our team confirms them.`
      : `Nobody has reported ${name} to ScamMentor in the last 6 months. We only show reports sent through ScamMentor, so also look for reviews and complaints elsewhere before you buy.`;

  return [
    { question: `Is ${name} legit?`, answer: legit },
    { question: `Is ${name} safe to use?`, answer: safe },
    { question: `Are there complaints about ${name}?`, answer: complaints },
  ];
}
