import { parse as parseDomain } from "tldts";
import { PARKING_NAMESERVERS, URL_SHORTENERS } from "../scanner/data/lists.js";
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
 * The second-level domains RFC 2606 reserves for documentation and examples. They answer with a
 * placeholder page, so a review of them, or of any of their subdomains, has no search value.
 */
export const RESERVED_EXAMPLE_DOMAINS = ["example.com", "example.net", "example.org"];

/** True when `host` is a reserved example domain or one of its subdomains (not example.co.uk or myexample.com). */
export function isReservedExampleDomain(host) {
  if (typeof host !== "string") return false;
  const name = host.trim().toLowerCase().replace(/\.+$/, "");
  return RESERVED_EXAMPLE_DOMAINS.some((domain) => name === domain || name.endsWith(`.${domain}`));
}

/** A readable home page with less visible text than this has nothing a review could describe. */
export const MIN_READABLE_TEXT = 200;
/**
 * An established website: every core check ran, and it is in the Tranco top million or was registered
 * at least a year ago. Its review stays indexable when the page itself could not be read (bot
 * protection, a JavaScript-only page) or the server failed for a moment (5xx).
 */
export const ESTABLISHED_MAX_RANK = 1_000_000;
export const ESTABLISHED_MIN_AGE_DAYS = 365;

/** Parked-page signals that come from the page itself; at least one is needed to call a domain parked. */
const PAGE_PARKING_SIGNALS = new Set(["parking-service", "for-sale-text", "marketplace-redirect"]);

function evidenceOf(check, label) {
  return (check?.evidence || []).find((item) => item.label === label)?.value ?? null;
}

/** The HTTP status the site answered with (from the HTTP check's evidence), or null. */
export function httpStatusOf(scan) {
  const match = /HTTP (\d{3})\b/.exec(evidenceOf(checkById(scan, "http"), "Status") || "");
  return match ? Number(match[1]) : null;
}

/** True when the domain is delegated to a parking service's name servers (see PARKING_NAMESERVERS). */
export function usesParkingNameservers(scan) {
  const servers = evidenceOf(checkById(scan, "dns"), "Name servers");
  if (!servers) return false;
  return servers
    .split(/[\s,]+/)
    .map((host) => host.toLowerCase().replace(/\.+$/, ""))
    .some((host) => PARKING_NAMESERVERS.some((domain) => host === domain || host.endsWith(`.${domain}`)));
}

/** See ESTABLISHED_MAX_RANK. */
export function isEstablished(scan) {
  if (!coreChecksComplete(scan)) return false;
  const rank = checkById(scan, "popularity")?.data?.rank;
  const ageDays = checkById(scan, "domain-age")?.data?.ageDays;
  return (Number.isFinite(rank) && rank > 0 && rank <= ESTABLISHED_MAX_RANK) || (Number.isFinite(ageDays) && ageDays >= ESTABLISHED_MIN_AGE_DAYS);
}

/**
 * The independent signals that a domain is parked or for sale: the page's own (a parking service, a
 * for-sale message, a marketplace answering), parking name servers, and a readable page that is
 * almost empty. Scans from before these facts were recorded give only the name-server signal.
 */
export function parkedSignals(scan) {
  const data = checkById(scan, "content")?.data;
  const signals = Array.isArray(data?.parkedSignals) ? [...data.parkedSignals] : [];
  if (usesParkingNameservers(scan)) signals.push("parking-nameservers");
  if (data?.access === "ok" && Number.isFinite(data.textLength) && data.textLength < MIN_READABLE_TEXT) signals.push("thin-page");
  return [...new Set(signals)];
}

/**
 * The reasons that come from what the site answered with. Each rule reads only facts the scan has:
 * when the facts a rule needs are missing (scans saved before they were recorded), the rule does not
 * apply, so such a scan is judged by the other rules alone.
 */
function pageReasons(scan) {
  const content = checkById(scan, "content");
  const data = content?.data;
  const status = httpStatusOf(scan);
  const reasons = [];

  // Not a web page (a file, JSON...): the content check's "no page to inspect" answer.
  if (content && !data && content.status === "info" && evidenceOf(content, "Content type")) return ["not-a-page"];

  // Parked: two independent signals, at least one from the page itself. Name servers never count alone.
  const signals = parkedSignals(scan);
  const parked = signals.length >= 2 && signals.some((signal) => PAGE_PARKING_SIGNALS.has(signal));
  if (parked) reasons.push("parked");

  const access = data?.access;
  const protectedPage = Boolean(data?.provider) || access === "challenge";
  if ((status === 404 || status === 410) && !protectedPage) {
    // The home page does not exist.
    reasons.push("site-error");
  } else if (status !== null && status >= 500 && !protectedPage) {
    // A server error; an established site keeps its review through a passing outage.
    if (!isEstablished(scan)) reasons.push("site-error");
  } else if (access && access !== "ok") {
    // Bot protection, a block page, another error, or a JavaScript-only page: the content is unknown,
    // not missing. It is not held against the site, but only an established site is indexed without it.
    if (!isEstablished(scan)) reasons.push("content-unverified");
  } else if (access === "ok") {
    if (data.defaultPage) reasons.push("default-page");
    else if (!parked && Number.isFinite(data.textLength) && data.textLength < MIN_READABLE_TEXT) reasons.push("no-content");
  }
  return reasons;
}

/**
 * Why a review page may not be indexed by search engines; an empty list means it may. Only pages
 * with real, useful content are indexed:
 * - "no-scan": there is no scan with checks;
 * - "shortener": a link shortener (its page would describe someone else's site);
 * - "dns-not-run" / "http-not-run": the domain does not resolve, or the site never answered;
 * - "core-missing": more than one core check is missing;
 * - "reserved-domain": a reserved example domain (see RESERVED_EXAMPLE_DOMAINS);
 * - "not-a-page": the address answered with a file or data, not a web page;
 * - "parked": a parked or for-sale domain (see parkedSignals);
 * - "site-error": the home page does not exist (404, 410), or the server failed (5xx) on a site that
 *   is not established;
 * - "content-unverified": the page could not be read (bot protection, JavaScript only) and the site
 *   is not established (see ESTABLISHED_MAX_RANK);
 * - "default-page": a web server's or hosting panel's default page, no site published;
 * - "no-content": a readable page with less than MIN_READABLE_TEXT characters of text.
 * None of these is a sign of a scam, and none changes the score: they only decide whether the review
 * page is worth showing in search results. `key` is the review key, checked as well when given.
 */
export function indexabilityReasons(scan, { key } = {}) {
  if (!scan || !Array.isArray(scan.checks)) return ["no-scan"];
  const reasons = [];
  if (URL_SHORTENERS.has(scan.domain)) reasons.push("shortener");
  if (!ran(checkById(scan, "dns"))) reasons.push("dns-not-run");
  if (!ran(checkById(scan, "http"))) reasons.push("http-not-run");
  if (scan.checks.filter((check) => check.core && !ran(check)).length > 1) reasons.push("core-missing");
  if ([key, scan.hostname, scan.domain].some(isReservedExampleDomain)) reasons.push("reserved-domain");
  if (ran(checkById(scan, "http"))) reasons.push(...pageReasons(scan));
  return reasons;
}

/** Whether a review page may be indexed by search engines (see indexabilityReasons). */
export function isIndexableScan(scan) {
  return indexabilityReasons(scan).length === 0;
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
