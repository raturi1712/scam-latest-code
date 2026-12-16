import { CHECK_INFO, isOptionalCheck } from "../scanner/check-info.js";
import { getLevel } from "../scoring/levels.js";
import {
  blocklistSources,
  buildKeyFindings,
  checkCounts,
  checkMap,
  countryName,
  dmarcMeaning,
  evidenceValue,
  formatDay,
  listWords,
  lowerFirst,
  parseDmarc,
  parseSpf,
  ran,
  reviewTrust,
  scannedHost,
  sentence,
  spfMeaning,
} from "./review-facts.js";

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
 * The robots metadata of a review page. Only an indexable review is indexed; any other review page,
 * including a domain that was never checked (a 200 page offering to check it), is noindex but its
 * links are still followed.
 */
export function reviewRobots(indexable) {
  return indexable
    ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-snippet": -1, "max-image-preview": "large" } }
    : { index: false, follow: true };
}

/** Review titles longer than this drop the "Legit or Scam?" question, so the score stays visible in results. */
export const MAX_TITLE = 65;

/**
 * The page title of a review: "{name} Review: Legit or Scam? Trust Score 67/100". The score is the scan's
 * own; when a scan has no score (or there is no scan) the title has none, never a default. The page sets
 * it as an absolute title, without the site-wide "| ScamMentor" suffix.
 */
export function reviewTitle(name, scan) {
  const trust = reviewTrust(scan);
  if (trust === null) return `${name} Review: Legit or Scam?`;
  const full = `${name} Review: Legit or Scam? Trust Score ${trust}/100`;
  return full.length <= MAX_TITLE ? full : `${name} Review: Trust Score ${trust}/100`;
}

