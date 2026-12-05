import { parse as parseDomain } from "tldts";

/**
 * Pages published on shared hosting platforms (site-name.netlify.app, user.github.io, sites.google.com/view/x).
 *
 * Anyone can publish such a page in minutes, so the platform's own domain age, popularity and brand
 * say nothing about the page. Most platforms are in the "private" section of the Public Suffix List;
 * a few common ones are not, and are listed here. Path-based platforms host many sites on one hostname.
 */

/** Registrable domains whose subdomains are user sites, but which the Public Suffix List does not mark as such. */
export const EXTRA_HOSTING_DOMAINS = new Set([
  "godaddysites.com", "craftum.io", "freepage.cc", "weebly.com", "weeblysite.com", "wordpress.com", "glitch.me",
  "000webhostapp.com", "jimdosite.com", "jimdofree.com", "mystrikingly.com", "site123.me", "yolasite.com",
  "webnode.page", "tilda.ws", "ukit.me", "wixstudio.io", "ionoscloud.com", "squarespace.com", "mozellosite.com",
  "webflow.io", "wasmer.app", "typedream.app", "codeanyapp.com", "gitbook.io", "web.app", "firebaseapp.com",
]);

/** Hostnames that publish many unrelated user sites or documents under their paths. */
export const PATH_HOSTING_HOSTS = new Map([
  ["sites.google.com", "Google Sites"],
  ["docs.google.com", "Google Docs and Forms"],
  ["storage.googleapis.com", "Google Cloud Storage"],
  ["firebasestorage.googleapis.com", "Firebase Storage"],
  ["forms.office.com", "Microsoft Forms"],
]);

/**
 * Describe the hosting platform of a hostname, or null for an ordinary domain.
 * Returns { platform, site, kind } where `site` is the part that identifies this user's site.
 */
export function detectHosting(hostname, pathname = "/") {
  const host = String(hostname || "").toLowerCase();
  if (!host) return null;

  if (PATH_HOSTING_HOSTS.has(host)) {
    const segments = String(pathname || "/").split("/").filter(Boolean).slice(0, 2);
    return { platform: host, name: PATH_HOSTING_HOSTS.get(host), site: [host, ...segments].join("/"), kind: "path" };
  }

  const priv = parseDomain(host, { allowPrivateDomains: true });
  if (priv.isPrivate && priv.domain && priv.publicSuffix && host !== priv.publicSuffix) {
    return { platform: priv.publicSuffix, name: priv.publicSuffix, site: priv.domain, kind: "subdomain" };
  }

  const icann = parseDomain(host, { allowPrivateDomains: false });
  const sub = icann.subdomain || "";
  if (icann.domain && EXTRA_HOSTING_DOMAINS.has(icann.domain) && sub && sub !== "www") {
    const label = sub.split(".").pop();
    return { platform: icann.domain, name: icann.domain, site: `${label}.${icann.domain}`, kind: "subdomain" };
  }
  return null;
}

/** The identity of the site a target belongs to: the user's own site on a platform, else the registrable domain. */
export function siteKey(target) {
  return target?.hosting?.site || target?.registrableDomain || target?.hostname || null;
}
