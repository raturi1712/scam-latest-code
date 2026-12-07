// Relative import so the tests (plain node --test, no path aliases) can load this module.
import { absoluteUrl, SITE_URL } from "../site.js";

/**
 * IndexNow (https://www.indexnow.org): tells Bing, Yandex, Seznam, Naver and the other participating
 * search engines that a page is new or changed, so they crawl it within minutes instead of waiting
 * to find it in the sitemap. One notification reaches all of them.
 *
 * The key is public by design: it is served at KEY_PATH (app/indexnow-key.txt) so the search engine
 * can confirm the site sent the notification. Set INDEXNOW_KEY (8-128 letters, digits or dashes).
 * Notifications are only sent from the production deployment, never from previews or local dev.
 */

export const KEY_PATH = "/indexnow-key.txt";
const ENDPOINT = "https://api.indexnow.org/indexnow";
const TIMEOUT_MS = 5_000;

/** The configured key, or null when it is missing or not in the format IndexNow accepts. */
export function indexNowKey(env = process.env) {
  const key = (env.INDEXNOW_KEY || "").trim();
  return /^[A-Za-z0-9-]{8,128}$/.test(key) ? key : null;
}

/** True only on the production site: Vercel previews and local dev must not announce their URLs. */
export function indexNowEnabled(env = process.env) {
  if (!indexNowKey(env)) return false;
  if (env.NODE_ENV !== "production") return false;
  return !env.VERCEL_ENV || env.VERCEL_ENV === "production";
}

/** The JSON body IndexNow expects for a list of paths on this site. */
export function indexNowPayload(paths, key, siteUrl = SITE_URL) {
  const base = new URL(siteUrl);
  return {
    host: base.host,
    key,
    keyLocation: `${base.origin}${KEY_PATH}`,
    urlList: paths.map((path) => new URL(path, base.origin).href),
  };
}

/** Announce new or changed pages (paths such as /check-website/example.com). Never throws. */
export async function submitToIndexNow(paths) {
  const list = (Array.isArray(paths) ? paths : [paths]).filter(Boolean);
  if (!list.length || !indexNowEnabled()) return { sent: false };
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(indexNowPayload(list, indexNowKey())),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // 200 and 202 both mean accepted (202: the key is still being verified).
    if (response.status !== 200 && response.status !== 202) {
      console.error(`[indexnow] ${response.status} for ${list.map((path) => absoluteUrl(path)).join(", ")}`);
    }
    return { sent: true, status: response.status };
  } catch (error) {
    console.error("[indexnow] submit failed:", error?.message);
    return { sent: false };
  }
}
