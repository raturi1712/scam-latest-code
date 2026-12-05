import { adviceForCode, buildRecommendations } from "../scoring/recommendations.js";
import { scoreChecks } from "../scoring/risk-score.js";
import { CHECK_INFO } from "./check-info.js";
import { statusFromFindings, unavailable } from "./checks/check.js";
import { checkCommunityReports, isProtectedSite } from "./checks/community-reports.js";
import { checkContent } from "./checks/content.js";
import { checkDns } from "./checks/dns.js";
import { checkHttpResponse, checkRedirects, checkShortener } from "./checks/http.js";
import { checkIp } from "./checks/ip-info.js";
import { checkPopularity } from "./checks/popularity.js";
import { checkDomainRegistration } from "./checks/rdap.js";
import { checkShop, withShopAge } from "./checks/shop.js";
import { checkSafeBrowsing, checkVirusTotal } from "./checks/reputation.js";
import { checkSsl } from "./checks/ssl.js";
import { checkThreatLists } from "./checks/threat-lists.js";
import { checkImpersonation, withBrandAge } from "./checks/typosquat.js";
import { checkUrlPatterns } from "./checks/url-patterns.js";
import { URL_SHORTENERS } from "./data/lists.js";
import { siteKey } from "./hosting.js";
import { followRedirects, resolvePublicAddresses, withTimeout } from "./safe-request.js";
import { normalizeUrl, ScanInputError } from "./url.js";

export { ScanInputError } from "./url.js";

export const SCAN_VERSION = 3;
const CHECK_TIMEOUT_MS = 10_000;

/** Run a check with a hard deadline; a crash or timeout becomes "unavailable", never a pass. */
async function guarded(meta, run) {
  try {
    return await withTimeout(Promise.resolve().then(run), CHECK_TIMEOUT_MS, "Check timed out");
  } catch {
    return unavailable({
      ...meta,
      summary: "This check did not finish in time.",
      explanation: "The check timed out or failed unexpectedly. Its result is unknown, not safe.",
    });
  }
}

/**
 * Scan one website. Throws ScanInputError if the URL is invalid or not allowed
 * (private address, unsupported scheme, blocked port). Network failures never throw;
 * they are reported as unavailable checks.
 *
 * `reportLookup(domain)` is optional: the API route passes the database query for community reports.
 * `onCheck(check)` is optional: it receives each check as soon as its result is known, so a caller can
 * show progress. The returned scan is the same with or without it; the score exists only at the end.
 */
