import { parse as parseDomain } from "tldts";
import { URL_SHORTENERS } from "../scanner/data/lists.js";
import { normalizeUrl } from "../scanner/url.js";

/**
 * Rules for the public website review pages (/check-website/{domain}). Pure: no database, no network.
 *
 * One review exists per domain key: the lowercase ASCII hostname without a leading "www.".
 * Reviews are built only from scans of the bare domain (https://{key}/), never from a deep link a
 * visitor pasted, because a pasted link can carry private tokens or e-mail addresses.
 */

export const REVIEW_BASE_PATH = "/check-website";

const HOUR_MS = 3_600_000;
/** A complete Low Risk result is reused for a week. Anything else is rechecked after a day. */
export const STABLE_REVIEW_TTL_MS = 7 * 24 * HOUR_MS;
export const SHORT_REVIEW_TTL_MS = 24 * HOUR_MS;
/** "Rescan" does not start a new scan if the saved one is younger than this. */
export const MIN_RESCAN_MS = 10 * 60_000;

const MAX_KEY_LENGTH = 253;

/** The review key for a normalized target (see lib/scanner/url.js), or null when it cannot have a review. */
export function domainKeyFromTarget(target) {
  if (!target || target.isIpHost || !target.hostname) return null;
  let host = String(target.hostname).toLowerCase().replace(/\.+$/, "");
  if (host.startsWith("www.")) {
    const bare = host.slice(4);
    // Only drop "www." when what is left is still a real domain (not "co.uk").
    if (parseDomain(bare, { allowPrivateDomains: false }).domain) host = bare;
  }
  return host.length > 0 && host.length <= MAX_KEY_LENGTH ? host : null;
}

/** The review key for a URL path segment such as "weasts.com", or null when it is not a valid public domain. */
export function domainKeyFromParam(param) {
  if (typeof param !== "string" || param.length === 0 || param.length > 300) return null;
  let raw;
  try {
    raw = decodeURIComponent(param).trim();
  } catch {
    return null;
  }
  // A domain only: no scheme, port, path, query, credentials or spaces.
  if (!raw || /[\s/?#@:\\]/.test(raw)) return null;
  try {
    return domainKeyFromTarget(normalizeUrl(raw));
  } catch {
    return null;
  }
}

export function reviewPath(key) {
  return `${REVIEW_BASE_PATH}/${key}`;
}

/**
 * A saved address as a URL, or null. Tolerates a missing scheme and a repeated one
 * ("https://https://www.example.com/"), and accepts only http and https.
 */
function parseWebAddress(value) {
  if (typeof value !== "string") return null;
  let text = value.trim();
  let scheme = "https";
  // Peel off every leading "scheme://"; the last one names the protocol.
  for (let match = text.match(/^([a-z][a-z0-9+.-]*):\/\//i); match; match = text.match(/^([a-z][a-z0-9+.-]*):\/\//i)) {
    scheme = match[1].toLowerCase();
    text = text.slice(match[0].length);
  }
  if (!text || (scheme !== "https" && scheme !== "http")) return null;
  try {
    const url = new URL(`${scheme}://${text}`);
    return url.hostname ? url : null;
  } catch {
    return null;
  }
}

/** True when `hostname` is the reviewed domain itself or its www. host. */
function isReviewedHost(hostname, key) {
  const host = String(hostname).toLowerCase().replace(/\.+$/, "");
  return host === key || host === `www.${key}`;
}

/**
 * Where "Visit site" sends a reader: the home page of the address the saved scan actually reached
 * (for example https://www.example.com/ when the site lives on www), so the reader lands where the
 * checks were made. Only the scheme and host are kept. An address on another site (a redirect away)
 * is never used; then, and for a scan without a usable address, it is https://{key}/.
 */
export function siteVisitUrl(key, scan) {
  for (const candidate of [scan?.finalUrl, scan?.url]) {
    const url = parseWebAddress(candidate);
    if (url && isReviewedHost(url.hostname, key)) return `${url.protocol}//${url.host}/`;
  }
  return `https://${key}/`;
}

/** True when the target is the bare domain (no path, query or custom port), the only kind of scan a review is built from. */
export function isRootTarget(target) {
  return Boolean(target) && (target.pathname === "/" || target.pathname === "") && !target.search && (target.port === 443 || target.port === 80);
}

function checkById(scan, id) {
  return Array.isArray(scan?.checks) ? scan.checks.find((check) => check.id === id) : undefined;
}

const ran = (check) => Boolean(check) && check.status !== "unavailable" && check.status !== "skipped";

/** True when every core check (registration, SSL, DNS) produced a result. */
export function coreChecksComplete(scan) {
  const core = Array.isArray(scan?.checks) ? scan.checks.filter((check) => check.core) : [];
  return core.length > 0 && core.every(ran);
}

export function reviewTtlMs(scan) {
  return scan?.level === "safe" && coreChecksComplete(scan) ? STABLE_REVIEW_TTL_MS : SHORT_REVIEW_TTL_MS;
}

export function reviewAgeMs(scan, now = Date.now()) {
  const scannedAt = Date.parse(scan?.scannedAt);
  return Number.isNaN(scannedAt) ? Infinity : Math.max(0, now - scannedAt);
}

/** A saved review can be shown instead of scanning again. Results from an older scanner version are never reused. */
export function isFreshReview(scan, { now = Date.now(), version } = {}) {
  if (!scan || (version !== undefined && scan.version !== version)) return false;
  return reviewAgeMs(scan, now) < reviewTtlMs(scan);
}

/** "complete" when every check in the report's totals ran, otherwise "partial". */
export function reviewStatus(scan) {
  return (scan?.coverage?.unavailable?.length || 0) === 0 ? "complete" : "partial";
}

/**
 * Whether a review page may be indexed by search engines. Only pages with real, useful content:
 * the domain resolves, the site answered, and at most one core check is missing. Link shorteners
 * are never indexed (their page would describe someone else's site).
 */
export function isIndexableScan(scan) {
  if (!scan || !Array.isArray(scan.checks)) return false;
  if (URL_SHORTENERS.has(scan.domain)) return false;
  if (!ran(checkById(scan, "dns")) || !ran(checkById(scan, "http"))) return false;
  const core = scan.checks.filter((check) => check.core);
  return core.filter((check) => !ran(check)).length <= 1;
}

const URL_WITH_QUERY = /(https?:\/\/[^\s?#"'<>]+)[?#][^\s"'<>]*/gi;

/** Remove query strings and fragments from every URL inside a string. */
export function stripUrlQueries(text) {
  return typeof text === "string" ? text.replace(URL_WITH_QUERY, "$1") : text;
}

function deepStrip(value) {
  if (typeof value === "string") return stripUrlQueries(value);
  if (Array.isArray(value)) return value.map(deepStrip);
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = deepStrip(item);
    return out;
  }
  return value;
}

/**
 * The version of a scan that may be published on a review page: no visitor input, no query strings
 * or fragments (they can carry session tokens set by the scanned site), no history id.
 */
export function toPublicScan(scan) {
  const clean = deepStrip(scan);
  delete clean.id;
  clean.inputUrl = clean.url;
  return clean;
}
