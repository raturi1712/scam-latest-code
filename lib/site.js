/**
 * Public identity of the site, used for SEO metadata, canonical URLs, sitemaps and structured data.
 * Safe to import from server and client code.
 */
export const SITE_NAME = "ScamMentor";

/** Absolute origin of the production site, without a trailing slash. Set NEXT_PUBLIC_SITE_URL per deployment. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.scammentor.com").replace(/\/+$/, "");

export function absoluteUrl(path = "/") {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
