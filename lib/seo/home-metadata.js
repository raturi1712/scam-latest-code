/**
 * Page-level metadata for the homepage, merged by Next.js with the root layout's metadata (title,
 * description, Open Graph). Only the canonical URL is set here. Plain module (relative import) so the
 * tests can load it.
 */
import { SITE_URL } from "../site.js";

/**
 * The homepage's canonical address: the https www origin. Next.js writes a root URL without its trailing
 * slash (<link rel="canonical" href="https://www.scammentor.com"/>), which is the same address as
 * https://www.scammentor.com/ under the URL standard; search engines treat the two as identical.
 */
export const HOME_CANONICAL_URL = `${new URL(SITE_URL).origin}/`;

export const homeMetadata = {
  alternates: { canonical: HOME_CANONICAL_URL },
};
