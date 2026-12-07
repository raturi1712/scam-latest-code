import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import { LEGAL_LINKS, LEGAL_PAGE, LEGAL_PAGES, legalMetadata, pageLinks, parseLinks } from "../lib/legal/content.js";
import { legacyRedirects } from "../lib/seo/legacy-redirects.js";
import { buildSitemaps } from "../lib/seo/sitemap-xml.js";

const SITE = "https://www.scammentor.com";
const PATHS = ["/privacy-policy", "/terms-and-conditions", "/disclaimer"];
const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

/** Every page route of the app, from the app/ folder (route groups such as (marketing) do not appear in URLs). */
function appRoutes() {
  const routes = new Set();
  const walk = (dir, prefix) => {
    for (const name of readdirSync(dir)) {
      const full = new URL(`${name}/`, dir);
      if (name === "page.js" || name === "page.jsx") routes.add(prefix || "/");
      else if (statSync(full).isDirectory() && !name.startsWith("[")) walk(full, name.startsWith("(") ? prefix : `${prefix}/${name}`);
    }
  };
  walk(new URL("app/", root), "");
  return routes;
}

test("the three legal pages exist at their addresses", () => {
  assert.deepEqual(
    LEGAL_PAGES.map((page) => page.path),
    PATHS,
  );
  for (const path of PATHS) assert.ok(appRoutes().has(path), `no page file for ${path}`);
});

test("each page has its own title and description, a self-referencing canonical and Open Graph data, and is indexable", () => {
  const titles = new Set();
  const descriptions = new Set();
  for (const page of LEGAL_PAGES) {
    const meta = legalMetadata(page);
    assert.equal(meta.alternates.canonical, page.path);
    assert.equal(meta.openGraph.url, page.path);
    assert.equal(meta.openGraph.siteName, "ScamMentor");
    assert.equal(meta.openGraph.title, `${page.title} | ScamMentor`);
    assert.equal(meta.openGraph.description, page.description);
    assert.deepEqual(meta.robots, { index: true, follow: true });
    assert.ok(page.description.length >= 70 && page.description.length <= 170, `${page.path} description length ${page.description.length}`);
    titles.add(meta.title);
    descriptions.add(meta.description);
  }
  assert.equal(titles.size, 3, "titles must be unique");
  assert.equal(descriptions.size, 3, "descriptions must be unique");
});

test("each page file uses its own content and metadata", () => {
  const files = { "/privacy-policy": "privacy", "/terms-and-conditions": "terms", "/disclaimer": "disclaimer" };
  for (const [path, key] of Object.entries(files)) {
    const source = read(`app/(marketing)${path}/page.js`);
    assert.ok(source.includes(`legalMetadata(LEGAL_PAGE.${key})`), path);
    assert.ok(source.includes(`<LegalPage page={LEGAL_PAGE.${key}} />`), path);
    assert.equal(LEGAL_PAGE[key].path, path);
  }
});

test("all three pages are in the static sitemap", () => {
  const locs = buildSitemaps({ domains: [], reviewPath: (key) => `/check-website/${key}`, siteUrl: SITE }).staticEntries.map((entry) => entry.loc);
  for (const path of PATHS) assert.ok(locs.includes(`${SITE}${path}`), path);
});

test("the footer has a Legal section linking to all three pages", () => {
  assert.deepEqual(LEGAL_LINKS, [
    { href: "/privacy-policy", label: "Privacy Policy" },
    { href: "/terms-and-conditions", label: "Terms & Conditions" },
    { href: "/disclaimer", label: "Disclaimer" },
  ]);
  const footer = read("components/layout/SiteFooter.jsx");
  assert.match(footer, /title: "Legal",\s*links: LEGAL_LINKS/);
});

