/**
 * Risk levels and their score thresholds.
 * Shared by the scoring engine (server) and the UI (client).
 *
 * Three levels: Low (0-19), Medium (20-49), High (50-100). The ids "safe" and "high" are the
 * same ids older scans used, so their stored level still reads correctly. Older scans can also
 * carry the retired ids "low" and "suspicious": `resolveLevelId` maps them by their score.
 *
 * Internally the engine works with a RISK score (0 = no warning signs, 100 = most dangerous).
 * Visitors are shown the TRUST score, its mirror image (100 = no warning signs, 0 = most
 * dangerous), the convention people know from other scam checkers. `trustMin`/`trustMax` are the
 * same bands expressed as trust.
 */
export const RISK_LEVELS = [
  {
    id: "safe",
    label: "Low Risk",
    min: 0,
    max: 19,
    trustMin: 81,
    trustMax: 100,
    blurb: "No major risk signals were detected in the checks completed.",
  },
  {
    id: "medium",
    label: "Medium Risk",
    min: 20,
    max: 49,
    trustMin: 51,
    trustMax: 80,
    blurb: "Some warning signs. Double-check the site before entering any details or paying.",
  },
  {
    id: "high",
    label: "High Risk",
    min: 50,
    max: 100,
    trustMin: 0,
    trustMax: 50,
    blurb: "Strong indicators of a scam or unsafe website. Avoid this site.",
  },
];

export const LEVEL_IDS = RISK_LEVELS.map((level) => level.id);

/** The levels from least to most trustworthy, for left-to-right trust scales. */
export const TRUST_BANDS = [...RISK_LEVELS].reverse();

/** The score visitors see: 100 minus the risk score, clamped to 0-100. */
export function trustScore(riskScore) {
  return 100 - Math.max(0, Math.min(100, Math.round(Number(riskScore) || 0)));
}

export function levelForScore(score) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  return RISK_LEVELS.find((level) => clamped >= level.min && clamped <= level.max) || RISK_LEVELS[0];
}

/** A current level id for any stored scan, including scans saved under the old four levels. */
export function resolveLevelId(level, score) {
  if (LEVEL_IDS.includes(level)) {
    // "safe" and "high" kept their ids but their ranges changed, so trust the score when there is one.
    return Number.isFinite(Number(score)) ? levelForScore(score).id : level;
  }
  if (Number.isFinite(Number(score))) return levelForScore(score).id;
  return level === "suspicious" || level === "low" ? "medium" : "safe";
}

export function getLevel(id) {
  return RISK_LEVELS.find((level) => level.id === id) || null;
}

/** Give a stored scan (or scan summary) the current level id and label. Returns a new object. */
export function withCurrentLevel(scan) {
  if (!scan) return scan;
  const id = resolveLevelId(scan.level, scan.score);
  return { ...scan, level: id, levelLabel: getLevel(id).label };
}