/** Add the first of `options` that keeps `parts` within the description limit; returns whether one fitted. */
function addFitting(parts, options) {
  for (const option of options) {
    if (option && [...parts, option].join(" ").length <= MAX_DESCRIPTION) {
      parts.push(option);
      return true;
    }
  }
  return false;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Title and meta description for a review. The description states this site's actual result: its score,
 * what lowered it (even on a Low Risk result), which checks could not run, then the domain's age and other
 * facts as space allows. Each sentence is added whole or in a shorter whole form, never cut mid-phrase.
 * Without a saved scan (a "check it now" page, never indexed) it falls back to a generic description.
 */
export function reviewSeoText(name, scan) {
  const title = reviewTitle(name, scan);
  if (!scan) {
    return { title, description: clip(`${name} has not been checked yet. Run a free ScamMentor check to see its trust score, domain age, SSL certificate and blocklist results.`) };
  }

  const trust = reviewTrust(scan);
  const levelLabel = scan.levelLabel || getLevel(scan.level)?.label || null;
  const { concerns, unverified } = buildKeyFindings(scan);
  const listedBy = blocklistSources(scan).listed;
  const { listed } = classifyEvidence(scan);
  const age = ageWords(domainAgeDays(scan));
  const top = concerns[0] ? sentence(lowerFirst(concerns[0].text)) : null;
  // The checks the findings came from, in the words the page uses ("online shop checks, website popularity").
  const from = listWords([...new Set(concerns.map((item) => item.checkName.toLowerCase()))], 3);
  const { completed, total } = checkCounts(scan);

  const parts = [
    trust === null ? `${name} was checked by ScamMentor${levelLabel ? ` (${levelLabel})` : ""}.` : `${name} has a ScamMentor trust score of ${trust}/100${levelLabel ? ` (${levelLabel})` : ""}.`,
  ];

  // What decided the result. The count is of findings (as listed on the page), not of checks.
  if (listed.length) {
    const by = listedBy.length ? listWords(listedBy) : listed.map(label).join(", ");
    addFitting(parts, [`Flagged by ${by}.`, "Flagged by a security blocklist."]);
  } else if (concerns.length && scan.level !== "safe") {
    const n = plural(concerns.length, "warning sign");
    addFitting(parts, [`${n} found, led by: ${top}`, `${n} found (${from}).`, `${n} found.`]);
  } else if (concerns.length) {
    // A Low Risk result can still carry a finding worth knowing (for example a past malware listing).
    const n = plural(concerns.length, "finding");
    addFitting(parts, [`No major risk signals found; ${n} to note: ${top}`, `No major risk signals found; ${n} to note (${from}).`, `No major risk signals found; ${n} to note.`]);
  } else {
    addFitting(parts, ["No major risk signals found."]);
  }

  // A partial scan says so, so a high score is never read as a complete all-clear.
  if (unverified.length) {
    addFitting(parts, [`Not checked: ${listWords(unverified.map((item) => lowerFirst(item.checkName)), 3)}.`, `${completed} of ${total} checks completed.`]);
  }

  if (age) addFitting(parts, [`Domain registered ${age} ago.`]);
  for (const fact of descriptionFacts(scan)) addFitting(parts, [fact]);
  addFitting(parts, ["See SSL, DNS and blocklist results."]);
  return { title, description: clip(parts.join(" ")) };
}

/** Short factual sentences for the meta description, most telling first. Hosting is left out: its network names are not always company names. */
function descriptionFacts(scan) {
  const map = checkMap(scan);
  const facts = [];
  const shop = map.get("shop");
  if (ran(shop) && shop.data?.isShop) facts.push(`Online shop${shop.data.platform ? ` on ${shop.data.platform}` : ""}.`);
  const registrar = registrarName(map.get("domain-age"));
  if (registrar) facts.push(sentence(`Registrar: ${registrar}`));
  return facts;
}

/** The registrar exactly as the registry recorded it (punctuation and suffixes included), or null. */
function registrarName(check) {
  if (!ran(check) || check.status === "info") return null;
  const value = check.data?.registrar || evidenceValue(check, "Registrar");
  return value && value !== "Not disclosed" ? value : null;
}

/**
 * Short answers to the questions people search for about a site, each built from the scan's results.
 * A question the scan cannot answer is left out. Returns [{ question, answer }].
 */
export function reviewQuestions(name, scan, { reports = 0 } = {}) {
  const { listed, warnings, unverified, passed } = classifyEvidence(scan);
  const { concerns } = buildKeyFindings(scan);
  const trust = reviewTrust(scan);
  const age = ageWords(domainAgeDays(scan));
  const names = (checks) => checks.map(label).join(", ");
  const map = checkMap(scan);
  const ssl = map.get("ssl");
  const registrar = registrarName(map.get("domain-age"));
  const sources = blocklistSources(scan);

  let legit;
  if (listed.length) {
    const by = sources.listed.length ? listWords(sources.listed) : names(listed);
    legit = `${name} has been flagged by ${by}. That is a strong warning sign: we advise you not to sign in, share personal details or pay on this site.`;
  } else if (warnings.length && scan.level !== "safe") {
    const count = concerns.length ? `${plural(concerns.length, "warning sign")} in ${plural(warnings.length, "check")}` : plural(warnings.length, "warning sign");
    legit = `We could not confirm that ${name} is legitimate. It is not on the blocklists we checked, but our checks found ${count} (${names(warnings)}). Warning signs are not proof of a scam, so look at the evidence below before trusting it.`;
  } else {
    // Findings that did not change a Low Risk verdict are still named, in the scan's own words.
    const notes = concerns.length ? concerns.map((item) => lowerFirst(item.text)).join("; ") : warnings.length ? names(warnings) : "";
    const domain = age ? `, a domain registered ${age} ago${registrar ? ` through ${registrar}` : ""},` : "";
    const lists = sources.clear.length ? listWords(sources.clear, 4, "or") : "the blocklists we checked";
    legit = `Our checks found no major risk signals for ${name}${domain} and it is not listed by ${lists}. That points towards a legitimate site; automated checks cannot confirm who runs it or whether it delivers what it sells.${notes ? ` Minor notes that did not change the verdict: ${sentence(notes)}` : ""}`;
  }

  let safe = trust === null ? `${name} has no trust score in this scan.` : `${name} has a trust score of ${trust}/100.`;
  if (ssl?.status === "pass") {
    const issuer = evidenceValue(ssl, "Issued by");
    const until = formatDay(evidenceValue(ssl, "Valid until"));
    safe += ` Its connection is encrypted${issuer ? ` with a certificate from ${issuer}` : " with a valid certificate"}${until ? `, valid until ${until}` : ""}; encryption protects data in transit but does not prove the site is honest.`;
  } else if (ssl && ssl.status !== "unavailable") {
    safe += ` Its SSL check reported: ${sentence(lowerFirst(ssl.summary || "a problem with the certificate"))}`;
  }
  safe += ` ${plural(passed.length, "check")} passed`;
  if (concerns.length) safe += `, ${plural(concerns.length, "finding")} lowered the score`;
  safe += unverified.length ? `, and ${unverified.length} could not be verified this time (${names(unverified)}).` : ".";

  const complaints =
    reports > 0
      ? `ScamMentor has received ${reports} community report${reports === 1 ? "" : "s"} about ${name} in the last 6 months. Reports are submitted by visitors and are not independently verified unless several people send them or our team confirms them.`
      : `Nobody has reported ${name} to ScamMentor in the last 6 months. We only show reports sent through ScamMentor, so also look for reviews and complaints elsewhere before you buy.`;

  return [
    { question: `Is ${name} legit?`, answer: legit },
    { question: `Is ${name} safe to use?`, answer: safe },
    { question: `Are there complaints about ${name}?`, answer: complaints },
    ownerQuestion(name, map, registrar),
    hostingQuestion(name, scan, map),
    shopQuestion(name, map),
    emailQuestion(name, map),
  ].filter(Boolean);
}

/** "Who is behind x?", from the registration record and, for a shop, what its pages and policies name. */
function ownerQuestion(name, map, registrar) {
  const registration = map.get("domain-age");
  const shop = map.get("shop");
  const parts = [];
  if (ran(registration) && registration.status !== "info") {
    if (registrar) parts.push(`The domain is registered through ${registrar}, the company it was bought from, which is not necessarily the owner.`);
    if (registration.data?.privacyProtected) parts.push("The owner's details are withheld from the public registration record.");
  } else if (registration && !ran(registration)) {
    parts.push("Its registration record could not be checked.");
  }
  if (ran(shop) && shop.data?.isShop) {
    const named = evidenceValue(shop, "Company named in policies");
    const details = evidenceValue(shop, "Company details");
    if (named && !/^none found$/i.test(named)) parts.push(sentence(`The shop's policy pages name: ${named}`));
    else if (details) parts.push(sentence(`Company details on the shop's own pages: ${details}`));
  }
  if (!parts.length) return null;
  parts.push("ScamMentor does not verify who owns a website.");
  return { question: `Who is behind ${name}?`, answer: parts.join(" ") };
}

/**
 * "Where is x hosted?", from the IP check (the address of the host the scan actually reached, which can
 * be the www. host) and the server's own answer.
 */
function hostingQuestion(name, scan, map) {
  const ip = map.get("ip");
  const http = map.get("http");
  const owner = evidenceValue(ip, "Network owner") || evidenceValue(ip, "Network name");
  if (!owner) return null;
  const host = scannedHost(scan) || name;
  const subject = host === name ? name : `${name} (checked at ${host})`;
  const country = countryName(evidenceValue(ip, "Registered country"));
  const server = evidenceValue(http, "Server");
  const address = evidenceValue(ip, "Primary address");
  const answer = `${subject} is served from ${address ? `the IP address ${address}` : "an address"} on the ${owner} network${country ? `, registered in ${country}` : ""}.${server ? ` Its web server identifies itself as "${server}".` : ""} Hosting says where a site runs, not who runs it.`;
  return { question: `Where is ${name} hosted?`, answer };
}

/** "Is x an online shop?", only when the shop check could read the page. Values are quoted as recorded. */
function shopQuestion(name, map) {
  const shop = map.get("shop");
  if (!ran(shop)) return null;
  if (!shop.data?.isShop) return { question: `Is ${name} an online shop?`, answer: `No. The home page of ${name} did not look like an online shop when it was checked, so the fake-shop checks did not apply.` };
  const findings = (shop.findings || []).filter((finding) => finding.points > 0).length;
  const platform = shop.data.platform ? ` built on ${shop.data.platform}` : "";
  const payment = evidenceValue(shop, "Payment methods");
  const refund = evidenceValue(shop, "Refund policy");
  const details = [payment ? `payment methods: ${payment}` : null, refund ? `refund policy: ${refund}` : null].filter(Boolean);
  return {
    question: `Is ${name} an online shop?`,
    answer: `Yes, ${name} is an online shop${platform}. ${findings ? `The shop checks found ${plural(findings, "warning sign")}` : "The shop checks found no fake-shop warning signs"}${details.length ? ` (${details.join("; ")})` : ""}.`,
  };
}
/** "Can scammers fake email from x?", from the SPF and DMARC records. Only when both lookups answered. */
function emailQuestion(name, map) {
  const dns = map.get("dns");
  if (!ran(dns)) return null;
  const spf = parseSpf(evidenceValue(dns, "SPF"));
  const dmarc = parseDmarc(evidenceValue(dns, "DMARC"));
  if (spf.state === "unknown" || dmarc.state === "unknown") return null;
  return {
    question: `Does ${name} protect its email address against spoofing?`,
    answer: `SPF: ${spfMeaning(spf)} DMARC: ${dmarcMeaning(dmarc)} These records only affect email; they say nothing about the website itself.`,
  };
}

/**
 * Schema.org dates of a review page. The page was first published when the domain's record was first
 * saved and last modified by its latest scan. The record is saved a moment after its first scan finishes,
 * so the two are ordered here: datePublished is never later than dateModified. Missing or invalid dates
 * are left out. Returns { datePublished?, dateModified? } as ISO strings.
 */
export function reviewPageDates(firstSeenAt, scannedAt) {
  const time = (value) => {
    const ms = typeof value === "number" ? value : Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  };
  const first = time(firstSeenAt);
  const scanned = time(scannedAt);
  const known = [first, scanned].filter((value) => value !== null);
  if (known.length === 0) return {};
  const iso = (ms) => new Date(ms).toISOString();
  return { datePublished: iso(Math.min(...known)), dateModified: iso(Math.max(...known)) };
}
