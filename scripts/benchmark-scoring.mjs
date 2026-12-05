#!/usr/bin/env node
/**
 * Scoring benchmark: scan the reference websites in tests/benchmark/sites.json and report how each
 * group scores. Live network test, so it is NOT part of `npm test` (sites change and go offline).
 *
 *   npm run benchmark                          scan with the current scanner
 *   npm run benchmark -- --compare <lib dir>   also scan with an older copy of lib/ and show old vs new
 *   npm run benchmark -- --out results.json    save every result
 *
 * Load API keys the same way production does: node --env-file=.env.local scripts/benchmark-scoring.mjs
 *
 * Exit code 1 when a legitimate website is rated Medium or High Risk (a false positive), so the
 * benchmark can gate a deploy. Scam sites that went offline are reported, not counted as failures.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : null;
};

const CONCURRENCY = 5;
const SITE_TIMEOUT_MS = 90_000;
const LEVEL_NAMES = { safe: "Low", medium: "Medium", high: "High" };

/** hxxps://example[.]com -> https://example.com (the list is stored defanged on purpose). */
export function refang(url) {
  return url.replace(/^hxxp/i, "http").replace(/\[\.\]/g, ".");
}
const defang = (text) => String(text).replace(/^http/i, "hxxp").replace(/\./g, "[.]");

async function loadScanner(libDir) {
  const scanner = await import(pathToFileURL(path.join(libDir, "scanner", "index.js")).href);
  return scanner.scanWebsite;
}

async function scanOnce(scanWebsite, url) {
  try {
    const scan = await Promise.race([
      scanWebsite(url),
      new Promise((_, reject) => setTimeout(() => reject(new Error("benchmark timeout")), SITE_TIMEOUT_MS)),
    ]);
    const online = scan.checks.find((check) => check.id === "http")?.status;
    return {
      trust: 100 - scan.score,
      level: scan.level,
      online: online !== "unavailable",
      confidence: scan.confidence?.level || null,
      technical: scan.technical?.score ?? null,
      reasons: scan.breakdown.flatMap((item) => item.reasons.map((reason) => `${reason.code}:${reason.points}`)),
    };
  } catch (error) {
    return { error: String(error?.message || error).slice(0, 120) };
  }
}

async function pool(items, worker) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await worker(items[index], index);
        process.stderr.write(".");
      }
    }),
  );
  process.stderr.write("\n");
  return results;
}

function summarize(rows, key) {
  const groups = {};
  for (const row of rows) {
    const result = row[key];
    if (!result || result.error) continue;
    const group = (groups[row.category] ||= { sites: 0, safe: 0, medium: 0, high: 0, trustSum: 0, offline: 0 });
    group.sites += 1;
    group[result.level] += 1;
    group.trustSum += result.trust;
    if (!result.online) group.offline += 1;
  }
  return groups;
}

function printSummary(title, groups) {
  console.log(`\n${title}`);
  console.log("group        sites  Low  Medium  High  avg trust  offline");
  for (const [name, group] of Object.entries(groups)) {
    console.log(
      `${name.padEnd(12)} ${String(group.sites).padStart(5)} ${String(group.safe).padStart(4)} ${String(group.medium).padStart(7)} ${String(group.high).padStart(5)} ${String(Math.round(group.trustSum / group.sites)).padStart(10)} ${String(group.offline).padStart(8)}`,
    );
  }
}

async function main() {
  const list = JSON.parse(fs.readFileSync(path.join(root, "tests", "benchmark", "sites.json"), "utf8"));
  const sites = list.sites.map((site) => ({ ...site, url: refang(site.url) }));
  const current = await loadScanner(path.join(root, "lib"));
  const compareDir = option("--compare");
  const previous = compareDir ? await loadScanner(path.resolve(compareDir)) : null;

  console.error(`Scanning ${sites.length} websites${previous ? " with the old and the new scanner" : ""}...`);
  const rows = await pool(sites, async (site) => {
    const [newResult, oldResult] = await Promise.all([scanOnce(current, site.url), previous ? scanOnce(previous, site.url) : null]);
    return { ...site, new: newResult, old: oldResult };
  });

  console.log("\ncategory     old  new  level        conf     tech  site  |  reasons (new)");
  const order = ["legitimate", "borderline", "fake-shop", "phishing"];
  for (const category of order) {
    for (const row of rows.filter((item) => item.category === category).sort((a, b) => (a.new?.trust ?? 0) - (b.new?.trust ?? 0))) {
      const fresh = row.new;
      if (fresh.error) {
        console.log(`${category.padEnd(12)} ERROR ${defang(row.url)} ${fresh.error}`);
        continue;
      }
      const old = row.old && !row.old.error ? String(row.old.trust) : "-";
      const level = `${LEVEL_NAMES[row.old?.level] || "-"}>${LEVEL_NAMES[fresh.level]}`;
      console.log(
        `${category.padEnd(12)} ${old.padStart(3)}  ${String(fresh.trust).padStart(3)}  ${level.padEnd(12)} ${String(fresh.confidence).padEnd(8)} ${String(fresh.technical ?? "-").padStart(4)}  ${defang(row.url.replace(/^https?:\/\//, "")).slice(0, 44).padEnd(44)} | ${fresh.reasons.join(" ")}${fresh.online ? "" : "  (offline)"}`,
      );
    }
  }

  if (previous) printSummary("OLD scanner", summarize(rows, "old"));
  printSummary("NEW scanner", summarize(rows, "new"));

  const falsePositives = rows.filter((row) => row.category === "legitimate" && row.new && !row.new.error && row.new.level !== "safe");
  const scams = rows.filter((row) => (row.category === "fake-shop" || row.category === "phishing") && row.new && !row.new.error);
  const caught = scams.filter((row) => row.new.level !== "safe").length;
  console.log(`\nScam sites at Medium or High: ${caught} of ${scams.length}`);
  console.log(`Legitimate sites wrongly at Medium or High: ${falsePositives.length}${falsePositives.length ? ` (${falsePositives.map((row) => row.url).join(", ")})` : ""}`);

  const out = option("--out");
  if (out) {
    fs.writeFileSync(out, JSON.stringify(rows.map((row) => ({ ...row, url: defang(row.url) })), null, 2));
    console.log(`Saved ${rows.length} results to ${out}`);
  }
  process.exitCode = falsePositives.length > 0 ? 1 : 0;
}

await main();
