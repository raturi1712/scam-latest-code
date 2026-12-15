import { checkTier, isOptionalCheck } from "../scanner/check-info.js";
import { levelForScore } from "./levels.js";

/**
 * ScamMentor risk score: transparent, additive, rule-based. No machine learning.
 *
 * How it works
 * 1. Every check produces findings. Each finding carries fixed points (see lib/scanner/checks).
 * 2. A finding code is counted once per scan, even if two checks report it.
 * 3. Threat intelligence is counted once: when Google Safe Browsing, Phishing.Database, URLhaus and
 *    VirusTotal flag the same site, only the strongest listing scores. The others are kept as
 *    corroboration ("also confirmed by") and add nothing.
 * 4. Supporting signals (a young domain, very little traffic) are context, never proof of fraud.
 *    Together they add at most SUPPORTING_CAP points, so on their own they always stay Low Risk.
 * 5. A check's points are capped at PER_CHECK_CAP so that one noisy check cannot decide the result
 *    alone. Reputation checks use REPUTATION_CAP because a confirmed listing is strong evidence.
 * 6. A check that could not run adds NO points and is never treated as a pass. Missing information
 *    is not evidence of risk and not evidence of safety (see `coverage`).
 * 7. Nothing subtracts points. A valid HTTPS certificate is worth exactly 0.
 * 8. The total is clamped to 0-100. Then the critical-threat override applies: a confirmed phishing
 *    or malware listing lifts the score to at least CRITICAL_FLOOR, whatever else was found.
 * 9. The score maps to a level (levels.js): 0-19 Low, 20-49 Medium, 50-100 High.
 */
export const PER_CHECK_CAP = 45;
export const REPUTATION_CAP = 80;
// 19 keeps context signals alone inside Low Risk (trust 81+) while still separating a brand-new,
// anonymous, unvisited site from an old, well-known one.
export const SUPPORTING_CAP = 19;
export const CRITICAL_FLOOR = 90;

const REPUTATION_CHECKS = new Set(["safe-browsing", "virustotal", "threat-lists"]);

/** Threat-intelligence findings: one site flagged by several providers is one threat. */
export const THREAT_INTEL_CODES = new Set([
  "blocklisted",
  "phishing-listed",
  "malware-listed",
  "malware-history",
  "virustotal-malicious",
  "virustotal-suspicious",
]);

/** Weak context signals that can never prove fraud on their own. */
export const SUPPORTING_CODES = new Set(["domain-new", "domain-young", "domain-recent", "owner-hidden", "low-traffic", "free-hosting"]);

/**
 * A confirmed phishing or malware listing. A single VirusTotal vendor is not confirmation
 * (vendors disagree often); two or more are (worth 40+ points in reputation.js).
 */
export function isCriticalFinding(finding) {
  if (finding.code === "virustotal-malicious") return finding.points >= 40;
  // A ClickFix page (copy this command and run it to "verify") delivers malware by design.
  if (finding.code === "clickfix") return true;
  return finding.code === "blocklisted" || finding.code === "phishing-listed" || finding.code === "malware-listed";
}

/**
 * Count results over the checks the report shows in its main grid: the main checks, plus an optional
 * check only when it really ran. An unavailable optional check is neither a pass nor a failure,
 * so it is left out of the totals.
 */
export function summarizeCoverage(checks) {
  const main = checks.filter(
    (check) =>
      check.status !== "skipped" &&
      (checkTier(check.id) === "main" || (isOptionalCheck(check.id) && check.status !== "unavailable")),
  );
  const count = (status) => main.filter((check) => check.status === status).length;
  const unavailable = main.filter((check) => check.status === "unavailable");
  return {
    total: main.length,
    completed: main.length - unavailable.length,
    passed: count("pass"),
    warnings: count("warn") + count("fail"),
    unavailable: unavailable.map((check) => check.id),
  };
}

/**
 * Checks whose absence matters for a scam verdict. When one of them could not verify the site (no public
 * registration date, a bot check in front of the page, a page only JavaScript can draw) the score is
 * built on less information, and the report says so next to it. Safe Browsing is left out: when it is
 * not configured that is a server setting, shown in the check list, not a property of the site.
 */
export const CONFIDENCE_CHECK_IDS = ["domain-age", "ssl", "dns", "threat-lists", "content", "shop"];

/** { level: "full" | "limited", missing: [{ id, title }] }. Pure. */
export function assessConfidence(checks) {
  const missing = checks
    .filter((check) => CONFIDENCE_CHECK_IDS.includes(check.id) && check.status === "unavailable")
    .map((check) => ({ id: check.id, title: check.title }));
  return { level: missing.length > 0 ? "limited" : "full", missing };
}