export async function scanWebsite(rawUrl, { reportLookup, onCheck } = {}) {
  const startedAt = Date.now();
  const emit = (check) => {
    if (typeof onCheck !== "function") return;
    try {
      onCheck(decorate(check));
    } catch {
      // A progress listener must never break the scan.
    }
  };
  const tap = (promise) =>
    promise.then((check) => {
      emit(check);
      return check;
    });
  let input = normalizeUrl(rawUrl);

  // 1. Follow the redirect chain. Every hop is validated against the SSRF rules first.
  let chain = await followRedirects(input);
  if (chain.blocked && chain.hops.length === 0) {
    throw new ScanInputError(chain.blocked.reason, "blocked_address");
  }

  // The user typed a bare domain and HTTPS did not answer: see whether plain HTTP does.
  if (!input.hadScheme && chain.hops.length === 0 && chain.error && chain.error.code !== "dns_failure") {
    const httpInput = { ...normalizeUrl(`http://${input.href.slice("https://".length)}`), hadScheme: false };
    const retry = await followRedirects(httpInput);
    if (retry.hops.length > 0) {
      input = httpInput;
      chain = retry;
    }
  }

  // 2. Domain-based checks run against where the link really ends up.
  const destination = chain.final?.target || input;
  let addresses = chain.final?.addresses || null;
  if (!addresses) {
    try {
      addresses = await resolvePublicAddresses(destination);
    } catch {
      addresses = [];
    }
  }

  // Checks that only need the redirect chain are known now; report them straight away.
  const urlPatterns = checkUrlPatterns(input, destination);
  // A link shortener is part of the redirect story, so its finding is reported under "Redirect chain".
  const redirects = mergeShortener(checkRedirects(chain, input), checkShortener(input, chain));
  const content = checkContent(chain);
  const httpResponse = checkHttpResponse(chain);
  [urlPatterns, redirects, content, httpResponse].forEach(emit);

  // 3. Independent checks run in parallel.
  // Community reports wait for the popularity result: very popular sites are protected from report abuse.
  // A page on a shared hosting platform must not borrow the platform's age or popularity.
  const hosted = destination.hosting;
  const popularityRun = hosted
    ? Promise.resolve(hostedNotMeasured("popularity", "Website popularity", hosted, "popularity"))
    : guarded({ id: "popularity", title: "Website popularity" }, () => checkPopularity(destination));
  const reportsRun = popularityRun.then((popularityCheck) =>
    guarded({ id: "community-reports", title: "Community reports" }, () =>
      checkCommunityReports(destination, reportLookup, { protectedSite: isProtectedSite(destination, popularityCheck) }),
    ),
  );

  const [registration, ssl, dns, ip, safeBrowsing, virusTotal, threatLists, popularity, reports, shop] = await Promise.all([
    tap(
      hosted
        ? Promise.resolve(hostedNotMeasured("domain-age", "Domain registration and age", hosted, "registration date", true))
        : guarded({ id: "domain-age", title: "Domain registration and age", core: true }, () => checkDomainRegistration(destination)),
    ),
    tap(guarded({ id: "ssl", title: "SSL certificate", core: true }, () => checkSsl(destination, addresses))),
    tap(guarded({ id: "dns", title: "DNS records", core: true }, () => checkDns(destination))),
    tap(guarded({ id: "ip", title: "IP address information" }, () => checkIp(addresses))),
    tap(guarded({ id: "safe-browsing", title: "Google Safe Browsing" }, () => checkSafeBrowsing([input.href, destination.href]))),
    tap(guarded({ id: "virustotal", title: "VirusTotal" }, () => checkVirusTotal(input.href))),
    tap(guarded({ id: "threat-lists", title: "Phishing and malware lists" }, () => checkThreatLists(destination))),
    tap(popularityRun),
    tap(reportsRun),
    // The shop check is completed with the domain's age below, so it is reported then.
    guarded({ id: "shop", title: "Online shop checks" }, () => checkShop(chain)),
  ]);

  // Impersonation is judged on both the entered and the final domain; keep the worse result.
  let impersonation = checkImpersonation(destination);
  const inputDomain = input.registrableDomain;
  if (inputDomain && inputDomain !== destination.registrableDomain && !URL_SHORTENERS.has(inputDomain)) {
    const forInput = checkImpersonation(input);
    const points = (check) => check.findings.reduce((sum, finding) => sum + finding.points, 0);
    if (points(forInput) > points(impersonation)) impersonation = forInput;
  }

  // These two use the domain's age, so they are final only now.
  const brand = withBrandAge(impersonation, registration);
  const shopCheck = withShopAge(shop, registration);
  [brand, shopCheck].forEach(emit);

  const checks = [
    registration,
    ssl,
    safeBrowsing,
    threatLists,
    dns,
    urlPatterns,
    brand,
    redirects,
    content,
    shopCheck,
    // Optional add-ons: counted only when they ran.
    virusTotal,
    popularity,
    reports,
    // Technical context, shown under "Advanced technical details".
    httpResponse,
    ip,
  ].map(decorate);

  const scoring = scoreChecks(checks);
  const recommendations = buildRecommendations(scoring.level, scoring.breakdown, checks);

  return {
    version: SCAN_VERSION,
    inputUrl: String(rawUrl).trim().slice(0, 2048),
    url: input.href,
    finalUrl: destination.href,
    hostname: destination.unicodeHostname,
    domain: siteKey(destination),
    score: scoring.score,
    level: scoring.level,
    levelLabel: scoring.levelLabel,
    summary: summarize(scoring, destination),
    breakdown: scoring.breakdown,
    critical: scoring.critical,
    criticalReason: scoring.criticalReason,
    override: scoring.override,
    corroborations: scoring.corroborations,
    coverage: scoring.coverage,
    confidence: scoring.confidence,
    technical: scoring.technical,
    checks,
    recommendations,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
  };
}

/**
 * Recompute a saved scan's score after some of its checks were replaced (for example newer community
 * reports). Uses the same scoring engine as a fresh scan; checks that are not replaced are kept as saved.
 * `replacements` maps check id to a raw check result. Returns a new scan object.
 */
export function rescoreScan(scan, replacements = {}) {
  const ids = new Set(scan.checks.map((check) => check.id));
  const checks = [
    ...scan.checks.map((check) => (replacements[check.id] ? decorate(replacements[check.id]) : check)),
    ...Object.entries(replacements)
      .filter(([id]) => !ids.has(id))
      .map(([, check]) => decorate(check)),
  ];
  const scoring = scoreChecks(checks);
  return {
    ...scan,
    score: scoring.score,
    level: scoring.level,
    levelLabel: scoring.levelLabel,
    summary: summarize(scoring, { registrableDomain: scan.domain, hostname: scan.hostname }),
    breakdown: scoring.breakdown,
    critical: scoring.critical,
    criticalReason: scoring.criticalReason,
    override: scoring.override,
    corroborations: scoring.corroborations,
    coverage: scoring.coverage,
    confidence: scoring.confidence,
    technical: scoring.technical,
    checks,
    recommendations: buildRecommendations(scoring.level, scoring.breakdown, checks),
  };
}

