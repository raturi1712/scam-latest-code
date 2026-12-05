import { REPORT_CATEGORIES, REPORT_REASONS } from "../../utils/validation.js";
import { OFFICIAL_DOMAINS } from "../data/brands.js";
import { siteKey } from "../hosting.js";
import { makeCheck, unavailable } from "./check.js";

/**
 * Reports ScamMentor users sent through "Report a site". Anyone can send one, so only GENUINE
 * reports count, and they can never decide the verdict alone:
 *
 * - Duplicates are stopped when a report is saved: one report per person per site (see repositories).
 * - Who counts as an independent reporter: a signed-in account with a verified e-mail address counts
 *   as one person. Anonymous reports from the same network (one home or office connection) count as
 *   one reporter, so one person cannot vote many times by switching devices on the same Wi-Fi.
 *   One network never counts as more than MAX_REPORTERS_PER_NETWORK reporters, so a single office
 *   cannot outvote everyone by creating accounts, while real colleagues are not all merged into one.
 * - A sudden burst of reports about one site is held: held reports are stored but count only after a
 *   moderator verifies them (see repositories.saveReport).
 * - Reports older than REPORT_WINDOW_DAYS, and reports a moderator marked "rejected", do not count.
 * - A moderator can mark a report "verified" in the database; a verified report lifts the result to at
 *   least the 3-reporter level.
 * - Very popular sites and official brand domains are protected: reports about them are kept for
 *   review but never change their score, so nobody can bring a real site down with fake reports.
 *
 * The lookup is passed in by the API route (it needs the database); the scanner itself stays
 * free of Firebase. Without a lookup the check is unavailable and adds nothing.
 */

const ID = "community-reports";
const TITLE = "Community reports";
const EXPLANATION =
  "ScamMentor users can report websites they believe are scams. Reports are checked before they count: each person and each network counts once, a single report is never enough, and moderators can confirm or reject reports.";

export const REPORT_WINDOW_DAYS = 180;
export const DUPLICATE_WINDOW_DAYS = 30;
export const VERIFIED_MIN_POINTS = 20;
/** Sites at or above this Tranco rank are too well known to be judged by user reports. */
export const PROTECTED_RANK = 10_000;
export const MAX_REPORTERS_PER_NETWORK = 2;
/** More than this many reports about one site within BURST_WINDOW_HOURS from unverified reporters are held for review. */
export const BURST_LIMIT = 5;
export const BURST_WINDOW_HOURS = 24;

/** Official brand domains and the most visited sites: reports never change their score. Pure. */
export function isProtectedSite(target, popularityCheck) {
  // A page on a shared hosting platform is never protected by the platform's fame.
  if (target.hosting) return false;
  if (OFFICIAL_DOMAINS.has(target.registrableDomain)) return true;
  const rank = popularityCheck?.data?.rank;
  return Number.isFinite(rank) && rank > 0 && rank <= PROTECTED_RANK;
}

export function pointsForReporters(count) {
  if (count >= 5) return 30;
  if (count >= 3) return 20;
  if (count >= 2) return 10;
  return 0;
}

/**
 * The network a visitor's address belongs to: the /24 for IPv4, the /48 for IPv6 (one home or
 * office connection). Null when the address is unknown. Pure.
 */