/**
 * Technical security: how well the site is set up (certificate, DNS, HTTP response), NOT whether the
 * business is honest. Most scam sites score well here, which is exactly why it is shown separately
 * from the trust score. 100 minus the points of the technical findings. Null when the certificate
 * could not be checked.
 */
export const TECHNICAL_CHECK_IDS = ["ssl", "dns", "http"];

export function technicalSecurity(checks) {
  const technical = checks.filter((check) => TECHNICAL_CHECK_IDS.includes(check.id));
  const ran = technical.filter((check) => check.status !== "unavailable" && check.status !== "skipped");
  const notVerified = technical.filter((check) => !ran.includes(check)).map((check) => check.id);
  if (!ran.some((check) => check.id === "ssl")) return { score: null, issues: [], notVerified };
  const issues = ran.flatMap((check) => check.findings.filter((finding) => finding.points > 0).map((finding) => ({ checkId: check.id, label: finding.label, points: finding.points })));
  const lost = issues.reduce((sum, issue) => sum + issue.points, 0);
  return { score: Math.max(0, 100 - lost), issues, notVerified };
}

export function scoreChecks(checks) {
  // 1. Every finding once, in check order.
  const seen = new Set();
  const entries = [];
  for (const check of checks) {
    for (const finding of check.findings) {
      if (seen.has(finding.code)) continue;
      seen.add(finding.code);
      entries.push({ check, finding, points: finding.points, note: null });
    }
  }

  // 2. Threat intelligence: only the strongest listing scores, the rest corroborate it.
  const corroborations = [];
  const intel = entries.filter((entry) => THREAT_INTEL_CODES.has(entry.finding.code) && entry.points > 0);
  if (intel.length > 1) {
    const top = intel.reduce((best, entry) => (entry.points > best.points ? entry : best));
    for (const entry of intel) {
      if (entry === top) continue;
      entry.points = 0;
      corroborations.push({ checkId: entry.check.id, title: entry.check.title, code: entry.finding.code, label: entry.finding.label, countedUnder: top.check.id });
    }
  }

  // 3. Supporting signals share one small budget, strongest first.
  let supportingLeft = SUPPORTING_CAP;
  let supportingLimited = false;
  for (const entry of entries.filter((item) => SUPPORTING_CODES.has(item.finding.code)).sort((a, b) => b.points - a.points)) {
    const allowed = Math.min(entry.points, supportingLeft);
    if (allowed < entry.points) {
      supportingLimited = true;
      entry.note = "supporting-limit";
    }
    entry.points = allowed;
    supportingLeft -= allowed;
  }

  // 4. Per-check totals and caps.
  const breakdown = [];
  let total = 0;
  for (const check of checks) {
    const own = entries.filter((entry) => entry.check === check);
    const raw = own.reduce((sum, entry) => sum + entry.points, 0);
    const cap = REPUTATION_CHECKS.has(check.id) ? REPUTATION_CAP : PER_CHECK_CAP;
    const points = Math.min(cap, raw);
    if (points > 0) {
      breakdown.push({
        checkId: check.id,
        title: check.title,
        points,
        capped: raw > cap,
        reasons: own
          .filter((entry) => entry.points > 0)
          .map((entry) => ({
            ...entry.finding,
            points: entry.points,
            ...(SUPPORTING_CODES.has(entry.finding.code) ? { supporting: true } : {}),
            ...(entry.note ? { limited: true } : {}),
          })),
      });
      total += points;
    }
  }

  // 5. Clamp, then the critical-threat override.
  let score = Math.max(0, Math.min(100, Math.round(total)));
  const critical = entries.find((entry) => isCriticalFinding(entry.finding));
  const override = critical && score < CRITICAL_FLOOR ? { code: critical.finding.code, label: critical.finding.label, from: score, to: CRITICAL_FLOOR } : null;
  if (critical) score = Math.max(score, CRITICAL_FLOOR);

  const level = levelForScore(score);
  breakdown.sort((a, b) => b.points - a.points);

  return {
    score,
    rawTotal: total,
    level: level.id,
    levelLabel: level.label,
    breakdown,
    critical: Boolean(critical),
    criticalReason: critical ? critical.finding.label : null,
    override,
    corroborations,
    supportingLimited,
    coverage: summarizeCoverage(checks),
    confidence: assessConfidence(checks),
    technical: technicalSecurity(checks),
  };
}
