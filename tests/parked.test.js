import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkContent } from "../lib/scanner/checks/content.js";
import { pageSignals } from "../lib/scanner/checks/parked.js";
import { rescoreScan } from "../lib/scanner/index.js";
import { normalizeUrl } from "../lib/scanner/url.js";

/**
 * Phase 5C: the content check describes parked, for-sale, empty and server-default pages. The facts are
 * data only: they add no findings, change no status, summary or evidence, and never change a score.
 */

const page = (body, { status = 200, headers = {} } = {}) => ({ status, headers: { "content-type": "text/html", ...headers }, body });
const chainFor = (url, response) => ({ final: { target: normalizeUrl(url), response } });
const target = (url) => normalizeUrl(url);
const words = (count) => Array.from({ length: count }, (_, i) => `word${i}`).join(" ");

const SEDO = `<html><head><title>example-shop.com</title><script src="https://img.sedoparking.com/templates/js/main.js"></script></head>
<body><h1>example-shop.com</h1><p>This domain may be for sale!</p><a href="https://sedo.com/search/details/?domain=example-shop.com">Buy this domain</a></body></html>`;
const GODADDY = `<html><head><title>mystore.com</title><link rel="stylesheet" href="https://img1.wsimg.com/parking-lander/static/css/main.css"></head><body><div id="root"></div><script src="https://img1.wsimg.com/parking-lander/static/js/main.js"></script></body></html>`;
const FOR_SALE_ONLY = `<html><head><title>Premium domain</title></head><body><h2>The domain name coolbrand.io is for sale</h2><p>Contact us.</p></body></html>`;
const REAL_SHOP = `<html><head><title>Kuri | Lip care</title><script>window.x = "sedo dan bodis";</script></head>
<body><h1>Lip care for dark, dry lips</h1><p>Shop our new collection. Make an offer you cannot refuse to your lips.</p><p>${words(300)}</p></body></html>`;
const BROKER_BLOG = `<html><head><title>How to buy a domain</title></head><body><p>Learn how to tell if a domain is for sale and how to negotiate. ${words(200)}</p></body></html>`;

test("a parking service page gives the service, its for-sale text and both signals", () => {
  const signals = pageSignals(SEDO, target("https://example-shop.com/"));
  assert.deepEqual(signals.parkedSignals, ["parking-service", "for-sale-text"]);
  assert.equal(signals.parkingService, "Sedo");
  assert.equal(signals.defaultPage, null);
  assert.ok(signals.textLength > 0 && signals.textLength < 200);
});

test("a GoDaddy parking lander built by JavaScript is recognised from its assets", () => {
  const signals = pageSignals(GODADDY, target("https://mystore.com/"));
  assert.deepEqual(signals.parkedSignals, ["parking-service"]);
  assert.equal(signals.parkingService, "GoDaddy parking");
});

test("a for-sale message alone is one signal; a domain marketplace answering is another", () => {
  assert.deepEqual(pageSignals(FOR_SALE_ONLY, target("https://coolbrand.io/")).parkedSignals, ["for-sale-text"]);
  for (const url of ["https://dan.com/buy-domain/coolbrand.io", "https://www.afternic.com/forsale/coolbrand.io", "https://www.hugedomains.com/domain_profile.cfm?d=coolbrand.io"]) {
    assert.ok(pageSignals(FOR_SALE_ONLY, target(url)).parkedSignals.includes("marketplace-redirect"), url);
  }
});

test("real sites are not described as parked", () => {
  for (const [html, url] of [
    [REAL_SHOP, "https://kuricares.com/"],
    [BROKER_BLOG, "https://domain-guides.example-blog.org/"],
    ["<html><head><title>Sell your domains</title></head><body><p>Our marketplace lists premium names.</p></body></html>", "https://namebroker.io/"],
  ]) {
    const signals = pageSignals(html, target(url));
    assert.deepEqual(signals.parkedSignals, [], url);
    assert.equal(signals.parkingService, null, url);
  }
});

test("web server and hosting panel default pages are recognised by their title or heading", () => {
  const cases = [
    ["nginx", "<html><head><title>Welcome to nginx!</title></head><body><h1>Welcome to nginx!</h1></body></html>"],
    ["apache", "<html><head><title>Apache2 Ubuntu Default Page: It works</title></head><body></body></html>"],
    ["apache", "<html><body><h1>It works!</h1></body></html>"],
    ["iis", "<html><head><title>IIS Windows Server</title></head><body></body></html>"],
    ["cpanel", "<html><head><title>Default Web Site Page</title></head><body></body></html>"],
    ["plesk", "<html><head><title>Domain Default page</title></head><body></body></html>"],
    ["directory-listing", "<html><head><title>Index of /</title></head><body><a href='a/'>a/</a></body></html>"],
    ["coming-soon", "<html><head><title>Coming Soon</title></head><body><p>We launch soon.</p></body></html>"],
  ];
  for (const [expected, html] of cases) assert.equal(pageSignals(html, target("https://new-site.com/")).defaultPage, expected, html);
  // "Coming soon" inside an ordinary page, and a heading that only mentions nginx, are not default pages.
  assert.equal(pageSignals(`<html><head><title>Shoes</title></head><body><p>New collection coming soon</p></body></html>`, target("https://shoes.com/")).defaultPage, null);
  assert.equal(pageSignals(`<html><head><title>Configuring nginx: a guide</title></head><body></body></html>`, target("https://blog.dev/")).defaultPage, null);
});

