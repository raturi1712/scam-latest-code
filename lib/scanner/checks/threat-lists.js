import { OFFICIAL_DOMAINS } from "../data/brands.js";
import { fetchJson } from "../safe-request.js";
import { makeCheck, unavailable } from "./check.js";

/**
 * Two free, open threat feeds, checked against the hostname a link really ends up on:
 *
 * - Phishing.Database: an open list of active phishing hostnames. The whole list (about 11 MB) is
 *   downloaded by the server, kept in memory and refreshed once a day. No key is needed.
 * - URLhaus (abuse.ch): a database of addresses that spread malware. Looked up per scan through its
 *   API, which needs a free Auth-Key in URLHAUS_AUTH_KEY. Without a key only Phishing.Database is used.
 *
 * The check is "unavailable" only when neither source answered: an unreachable list is unknown, never safe.
 */

const ID = "threat-lists";
const TITLE = "Phishing and malware lists";
const EXPLANATION =
  "The address is compared with two open security lists: Phishing.Database (known phishing sites) and URLhaus by abuse.ch (addresses that spread malware). A match is strong evidence. No match only means the site has not been reported to these lists yet; new scam sites are often missing.";

export const PHISHING_LIST_URL =
  "https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/master/phishing-domains-ACTIVE.txt";
const URLHAUS_HOST_API = "https://urlhaus-api.abuse.ch/v1/host/";

const REFRESH_MS = 24 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000;
const DOWNLOAD_TIMEOUT_MS = 60_000;

/* ---------- Phishing.Database: one shared, in-memory copy ---------- */

const phishingList = { hosts: null, loadedAt: 0, failedAt: 0, loading: null };

export function parseHostList(text) {
  const hosts = new Set();
  for (const line of text.split(/\r?\n/)) {
    const host = line.trim().toLowerCase();
    if (host && !host.startsWith("#")) hosts.add(host);
  }
  return hosts;
}

async function downloadPhishingList() {
  const response = await fetch(PHISHING_LIST_URL, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS), cache: "no-store" });
  if (!response.ok) throw new Error(`Phishing list download failed (${response.status})`);
  const hosts = parseHostList(await response.text());
  if (hosts.size < 1000) throw new Error("Phishing list looks incomplete");
  return hosts;
}

/** Start a download unless one is already running. Failures keep the previous copy. */
function refreshPhishingList() {
  if (!phishingList.loading) {
    phishingList.loading = downloadPhishingList()
      .then((hosts) => {
        phishingList.hosts = hosts;
        phishingList.loadedAt = Date.now();
      })
      .catch((error) => {
        phishingList.failedAt = Date.now();
        console.error("[threat-lists] phishing list:", error?.message);
      })
      .finally(() => {
        phishingList.loading = null;
      });
  }
  return phishingList.loading;
}

/**
 * The current list, or null when it is not available. A stale copy is used straight away while a
 * fresh one downloads in the background; only the very first scan waits (up to `waitMs`).
 */
export async function getPhishingHosts({ waitMs = 8000 } = {}) {
  const now = Date.now();
  const stale = now - phishingList.loadedAt > REFRESH_MS;
  const recentlyFailed = now - phishingList.failedAt < RETRY_AFTER_FAILURE_MS;
  if (stale && !recentlyFailed) refreshPhishingList();
  if (!phishingList.hosts && phishingList.loading) {
    await Promise.race([phishingList.loading, new Promise((resolve) => setTimeout(resolve, waitMs))]);
  }
  return phishingList.hosts;
}

/** Testing hook: replace the in-memory list. */
export function setPhishingHostsForTesting(hosts) {
  phishingList.hosts = hosts;
  phishingList.loadedAt = hosts ? Date.now() : 0;
  phishingList.failedAt = 0;
}

/**
 * The hostname and each parent down to the registrable domain: a.b.example.com, b.example.com,
 * example.com. A list entry for a parent covers its subdomains; a subdomain entry never covers its parent.
 */
export function hostCandidates(hostname, registrableDomain) {
  const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
  const base = String(registrableDomain || host).toLowerCase();
  const candidates = [];
  let current = host;
  while (current) {
    candidates.push(current);
    if (current === base || !current.includes(".")) break;
    current = current.slice(current.indexOf(".") + 1);
  }
  return candidates;
}

/**
 * Hosts of official brand domains (docs.google.com, sites.google.com, ...) are skipped: single
 * pages there get abused, so community lists sometimes contain the whole host, which would flag
 * every legitimate page on it. Google Safe Browsing judges those by full URL instead.
 */
