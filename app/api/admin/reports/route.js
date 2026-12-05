import { requireAdmin } from "@/lib/server/auth";
import { errorResponse, json } from "@/lib/server/http";
import { listReportsForReview, REVIEW_FILTERS } from "@/lib/server/repositories";

/** GET /api/admin/reports?filter=new|held|protected|verified|rejected: the moderation queue. */
export async function GET(request) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const filter = new URL(request.url).searchParams.get("filter") || "new";
  if (!REVIEW_FILTERS.includes(filter)) return errorResponse(400, "bad_request", "Unknown filter.");
  try {
    return json({ reports: await listReportsForReview(filter) });
  } catch (error) {
    console.error("[admin] list failed:", error?.message);
    const missingIndex = error?.code === 9;
    return errorResponse(
      500,
      missingIndex ? "index_missing" : "server_error",
      missingIndex ? "A Firestore index is missing. Deploy firestore.indexes.json, then try again." : "Reports could not be loaded.",
    );
  }
}
