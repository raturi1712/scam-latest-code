import { fetchJson } from "../safe-request.js";
import { makeCheck, unavailable } from "./check.js";

/**
 * Website popularity from the Tranco ranking (tranco-list.eu), a research list of the most visited
 * domains built from several traffic sources. Looked up per domain through Tranco's free API;
 * answers are cached for a day, because the ranking changes slowly and the API is rate limited.
 *
 * This is a weak, supporting signal: most honest small businesses are not popular either. A rank
 * never lowers the score; an unranked domain adds only a few points.
 */

const ID = "popularity";
const TITLE = "Website popularity";
const EXPLANATION =
  "The domain is looked up in the Tranco ranking of the world's most visited websites. Long-established, widely used sites rank high. Scam shops usually have very few visitors before they are shut down, but so do many honest small websites, so a low rank is only a minor caution.";

const API = "https://tranco-list.eu/api/ranks/domain/";
const CACHE_MS = 24 * 60 * 60 * 1000;
const CACHE_LIMIT = 5000;
const BACKOFF_MS = 60_000;

export const POPULAR_RANK = 100_000;
export const RANKED_LIMIT = 1_000_000;

const cache = new Map(); // domain -> { rank, at }
let blockedUntil = 0;

/** Latest rank from an API answer, or null when Tranco does not rank the domain. */
export function latestRank(data) {
  const ranks = Array.isArray(data?.ranks) ? data.ranks : [];
  const latest = ranks
    .filter((entry) => Number.isFinite(Number(entry?.rank)) && entry?.date)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  return latest ? Number(latest.rank) : null;
}

/** { rank } (rank null = not ranked), or undefined when Tranco could not be asked. */
export async function lookupTrancoRank(domain, { request = fetchJson, now = Date.now() } = {}) {
  const key = String(domain).toLowerCase();
  const cached = cache.get(key);
  if (cached && now - cached.at < CACHE_MS) return { rank: cached.rank };
  if (now < blockedUntil) return undefined;

  let result;
  try {
    result = await request(`${API}${encodeURIComponent(key)}`, { timeoutMs: 5000 });
  } catch {
    return undefined;
  }
  if (result?.status === 429) {
    blockedUntil = now + BACKOFF_MS;
    return undefined;
  }
  if (!result?.ok || !result.data) return undefined;

  const rank = latestRank(result.data);
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
  cache.set(key, { rank, at: now });
  return { rank };
}

export function clearTrancoCacheForTesting() {
  cache.clear();
  blockedUntil = 0;
}

export function gradePopularity(domain, lookup) {
  if (!lookup) {
    return unavailable({
      id: ID,
      title: TITLE,
      summary: "The popularity ranking could not be checked right now.",
      explanation: EXPLANATION,
      data: { optional: true },
    });
  }

  const { rank } = lookup;
  const evidence = [
    { label: "Tranco rank", value: rank ? `#${rank.toLocaleString("en-US")}` : "Not ranked" },
    { label: "Domain checked", value: domain },
  ];
  const data = { optional: true, rank };

  if (rank && rank <= POPULAR_RANK) {
    return makeCheck({
      id: ID,
      title: TITLE,
      status: "pass",
      summary: `A widely visited website (#${rank.toLocaleString("en-US")} worldwide).`,
      explanation: EXPLANATION,
      evidence,
      data,
    });
  }
  if (rank && rank <= RANKED_LIMIT) {
    return makeCheck({
      id: ID,
      title: TITLE,
      status: "info",
      summary: `A moderately visited website (#${rank.toLocaleString("en-US")} worldwide).`,
      explanation: EXPLANATION,
      evidence,
      data,
    });
  }
  return makeCheck({
    id: ID,
    title: TITLE,
    findings: [
      {
        code: "low-traffic",
        label: rank
          ? `The site gets very few visitors (ranked #${rank.toLocaleString("en-US")}, outside the top 1 million)`
          : "The site is not in the ranking of the world's most visited websites",
        points: 5,
      },
    ],
    summary: rank
      ? `Very few visitors: ranked #${rank.toLocaleString("en-US")}, outside the top 1 million websites.`
      : "Not in the ranking of the world's most visited websites.",
    explanation: EXPLANATION,
    evidence,
    data,
  });
}

export async function checkPopularity(target, options) {
  const domain = target.registrableDomain;
  if (!domain) {
    // A raw IP address (or a host with no public suffix) has no place in a domain ranking.
    return unavailable({
      id: ID,
      title: TITLE,
      summary: "Popularity applies to domain names, not to raw addresses.",
      explanation: EXPLANATION,
      data: { optional: true },
    });
  }
  return gradePopularity(domain, await lookupTrancoRank(domain, options));
}
