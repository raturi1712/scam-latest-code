import { parse as parseDomain } from "tldts";
import { BRANDS, OFFICIAL_DOMAINS } from "../data/brands.js";
import { headerValue } from "../safe-request.js";
import { makeCheck, unavailable } from "./check.js";
import { assessPageAccess } from "./page-access.js";
import { pageSignals } from "./parked.js";
import { visibleText } from "./shop.js";

const ID = "content";
const TITLE = "Page content signals";

const EXPLANATION =
  "The first part of the page's HTML is read as plain text. Nothing on the page is executed or rendered, and no forms are submitted. The check looks for login forms, forms that send data to a different domain, and pages that present themselves as a well-known brand while living on an unrelated domain.";

/** Static, regex-only inspection of an HTML string. Pure, for testing. */
export function inspectHtml(html, target) {
  const findings = [];
  const facts = { title: null, hasPasswordField: false, externalFormTargets: [], metaRefresh: null };

  const titleMatch = html.match(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i);
  facts.title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, " ").trim().slice(0, 160) : null;

  facts.hasPasswordField = /<input\b[^>]*\btype\s*=\s*["']?password\b/i.test(html);

  const pageDomain = target.registrableDomain || target.hostname;
  const formActions = [...html.matchAll(/<form\b[^>]*\baction\s*=\s*["']?([^"'\s>]+)/gi)].map((match) => match[1]);
  for (const action of formActions.slice(0, 20)) {
    try {
      const resolved = new URL(decodeEntities(action), target.href);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") continue;
      const actionDomain = parseDomain(resolved.hostname).domain || resolved.hostname;
      if (actionDomain !== pageDomain && !facts.externalFormTargets.includes(actionDomain)) {
        facts.externalFormTargets.push(actionDomain);
      }
    } catch {
      // Unparseable action attribute: ignore.
    }
  }

  const refresh = html.match(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*content\s*=\s*["'][^"']*url\s*=\s*([^"'>\s]+)/i);
  if (refresh) {
    try {
      const resolved = new URL(decodeEntities(refresh[1]), target.href);
      const refreshDomain = parseDomain(resolved.hostname).domain || resolved.hostname;
      if (refreshDomain !== pageDomain) facts.metaRefresh = resolved.hostname;
    } catch {
      // ignore
    }
  }

  if (facts.hasPasswordField && target.protocol === "http:") {
    findings.push({
      code: "password-over-http",
      label: "The page asks for a password over an unencrypted connection",
      points: 25,
    });
  }

  if (facts.hasPasswordField && facts.externalFormTargets.length > 0) {
    findings.push({
      code: "form-external",
      label: `The page has a login form that sends what you type to a different domain (${facts.externalFormTargets.slice(0, 2).join(", ")})`,
      points: 15,
    });
  }

  // A page presenting itself as a brand, on a domain the brand does not own. A user page on a platform
  // the brand runs (someone.github.io) does not count as official.
  const official = OFFICIAL_DOMAINS.has(pageDomain) && !target.hosting;
  const siteName = target.hosting?.site || pageDomain;
  const brand = official ? null : brandPresented(html, facts.title);
  facts.brand = brand?.name || null;
  if (brand && facts.hasPasswordField) {
    findings.push({
      code: "brand-login-page",
      label: `The page presents itself as ${brand.name} and asks for a password, but ${siteName} is not an official ${brand.name} domain`,
      points: 30,
    });
  } else if (brand) {
    // No password box in the HTML (phishing kits often draw the form with JavaScript), but the page
    // is branded as the company and asks you to sign in, verify or pay.
    const lure = visibleText(html).slice(0, 20_000).match(LURE);
    if (lure) {
      facts.lure = lure[0];
      findings.push({
        code: "brand-impersonation-page",
        label: `The page presents itself as ${brand.name} and asks you to "${lure[0].trim()}", but ${siteName} is not an official ${brand.name} domain`,
        points: 25,
      });
    }
  }

  if (facts.metaRefresh) {
    findings.push({
      code: "meta-refresh",
      label: `The page automatically forwards visitors to another domain (${facts.metaRefresh})`,
      points: 6,
    });
  }

  return { findings, facts };
}

/** Words a phishing page uses to make you act: sign in, verify, pay a fee, track a parcel. */
const LURE =
  /\b(sign ?in|log ?in|login|verify (your|my|account|identity)|confirm (your|my) (account|identity|details|payment)|update (your )?(account|payment|billing|card)|account (is )?(suspended|locked|limited|on hold)|unlock (your )?account|track (your )?(parcel|package|shipment|order)|redeliver(y)?|customs (fee|charge|duty)|pay (the |a )?(fee|small fee|shipping fee)|claim (your )?(reward|refund|prize|bonus))\b/i;

/**
 * The brand a page presents itself as, or null. Only where a site names itself: a short title
 * ("Netflix", "Sign in - PayPal"), the main heading or the logo. A news article that merely mentions
 * a brand has a long title and is not matched. Generic brand names (Apple, Chase) are skipped.
 */
export function brandPresented(html, title) {
  const places = [];
  if (title && title.split(/\s+/).filter(Boolean).length <= 6) places.push(title);
  const h1 = html.match(/<h1\b[^>]*>([\s\S]{0,200}?)<\/h1>/i)?.[1];
  if (h1) places.push(h1.replace(/<[^>]+>/g, " "));
  for (const match of html.slice(0, 200_000).matchAll(/<(?:[a-z0-9]+)\b[^>]*(?:class|id)\s*=\s*["'][^"']*logo[^"']*["'][^>]*>([^<]{1,40})</gi)) {
    places.push(match[1]);
  }
  for (const match of html.slice(0, 200_000).matchAll(/<img\b[^>]*\balt\s*=\s*["']([^"']{1,40})["']/gi)) {
    if (/logo/i.test(match[0])) places.push(match[1]);
  }
  const short = places.map((text) => decodeEntities(text).replace(/\s+/g, " ").trim().toLowerCase()).filter((text) => text && text.split(" ").length <= 6);
  for (const text of short) {
    const brand = BRANDS.find((entry) => !entry.generic && new RegExp(`(^|[^a-z])${escapeRegex(entry.name.toLowerCase())}([^a-z]|$)`).test(text));
    if (brand) return brand;
  }
  return null;
}

function decodeEntities(text) {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ");
}

function lowerFirst(text) {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function checkContent(chain) {
  if (!chain.final) {
    return unavailable({
      id: ID,
      title: TITLE,
      summary: "The page could not be downloaded, so its content was not inspected.",
      explanation: EXPLANATION,
    });
  }

  const { response, target } = chain.final;
  const contentType = headerValue(response.headers["content-type"]) || "";
  if (!/html|xml|text\/plain/i.test(contentType) && !/^\s*<(!doctype|html)/i.test(response.body)) {
    return makeCheck({
      id: ID,
      title: TITLE,
      status: "info",
      summary: `The address returned ${contentType || "non-HTML content"}, so there is no page to inspect.`,
      explanation: EXPLANATION,
      evidence: [{ label: "Content type", value: contentType || "Unknown" }],
    });
  }

  // A bot check, block page, error or script-only page is not the real page: its content is unknown.
  const access = assessPageAccess(response);
  // Facts for deciding whether a review page is worth indexing (parked, empty or default pages), read
  // from whatever the site sent, including a script-only parking lander. Descriptive only: they add no
  // findings and change no status or score.
  const signals = pageSignals(response.body, target);
  if (access.state !== "ok") {
    const evidence = [
      { label: "What the scanner saw", value: access.reason },
      { label: "Protection provider", value: access.provider || (access.state === "challenge" ? "None recognized" : null) },
      { label: "HTTP status", value: String(response.status) },
    ];
    if (access.findings.length === 0) {
      return unavailable({
        id: ID,
        title: TITLE,
        summary: `Could not verify: ${lowerFirst(access.reason)} The real page was not inspected, so this is unknown, not safe.`,
        explanation: EXPLANATION,
        evidence,
        data: { access: access.state, provider: access.provider, ...signals },
      });
    }
    return makeCheck({
      id: ID,
      title: TITLE,
      findings: access.findings,
      summary: `${access.findings[0].label}. The real page behind it could not be inspected.`,
      explanation: EXPLANATION,
      evidence,
      data: { access: access.state, provider: access.provider, ...signals },
    });
  }

  const { findings, facts } = inspectHtml(response.body, target);
  findings.push(...access.findings);
  return makeCheck({
    id: ID,
    title: TITLE,
    findings,
    summary:
      findings.length > 0
        ? findings[0].label + "."
        : facts.hasPasswordField
          ? "The page contains a login form. No mismatch with its domain was detected."
          : "No login forms or deceptive page signals were detected.",
    explanation: EXPLANATION,
    evidence: [
      { label: "Page title", value: facts.title || "None" },
      { label: "Password field", value: facts.hasPasswordField ? "Yes" : "No" },
      { label: "Presents itself as", value: facts.brand ? `${facts.brand} (not an official ${facts.brand} site)` : null },
      { label: "Forms posting to other domains", value: facts.externalFormTargets.join(", ") || "None" },
      { label: "HTML inspected", value: `${Math.round(response.body.length / 1024)} KB${response.truncated ? " (size limit reached)" : ""}` },
    ],
    data: { access: "ok", ...signals },
  });
}
