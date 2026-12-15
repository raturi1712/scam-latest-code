import { CHECK_INFO, isOptionalCheck, MAIN_CHECK_IDS } from "../scanner/check-info.js";
import { adviceForCode } from "../scoring/recommendations.js";

/**
 * The facts of one saved scan, ready for the public review page (/check-website/{domain}): who registered
 * the domain and until when, which certificate it presents, how its DNS and email are set up, where it is
 * hosted, what the page and shop showed, and which findings drove the score, each with its evidence.
 *
 * Rules (see also lib/seo/review-seo.js):
 * - Every value comes from a field of the saved scan. A missing field drops its row or sentence; nothing
 *   is filled in with a guess or a generic line.
 * - Only the scanner's own findings are good or bad news. The extra facts here are neutral context, and
 *   explanations only say what a value means by definition (an SPF qualifier, a DMARC policy, a registry
 *   status code), never what it implies about the owner.
 * - A check that did not run says "could not be checked", never "passed".
 * - Older scans keep some facts only as evidence rows, so every fact is read from `data` first, then
 *   from the evidence row with the same meaning.
 *
 * Pure: no database, no React, no network. Safe to bundle for the browser.
 */

const DAY_MS = 86_400_000;

/* ---------- Reading a scan ---------- */

const normalStatus = (status) => (status === "skipped" ? "unavailable" : status);
export const ran = (check) => Boolean(check) && normalStatus(check.status) !== "unavailable";

export function checkMap(scan) {
  const map = new Map();
  for (const check of Array.isArray(scan?.checks) ? scan.checks : []) map.set(check.id, { ...check, status: normalStatus(check.status) });
  return map;
}

/** The value of one evidence row, or null. Empty, "Unknown" and placeholder values count as missing. */
export function evidenceValue(check, label) {
  const value = check?.evidence?.find((item) => item.label === label)?.value;
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text && text !== "Unknown" ? text : null;
}

/** A comma-separated evidence value as a list. "None", "None found" and "Not published" are an empty list. */
export function evidenceList(check, label) {
  const value = evidenceValue(check, label);
  if (!value || /^(none|none found|not published)$/i.test(value)) return [];
  return value.split(/,\s*/).map((item) => item.trim()).filter(Boolean);
}

export const checkLabel = (check) => CHECK_INFO[check.id]?.label || check.title || check.id;

/** The host the scan really reached, e.g. www.example.com, or null. */
export function scannedHost(scan) {
  for (const value of [scan?.finalUrl, scan?.url]) {
    try {
      if (value) return new URL(value).hostname;
    } catch {
      // try the next address
    }
  }
  return scan?.hostname || null;
}

/** Main checks plus optional checks that ran: the same set the report counts. */
export function checkCounts(scan) {
  const map = checkMap(scan);
  const counted = [
    ...MAIN_CHECK_IDS.map((id) => map.get(id)).filter(Boolean),
    ...[...map.values()].filter((check) => isOptionalCheck(check.id) && ran(check)),
  ];
  return { total: counted.length, completed: counted.filter(ran).length };
}

/* ---------- Words for values ---------- */

const UTC_DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "13 Nov 2025" for an ISO date or timestamp, or null. */
export function formatDay(value) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isNaN(time) ? null : UTC_DAY.format(new Date(time));
}

/** "2 years", "5 months", "12 days" for a span in days, or null. */
export function spanWords(days) {
  if (!Number.isFinite(days) || days < 0) return null;
  const plural = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (days >= 365) return plural(Math.floor(days / 365), "year");
  if (days >= 60) return plural(Math.floor(days / 30), "month");
  return plural(Math.floor(days), "day");
}

const daysBetween = (from, to) => {
  const a = Date.parse(from);
  const b = Date.parse(to);
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.floor((b - a) / DAY_MS);
};

const clip = (text, max) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);

/** "a, b and c" (or "a, b or c"); the first `max` items, then "and N more". */
export function listWords(items, max = 4, conjunction = "and") {
  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  return shown.length <= 1 ? shown.join("") : `${shown.slice(0, -1).join(", ")} ${conjunction} ${shown.at(-1)}`;
}

