import { after } from "next/server";
import { isAdminConfigured } from "@/lib/firebase/admin";
import { domainKeyFromTarget, isFreshReview, isRootTarget, MIN_RESCAN_MS, reviewAgeMs, reviewPath } from "@/lib/domains/review";
import { scanWebsite, ScanInputError, SCAN_VERSION, withCommunityReports } from "@/lib/scanner";
import { normalizeUrl } from "@/lib/scanner/url";
import { getRequestUser } from "@/lib/server/auth";
import { buildReviewInBackground, once, saveDomainReview } from "@/lib/server/domain-reviews";
import { errorResponse, isSameOrigin, json, readJsonBody, tooManyRequests } from "@/lib/server/http";
import { clientIp, LIMITS, rateLimitAll } from "@/lib/server/rate-limit";
import { consumePublishQuota, getDomainRecord, listReportsForDomain, saveScan, touchDomainRecord } from "@/lib/server/repositories";
import { decidePublish, PUBLISH_LIMITS, verifyVisitorOrigin } from "@/lib/server/visitor-check";

// Runs on the default Node.js runtime: the scanner needs Node APIs (dns, tls, net).
export const maxDuration = 45;

/**
 * Scan a website.
 *
 * Body: { url, fresh?, stream? }. A search for a bare domain that was checked recently returns the saved
 * review instead of scanning again (`cached: true`); `fresh: true` (the Rescan button) skips that
 * unless the saved review is only minutes old. A bare-domain scan becomes the domain's public review at
 * `reviewPath` when the visitor passes lib/server/visitor-check.js (same-origin request; a new review also
 * needs a daily slot); otherwise it is scanned and saved to history only. A deep link is always scanned
 * as given and is never published.
 */
export async function POST(request) {
  if (!isSameOrigin(request)) {
    return errorResponse(403, "forbidden", "Cross-site requests are not allowed.");
  }

  const ip = clientIp(request);
  const { user, status } = await getRequestUser(request);
  if (status === "invalid") {
    return errorResponse(401, "unauthorized", "Your session has expired. Please sign in again.");
  }

  const limited = rateLimitAll([
    [`scan:burst:${ip}`, LIMITS.scanBurst],
    [`scan:hour:${ip}`, LIMITS.scanHourly],
    ...(user ? [[`scan:burst:uid:${user.uid}`, LIMITS.scanBurst]] : []),
  ]);
  if (!limited.allowed) return tooManyRequests(limited.retryAfterSeconds);

  const body = await readJsonBody(request, 4 * 1024);
  if (body.response) return body.response;
  if (typeof body.data.url !== "string") {
    return errorResponse(400, "invalid_url", "Enter a website address to scan.");
  }
  const fresh = body.data.fresh === true;
  // Whether this request may publish a public review (it may always scan).
  const verification = verifyVisitorOrigin(request.headers);

  let target;
  try {
    target = normalizeUrl(body.data.url);
  } catch (error) {
    if (error instanceof ScanInputError) return errorResponse(400, error.code, error.message);
    return errorResponse(400, "invalid_url", "That does not look like a valid website address.");
  }

  const persist = isAdminConfigured();
  const reportLookup = persist ? listReportsForDomain : undefined;
  const key = domainKeyFromTarget(target);
  const root = Boolean(key) && isRootTarget(target);

  // 1. A recent saved review of this domain: show it instead of scanning again.
  let record = null;
  if (persist && key) {
    try {
      record = await getDomainRecord(key);
    } catch (error) {
      console.error("[scan] could not read the saved review:", error?.message);
    }
  }
  if (root && record) {
    const reusable = fresh ? reviewAgeMs(record.scan) < MIN_RESCAN_MS : isFreshReview(record.scan, { version: SCAN_VERSION });
    if (reusable) {
      const scan = await withCommunityReports(record.scan, reportLookup);
      after(() => touchDomainRecord(key).catch((error) => console.error("[scan] touch failed:", error?.message)));
      const id = await saveHistory(user, scan, ip);
      return json({ scan: { ...scan, id }, saved: Boolean(id), cached: true, reviewPath: reviewPath(key) });
    }
  }

  // 2. Scan and publish. With `stream: true` each check is sent as soon as it finishes (NDJSON);
  //    otherwise the response is the single JSON document it has always been.
  const run = (onCheck) => scanAndPublish({ url: body.data.url, key, root, record, persist, reportLookup, user, ip, verification, onCheck });
  if (body.data.stream !== true) {
    const outcome = await run();
    return outcome.error ? errorResponse(outcome.error.status, outcome.error.code, outcome.error.message) : json(outcome.payload);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      const outcome = await run((check) => send({ type: "check", check }));
      send(outcome.error ? { type: "error", error: { code: outcome.error.code, message: outcome.error.message } } : { type: "result", ...outcome.payload });
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}

/**
 * Run the scan, publish a bare-domain result as the domain's review and save history.
 * Returns { payload } or { error: { status, code, message } }; never throws.
 */
async function scanAndPublish({ url, key, root, record, persist, reportLookup, user, ip, verification, onCheck }) {
  // Concurrent searches for the same bare domain share one scan (a visitor who joins a running scan
  // gets the result without the progress events).
  let scan;
  try {
    scan = await once(root ? `root:${key}` : null, () => scanWebsite(url, { reportLookup, onCheck }));
  } catch (error) {
    if (error instanceof ScanInputError) return { error: { status: 400, code: error.code, message: error.message } };
    console.error("[scan] unexpected failure:", error?.message);
    return { error: { status: 500, code: "scan_failed", message: "The scan could not be completed. Please try again." } };
  }

  // A verified bare-domain scan becomes the domain's review (a new one within the daily limits). A deep
  // link is never published; if its domain has no review yet and the visitor is verified, the bare
  // domain is scanned in the background. An unverified scan is returned and saved to history only.
  const consumeQuota = () => consumePublishQuota(ip, PUBLISH_LIMITS);
  let path = record ? reviewPath(key) : null;
  if (persist && root) {
    const decision = await decidePublish({ verification, isNewReview: !record, consumeQuota });
    if (decision.publish) {
      try {
        await saveDomainReview(key, scan);
        path = reviewPath(key);
      } catch (error) {
        console.error("[scan] could not save the domain review:", error?.message);
      }
    } else if (decision.reason === "verification-unavailable") {
      console.error("[scan] publish limits could not be checked; the review was not published");
    }
  } else if (persist && key && !record && verification.verified) {
    after(() => buildReviewInBackground(key, { consumeQuota }));
  }

  const id = await saveHistory(user, scan, ip);
  return { payload: { scan: { ...scan, id }, saved: Boolean(id), cached: false, reviewPath: path } };
}

/**
 * Persist the scan in the history collection. Signed-in scans are saved before responding, because the
 * app opens them by id; anonymous scans have no id to return, so they are saved after the response.
 * A storage failure never loses the result.
 */
async function saveHistory(user, scan, ip) {
  if (!isAdminConfigured()) return null;
  if (!user) {
    after(() => saveScan(null, scan, { ip }).catch((error) => console.error("[scan] could not save scan:", error?.message)));
    return null;
  }
  try {
    return await saveScan(user.uid, scan, { ip });
  } catch (error) {
    console.error("[scan] could not save scan:", error?.message);
    return null;
  }
}
