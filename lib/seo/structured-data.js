/**
 * Schema.org (JSON-LD) nodes that describe the site itself. Every page that mentions the site or its
 * publisher uses these exact nodes, with the same @id, so search engines see one WebSite and one
 * Organization with one name, URL and logo. Only facts the site actually has: no address, social
 * profiles or contact details. Plain module (relative imports) so the tests can load it.
 */
import { SITE_NAME } from "../site.js";

/** Other ways people write the name (search engines use it to recognise the brand). */
export const SITE_ALTERNATE_NAME = "Scam Mentor";
/** The site logo: app/icon.svg, served publicly at /icon.svg. */
export const LOGO_PATH = "/icon.svg";

const origin = (siteUrl) => new URL(siteUrl).origin;
export const organizationId = (siteUrl) => `${origin(siteUrl)}/#organization`;
export const websiteId = (siteUrl) => `${origin(siteUrl)}/#website`;

export function organizationNode(siteUrl) {
  const base = origin(siteUrl);
  return {
    "@type": "Organization",
    "@id": organizationId(siteUrl),
    name: SITE_NAME,
    alternateName: SITE_ALTERNATE_NAME,
    url: `${base}/`,
    logo: { "@type": "ImageObject", "@id": `${base}/#logo`, url: `${base}${LOGO_PATH}`, contentUrl: `${base}${LOGO_PATH}`, caption: SITE_NAME },
  };
}

export function websiteNode(siteUrl) {
  return {
    "@type": "WebSite",
    "@id": websiteId(siteUrl),
    name: SITE_NAME,
    alternateName: SITE_ALTERNATE_NAME,
    url: `${origin(siteUrl)}/`,
    inLanguage: "en",
    publisher: { "@id": organizationId(siteUrl) },
  };
}

/** The homepage graph: the WebSite and the Organization behind it. */
export function homeStructuredData(siteUrl) {
  return { "@context": "https://schema.org", "@graph": [websiteNode(siteUrl), organizationNode(siteUrl)] };
}

/** JSON for a <script type="application/ld+json"> tag: "<" is escaped so no value can close the tag. */
export function jsonLd(data) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
