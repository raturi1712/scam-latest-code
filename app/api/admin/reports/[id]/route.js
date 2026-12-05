import { requireAdmin } from "@/lib/server/auth";
import { invalidateCommunityReports } from "@/lib/server/domain-reviews";
import { errorResponse, isSameOrigin, json, readJsonBody } from "@/lib/server/http";
import { isValidDocId, MODERATION_STATUSES, moderateReport } from "@/lib/server/repositories";
import { cleanText } from "@/lib/utils/validation";

/**
 * PATCH /api/admin/reports/{id}  { status?: "new" | "verified" | "rejected", held?: boolean, note?: string }
 * Records a moderator's decision and refreshes the review pages of the reported domain.
 */
export async function PATCH(request, { params }) {
  if (!isSameOrigin(request)) return errorResponse(403, "forbidden", "Cross-site requests are not allowed.");
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  const { id } = await params;
  if (!isValidDocId(id)) return errorResponse(404, "not_found", "Report not found.");
  const body = await readJsonBody(request, 4 * 1024);
  if (body.response) return body.response;
  const { status, held, note } = body.data;
  if (status !== undefined && !MODERATION_STATUSES.includes(status)) return errorResponse(400, "bad_request", "Unknown status.");
  if (held !== undefined && typeof held !== "boolean") return errorResponse(400, "bad_request", "held must be true or false.");
  if (status === undefined && held === undefined) return errorResponse(400, "bad_request", "Nothing to change.");

  try {
    const domain = await moderateReport(id, { status, held, note: note ? cleanText(note, 500) || null : null }, auth.user);
    if (!domain) return errorResponse(404, "not_found", "Report not found.");
    invalidateCommunityReports(domain);
    return json({ updated: true });
  } catch (error) {
    console.error("[admin] moderation failed:", error?.message);
    return errorResponse(500, "server_error", "The decision could not be saved.");
  }
}