test("visible text length ignores scripts, styles and tags", () => {
  const html = `<html><head><style>body{color:red}</style><script>var a = "${"x".repeat(5000)}";</script></head><body><p>Hello <b>world</b></p></body></html>`;
  assert.equal(pageSignals(html, target("https://a.com/")).textLength, "Hello world".length);
  assert.equal(pageSignals("", target("https://a.com/")).textLength, 0);
});

test("the content check records the facts as data only: findings, status, summary and evidence are unchanged", () => {
  // A readable for-sale page: still a plain "pass" with no findings.
  const forSale = checkContent(chainFor("https://coolbrand.io/", page(FOR_SALE_ONLY)));
  assert.deepEqual(forSale.findings, []);
  assert.equal(forSale.status, "pass");
  assert.equal(forSale.summary, "No login forms or deceptive page signals were detected.");
  assert.deepEqual(forSale.evidence.map((item) => item.label), ["Page title", "Password field", "Forms posting to other domains", "HTML inspected"]);
  assert.deepEqual(forSale.data, { access: "ok", textLength: forSale.data.textLength, parkedSignals: ["for-sale-text"], parkingService: null, defaultPage: null });

  // A parking lander that is mostly script stays "could not verify" (unavailable), as before, and now
  // also says what it is, so a later rule can tell a parked domain from a JavaScript site.
  const parked = checkContent(chainFor("https://example-shop.com/", page(SEDO)));
  assert.deepEqual(parked.findings, []);
  assert.equal(parked.status, "unavailable");
  assert.match(parked.summary, /^Could not verify: the page builds its content with JavaScript/);
  assert.deepEqual(parked.evidence.map((item) => item.label), ["What the scanner saw", "HTTP status"]);
  assert.equal(parked.data.access, "script-only");
  assert.equal(parked.data.provider, null);
  assert.deepEqual(parked.data.parkedSignals, ["parking-service", "for-sale-text"]);
  assert.equal(parked.data.parkingService, "Sedo");

  const godaddy = checkContent(chainFor("https://mystore.com/", page(GODADDY)));
  assert.equal(godaddy.status, "unavailable");
  assert.deepEqual(godaddy.data.parkedSignals, ["parking-service"]);

  // A phishing page keeps its findings and status; the new data sits beside them.
  const phish = checkContent(chainFor("https://paypal-help.example-login.com/", page(`<title>PayPal: Log in</title><form><input type="password"></form>`)));
  assert.ok(phish.findings.some((item) => item.code === "brand-login-page"));
  assert.equal(phish.status, "fail");
  assert.equal(phish.data.access, "ok");
});

test("pages the scanner could not read keep their status, access and provider; the facts are only added", () => {
  const blocked = checkContent(chainFor("https://infosys.com/", page("<html><body>Access Denied</body></html>", { status: 403 })));
  assert.equal(blocked.status, "unavailable");
  assert.deepEqual(blocked.findings, []);
  assert.equal(blocked.data.access, "blocked");
  assert.equal(blocked.data.provider, null);
  assert.deepEqual(blocked.data.parkedSignals, []);
  assert.equal(blocked.data.textLength, "Access Denied".length);
  const notHtml = checkContent(chainFor("https://files.com/a.pdf", { status: 200, headers: { "content-type": "application/pdf" }, body: "%PDF-1.7" }));
  assert.equal(notHtml.status, "info");
  assert.equal(notHtml.data, undefined);
});

test("scores and risk levels never depend on the new data", () => {
  for (const key of ["aaysanalytics.com", "cinehd.vc", "example.com", "infosys.com", "kuricares.com", "weasts.com"]) {
    const scan = JSON.parse(readFileSync(new URL(`./fixtures/review-scans/${key}.json`, import.meta.url), "utf8"));
    const before = rescoreScan(scan);
    const content = scan.checks.find((check) => check.id === "content");
    const parkedContent = { ...content, data: { ...content.data, access: content.data?.access || "ok", textLength: 0, parkedSignals: ["parking-service", "for-sale-text", "marketplace-redirect"], parkingService: "Sedo", defaultPage: "nginx" } };
    const after = rescoreScan({ ...scan, checks: scan.checks.map((check) => (check.id === "content" ? parkedContent : check)) });
    assert.equal(after.score, before.score, key);
    assert.equal(after.level, before.level, key);
  }
});
