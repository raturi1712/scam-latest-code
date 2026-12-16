/**
 * Read-only audit of which website reviews may be indexed: for every record in the `domains`
 * collection, the stored `indexable` flag, what today's rule (isIndexableScan) says, and what the
 * proposed Phase 5 rules would say.
 *
 *   node --env-file=.env.local scripts/audit-indexability.mjs          a table and a summary
 *   node --env-file=.env.local scripts/audit-indexability.mjs --json   the same data as JSON
 *
 * It only reads (one query on `domains`); it never writes to Firestore and never scans a website.
 * Only public review data is printed: domain keys and scan results, never visitor or account data.
 *
 * The proposed rules come from lib/domains/review.js (indexabilityReasons) once they exist there;
 * until then the reserved-domain rule (Phase 5A) is previewed here. The signals that later rules
 * (parked domains, readable content, HTTP errors) will use are shown for information only.
 */
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import * as review from "../lib/domains/review.js";
import { URL_SHORTENERS } from "../lib/scanner/data/lists.js";

const asJson = process.argv.includes("--json");

/** Phase 5A preview, used only while lib/domains/review.js has no indexabilityReasons. */
const PREVIEW_RESERVED = ["example.com", "example.net", "example.org"];
const previewReserved = (key) => PREVIEW_RESERVED.some((domain) => key === domain || key.endsWith(`.${domain}`));
const proposedFromLib = typeof review.indexabilityReasons === "function";

function readCredentials() {
  let privateKey = (process.env.FIREBASE_ADMIN_PRIVATE_KEY || "").trim();
  if (/^(['"]).*\1$/s.test(privateKey)) privateKey = privateKey.slice(1, -1);
  privateKey = privateKey.replace(/\\n/g, "\n").replace(/\r\n/g, "\n");
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  if (!projectId || !clientEmail || !privateKey) {
    console.error("Firebase Admin credentials are missing. Run with: node --env-file=.env.local scripts/audit-indexability.mjs");
    process.exit(1);
  }
  return { projectId, clientEmail, privateKey };
}

const ran = (check) => Boolean(check) && check.status !== "unavailable" && check.status !== "skipped";

/** Why today's rule excludes a scan, mirroring isIndexableScan, for the report only. */
function baselineReasons(scan) {
  if (!scan || !Array.isArray(scan.checks)) return ["no-scan"];
  const byId = (id) => scan.checks.find((check) => check.id === id);
  const reasons = [];
  if (URL_SHORTENERS.has(scan.domain)) reasons.push("shortener");
  if (!ran(byId("dns"))) reasons.push("dns-not-run");
  if (!ran(byId("http"))) reasons.push("http-not-run");
  if (scan.checks.filter((check) => check.core && !ran(check)).length > 1) reasons.push("core-missing>1");
  return reasons;
}

function proposedReasons(key, scan) {
  if (proposedFromLib) return review.indexabilityReasons(scan, { key });
  const reasons = baselineReasons(scan);
  if (previewReserved(key)) reasons.push("reserved-domain");
  return reasons;
}

/** Signals the later Phase 5 rules will use. Shown only; not evaluated. */
function signals(scan) {
  const check = (id) => scan?.checks?.find((item) => item.id === id);
  const evidence = (id, label) => (check(id)?.evidence || []).find((item) => item.label === label)?.value ?? null;
  return {
    http: evidence("http", "Status"),
    content: check("content")?.data?.access || (check("content")?.status === "unavailable" ? "unavailable" : check("content") ? "ok" : null),
    html: evidence("content", "HTML inspected"),
    nameServers: evidence("dns", "Name servers"),
    trancoRank: check("popularity")?.data?.rank ?? null,
    ageDays: check("domain-age")?.data?.ageDays ?? null,
  };
}

initializeApp({ credential: cert(readCredentials()) });
const snapshot = await getFirestore().collection("domains").select("indexable", "status", "result").get();

const rows = snapshot.docs
  .map((doc) => {
    const data = doc.data();
    let scan = null;
    try {
      scan = JSON.parse(data.result);
    } catch {
      // An unreadable record is reported as "no-scan".
    }
    const stored = Boolean(data.indexable);
    const current = scan ? review.isIndexableScan(scan) : false;
    const reasons = proposedReasons(doc.id, scan);
    return {
      key: doc.id,
      stored,
      current,
      proposed: reasons.length === 0,
      reasons,
      status: data.status || null,
      level: scan?.level ?? null,
      version: scan?.version ?? null,
      scannedAt: scan?.scannedAt ?? null,
      signals: signals(scan),
    };
  })
  .sort((a, b) => a.key.localeCompare(b.key));

const count = (test) => rows.filter(test).length;
const summary = {
  proposedRulesFrom: proposedFromLib ? "lib/domains/review.js" : "preview in this script (Phase 5A only)",
  records: rows.length,
  storedIndexable: count((row) => row.stored),
  currentRuleIndexable: count((row) => row.current),
  proposedIndexable: count((row) => row.proposed),
  storedDiffersFromCurrentRule: rows.filter((row) => row.stored !== row.current).map((row) => row.key),
  wouldBecomeNoindex: rows.filter((row) => row.current && !row.proposed).map((row) => `${row.key} (${row.reasons.join(", ")})`),
  wouldBecomeIndexable: rows.filter((row) => !row.current && row.proposed).map((row) => row.key),
  partialScans: rows.filter((row) => row.status === "partial").map((row) => row.key),
};

if (asJson) {
  console.log(JSON.stringify({ summary, rows }, null, 2));
} else {
  const yes = (value) => (value ? "yes" : "no");
  console.table(
    rows.map((row) => ({
      domain: row.key,
      stored: yes(row.stored),
      "current rule": yes(row.current),
      proposed: yes(row.proposed),
      reasons: row.reasons.join(", ") || "-",
      status: row.status,
      level: row.level,
      http: row.signals.http,
      content: row.signals.content,
      html: row.signals.html,
    })),
  );
  console.table(rows.map((row) => ({ domain: row.key, "name servers": row.signals.nameServers, tranco: row.signals.trancoRank, "age (days)": row.signals.ageDays })));
  console.log(JSON.stringify(summary, null, 2));
}
