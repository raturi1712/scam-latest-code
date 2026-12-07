import { NextResponse } from "next/server";
import { domainKeyFromParam, reviewPath } from "@/lib/domains/review";

/**
 * Review page URLs, before rendering:
 * - a valid domain written another way (WWW.Example.COM, a Unicode name, a trailing dot) gets a
 *   permanent redirect to its one canonical address, so search engines see a single URL per domain;
 * - anything that is not a valid public domain gets a real 404 status (a not-found page rendered later
 *   inside a streaming boundary would otherwise be sent with status 200).
 */
export function proxy(request) {
  const { pathname } = request.nextUrl;

  // A path ending in "/": next.config.mjs turns off Next.js's own redirect for these, so that old pages of
  // the previous site (/some-old-post/) match their redirect in next.config.mjs directly. Any other path
  // loses the slash here, as Next.js would do: 308, query kept. (A plain URL is used because nextUrl
  // would put the slash back.)
  if (pathname.length > 1 && pathname.endsWith("/")) {
    const url = new URL(request.url);
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return NextResponse.redirect(url, 308);
  }

  const parts = pathname.split("/");
  // /check-website/all/{n}: pages of the A–Z list. Only whole numbers from 2 up exist (page 1 is /check-website).
  if (parts[2] === "all" && parts.length === 4) {
    return /^[1-9]\d{0,5}$/.test(parts[3]) && Number(parts[3]) >= 2 ? NextResponse.next() : notFoundPage();
  }

  const segment = parts[2] || "";
  const key = domainKeyFromParam(segment);

  if (!key) {
    return notFoundPage();
  }

  if (segment !== key || request.nextUrl.search) {
    const url = request.nextUrl.clone();
    url.pathname = reviewPath(key);
    url.search = "";
    return NextResponse.redirect(url, 308);
  }

  return NextResponse.next();
}

/** Next.js ignores a custom status on rewrites, so the 404 page is answered here directly. */
function notFoundPage() {
  return new NextResponse(NOT_A_DOMAIN_PAGE, {
    status: 404,
    headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex", "Cache-Control": "public, max-age=3600" },
  });
}

const NOT_A_DOMAIN_PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Not a valid website address | ScamMentor</title>
<style>body{font-family:system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f8fafc;color:#0f172a}
main{max-width:28rem;padding:2rem;text-align:center}a{color:#2563eb;font-weight:600}</style></head>
<body><main><p>Error 404</p><h1>That is not a valid website address</h1>
<p>Website reviews exist for public domain names such as example.com.</p>
<p><a href="/check-website">Browse website reviews</a> or <a href="/check">check a website</a>.</p></main></body></html>`;

export const config = {
  matcher: [
    "/check-website/:domain",
    "/check-website/all/:page",
    // Any path ending in "/" except the root and Next.js internals (see the top of proxy()).
    "/((?!_next/).+/)",
  ],
};
