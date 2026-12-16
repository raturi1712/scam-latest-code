import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { after } from "next/server";
import { isAdminConfigured } from "@/lib/firebase/admin";
import { indexabilityReasons, reviewPath, reviewStatus, toPublicScan } from "@/lib/domains/review";
import { submitToIndexNow } from "@/lib/server/indexnow";
import { sitemapChanged } from "@/lib/seo/sitemap-xml";
import { scanWebsite, withCommunityReports } from "@/lib/scanner";
import { summarizeCommunity } from "@/lib/scanner/checks/community-reports";
import { getDomainRecord, listReportsForDomain, saveDomainRecord } from "@/lib/server/repositories";
import { decidePublish } from "@/lib/server/visitor-check";

/**
 * Server side of the public review pages: saving a domain's latest scan, reading it back (cached
 * for the page), and keeping the page and the sitemap fresh through cache tags.
 */

export const domainTag = (key) => `domain:${key}`;
/** Reports are stored per registrable domain (see app/api/reports), which can cover several review pages. */
export const reportsTag = (domain) => `reports:${domain}`;
export const SITEMAP_TAG = "sitemap";

/** Scans of the same domain that are running right now in this server instance, so concurrent searches share one scan. */
const inflight = new Map();

/** Run `run` once per key at a time; callers that arrive while it runs get the same promise. */
export function once(key, run) {
  if (!key) return run();
  const running = inflight.get(key);
  if (running) return running;
  const promise = Promise.resolve()
    .then(run)
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

/** Make the review page and, when needed, the sitemap show the new data on their next request. */
function invalidate(key, { sitemap = false } = {}) {
  try {
    revalidateTag(domainTag(key), { expire: 0 });
    if (sitemap) revalidateTag(SITEMAP_TAG, "max");
  } catch (error) {
    console.error("[domain-reviews] revalidate failed:", error?.message);
  }
}

/**
 * Store a bare-domain scan as the domain's public review, with whether it may be indexed and, when it
 * may not, why (indexReasons). Returns { indexable }.
 */
export async function saveDomainReview(key, scan) {
  const publicScan = toPublicScan(scan);
  const indexReasons = indexabilityReasons(publicScan, { key });
  const indexable = indexReasons.length === 0;
  const result = await saveDomainRecord(key, publicScan, { indexable, indexReasons, status: reviewStatus(publicScan) });
  invalidate(key, { sitemap: sitemapChanged({ indexable, wasIndexable: result.wasIndexable }) });
  // A page that just became indexable is announced to Bing and the other IndexNow engines after the response.
  if (result.becameIndexable) {
    const announce = () => submitToIndexNow([reviewPath(key), "/check-website"]);
    try {
      after(announce);
    } catch {
      announce(); // outside a request (after() unavailable): send now, it never throws
    }
  }
  return { indexable };
}

/** Call after a report about `domain` is saved or moderated, so its review pages recount the reports. */
export function invalidateCommunityReports(domain) {
  try {
    revalidateTag(reportsTag(domain), { expire: 0 });
  } catch (error) {
    console.error("[domain-reviews] revalidate failed:", error?.message);
  }
}

/**
 * A verified visitor scanned a deep link on a domain that has no review yet: scan the bare domain once
 * in the background and save it, so the domain gets its public page without publishing the visitor's
 * link. A new public review needs a daily slot from `consumeQuota` (see lib/server/visitor-check.js),
 * taken only once it is known that the domain has no review; without one nothing is scanned or saved.
 */
export async function buildReviewInBackground(key, { consumeQuota } = {}) {
  try {
    await once(`root:${key}`, async () => {
      if (await getDomainRecord(key)) return;
      const decision = await decidePublish({ verification: { verified: true }, isNewReview: true, consumeQuota });
      if (!decision.publish) return;
      const scan = await scanWebsite(`https://${key}/`, { reportLookup: listReportsForDomain });
      await saveDomainReview(key, scan);
    });
  } catch (error) {
    console.error("[domain-reviews] background review failed:", error?.message);
  }
}

/**
 * The review shown on /check-website/{key}: the saved public scan with the community reports
 * recounted as they are now, plus the public summary of those reports. Cached per domain;
 * saveDomainReview and new or moderated reports invalidate it. Returns null when the domain has no review yet.
 */
export async function getDomainReview(key) {
  "use cache";
  cacheTag(domainTag(key));
  cacheLife("hours");

  if (!isAdminConfigured()) return null;
  const record = await getDomainRecord(key);
  if (!record) return null;
  cacheTag(reportsTag(record.scan.domain));

  // One query serves both the score and the public summary. If it fails, the saved scan is shown as is.
  let reports = null;
  try {
    reports = await listReportsForDomain(record.scan.domain);
  } catch (error) {
    console.error("[domain-reviews] reports lookup failed:", error?.message);
  }
  const scan = reports ? await withCommunityReports(record.scan, async () => reports) : record.scan;
  return {
    key,
    scan,
    community: reports ? summarizeCommunity(reports) : null,
    indexable: record.indexable,
    status: record.status,
    firstSeenAt: record.firstSeenAt,
  };
}