/** Lowercase the first letter of a sentence-style text; names such as "Shopify" or "example.com" are left alone. */
export const lowerFirst = (text) => (/^[A-Z][a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text);
/** End a text with exactly one full stop, so a name ending in "Inc." or "Ltd." keeps its own and gets no second one. */
export const sentence = (text) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** The trust score shown to visitors (100 = no warning signs), or null when the scan has no score. Never a default. */
export function reviewTrust(scan) {
  const risk = scan?.score;
  if (risk === null || risk === undefined || risk === "" || !Number.isFinite(Number(risk))) return null;
  return 100 - Math.max(0, Math.min(100, Math.round(Number(risk))));
}

const REGION_NAMES = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

/** "Poland (PL)" for a two-letter country code; any other value is returned as recorded. */
export function countryName(code) {
  if (!code) return null;
  const value = String(code).trim();
  if (!/^[A-Z]{2}$/i.test(value) || !REGION_NAMES) return value;
  try {
    const name = REGION_NAMES.of(value.toUpperCase());
    return name && name.toUpperCase() !== value.toUpperCase() ? `${name} (${value.toUpperCase()})` : value;
  } catch {
    return value;
  }
}

/**
 * The named blocklists this scan consulted, by what they said: `clear` (not listed), `listed` (listed
 * now) and `past` (URLhaus recorded malware there that is now offline). Only lists that answered appear.
 */
export function blocklistSources(scan) {
  const map = checkMap(scan);
  const out = { clear: [], listed: [], past: [] };
  const sb = map.get("safe-browsing");
  if (ran(sb)) (sb.status === "pass" ? out.clear : sb.status === "fail" || sb.status === "warn" ? out.listed : []).push("Google Safe Browsing");
  const lists = map.get("threat-lists");
  if (ran(lists)) {
    // Listed or past only when the scanner made the finding: URLhaus records about files on a big shared
    // platform (github.com, for example) are shown as evidence but deliberately not held against the site.
    const has = (code) => (lists.findings || []).some((finding) => finding.code === code);
    if (has("phishing-listed")) out.listed.push("Phishing.Database");
    else if (/^not listed$/i.test(evidenceValue(lists, "Phishing.Database") || "")) out.clear.push("Phishing.Database");
    if (has("malware-listed")) out.listed.push("URLhaus");
    else if (has("malware-history")) out.past.push("URLhaus");
    else if (/^not listed$/i.test(evidenceValue(lists, "URLhaus") || "")) out.clear.push("URLhaus");
  }
  const vt = map.get("virustotal");
  if (ran(vt)) (vt.status === "pass" ? out.clear : vt.status === "fail" || vt.status === "warn" ? out.listed : []).push("VirusTotal");
  return out;
}

/* ---------- Standard meanings of DNS and registry values ---------- */

const SPF_QUALIFIERS = {
  "-": "mail from any server not listed should be rejected (hard fail)",
  "~": "mail from any server not listed should be treated as suspicious (soft fail)",
  "?": "no instruction is given for mail from servers not listed (neutral)",
  "+": "any server at all may send mail for the domain",
};

/** What an SPF record says, from the record text (or the scanner's placeholder). */
export function parseSpf(value) {
  if (!value || /^not published$/i.test(value)) return { state: "missing" };
  if (/could not be looked up/i.test(value)) return { state: "unknown" };
  const qualifier = value.match(/(?:^|\s)([-~?+]?)all\b/i);
  const includes = (value.match(/\binclude:/gi) || []).length;
  // The scanner saves the first 160 characters; a longer record's closing rule is not in the saved part.
  const truncated = !qualifier && value.length >= 160;
  return { state: "published", qualifier: qualifier ? qualifier[1] || "+" : null, includes, truncated };
}

export function spfMeaning(spf) {
  if (spf.state === "missing") return "No SPF record: the domain does not list which servers may send its email.";
  if (spf.state === "unknown") return "The SPF lookup timed out.";
  if (spf.truncated) return "Published. The record is longer than the part ScamMentor saves, so its closing rule is not shown.";
  const rule = spf.qualifier ? SPF_QUALIFIERS[spf.qualifier] : "the record has no rule for servers it does not list";
  return `Published: ${rule}.`;
}

const DMARC_POLICIES = {
  reject: "receiving servers are asked to reject email that fails the domain's authentication checks",
  quarantine: "receiving servers are asked to treat email that fails the domain's authentication checks as spam",
  none: "monitoring only: email that fails the domain's authentication checks is not blocked",
};

export function parseDmarc(value) {
  if (!value || /^not published$/i.test(value)) return { state: "missing" };
  if (/could not be looked up/i.test(value)) return { state: "unknown" };
  const policy = value.match(/(?:^|;)\s*p\s*=\s*(\w+)/i)?.[1]?.toLowerCase() || null;
  const pct = Number(value.match(/(?:^|;)\s*pct\s*=\s*(\d+)/i)?.[1]);
  return { state: "published", policy: DMARC_POLICIES[policy] ? policy : null, pct: Number.isFinite(pct) ? pct : null };
}

export function dmarcMeaning(dmarc) {
  if (dmarc.state === "missing") return "No DMARC record: the domain gives receiving servers no policy for email that fakes its address.";
  if (dmarc.state === "unknown") return "The DMARC lookup timed out.";
  if (!dmarc.policy) return "Published, without a recognizable policy.";
  const share = dmarc.pct !== null && dmarc.pct < 100 ? ` (for ${dmarc.pct}% of such email)` : "";
  return `Policy "${dmarc.policy}": ${DMARC_POLICIES[dmarc.policy]}${share}.`;
}

/** Registry status codes (EPP, RFC 5731 and ICANN) in plain words. Keys ignore case and spacing. */
const REGISTRY_STATUS = {
  ok: "no restrictions and no pending operations",
  active: "no restrictions and no pending operations",
  clienttransferprohibited: "the registrar blocks moving the domain to another registrar",
  clientdeleteprohibited: "the registrar blocks deleting the domain",
  clientupdateprohibited: "the registrar blocks changes to the domain's record",
  clientrenewprohibited: "the registrar blocks renewing the domain",
  clienthold: "the registrar has taken the domain out of the DNS, so it does not resolve",
  servertransferprohibited: "the registry blocks moving the domain to another registrar",
  serverdeleteprohibited: "the registry blocks deleting the domain",
  serverupdateprohibited: "the registry blocks changes to the domain's record",
  serverrenewprohibited: "the registry blocks renewing the domain",
  serverhold: "the registry has taken the domain out of the DNS, so it does not resolve",
  addperiod: "registered within the last few days (the registry's grace period for new names)",
  autorenewperiod: "recently renewed automatically",
  renewperiod: "recently renewed",
  transferperiod: "recently moved to another registrar",
  pendingtransfer: "a move to another registrar is in progress",
  pendingdelete: "the registration has ended and the name is about to be released",
  redemptionperiod: "the registration has ended; the owner can still restore it for a short time",
  pendingrenew: "a renewal is being processed",
  pendingupdate: "a change to the record is being processed",
  inactive: "no name servers are set, so the domain does not resolve",
};

export function registryStatusMeaning(status) {
  return REGISTRY_STATUS[String(status).toLowerCase().replace(/[^a-z]/g, "")] || null;
}

/* ---------- Domain profile ---------- */

const row = (label, value, note = null) => (value === null || value === undefined || value === "" ? null : { label, value: String(value), note });
const section = (id, title, intro, rows) => {
  const kept = rows.filter(Boolean);
  return intro || kept.length ? { id, title, intro: intro || null, rows: kept } : null;
};

function registrationSection(check, scan, key) {
  if (!check || check.status === "info") return null;
  const data = check.data || {};
  if (!ran(check)) {
    return section("registration", "Registration", `The registration record of ${key} could not be checked: ${lowerFirst(data.unavailableReason || check.summary || "the lookup did not answer")}`, [
      row("Registry consulted", data.source),
    ]);
  }
  const registered = data.registered || evidenceValue(check, "Registered");
  const expires = data.expires || evidenceValue(check, "Expires");
  const updated = data.updated || evidenceValue(check, "Last updated");
  const registrarRaw = data.registrar || evidenceValue(check, "Registrar");
  const registrar = registrarRaw && registrarRaw !== "Not disclosed" ? registrarRaw : null;
  const age = data.ageText || evidenceValue(check, "Age");
  const statuses = Array.isArray(data.statuses) && data.statuses.length ? data.statuses : evidenceList(check, "Registry status");
  const left = daysBetween(scan.scannedAt, expires);
  const meanings = statuses.map((status) => [status, registryStatusMeaning(status)]).filter(([, meaning]) => meaning);

  let intro = null;
  if (registered) {
    intro = `${key} was registered on ${formatDay(registered)}${registrar ? ` through ${registrar}` : ""}`;
    if (expires && left !== null) intro += left >= 0 ? `, and the registration is paid up until ${formatDay(expires)}` : `; the registration ended on ${formatDay(expires)}`;
    intro = sentence(intro);
  }

  return section("registration", "Registration", intro, [
    row("Registered", formatDay(registered) && `${formatDay(registered)}${age ? ` (${age} before this check)` : ""}`),
    row("Registrar", registrar || (registrarRaw ? "Not disclosed" : null)),
    row("Paid up until", formatDay(expires), left === null ? null : left >= 0 ? `${spanWords(left)} after this check` : "Already ended at the time of this check"),
    row("Record last changed", formatDay(updated)),
    row("Registry status", statuses.join(", ") || null, meanings.length ? meanings.map(([status, meaning]) => `${status}: ${meaning}`).join("; ") : null),
    data.privacyProtected ? row("Owner details", "Withheld from the public record", "The public registration record does not show who owns the domain.") : null,
    row("Source", data.source ? `${data.protocol || "RDAP"} lookup at ${data.source}` : evidenceValue(check, "Data source")),
  ]);
}

function certificateSection(check, host) {
  if (!check) return null;
  if (!ran(check)) return section("certificate", "Certificate", `The certificate could not be checked: ${lowerFirst(check.summary || "the connection did not complete")}`, []);
  const issuer = evidenceValue(check, "Issued by");
  const subject = evidenceValue(check, "Issued to");
  const from = evidenceValue(check, "Valid from");
  const until = evidenceValue(check, "Valid until");
  const remaining = evidenceValue(check, "Days remaining");
  const covers = evidenceList(check, "Covers");
  const protocol = evidenceValue(check, "Protocol");
  const trusted = evidenceValue(check, "Trusted");
  const length = daysBetween(from, until);
  const problem = check.findings?.length ? check.findings[0].label : null;

  let intro;
  if (problem) intro = sentence(problem);
  else if (issuer && until) intro = sentence(`${subject || host} presents a certificate from ${issuer}, valid${from ? ` from ${formatDay(from)}` : ""} until ${formatDay(until)}${protocol ? `, over ${protocol}` : ""}`);
  else intro = check.summary || null;

  return section("certificate", "Certificate", intro, [
    row("Trusted by browsers", trusted),
    row("Issued by", issuer),
    row("Issued to", subject),
    row("Valid", from && until ? `${formatDay(from)} to ${formatDay(until)}` : null, length !== null && length > 0 ? `A ${length}-day certificate` : null),
    row("Days left at this check", remaining),
    row("Names covered", covers.length ? listWords(covers, 5) : null, covers.length > 1 ? `${covers.length} names on one certificate` : null),
    row("Protocol", protocol),
    row("Verification error", evidenceValue(check, "Verification error")),
  ]);
}

function dnsSection(check, key) {
  if (!check) return null;
  if (!ran(check)) return section("dns", "DNS", `The DNS records of ${key} could not be read: ${lowerFirst(check.summary || "the lookup did not answer")}`, []);
  const v4 = evidenceList(check, "A (IPv4)");
  const v6 = evidenceList(check, "AAAA (IPv6)");
  const cname = evidenceList(check, "CNAME");
  const ns = evidenceList(check, "Name servers");
  let intro = null;
  if (v4.length + v6.length === 0) intro = `${key} does not resolve to any IP address.`;
  else if (ns.length) intro = `${key} resolves to ${v4.length + v6.length} address${v4.length + v6.length === 1 ? "" : "es"} and its DNS is served by ${listWords(ns, 3)}.`;
  return section("dns", "DNS", intro, [
    row("IPv4 addresses", v4.length ? listWords(v4, 4) : "None"),
    row("IPv6 addresses", v6.length ? listWords(v6, 3) : "None"),
    row("Alias (CNAME)", cname.length ? cname.join(", ") : null),
    row("Name servers", ns.length ? listWords(ns, 6) : "None found"),
  ]);
}

function emailSection(check, key) {
  if (!ran(check)) return null;
  const mx = evidenceList(check, "Mail servers (MX)");
  const spfRaw = evidenceValue(check, "SPF");
  const dmarcRaw = evidenceValue(check, "DMARC");
  const spf = parseSpf(spfRaw);
  const dmarc = parseDmarc(dmarcRaw);

  let intro;
  if (!mx.length && spf.state === "missing" && dmarc.state === "missing") {
    intro = `${key} publishes no mail servers and no email-authentication records.`;
  } else {
    const parts = [mx.length ? `Email for ${key} is received by ${listWords(mx, 2)}` : `${key} publishes no mail servers`];
    if (dmarc.state === "published" && dmarc.policy) parts.push(`its DMARC policy is "${dmarc.policy}"`);
    else if (dmarc.state === "missing") parts.push("it publishes no DMARC policy");
    intro = `${parts.join(", and ")}.`;
  }
  return section("email", "Email set-up", intro, [
    row("Mail servers (MX)", mx.length ? listWords(mx, 5) : "None"),
    row("SPF", spf.state === "published" ? clip(spfRaw, 120) : spf.state === "missing" ? "Not published" : "Lookup timed out", spfMeaning(spf)),
    row("DMARC", dmarc.state === "published" ? clip(dmarcRaw, 120) : dmarc.state === "missing" ? "Not published" : "Lookup timed out", dmarcMeaning(dmarc)),
  ]);
}

function hostingSection(ip, http, host) {
  const owner = evidenceValue(ip, "Network owner");
  const network = evidenceValue(ip, "Network name");
  const country = evidenceValue(ip, "Registered country");
  const primary = evidenceValue(ip, "Primary address");
  const status = evidenceValue(http, "Status");
  const server = evidenceValue(http, "Server");
  const present = evidenceList(http, "Security headers present");
  const missing = evidenceList(http, "Security headers missing");

  let intro = null;
  if (ran(http) && status && primary) {
    intro = sentence(`${host} answered with ${status} from ${primary}${owner || network ? `, an address on the ${owner || network} network` : ""}${country ? ` (registered in ${countryName(country)})` : ""}`);
  } else if (http && !ran(http)) {
    intro = sentence(http.summary || "The site did not answer");
  } else if (ip && ran(ip)) {
    intro = ip.summary || null;
  }
  return section("hosting", "Hosting and server", intro, [
    row("Network owner", owner),
    row("Network name", network !== owner ? network : null),
    row("Address range", evidenceValue(ip, "Network range")),
    row("Country of the network", countryName(country)),
    row("Reverse DNS", evidenceValue(ip, "Reverse DNS")),
    row("HTTP status", status),
    row("Server software (as reported)", server),
    http && ran(http) ? row("Security headers sent", present.length ? present.join(", ") : "None") : null,
    http && ran(http) && missing.length ? row("Security headers not sent", missing.join(", ")) : null,
  ]);
}

function pathSection(check, scan, key) {
  if (!check) return null;
  const hops = (check.evidence || []).filter((item) => /^Hop \d+/.test(item.label));
  const start = scan.url || `https://${key}/`;
  let intro;
  if (!ran(check)) intro = sentence(check.summary || "The address could not be followed");
  else if (hops.length <= 1) intro = `${start} answered directly, without redirects.`;
  else intro = `${start} passed through ${hops.length - 1} redirect${hops.length === 2 ? "" : "s"} before ${scan.finalUrl || "the final page"} answered.`;
  return section("path", "Address and redirects", intro, [
    scannedHost(scan) && scannedHost(scan) !== key ? row("Reviewed domain", key, `The scan was made at ${scannedHost(scan)}.`) : null,
    ...hops.map((hop) => row(hop.label.replace(" · ", ": "), hop.value.replace(/ \(final\)$/, ""), / \(final\)$/.test(hop.value) ? "Final address" : null)),
  ]);
}

function pageSection(check) {
  if (!check) return null;
  if (!ran(check) || (check.data?.access && check.data.access !== "ok")) {
    return section("page", "Home page", sentence(check.summary || "The page could not be read"), [
      row("Protection service seen", check.data?.provider || evidenceValue(check, "Protection provider")),
      row("HTTP status", evidenceValue(check, "HTTP status")),
    ]);
  }
  const title = evidenceValue(check, "Page title");
  const external = evidenceList(check, "Forms posting to other domains");
  const password = evidenceValue(check, "Password field");
  const parts = [];
  if (title && title !== "None") parts.push(`The home page's title is "${clip(title, 100)}"`);
  if (password) parts.push(password === "Yes" ? "it has a password field" : "it has no password field");
  const intro = parts.length ? `${parts.join(", and ")}.` : check.summary || null;
  return section("page", "Home page", intro, [
    row("Password field", password),
    row("Forms sending data to other domains", external.length ? external.join(", ") : "None"),
    row("Presents itself as", evidenceValue(check, "Presents itself as")),
    row("HTML read", evidenceValue(check, "HTML inspected")),
  ]);
}

function shopSection(check, key) {
  if (!ran(check) || !check.data?.isShop) return null;
  const platform = check.data.platform || evidenceValue(check, "Shop platform");
  const pages = evidenceList(check, "Policy pages read");
  const rows = (check.evidence || [])
    .filter((item) => !["Shop platform", "Domain age"].includes(item.label))
    .map((item) => row(item.label, clip(String(item.value), 140)));
  const intro = `${key} is an online shop${platform ? ` built on ${platform}` : ""}. ${pages.length ? `Besides the home page, ScamMentor read ${pages.length} of its policy page${pages.length === 1 ? "" : "s"} (${listWords(pages, 3)}).` : "Only the home page was read."}`;
  return section("shop", "Online shop", intro, [row("Platform", platform), ...rows]);
}

function reputationSection(map, key) {
  const sb = map.get("safe-browsing");
  const lists = map.get("threat-lists");
  const vt = map.get("virustotal");
  const pop = map.get("popularity");
  const brand = map.get("impersonation");
  const reports = map.get("community-reports");
  const statusWord = (check) => (check.status === "pass" ? "Not listed" : check.status === "fail" || check.status === "warn" ? "Listed" : check.summary);

  const rows = [];
  const consulted = [];
  if (sb && ran(sb)) {
    consulted.push("Google Safe Browsing");
    rows.push(row("Google Safe Browsing", statusWord(sb), evidenceValue(sb, "Addresses checked") ? `Checked: ${evidenceValue(sb, "Addresses checked")}` : null));
  }
  if (lists && ran(lists)) {
    const counted = (lists.findings || []).some((finding) => /^(malware-listed|malware-history)$/.test(finding.code));
    for (const name of ["Phishing.Database", "URLhaus"]) {
      const value = evidenceValue(lists, name);
      if (value) {
        if (!/could not|not set up/i.test(value)) consulted.push(name);
        // Records with no finding are files on a shared platform, which the scanner does not count against the site.
        const uncounted = name === "URLhaus" && /recorded/i.test(value) && !counted;
        rows.push(row(name, value, uncounted ? "Records about individual files hosted on this platform; not counted against the site." : null));
      }
    }
  }
  if (vt && ran(vt)) {
    consulted.push("VirusTotal");
    const reviewed = evidenceValue(vt, "Vendors that reviewed it");
    rows.push(row("VirusTotal", `${evidenceValue(vt, "Flagged as malicious") ?? 0} malicious, ${evidenceValue(vt, "Flagged as suspicious") ?? 0} suspicious`, reviewed ? `${reviewed} vendors reviewed it` : null));
  }
  if (pop && ran(pop)) rows.push(row("Tranco popularity rank", evidenceValue(pop, "Tranco rank") || (pop.data?.rank ? `#${pop.data.rank.toLocaleString("en-US")}` : "Not ranked")));
  if (brand && ran(brand)) {
    const recognized = evidenceValue(brand, "Recognized as");
    rows.push(row("Brand look-alike check", recognized || (brand.status === "pass" ? "No resemblance found" : brand.summary), recognized ? null : evidenceValue(brand, "Brands compared") ? `Compared with ${evidenceValue(brand, "Brands compared")}` : null));
  }
  if (reports && ran(reports)) {
    rows.push(row("Reports to ScamMentor (180 days)", reports.data?.reports ?? evidenceValue(reports, "Reports in the last 180 days")));
  }
  const intro = consulted.length ? `${key} was looked up in ${listWords(consulted, 5)}.` : null;
  return section("reputation", "Blocklists and reputation", intro, rows);
}

/**
 * The domain's facts, grouped the way a reader looks for them. Each section is
 * { id, title, intro, rows: [{ label, value, note }] }; sections without any fact are left out.
 */
export function buildDomainProfile(scan, key) {
  const map = checkMap(scan);
  const host = scannedHost(scan) || key;
  return [
    registrationSection(map.get("domain-age"), scan, key),
    certificateSection(map.get("ssl"), host),
    hostingSection(map.get("ip"), map.get("http"), host),
    dnsSection(map.get("dns"), key),
    emailSection(map.get("dns"), key),
    pathSection(map.get("redirects"), scan, key),
    pageSection(map.get("content")),
    shopSection(map.get("shop"), key),
    reputationSection(map, key),
  ].filter(Boolean);
}

/* ---------- Key findings ---------- */

/** Which evidence rows back a finding, by finding code (prefix) and then by check. */
const FINDING_EVIDENCE = [
  ["shop-no-company", ["Company details", "Company named in policies", "Policy pages read"]],
  ["shop-free-email", ["Company details"]],
  ["shop-dropship", ["Policy pages read"]],
  ["shop-slow-delivery", ["Longest delivery estimate", "Policy pages read"]],
  ["shop-hard-refunds", ["Refund policy", "Policy pages read"]],
  ["shop-no-refund", ["Refund policy"]],
  ["shop-huge-discount", ["Biggest discount advertised"]],
  ["shop-risky-payment", ["Payment methods"]],
  ["shop-crypto-payment", ["Payment methods"]],
  ["shop-imported-reviews", ["Reviews"]],
  ["shop-internal-reviews", ["Reviews"]],
  ["shop-pressure", ["Pressure tactics"]],
  ["shop-new-domain", ["Domain age", "Shop platform"]],
  ["domain-", ["Registered", "Age", "Expires", "Registrar", "Registry status"]],
  ["owner-hidden", ["Registrar"]],
  ["low-traffic", ["Tranco rank"]],
  ["dns-", ["A (IPv4)", "Mail servers (MX)", "SPF", "DMARC"]],
  ["ssl-", ["Issued by", "Issued to", "Valid until", "Verification error", "Result"]],
];
const CHECK_EVIDENCE = {
  redirects: (check) => check.evidence.filter((item) => /^Hop \d+|^Shortener|^Real destination/.test(item.label)).map((item) => item.label),
  content: () => ["Forms posting to other domains", "Presents itself as", "Password field", "What the scanner saw"],
  "url-patterns": () => ["Scanned address", "Final destination"],
};

function evidenceFor(code, check) {
  if (!check?.evidence?.length) return [];
  const rule = FINDING_EVIDENCE.find(([prefix]) => code === prefix || code.startsWith(prefix));
  const labels = rule ? rule[1] : CHECK_EVIDENCE[check.id] ? CHECK_EVIDENCE[check.id](check) : check.evidence.map((item) => item.label);
  return labels
    .map((label) => ({ label, value: evidenceValue(check, label) }))
    .filter((item) => item.value !== null)
    .slice(0, 4)
    .map((item) => ({ label: item.label, value: clip(item.value, 160) }));
}

const impactOf = (points) => (points >= 30 ? "major" : points >= 10 ? "moderate" : "minor");

/**
 * The reasons behind the score, strongest first, each with the evidence the scan recorded for it and
 * the advice for that finding; then the checks that could not run, with the reason they gave.
 */
export function buildKeyFindings(scan) {
  const map = checkMap(scan);
  const seen = new Set();
  const corroborations = Array.isArray(scan?.corroborations) ? scan.corroborations : [];
  // The score breakdown is the authority on what counted. A scan saved without one (older reports) falls back
  // to the findings of the checks that warned or failed.
  const reasons = Array.isArray(scan?.breakdown)
    ? scan.breakdown.flatMap((item) => (item.reasons || []).map((reason) => ({ ...reason, checkId: item.checkId, checkTitle: item.title })))
    : [...map.values()]
        .filter((check) => (check.status === "warn" || check.status === "fail") && CHECK_INFO[check.id]?.tier !== "technical")
        .flatMap((check) => (check.findings || []).map((finding) => ({ ...finding, checkId: check.id, checkTitle: check.title })));
  const concerns = reasons
    .filter((reason) => reason.points > 0 && !seen.has(reason.code) && seen.add(reason.code))
    .sort((a, b) => b.points - a.points)
    .map((reason) => {
      const check = map.get(reason.checkId);
      return {
        code: reason.code,
        checkId: reason.checkId,
        checkName: checkLabel(check || { id: reason.checkId, title: reason.checkTitle }),
        text: reason.label,
        impact: impactOf(reason.points),
        supporting: Boolean(reason.supporting),
        evidence: evidenceFor(reason.code, check),
        advice: adviceForCode(reason.code),
        alsoBy: corroborations.filter((entry) => entry.countedUnder === reason.checkId).map((entry) => checkLabel({ id: entry.checkId, title: entry.title })),
      };
    });

  const unverified = [...map.values()]
    .filter((check) => !ran(check) && !isOptionalCheck(check.id) && CHECK_INFO[check.id]?.tier !== "technical")
    .map((check) => ({ checkId: check.id, checkName: checkLabel(check), reason: check.data?.unavailableReason || check.summary || "The check did not finish." }));

  return { concerns, unverified };
}

/* ---------- Highlights, lead and summary ---------- */

/** Good signs with their values, only from checks that passed. Most telling first. */
export function buildPositives(scan, key, limit = 6) {
  const map = checkMap(scan);
  const pass = (id) => (map.get(id)?.status === "pass" ? map.get(id) : null);
  const out = [];
  const add = (id, text) => text && out.push({ id, text });

  const age = pass("domain-age");
  if (age) {
    const registered = formatDay(age.data?.registered || evidenceValue(age, "Registered"));
    const ageText = age.data?.ageText || evidenceValue(age, "Age");
    if (registered && ageText) add("domain-age", `Registered ${ageText} ago, on ${registered}`);
  }
  if (pass("safe-browsing")) add("safe-browsing", `Google Safe Browsing does not list ${scannedHost(scan) || key}`);
  const lists = pass("threat-lists");
  if (lists) {
    const clean = ["Phishing.Database", "URLhaus"].filter((name) => evidenceValue(lists, name) === "Not listed");
    add("threat-lists", clean.length ? `Not on ${clean.join(" or ")}` : "Not on the open phishing and malware lists checked");
  }
  const vt = pass("virustotal");
  if (vt) add("virustotal", `No VirusTotal vendor flags it${evidenceValue(vt, "Vendors that reviewed it") ? ` (${evidenceValue(vt, "Vendors that reviewed it")} reviewed it)` : ""}`);
  const shop = pass("shop");
  if (shop?.data?.isShop) add("shop", `An online shop${shop.data.platform ? ` on ${shop.data.platform}` : ""} with no fake-shop warning signs`);
  const pop = pass("popularity");
  if (pop?.data?.rank) add("popularity", `Ranked #${pop.data.rank.toLocaleString("en-US")} in the Tranco list of most visited sites`);
  const brand = pass("impersonation");
  if (brand && evidenceValue(brand, "Recognized as")) add("impersonation", `Recognized as an ${lowerFirst(evidenceValue(brand, "Recognized as"))}`);
  const ssl = pass("ssl");
  if (ssl && evidenceValue(ssl, "Issued by")) {
    const until = formatDay(evidenceValue(ssl, "Valid until"));
    add("ssl", `Valid HTTPS certificate from ${evidenceValue(ssl, "Issued by")}${until ? `, until ${until}` : ""}`);
  }
  if (pass("community-reports")) add("community-reports", "No reports to ScamMentor in the last 180 days");
  if (pass("content")) add("content", "No password form, and no form sends data to another domain");
  if (brand && !evidenceValue(brand, "Recognized as")) add("impersonation", "Its name does not imitate a well-known brand");
  return out.slice(0, limit);
}

/** The opening paragraph of a review: what the scan found about this domain, in a few sentences. */
export function reviewLead(name, scan, key) {
  const map = checkMap(scan);
  const { completed, total } = checkCounts(scan);
  const { concerns } = buildKeyFindings(scan);
  const host = scannedHost(scan) || key;
  const out = [`${name} was checked on ${formatDay(scan.scannedAt) || "the date shown"}; ${completed} of ${total} checks completed.`];

  const age = map.get("domain-age");
  if (ran(age) && age.status !== "info") {
    const registered = formatDay(age.data?.registered || evidenceValue(age, "Registered"));
    const registrar = age.data?.registrar || evidenceValue(age, "Registrar");
    if (registered) out.push(sentence(`The domain dates from ${registered}${registrar && registrar !== "Not disclosed" ? ` and is registered through ${registrar}` : ""}`));
  } else if (age && !ran(age)) {
    out.push("Its registration date could not be checked.");
  }

  const owner = evidenceValue(map.get("ip"), "Network owner");
  const issuer = map.get("ssl")?.status === "pass" ? evidenceValue(map.get("ssl"), "Issued by") : null;
  if (owner || issuer) out.push(sentence(`The site answers at ${host}${owner ? ` from the ${owner} network` : ""}${issuer ? `${owner ? "," : ""} with a certificate from ${issuer}` : ""}`));

  const shop = map.get("shop");
  if (ran(shop) && shop.data?.isShop) out.push(`It is an online shop${shop.data.platform ? ` built on ${shop.data.platform}` : ""}.`);

  if (concerns.length) {
    const top = concerns[0];
    out.push(`${concerns.length === 1 ? "The one finding that lowered the score" : `The strongest of ${concerns.length} findings that lowered the score`}: ${lowerFirst(sentence(top.text))}`);
  } else {
    out.push("None of the checks that ran found a warning sign.");
  }
  return out.join(" ");
}

/** The closing line of the review hero, naming what decided the result. */
export function reviewSummaryLine(name, scan) {
  const { concerns } = buildKeyFindings(scan);
  const top = concerns[0];
  if (scan.level === "high") return `In summary, ${name} shows strong signs of being unsafe or a scam${top ? `, above all: ${lowerFirst(sentence(top.text))}` : "."} We advise you not to use it.`;
  if (scan.level === "medium") return `In summary, ${name} may be legitimate, but check it carefully before you sign in or pay${top ? `. The main concern: ${lowerFirst(sentence(top.text))}` : "."}`;
  if (top) return `In summary, ${name} is probably legit. The one point worth a look: ${lowerFirst(sentence(top.text))}`;
  return `In summary, ${name} is probably legit: none of the checks that ran found a warning sign.`;
}

/* ---------- Recommendations ---------- */

/**
 * What a reader should do about this site, most important first: advice for each finding, then advice
 * tied to a recorded fact, then one line for the risk level. The stored `scan.recommendations` are not changed.
 */
export function buildReviewRecommendations(scan, key, limit = 7) {
  const map = checkMap(scan);
  const host = scannedHost(scan) || key;
  const { concerns, unverified } = buildKeyFindings(scan);
  const specific = [];
  const add = (text) => text && !specific.includes(text) && specific.push(text);

  // Supporting signals (young domain, few visitors…) are context, so their advice comes after the facts below.
  for (const concern of concerns) if (!concern.supporting) add(concern.advice);

  if (unverified.length) {
    add(`Rescan ${key} later: ${listWords(unverified.map((item) => item.checkName), 3)} could not be checked on ${formatDay(scan.scannedAt)}, and unknown is not the same as safe.`);
  }

  const age = map.get("domain-age");
  const expires = age?.data?.expires || evidenceValue(age, "Expires");
  const left = daysBetween(scan.scannedAt, expires);
  if (ran(age) && left !== null && left >= 0 && left <= 60) {
    add(`The registration of ${key} ends on ${formatDay(expires)}. If it is not renewed the name can pass to someone else, so check the site again before using it after that date.`);
  }

  const dns = map.get("dns");
  if (ran(dns)) {
    const dmarc = parseDmarc(evidenceValue(dns, "DMARC"));
    if (dmarc.state === "missing" || (dmarc.state === "published" && dmarc.policy === "none")) {
      add(`${key} does not ask mail servers to block email that fakes its address (DMARC ${dmarc.state === "missing" ? "not published" : 'policy "none"'}). Treat unexpected emails that appear to come from @${key} with care.`);
    }
  }

  const shop = map.get("shop");
  if (ran(shop) && shop.data?.isShop && /card or paypal/i.test(evidenceValue(shop, "Payment methods") || "")) {
    add("The shop mentions card or PayPal payment: use one of them, so you can dispute the charge if the order never arrives.");
  }

  for (const concern of concerns) if (concern.supporting) add(concern.advice);

  const level = scan.level;
  const baseline =
    level === "high"
      ? [
          `Do not sign in, pay or download anything on ${host}.`,
          "If you already entered a password there, change it on the real service now and turn on two-factor authentication.",
          "If you shared card or bank details, contact your bank immediately.",
        ]
      : level === "medium"
        ? [`Do not enter passwords, card numbers or one-time codes on ${host} until you have verified the business through an independent source.`]
        : [`Only sign in or pay on ${host} when you reached it by typing the address or from a bookmark, not from a link in a message.`];
  const report = level === "high" || level === "medium" ? [`Help protect others: report ${key} using the Report a Website form.`] : [];
  const room = limit - report.length;
  // The level's own advice and the report line always fit; finding advice fills the space between.
  const combined = level === "high" ? [...baseline, ...specific].slice(0, room) : [...specific.slice(0, room - baseline.length), ...baseline];
  return [...combined, ...report];
}
