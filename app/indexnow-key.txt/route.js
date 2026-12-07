import { indexNowKey } from "@/lib/server/indexnow";

/** /indexnow-key.txt: the IndexNow key, which search engines fetch to confirm our notifications (see lib/server/indexnow.js). */
export async function GET() {
  const key = indexNowKey();
  if (!key) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(key, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" },
  });
}
