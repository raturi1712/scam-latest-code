import { createHash } from "node:crypto";
import { FieldPath, FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import {
  BURST_LIMIT,
  BURST_WINDOW_HOURS,
  DUPLICATE_WINDOW_DAYS,
  networkPrefix,
  REPORT_WINDOW_DAYS,
} from "@/lib/scanner/checks/community-reports";
import { withCurrentLevel } from "@/lib/scoring/levels";
import { evaluatePublishQuota, PUBLISH_LIMITS } from "@/lib/server/visitor-check";

const SCANS = "scans";
const REPORTS = "reports";
const DOMAINS = "domains";
const RATE_LIMITS = "rateLimits";
export const MAX_HISTORY = 200;

const SUMMARY_FIELDS = ["userId", "url", "finalUrl", "domain", "hostname", "score", "level", "levelLabel", "scannedAt"];

function toSummary(doc) {
  const data = doc.data();
  return withCurrentLevel({
    id: doc.id,
    url: data.url,
    finalUrl: data.finalUrl,
    domain: data.domain,
    hostname: data.hostname,
    score: data.score,
    level: data.level,
    levelLabel: data.levelLabel,
    scannedAt: data.scannedAt,
  });
}

/** A salted hash lets abuse be correlated without storing raw IP addresses. */
function hashIp(ip) {
  return createHash("sha256")
    .update(`${process.env.REPORT_HASH_SALT || "scamshield"}:${ip}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Store a scan. `uid` must come from a verified ID token, or be null for a visitor who is not
 * signed in. Anonymous scans have `userId: null`, so no history query, ownership check or
 * Firestore rule can ever match them: they are visible only in the Firebase console.
 */
export async function saveScan(uid, scan, { ip = "unknown" } = {}) {
  const ref = adminDb().collection(SCANS).doc();
  await ref.set({
    userId: uid || null,
    anonymous: !uid,
    ...(uid ? {} : { visitorHash: hashIp(ip) }),
    url: scan.url,
    finalUrl: scan.finalUrl,
    domain: scan.domain,
    hostname: scan.hostname,
    score: scan.score,
    level: scan.level,
    levelLabel: scan.levelLabel,
    scannedAt: scan.scannedAt,
    createdAt: FieldValue.serverTimestamp(),
    // The full report is stored as a JSON string: it is only ever read back whole,
    // and this keeps it out of Firestore's automatic indexes.
    result: JSON.stringify(scan),
  });
  return ref.id;
}

export async function listScans(uid, limit = MAX_HISTORY) {
  const snapshot = await adminDb()
    .collection(SCANS)
    .where("userId", "==", uid)
    .orderBy("createdAt", "desc")
    .limit(limit)
    .select(...SUMMARY_FIELDS)
    .get();
  return snapshot.docs.map(toSummary);
}

/**
 * Load one scan, enforcing ownership. Returns null both when the scan does not exist and
 * when it belongs to someone else, so callers cannot probe for other users' scan IDs.
 */
export async function getScan(uid, id) {
  const doc = await adminDb().collection(SCANS).doc(id).get();
  if (!doc.exists || doc.data().userId !== uid) return null;
  try {
    return withCurrentLevel({ ...JSON.parse(doc.data().result), id: doc.id });
  } catch {
    return null;
  }
}

/** Delete one scan, enforcing ownership. Returns false if it was not the caller's scan. */
export async function deleteScan(uid, id) {
  const ref = adminDb().collection(SCANS).doc(id);
  const doc = await ref.get();
  if (!doc.exists || doc.data().userId !== uid) return false;
  await ref.delete();
  return true;
}

/**
 * The id of a person's report about a domain. One document per (domain, reporter), so the same
 * person reporting the same site again finds their earlier report instead of adding a new one.
 */
export function reportDocId(domain, reporterKey) {
  return createHash("sha256").update(`${domain}|${reporterKey}`).digest("hex").slice(0, 40);
}

/**
 * Store a public suspicious-website report, once per person per site.
 *
 * Returns { id, duplicate, held }. A repeat within DUPLICATE_WINDOW_DAYS is not saved again (duplicate: true).
 * After that window the earlier report is updated with the new details and a fresh date, so a site that
 * is still active can be reported again. A moderator's "verified" or "rejected" decision is kept: a
 * rejected reporter cannot bring a rejected report back by sending it again.
 *
 * The reporter is identified by their account if signed in, otherwise by a salted hash of their IP
 * address; `networkHash` (salted hash of the /24 or /48 network) lets the score count one home or
 * office as one reporter. Raw IP addresses are never stored. `reporterVerified` is true only for a
 * signed-in account with a verified e-mail address: only those count as individuals.
 *
 * Burst protection: when the site already received BURST_LIMIT or more reports in the last
 * BURST_WINDOW_HOURS, a new report from an unverified reporter is saved with `held: true`. Held
 * reports do not change the score until a moderator verifies them.
 */
export async function saveReport(report, { uid = null, ip = "unknown", emailVerified = false } = {}) {
  const reporterHash = hashIp(ip);
  const network = networkPrefix(ip);
  const reporterVerified = Boolean(uid && emailVerified);
  const collection = adminDb().collection(REPORTS);
  const ref = collection.doc(reportDocId(report.domain, uid ? `uid:${uid}` : `ip:${reporterHash}`));

  // Recent reports about this site. A heuristic, so it is read outside the transaction; if the
  // composite index is not deployed yet the burst check is skipped, never the report.
  let recentCount = 0;
  if (!reporterVerified) {
    try {
      const recent = await collection
        .where("domain", "==", report.domain)
        .where("createdAt", ">=", Timestamp.fromMillis(Date.now() - BURST_WINDOW_HOURS * 3_600_000))
        .select()
        .limit(BURST_LIMIT)
        .get();
      recentCount = recent.size;
    } catch (error) {
      console.error("[reports] burst check unavailable:", error?.message);
    }
  }

  return adminDb().runTransaction(async (transaction) => {
    const existing = await transaction.get(ref);
    const previous = existing.exists ? existing.data() : null;
    if (previous) {
      const createdMs = typeof previous.createdAt?.toMillis === "function" ? previous.createdAt.toMillis() : 0;
      if (Date.now() - createdMs < DUPLICATE_WINDOW_DAYS * 86_400_000) return { id: ref.id, duplicate: true, held: Boolean(previous.held) };
    }

    const decided = previous?.status === "verified" || previous?.status === "rejected";
    const held = decided ? Boolean(previous.held) && previous.status !== "verified" : !reporterVerified && recentCount >= BURST_LIMIT;

    transaction.set(
      ref,
      {
        url: report.url,
        domain: report.domain,
        category: report.category,
        reason: report.reason,
        description: report.description,
        contactEmail: report.contactEmail || null,
        reporterUid: uid,
        reporterHash,
        reporterVerified,
        networkHash: network ? hashIp(`net:${network}`) : null,
        protectedSite: Boolean(report.protectedSite),
        status: decided ? previous.status : "new",
        held,
        createdAt: FieldValue.serverTimestamp(),
        ...(previous ? { firstReportedAt: previous.firstReportedAt || previous.createdAt || null } : {}),
      },
      { merge: true },
    );
    return { id: ref.id, duplicate: false, held };
  });
}

const REPORT_FIELDS = ["reporterUid", "reporterHash", "reporterVerified", "networkHash", "createdAt", "status", "held", "category", "reason"];

function toReportEntry(doc) {
  const data = doc.data();
  return {
    reporter: data.reporterUid ? `uid:${data.reporterUid}` : data.reporterHash ? `ip:${data.reporterHash}` : null,
    network: data.networkHash ? `net:${data.networkHash}` : null,
    verifiedAccount: Boolean(data.reporterVerified),
    status: data.status || "new",
    held: Boolean(data.held),
    category: data.category || null,
    reason: data.reason || null,
    createdAt: typeof data.createdAt?.toMillis === "function" ? data.createdAt.toMillis() : NaN,
  };
}

/**
 * Reports about one domain from the last REPORT_WINDOW_DAYS, newest first, for the "Community reports"
 * check and the review page. Only who reported, from which network, when, what kind of scam and why,
 * and the moderation status are read: never descriptions or contact details. Rejected and old reports
 * are filtered out by the check itself.
 *
 * Uses the (domain, createdAt) composite index. Until that index is deployed, falls back to the older
 * single-field query, so reports keep working.
 */
export async function listReportsForDomain(domain) {
  const collection = adminDb().collection(REPORTS);
  try {
    const snapshot = await collection
      .where("domain", "==", domain)
      .where("createdAt", ">=", Timestamp.fromMillis(Date.now() - REPORT_WINDOW_DAYS * 86_400_000))
      .orderBy("createdAt", "desc")
      .limit(500)
      .select(...REPORT_FIELDS)
      .get();
    return snapshot.docs.map(toReportEntry);
  } catch (error) {
    if (error?.code !== 9) throw error; // 9 = FAILED_PRECONDITION: the index is missing
    const snapshot = await collection.where("domain", "==", domain).limit(300).select(...REPORT_FIELDS).get();
    return snapshot.docs.map(toReportEntry);
  }
}

/**
 * Daily report limit per reporter that holds across all server instances (the in-memory limiter only
 * protects one instance). Counted in rateLimits/{hash}; returns true while under the limit.
 */
export async function consumeReportQuota(ip, limit) {
  const day = new Date().toISOString().slice(0, 10);
  const ref = adminDb().collection(RATE_LIMITS).doc(`report_${hashIp(ip)}_${day}`);
  return adminDb().runTransaction(async (transaction) => {
    const doc = await transaction.get(ref);
    const count = doc.exists ? Number(doc.data().count) || 0 : 0;
    if (count >= limit) return false;
    transaction.set(ref, { count: count + 1, expiresAt: Timestamp.fromMillis(Date.now() + 2 * 86_400_000) }, { merge: true });
    return true;
  });
}

/**
 * Take one of today's slots for publishing a new public review (see lib/server/visitor-check.js),
 * counted per visitor network in rateLimits/publish_{hash}_{day} and for the whole site in
 * rateLimits/publish_all_{day}, so the limits hold across all server instances. Returns
 * { allowed, reason }; both counters go up only when allowed. Throws when the database cannot be
 * reached; the caller then publishes nothing.
 */
export async function consumePublishQuota(ip, limits = PUBLISH_LIMITS) {
  const day = new Date().toISOString().slice(0, 10);
  const db = adminDb();
  // Counted per network (/24 for IPv4, /48 for IPv6), so rotating addresses within one connection's
  // range does not reset the limit; an address without a recognisable network is counted on its own.
  const visitorRef = db.collection(RATE_LIMITS).doc(`publish_${hashIp(networkPrefix(ip) || ip)}_${day}`);
  const globalRef = db.collection(RATE_LIMITS).doc(`publish_all_${day}`);
  return db.runTransaction(async (transaction) => {
    const [visitor, global] = await transaction.getAll(visitorRef, globalRef);
    const counts = {
      visitorCount: visitor.exists ? Number(visitor.data().count) || 0 : 0,
      globalCount: global.exists ? Number(global.data().count) || 0 : 0,
    };
    const result = evaluatePublishQuota(counts, limits);
    if (!result.allowed) return result;
    const expiresAt = Timestamp.fromMillis(Date.now() + 2 * 86_400_000);
    transaction.set(visitorRef, { count: counts.visitorCount + 1, expiresAt }, { merge: true });
    transaction.set(globalRef, { count: counts.globalCount + 1, expiresAt }, { merge: true });
    return result;
  });
}

/* ---------- Moderation (admin only; callers must check the admin claim) ---------- */

export const REVIEW_FILTERS = ["new", "held", "protected", "verified", "rejected"];
export const MODERATION_STATUSES = ["new", "verified", "rejected"];

/** Reports for the moderation queue, newest first. Includes the reporter's description (never shown publicly). */
export async function listReportsForReview(filter = "new", limit = 100) {
  let query = adminDb().collection(REPORTS);
  if (filter === "held") query = query.where("held", "==", true);
  else if (filter === "protected") query = query.where("protectedSite", "==", true);
  else query = query.where("status", "==", filter);
  const snapshot = await query.orderBy("createdAt", "desc").limit(limit).get();
  return snapshot.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      url: data.url,
      domain: data.domain,
      category: data.category,
      reason: data.reason,
      description: data.description || "",
      status: data.status || "new",
      held: Boolean(data.held),
      protectedSite: Boolean(data.protectedSite),
      reporterVerified: Boolean(data.reporterVerified),
      signedIn: Boolean(data.reporterUid),
      createdAt: toMillis(data.createdAt),
      moderatedAt: toMillis(data.moderatedAt),
      moderatedBy: data.moderatedBy || null,
      moderatorNote: data.moderatorNote || null,
    };
  });
}

/**
 * Apply a moderator's decision. `status` is new | verified | rejected; `held: false` releases a held
 * report. Verifying always releases the hold. Every decision is appended to `moderationLog`.
 * Returns the report's domain, or null when the report does not exist.
 */
export async function moderateReport(id, { status, held, note = null }, moderator) {
  const ref = adminDb().collection(REPORTS).doc(id);
  return adminDb().runTransaction(async (transaction) => {
    const doc = await transaction.get(ref);
    if (!doc.exists) return null;
    const nextStatus = status || doc.data().status || "new";
    const nextHeld = nextStatus === "verified" ? false : typeof held === "boolean" ? held : Boolean(doc.data().held);
    const by = moderator.email || moderator.uid;
    transaction.update(ref, {
      status: nextStatus,
      held: nextHeld,
      moderatedAt: FieldValue.serverTimestamp(),
      moderatedBy: by,
      moderatorNote: note,
      moderationLog: FieldValue.arrayUnion({ status: nextStatus, held: nextHeld, by, note, at: Timestamp.now() }),
    });
    return doc.data().domain;
  });
}

/* ---------- domains/{key}: the public review of one domain ---------- */

const toMillis = (value) => (typeof value?.toMillis === "function" ? value.toMillis() : null);

/** The saved review for a domain key, or null. `scan` is the public (already sanitized) scan. */
export async function getDomainRecord(key) {
  const doc = await adminDb().collection(DOMAINS).doc(key).get();
  if (!doc.exists) return null;
  const data = doc.data();
  let scan;
  try {
    scan = withCurrentLevel(JSON.parse(data.result));
  } catch {
    return null;
  }
  return {
    key,
    scan,
    indexable: Boolean(data.indexable),
    status: data.status || "partial",
    firstSeenAt: toMillis(data.firstSeenAt),
    searchCount: Number(data.searchCount) || 0,
  };
}

/**
 * Save the latest public scan of a domain. `scan` must already be the public version (see
 * lib/domains/review.js toPublicScan). Returns { created, wasIndexable, becameIndexable }.
 */
export async function saveDomainRecord(key, scan, { indexable, indexReasons = [], status }) {
  const ref = adminDb().collection(DOMAINS).doc(key);
  return adminDb().runTransaction(async (transaction) => {
    const existing = await transaction.get(ref);
    const wasIndexable = existing.exists && Boolean(existing.data().indexable);
    transaction.set(
      ref,
      {
        key,
        hostname: scan.hostname,
        domain: scan.domain,
        score: scan.score,
        level: scan.level,
        levelLabel: scan.levelLabel,
        scannedAt: scan.scannedAt,
        version: scan.version,
        status,
        indexable: Boolean(indexable),
        // Why the review is not indexable (see lib/domains/review.js indexabilityReasons); empty when it is.
        indexReasons: Array.isArray(indexReasons) ? indexReasons.map(String) : [],
        result: JSON.stringify(scan),
        updatedAt: FieldValue.serverTimestamp(),
        lastSearchedAt: FieldValue.serverTimestamp(),
        searchCount: FieldValue.increment(1),
        ...(existing.exists ? {} : { firstSeenAt: FieldValue.serverTimestamp() }),
      },
      { merge: true },
    );
    return { created: !existing.exists, wasIndexable, becameIndexable: Boolean(indexable) && !wasIndexable };
  });
}

/** Record that a saved review was served to a visitor's search. */
export async function touchDomainRecord(key) {
  await adminDb()
    .collection(DOMAINS)
    .doc(key)
    .update({ lastSearchedAt: FieldValue.serverTimestamp(), searchCount: FieldValue.increment(1) });
}

export async function countIndexableDomains() {
  const snapshot = await adminDb().collection(DOMAINS).where("indexable", "==", true).count().get();
  return snapshot.data().count;
}

/**
 * Every indexable review key with its scan date, in a stable order (first seen first, then key), for
 * the XML sitemaps. Read in batches with a cursor, so no document is billed twice.
 */
export async function listAllIndexableDomains({ batchSize = 5_000 } = {}) {
  const base = adminDb()
    .collection(DOMAINS)
    .where("indexable", "==", true)
    .orderBy("firstSeenAt", "asc")
    .orderBy(FieldPath.documentId(), "asc")
    .select("scannedAt", "firstSeenAt")
    .limit(batchSize);
  const domains = [];
  let last = null;
  for (;;) {
    const snapshot = await (last ? base.startAfter(last) : base).get();
    for (const doc of snapshot.docs) domains.push({ key: doc.id, scannedAt: doc.data().scannedAt || null });
    if (snapshot.size < batchSize) return domains;
    last = snapshot.docs.at(-1);
  }
}

/** The most recently checked indexable domains, for the public "recently checked" list. */
export async function listRecentDomains(limit = 48) {
  const snapshot = await adminDb()
    .collection(DOMAINS)
    .where("indexable", "==", true)
    .orderBy("scannedAt", "desc")
    .limit(limit)
    .select("key", "hostname", "score", "level", "scannedAt")
    .get();
  return snapshot.docs.map((doc) => {
    const data = doc.data();
    return withCurrentLevel({ key: doc.id, hostname: data.hostname || doc.id, score: data.score, level: data.level, scannedAt: data.scannedAt });
  });
}

export function isValidDocId(id) {
  return typeof id === "string" && /^[A-Za-z0-9]{10,40}$/.test(id);
}

/** One page of indexable domains in A–Z order of their key, for the public "all website reviews" list. */
export async function listIndexableDomainsAlphabetical({ offset = 0, limit = 500 } = {}) {
  const snapshot = await adminDb()
    .collection(DOMAINS)
    .where("indexable", "==", true)
    .orderBy(FieldPath.documentId(), "asc")
    .offset(offset)
    .limit(limit)
    .select("score", "level")
    .get();
  return snapshot.docs.map((doc) => {
    const data = doc.data();
    return withCurrentLevel({ key: doc.id, score: data.score, level: data.level });
  });
}