export function matchPhishingList(hosts, target) {
  if (!hosts) return null;
  if (OFFICIAL_DOMAINS.has(target.registrableDomain)) return null;
  return hostCandidates(target.hostname, target.registrableDomain).find((host) => hosts.has(host)) || null;
}

/* ---------- URLhaus ---------- */

/**
 * Returns { listed, online, total, threats } or null when URLhaus could not be asked.
 * `online` counts malware addresses on this host that are still live.
 */
export async function lookupUrlhaus(hostname, apiKey = process.env.URLHAUS_AUTH_KEY, { request = fetchJson } = {}) {
  if (!apiKey) return null;
  let result;
  try {
    result = await request(URLHAUS_HOST_API, {
      method: "POST",
      headers: { "Auth-Key": apiKey, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ host: hostname }).toString(),
      timeoutMs: 6000,
    });
  } catch {
    return null;
  }
  const status = result?.data?.query_status;
  if (!result?.ok || !status) return null;
  if (status === "no_results") return { listed: false, online: 0, total: 0, threats: [] };
  if (status !== "ok") return null; // invalid key, invalid host, rate limit, ...

  const urls = Array.isArray(result.data.urls) ? result.data.urls : [];
  return {
    listed: true,
    online: urls.filter((entry) => entry?.url_status === "online").length,
    total: Number(result.data.url_count) || urls.length,
    threats: [...new Set(urls.map((entry) => entry?.threat).filter(Boolean))],
  };
}

/* ---------- The check ---------- */

/** Pure grading of what the two lists said. `phishingMatch`/`urlhaus` of undefined means "not consulted". */
export function gradeThreatLists({ target, phishingMatch, phishingAvailable, urlhaus, urlhausConfigured }) {
  const findings = [];
  const evidence = [];

  if (phishingAvailable) {
    evidence.push({ label: "Phishing.Database", value: phishingMatch ? `Listed (${phishingMatch})` : "Not listed" });
    if (phishingMatch) {
      findings.push({
        code: "phishing-listed",
        label: `${phishingMatch} is on the Phishing.Database list of active phishing sites`,
        points: 70,
      });
    }
  } else {
    evidence.push({ label: "Phishing.Database", value: "Could not be loaded" });
  }

  // Big platforms (Google, Microsoft, Dropbox, ...) host files for millions of users, so URLhaus records
  // single abused files on their hosts. That says nothing about the platform itself: show, never score.
  const sharedPlatform = OFFICIAL_DOMAINS.has(target.registrableDomain);

  if (urlhaus) {
    evidence.push({
      label: "URLhaus",
      value: urlhaus.listed ? `${urlhaus.total} malware address(es) recorded, ${urlhaus.online} still online` : "Not listed",
    });
    if (sharedPlatform) {
      // No finding: Google Safe Browsing judges individual files on these platforms by full URL.
    } else if (urlhaus.online > 0) {
      findings.push({
        code: "malware-listed",
        label: `URLhaus lists ${urlhaus.online} live malware address${urlhaus.online === 1 ? "" : "es"} on ${target.hostname}`,
        points: 70,
      });
    } else if (urlhaus.listed) {
      findings.push({
        code: "malware-history",
        label: `${target.hostname} spread malware in the past, according to URLhaus (now offline)`,
        points: 15,
      });
    }
  } else {
    evidence.push({ label: "URLhaus", value: urlhausConfigured ? "Could not be reached" : "Not set up on this server" });
  }

  if (!phishingAvailable && !urlhaus) {
    return unavailable({
      id: ID,
      title: TITLE,
      summary: "The phishing and malware lists could not be checked right now.",
      explanation: EXPLANATION,
      evidence,
    });
  }

  const sources = [phishingAvailable && "Phishing.Database", urlhaus && "URLhaus"].filter(Boolean).join(" and ");
  return makeCheck({
    id: ID,
    title: TITLE,
    findings,
    summary: findings.length > 0 ? `${findings[0].label}.` : `Not found on ${sources}.`,
    explanation: EXPLANATION,
    evidence,
  });
}

export async function checkThreatLists(target, { urlhausKey = process.env.URLHAUS_AUTH_KEY } = {}) {
  const [hosts, urlhaus] = await Promise.all([getPhishingHosts(), lookupUrlhaus(target.hostname, urlhausKey)]);
  return gradeThreatLists({
    target,
    phishingAvailable: Boolean(hosts),
    phishingMatch: matchPhishingList(hosts, target),
    urlhaus,
    urlhausConfigured: Boolean(urlhausKey),
  });
}
