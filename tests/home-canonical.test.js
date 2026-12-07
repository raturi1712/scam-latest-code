import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { HOME_CANONICAL_URL, homeMetadata } from "../lib/seo/home-metadata.js";

const CANONICAL = "https://www.scammentor.com/";

test("the homepage canonical URL is the https www address with a trailing slash", () => {
  assert.equal(HOME_CANONICAL_URL, CANONICAL);
  assert.deepEqual(homeMetadata, { alternates: { canonical: CANONICAL } });
});

test("homepage metadata sets only the canonical, so the layout's title and Open Graph stay as they are", () => {
  assert.deepEqual(Object.keys(homeMetadata), ["alternates"]);
  assert.deepEqual(Object.keys(homeMetadata.alternates), ["canonical"]);
});

// The prerendered homepage from `next build`. Without a build (a fresh checkout) this check is skipped.
const BUILT_HOME = new URL("../.next/server/app/index.html", import.meta.url);

test("the built homepage has exactly one canonical tag, pointing to the www address", { skip: !existsSync(BUILT_HOME) && "no production build" }, () => {
  const html = readFileSync(BUILT_HOME, "utf8");
  const canonicals = html.match(/<link rel="canonical"[^>]*>/g) || [];
  assert.equal(canonicals.length, 1, `found ${canonicals.length} canonical tags`);
  // Next.js writes a root URL as its origin, without the trailing slash: the same address.
  assert.equal(canonicals[0], '<link rel="canonical" href="https://www.scammentor.com"/>');
  assert.equal(new URL("https://www.scammentor.com").href, CANONICAL);
});