/**
 * Refresh only the "Community reports" check of a saved scan with the reports as they are now, and
 * rescore. Nothing else is re-checked, so this costs one database query and no outside requests.
 * When the lookup is missing or fails, the saved scan is returned unchanged.
 */
export async function withCommunityReports(scan, reportLookup) {
  if (typeof reportLookup !== "function" || !Array.isArray(scan?.checks)) return scan;
  const target = { registrableDomain: scan.domain, hostname: scan.domain };
  const popularity = scan.checks.find((check) => check.id === "popularity");
  const check = await checkCommunityReports(target, reportLookup, { protectedSite: isProtectedSite(target, popularity) });
  if (check.status === "unavailable") return scan;
  return rescoreScan(scan, { "community-reports": check });
}

/**
 * Domain age and popularity for a page on a shared hosting platform: the platform's own record is not
 * the page's, so the result is "could not verify", never a pass.
 */
function hostedNotMeasured(id, title, hosting, what, core = false) {
  return unavailable({
    id,
    title,
    core,
    summary: `Not verified: this page is hosted on ${hosting.name}, a platform where anyone can publish a site. The platform's ${what} says nothing about this page.`,
    explanation:
      "Free hosting platforms are years old and widely visited, but the individual page on them may have been created minutes ago. ScamMentor does not let a page borrow the platform's reputation, and the page's own age and popularity are not public.",
    evidence: [
      { label: "Hosting platform", value: hosting.platform },
      { label: "This site", value: hosting.site },
    ],
    data: { hosted: true, platform: hosting.platform, site: hosting.site },
  });
}

/** Fold the link-shortener result into the redirect check so there is one place to read about where a link leads. */
function mergeShortener(redirects, shortener) {
  if (shortener.findings.length === 0) return redirects;
  const findings = [...redirects.findings, ...shortener.findings];
  return {
    ...redirects,
    findings,
    status: redirects.status === "unavailable" ? "unavailable" : statusFromFindings(findings),
    summary: redirects.status === "unavailable" ? redirects.summary : `${shortener.summary} ${redirects.summary}`,
    evidence: [...shortener.evidence, ...redirects.evidence],
  };
}

/** Attach the plain-English fields every check carries: what it looked at, why it matters, what to do next. */
function decorate(check) {
  const info = CHECK_INFO[check.id];
  let action = null;
  if (check.status === "unavailable" && info?.tier === "optional") {
    action = null;
  } else if (check.status === "unavailable") {
    action = "Treat this as unknown, not as safe. Run the scan again later.";
  } else {
    for (const finding of [...check.findings].sort((a, b) => b.points - a.points)) {
      action = adviceForCode(finding.code);
      if (action) break;
    }
    if (!action && (check.status === "warn" || check.status === "fail")) {
      action = "Verify this independently, for example by typing the official address yourself, before you trust the site.";
    }
  }
  return {
    ...check,
    tier: info?.tier || "main",
    what: info?.what || null,
    matters: info?.matters || null,
    action,
  };
}

function summarize(scoring, destination) {
  const name = destination.registrableDomain || destination.hostname;
  if (scoring.critical) {
    const source = scoring.criticalReason;
    return `${name} is a confirmed phishing or malware site.${source ? ` ${source}.` : ""} Do not use it.`;
  }
  const top = scoring.breakdown.flatMap((item) => item.reasons).sort((a, b) => b.points - a.points)[0];
  const { unavailable, total } = scoring.coverage;
  const incomplete =
    unavailable.length > 0
      ? ` ${unavailable.length} of ${total} checks could not be completed, so this assessment is incomplete. Missing information is not counted as a sign of safety.`
      : "";

  if (scoring.level === "safe") {
    return `No major risk signals were detected for ${name} in the checks completed.${incomplete} This is not a guarantee: stay alert for unusual requests.`;
  }
  const lead = {
    medium: `${name} shows some warning signs.`,
    high: `${name} shows strong signs of being unsafe.`,
  }[scoring.level];
  return `${lead}${top ? ` Biggest factor: ${lowerFirst(top.label)}.` : ""}${incomplete}`;
}

function lowerFirst(text) {
  // Only soften sentence-style labels; leave quoted names and proper nouns alone.
  return /^(The|A|An|Unusually|Possible|Another|Destination) /.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}