test("no redirect sends the new legal pages anywhere else, and the old terms page goes to the new one", () => {
  const matches = (source, path) => {
    const base = source.replace(/\/:rest\*$/, "");
    return path === base || path.startsWith(`${base}/`);
  };
  for (const path of PATHS) {
    const conflict = legacyRedirects().find((rule) => matches(rule.source, path));
    assert.equal(conflict, undefined, `${path} is redirected to ${conflict?.destination}`);
  }
  const oldTerms = legacyRedirects().find((rule) => matches(rule.source, "/terms-conditions"));
  assert.equal(oldTerms?.destination, "/terms-and-conditions");
  assert.equal(oldTerms?.permanent, true);
});

test("every internal link in the legal pages points to an existing page", () => {
  const routes = appRoutes();
  for (const page of LEGAL_PAGES) {
    const links = pageLinks(page);
    for (const href of links) {
      assert.ok(href.startsWith("/"), `${page.path}: external or relative link ${href}`);
      assert.ok(routes.has(href.split("#")[0]), `${page.path}: broken link ${href}`);
    }
  }
  assert.ok(pageLinks(LEGAL_PAGE.privacy).includes("/contact-us"), "the privacy policy says how to contact us");
});

test("section ids are unique within each page (the page index links to them)", () => {
  for (const page of LEGAL_PAGES) {
    const ids = page.sections.map((section) => section.id);
    assert.equal(new Set(ids).size, ids.length, page.path);
    for (const id of ids) assert.match(id, /^[a-z0-9-]+$/);
  }
});

test("link parsing keeps the text around links", () => {
  assert.deepEqual(parseLinks("See [our page](/x) now."), ["See ", { label: "our page", href: "/x" }, " now."]);
  assert.deepEqual(parseLinks("No links."), ["No links."]);
});

test("the pages state no invented company details", () => {
  const text = JSON.stringify(LEGAL_PAGES);
  for (const pattern of [/\b(Pvt|Private Limited|LLC|Inc\.|Ltd)\b/i, /\b(ISO ?27001|SOC ?2|GDPR[- ]certified)\b/i, /@[a-z0-9-]+\.[a-z]+/i, /\+\d{6,}/]) {
    assert.doesNotMatch(text, pattern);
  }
});

test("the layout uses theme colours only, so light and dark mode both work", () => {
  const source = read("components/legal/LegalPage.jsx");
  assert.doesNotMatch(source, /#[0-9a-f]{3,8}\b/i, "no hard-coded hex colours");
  assert.doesNotMatch(source, /\b(bg|text|border)-(white|black|slate|gray|zinc|neutral|stone)\b/, "no fixed palette colours");
});

test("the layout adapts to small screens: one column by default, two from the lg breakpoint", () => {
  const source = read("components/legal/LegalPage.jsx");
  assert.match(source, /grid items-start gap-8 lg:grid-cols-\[15rem_minmax\(0,1fr\)\]/);
  assert.match(source, /lg:sticky/, "the page index is only sticky beside the text on large screens");
  assert.match(source, /min-w-0/, "long words cannot push the text column wider than the screen");
});

// Built pages from `next build` (skipped without a build).
for (const path of PATHS) {
  const file = new URL(`.next/server/app${path}.html`, root);
  test(`the built ${path} page has one canonical, its own title and the footer links`, { skip: !existsSync(file) && "no production build" }, () => {
    const html = readFileSync(file, "utf8");
    const canonicals = html.match(/<link rel="canonical"[^>]*>/g) || [];
    assert.deepEqual(canonicals, [`<link rel="canonical" href="${SITE}${path}"/>`]);
    const page = LEGAL_PAGES.find((p) => p.path === path);
    assert.ok(html.includes(`<title>${page.title} | ScamMentor</title>`));
    assert.ok(html.includes('<meta name="robots" content="index, follow"/>'));
    assert.equal((html.match(/<h1[ >]/g) || []).length, 1, "exactly one h1");
    for (const other of PATHS) assert.ok(html.includes(`href="${other}"`), `footer link ${other}`);
  });
}