export function networkPrefix(ip) {
  const value = String(ip || "").trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "");
  const v4 = value.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`;
  if (!value.includes(":") || !/^[0-9a-f:]+$/.test(value)) return null;
  const [head, tail = ""] = value.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const missing = value.includes("::") ? 8 - left.length - right.length : 0;
  const groups = [...left, ...Array(Math.max(0, missing)).fill("0"), ...right];
  if (groups.length !== 8) return null;
  return `${groups.slice(0, 3).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/48`;
}

/**
 * The identity a report is counted under: a verified account's uid, otherwise the reporter's network
 * (or, when the network is unknown, the reporter's own hashed address). Pure.
 */
export function reporterIdentity(report) {
  if (report.verifiedAccount && typeof report.reporter === "string" && report.reporter.startsWith("uid:")) return report.reporter;
  return report.network || report.reporter || null;
}

/** Number of independent reporters: distinct identities, at most MAX_REPORTERS_PER_NETWORK per network. Pure. */
export function countReporters(reports) {
  const loose = new Set();
  const byNetwork = new Map();
  for (const report of reports) {
    const identity = reporterIdentity(report);
    if (!identity) continue;
    if (!report.network) {
      loose.add(identity);
      continue;
    }
    const identities = byNetwork.get(report.network) || new Set();
    identities.add(identity);
    byNetwork.set(report.network, identities);
  }
  let total = loose.size;
  for (const identities of byNetwork.values()) total += Math.min(MAX_REPORTERS_PER_NETWORK, identities.size);
  return total;
}

/**
 * Which reports count. `reports` is a list of { reporter, network, createdAt (ms), status, verifiedAccount?, held? }.
 * Returns { recent, genuine, reporters, verified, held }. Pure.
 */
export function genuineReports(reports, now = Date.now()) {
  const since = now - REPORT_WINDOW_DAYS * 86_400_000;
  const recent = reports.filter((report) => Number.isFinite(report.createdAt) && report.createdAt >= since);
  const valid = recent.filter((report) => report.status !== "rejected" && (report.network || report.reporter));
  // A held report (part of a sudden burst) counts only once a moderator has verified it.
  const genuine = valid.filter((report) => !report.held || report.status === "verified");
  const reporters = countReporters(genuine);
  const verified = genuine.some((report) => report.status === "verified");
  return { recent, genuine, reporters, verified, held: valid.length - genuine.length };
}

function tally(reports, field, options) {
  const counts = new Map();
  for (const report of reports) {
    if (typeof report[field] === "string" && report[field]) counts.set(report[field], (counts.get(report[field]) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, label: options.find((option) => option.value === value)?.label || "Something else", count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * What the public review page shows about reports: how many recent, non-rejected reports there are,
 * from how many independent reporters, and what people reported and why (counts only; the free-text
 * descriptions are never published). Pure.
 */
export function summarizeCommunity(reports, now = Date.now()) {
  const { recent, reporters, verified, held } = genuineReports(reports, now);
  const shown = recent.filter((report) => report.status !== "rejected");
  return {
    recentReports: shown.length,
    reporters,
    verified,
    held,
    categories: tally(shown, "category", REPORT_CATEGORIES),
    reasons: tally(shown, "reason", REPORT_REASONS),
  };
}

/** `protectedSite` marks very popular or official brand domains, whose score reports never change. Pure. */
export function gradeCommunityReports(domain, reports, now = Date.now(), { protectedSite = false } = {}) {
  const { recent, genuine, reporters, verified, held } = genuineReports(reports, now);
  const evidence = [
    { label: `Reports in the last ${REPORT_WINDOW_DAYS} days`, value: recent.length },
    { label: "Genuine reports counted", value: genuine.length },
    { label: "Independent reporters", value: reporters },
    { label: "Confirmed by a moderator", value: verified ? "Yes" : "No" },
    ...(held > 0 ? [{ label: "Held for review (sudden burst of reports)", value: held }] : []),
  ];
  const data = { optional: true, reports: recent.length, genuine: genuine.length, reporters, verified, protectedSite };

  if (protectedSite && genuine.length > 0) {
    return makeCheck({
      id: ID,
      title: TITLE,
      status: "info",
      summary: `${domain} is a very popular or official website, so user reports are reviewed by hand and do not change its score.`,
      explanation: EXPLANATION,
      evidence,
      data,
    });
  }

  const points = verified ? Math.max(VERIFIED_MIN_POINTS, pointsForReporters(reporters)) : pointsForReporters(reporters);
  if (points === 0) {
    return makeCheck({
      id: ID,
      title: TITLE,
      status: reporters === 0 ? "pass" : "info",
      summary:
        reporters === 0
          ? `No ScamMentor user has reported ${domain} recently.`
          : `One person reported ${domain} recently. A single unverified report is not counted.`,
      explanation: EXPLANATION,
      evidence,
      data,
    });
  }

  const label = verified
    ? `ScamMentor moderators confirmed user reports that ${domain} is a scam`
    : `${reporters} different ScamMentor users reported ${domain} as a scam in the last ${REPORT_WINDOW_DAYS} days`;
  return makeCheck({
    id: ID,
    title: TITLE,
    findings: [{ code: "community-reported", label, points }],
    summary: verified ? "Moderators confirmed user reports about this site." : `${reporters} different people reported this site recently.`,
    explanation: EXPLANATION,
    evidence,
    data,
  });
}

export async function checkCommunityReports(target, lookup, { protectedSite = false } = {}) {
  const domain = siteKey(target);
  if (typeof lookup !== "function") {
    return unavailable({
      id: ID,
      title: TITLE,
      summary: "Community reports are not available on this server.",
      explanation: EXPLANATION,
      data: { optional: true },
    });
  }
  let reports;
  try {
    reports = await lookup(domain);
  } catch (error) {
    console.error("[community-reports] lookup failed:", error?.message);
    reports = null;
  }
  if (!Array.isArray(reports)) {
    return unavailable({
      id: ID,
      title: TITLE,
      summary: "Community reports could not be loaded right now.",
      explanation: EXPLANATION,
      data: { optional: true },
    });
  }
  return gradeCommunityReports(domain, reports, Date.now(), { protectedSite });
}
