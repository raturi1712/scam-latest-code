import { followRedirects, headerValue, withTimeout } from "../safe-request.js";
import { normalizeUrl } from "../url.js";
import { assessPageAccess } from "./page-access.js";
import { makeCheck, unavailable } from "./check.js";

/**
 * Fake online shop signals, read from the page's HTML as plain text (nothing is executed).
 *
 * The check first decides whether the page is an online shop at all. Only shops are judged, on the
 * signs consumer agencies list for fake shops: unrealistic discounts, no identifiable company,
 * payment methods without buyer protection, reviews the shop controls, no refund policy and
 * pressure tactics. Each sign alone is weak; together they add up.
 *
 * Absence-based signals ("no company details", "no refund policy") need the whole page. When the
 * page was cut off at the size limit they are reported as not verified and add nothing.
 *
 * The shop's own policy pages (refunds, shipping, contact, terms) are read as well, because that is
 * where shops state who they are and how they really ship. They can clear a home-page warning (the
 * company is named in the terms) or confirm it, and they reveal drop-shipping and slow delivery.
 */

const ID = "shop";
const TITLE = "Online shop checks";
const EXPLANATION =
  "If the page is an online shop, it is checked for the warning signs of fake shops: discounts that are too good to be true, no company name or address, payment methods without buyer protection, reviews controlled by the shop itself, a missing refund policy and pressure tactics such as countdown timers. The shop's own refund, shipping, contact and terms pages are read too, for who runs the shop, where orders really ship from, how long delivery takes and how hard refunds are. The checkout is never opened.";

const PLATFORMS = [
  ["Shopify", /cdn\.shopify\.com|shopify\.theme|myshopify\.com/i],
  ["WooCommerce", /woocommerce/i],
  ["Magento", /magento|mage\/cookies/i],
  ["BigCommerce", /bigcommerce\.com/i],
  ["PrestaShop", /prestashop/i],
  ["OpenCart", /route=checkout|opencart/i],
  ["Wix Stores", /wix-ecommerce|wixstores/i],
  ["Ecwid", /ecwid/i],
];

const CART_WORDS = /\b(add to (cart|bag|basket)|buy now|shopping (cart|bag)|checkout|check out now)\b/i;
const PRICE = /(?:us\$|[$€£₹¥]|\b(?:usd|eur|gbp|inr|rs\.?)\s?)\s?\d{1,6}(?:[.,]\d{2})?/gi;

const COMPANY =
  /\b(ltd|limited|llc|l\.l\.c|inc|incorporated|gmbh|sarl|s\.a\.r\.l|srl|s\.r\.l|b\.v|pty|pvt|private limited|corp|corporation|plc|co\.,? ?ltd|company (no|number|reg)|registration (no|number)|registered (office|in)|vat (no|number|id|reg)|gstin|cin|abn|kvk|ust-?id|siret|handelsregister|trade register)\b/i;
const ADDRESS =
  /\b\d{1,5}[a-z]?,?\s+[a-z0-9.'’\- ]{2,40}\s(street|st|road|rd|avenue|ave|lane|ln|boulevard|blvd|drive|dr|way|suite|floor|strasse|straße|marg|nagar)\b|\b(registered office|business address|our address|head office|company address|warehouse address)\b/i;
const PHONE = /(?:phone|tel|telephone|call us|whatsapp|mobile|hotline)\s*[:.]?\s*\+?[\d\s().-]{7,}|\+\d{1,3}[\s().-]?\d[\d\s().-]{6,}\d/i;
const EMAIL = /[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;
const FREE_MAIL = new Set(["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "aol.com", "icloud.com", "qq.com", "163.com", "126.com", "proton.me", "protonmail.com", "mail.com", "gmx.com", "yandex.com", "yandex.ru"]);

const RISKY_PAYMENTS = [
  ["cryptocurrency", /\b(bitcoin|btc|usdt|tether|ethereum|crypto ?currenc(y|ies)|pay (with|in) crypto)\b/i],
  ["Western Union", /western union/i],
  ["MoneyGram", /moneygram/i],
  ["gift cards", /pay(ment)? (with|by|using) gift cards?|gift cards? (as|for) payment/i],
  ["bank or wire transfer", /\b(wire transfer|bank transfer|direct bank transfer)\b/i],
  ["Zelle", /\bzelle\b/i],
  ["Cash App", /\bcash ?app\b/i],
];
const PROTECTED_PAYMENTS =
  /\b(visa|mastercard|master card|american express|amex|paypal|apple pay|google pay|shop ?pay|klarna|afterpay|clearpay|stripe|razorpay|paytm|maestro|discover|credit cards?|debit cards?|card payments?)\b/i;

const INTERNAL_REVIEWS = [
  ["Judge.me", /judge\.me|judgeme/i],
  ["Loox", /loox\.io|\bloox\b/i],
  ["Yotpo", /yotpo/i],
  ["Stamped", /stamped\.io/i],
  ["Okendo", /okendo/i],
  ["Growave", /growave/i],
  ["Kudobuzz", /kudobuzz/i],
];
const IMPORTED_REVIEWS = [
  ["Ali Reviews", /ali-?reviews|alireviews/i],
  ["Ryviu", /ryviu/i],
  ["Rivyo", /rivyo/i],
  ["Opinew", /opinew/i],
];
const EXTERNAL_REVIEWS =
  /widget\.trustpilot\.com|trustpilot\.com\/review\/|sitejabber\.com|resellerratings|reviews\.io|feefo|shopperapproved|trustedshops|trusted shops|ekomi|avis-verifies|google customer reviews|bazaarvoice/i;

const REFUND_POLICY = /refund|return policy|returns? (&|and|&amp;) (refunds?|exchanges?)|\/returns|money[- ]back|exchange policy|cancellation policy|widerruf/i;
// "non-refundable" is left out on purpose: honest shops use it for single items and shipping fees.
const NO_REFUNDS = /\b(no refunds?|all sales (are )?final|no returns? (accepted|allowed)|we do not (offer|accept) (refunds|returns))\b/i;

const PRESSURE =
  /\b(only \d{1,3} (left|items? left|in stock)|hurry[ ,!]|selling fast|\d{1,4} (people|others) (are )?(viewing|watching|looking)|sale ends in|offer ends in|ends in \d{1,2} ?(h|hours|min)|limited time only)\b/i;
const COUNTDOWN_MARKUP = /class="[^"]*countdown[^"]*"|data-countdown/i;

/** Visible text of an HTML page: scripts, styles and tags removed, entities decoded, spaces collapsed. */
export function visibleText(html) {
  return html
    .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/** Highest advertised discount percentage in the text, or 0. */
export function maxDiscount(text) {
  const patterns = [
    /\b(\d{2})\s?%\s?(?:off|discount|rabatt|de descuento)\b/gi,
    /\b(?:save|up to|sale|discount|extra)\s*(?:up to\s*)?-?\s?(\d{2})\s?%/gi,
    /(?:^|\s)-\s?(\d{2})\s?%/g,
  ];
  let max = 0;
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const value = Number(match[1]);
      if (value < 100 && value > max) max = value;
    }
  }
  return max;
}

const firstName = (list, source) => list.find(([, pattern]) => pattern.test(source))?.[0] || null;

/** Pure inspection of one page. Returns { isShop, platform, findings, signals }. */
export function inspectShop(html, { truncated = false } = {}) {
  const text = visibleText(html);
  const platform = firstName(PLATFORMS, html);
  const prices = (text.match(PRICE) || []).length;
  const isShop = Boolean(platform) || (CART_WORDS.test(text) && prices >= 3);
  if (!isShop) return { isShop: false, platform: null, findings: [], signals: [] };

  const findings = [];
  const signals = [];
  const signal = (label, value) => signals.push({ label, value });

  // 1. Discounts that are too good to be true.
  const discount = maxDiscount(text);
  if (discount >= 70) {
    findings.push({ code: "shop-huge-discount", label: `The shop advertises discounts of up to ${discount}%, far below normal prices`, points: 12 });
  }
  signal("Biggest discount advertised", discount ? `${discount}%` : "None found");

  // 2. Who runs the shop?
  const hasCompany = COMPANY.test(text);
  const hasAddress = ADDRESS.test(text);
  const hasPhone = PHONE.test(text);
  const emails = [...new Set([...text.matchAll(EMAIL)].map((match) => match[1].toLowerCase()))];
  const ownEmail = emails.some((domain) => !FREE_MAIL.has(domain));
  const identity = [hasCompany && "company name", hasAddress && "address", hasPhone && "phone number", emails.length > 0 && "email"].filter(Boolean);
  if (!hasCompany && !hasAddress && !hasPhone) {
    if (truncated) {
      signal("Company details", "Not verified (the page is too large to read completely)");
    } else {
      findings.push({
        code: "shop-no-company",
        label: "The shop does not say who runs it: no company name, registered address or phone number",
        points: 10,
      });
      signal("Company details", identity.length > 0 ? `Only ${identity.join(", ")}` : "None found");
    }
  } else {
    signal("Company details", identity.join(", "));
  }
  if (emails.length > 0 && !ownEmail) {
    findings.push({
      code: "shop-free-email",
      label: `The only contact address is a free email account (${emails[0]}), not one on the shop's own domain`,
      points: 5,
    });
  }

  // 3. How you pay.
  const payText = `${text} ${html.slice(0, 400_000)}`;
  const risky = RISKY_PAYMENTS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  const protectedPay = PROTECTED_PAYMENTS.test(payText);
  if (risky.length > 0 && !protectedPay) {
    findings.push({
      code: "shop-risky-payment-only",
      label: `The only payment methods mentioned (${risky.join(", ")}) offer no buyer protection, so money sent cannot be recovered`,
      points: 15,
    });
  } else if (risky.length > 0 && risky.includes("cryptocurrency")) {
    findings.push({ code: "shop-crypto-payment", label: "The shop accepts cryptocurrency, which cannot be refunded if something goes wrong", points: 4 });
  }
  signal(
    "Payment methods",
    protectedPay ? `Card or PayPal mentioned${risky.length ? `; also ${risky.join(", ")}` : ""}` : risky.length ? risky.join(", ") : "Not shown on this page",
  );

  // 4. Who controls the reviews?
  const imported = firstName(IMPORTED_REVIEWS, html);
  const internal = firstName(INTERNAL_REVIEWS, html);
  const external = EXTERNAL_REVIEWS.test(html);
  if (imported) {
    findings.push({
      code: "shop-imported-reviews",
      label: `Reviews are added with ${imported}, a tool that copies reviews from marketplaces such as AliExpress, so they may not be about this shop`,
      points: 8,
    });
  }
  // Review apps the shop runs itself (Judge.me, Yotpo...) are shown but not scored: in testing they were
  // more common on honest shops than on fake ones, so they are no evidence of fraud.
  signal(
    "Reviews",
    imported || internal
      ? `${imported || internal}${external ? ", plus an independent review service" : internal ? " (run by the shop itself, so check independent reviews too)" : ""}`
      : external
        ? "Independent review service"
        : "No review system found",
  );

  // 5. Refunds.
  if (NO_REFUNDS.test(text)) {
    findings.push({ code: "shop-no-refunds", label: "The shop says purchases cannot be refunded or returned", points: 8 });
    signal("Refund policy", "Says no refunds");
  } else if (REFUND_POLICY.test(html)) {
    signal("Refund policy", "Found");
  } else if (truncated) {
    signal("Refund policy", "Not verified (the page is too large to read completely)");
  } else {
    findings.push({ code: "shop-no-refund-policy", label: "No refund or return policy is linked from the page", points: 6 });
    signal("Refund policy", "None found");
  }

  // 6. Pressure tactics.
  if (PRESSURE.test(text) || COUNTDOWN_MARKUP.test(html)) {
    findings.push({ code: "shop-pressure", label: "The page uses pressure tactics such as countdown timers or \"only a few left\" messages", points: 4 });
    signal("Pressure tactics", "Found");
  } else {
    signal("Pressure tactics", "None found");
  }

  return { isShop: true, platform, findings, signals };
}

/* ---------- Policy pages ---------- */

const SHOPIFY_POLICY_PATHS = ["/policies/refund-policy", "/policies/shipping-policy", "/policies/contact-information", "/policies/terms-of-service"];
const POLICY_LINK = /refund|return|shipping|delivery|contact|terms|imprint|impressum|legal|about-us/i;
const MAX_POLICY_PAGES = 4;
const POLICY_TIMEOUT_MS = 6000;

// Case-sensitive on purpose: "not limited to" in every terms page must not count as a company name.
const LEGAL_ENTITY =
  /\b[A-Z][\w&'’.-]*(?:\s+[A-Z(][\w&'’.()-]*){0,5}\s+(?:Ltd\.?|Limited|LLC|L\.L\.C\.|Inc\.?|GmbH|Co\.,? ?Ltd\.?|Pty|Pvt|B\.V\.|S\.A\.R\.L\.?|S\.R\.L\.?|SRL|SARL|PLC|Corp\.?|Corporation|LLP|AG|SAS|S\.A\.)(?![\w])/;
const REGISTRATION =
  /\b(company (no|number|reg(istration)?)|registration (no|number)|registered (office|in england|in the)|vat (no|number|id|reg)|gstin|\bcin\b|\babn\b|kvk|ust-?id|siret|handelsregister|trade register|business registration)\b/i;

const DROPSHIP =
  /return address is (not|different)|not the ['‘"“]?ship(ped|ping)?[ -]from['’"”]? address|(do not|don't) (return|send) (it|the (package|item|parcel|goods)) (back )?to the (sender|ship(ping)?[ -]from|original) address|(ship(s|ped)?|dispatched|sent) (directly )?from (our )?(overseas|international|china|hong kong|asian?) (warehouses?|suppliers?|factor(y|ies)|partners?)|from (our )?(overseas|china|chinese|asian|hong kong) (warehouses?|suppliers?|factor(y|ies))/i;
const HARD_REFUNDS =
  /only refund (for )?the (defective|damaged|faulty)|refunds? (are|will be) (issued|given|provided) (only )?(as|in) (store credit|coupons?|points)|store credit only|only (offer|issue|provide) store credit|restocking fee of (2\d|[3-9]\d)\s?%|refund (up to |of )?(only )?(2\d|[3-5]\d)\s?% of/i;
const DELIVERY_RANGE = /\b(\d{1,2})\s?(?:-|–|—|~|to)\s?(\d{1,2})\s?(business |working |calendar )?days\b/gi;
const DELIVERY_WEEKS = /\b(\d)\s?(?:-|–|to)\s?(\d)\s?weeks\b/gi;

/** Longest delivery estimate in days, or 0. Ranges under 60 days only, so return windows rarely count. */
export function longestDelivery(text) {
  let max = 0;
  for (const match of text.matchAll(DELIVERY_RANGE)) {
    const context = text.slice(Math.max(0, match.index - 80), match.index).toLowerCase();
    if (!/deliver|shipping|transit|arriv|receive/.test(context) || /return|refund|process/.test(context.slice(-40))) continue;
    const high = Number(match[2]);
    if (high > Number(match[1]) && high < 60) max = Math.max(max, high);
  }
  for (const match of text.matchAll(DELIVERY_WEEKS)) {
    const high = Number(match[2]) * 7;
    if (high < 60) max = Math.max(max, high);
  }
  return max;
}

/** The part of a policy page worth reading: Shopify's policy body when there is one, else the whole page. */
export function policyText(html) {
  const start = html.search(/class="[^"]*shopify-policy__body/);
  return visibleText(start >= 0 ? html.slice(start, start + 120_000) : html);
}

/**
 * Pure inspection of the shop's policy pages ([{ path, text }]).
 * Returns { identity, refundPolicy, findings, signals }.
 */
export function inspectPolicies(pages) {
  const all = pages.map((page) => page.text).join(" \n ");
  const findings = [];
  const signals = [];

  const entity = all.match(LEGAL_ENTITY)?.[0] || null;
  const identity = Boolean(entity) || REGISTRATION.test(all) || ADDRESS.test(all) || PHONE.test(all);
  signals.push({ label: "Policy pages read", value: pages.map((page) => page.path).join(", ") });
  signals.push({ label: "Company named in policies", value: entity ? entity.trim().slice(0, 80) : identity ? "Address or registration found" : "None found" });

  const refundPolicy = REFUND_POLICY.test(all);

  if (DROPSHIP.test(all)) {
    findings.push({
      code: "shop-dropship",
      label: "The shop's policies say orders ship from a different place than returns go to, a sign of drop-shipping: goods often differ from the pictures and take weeks to arrive",
      points: 8,
    });
  }

  const days = longestDelivery(all);
  if (days >= 15) {
    findings.push({ code: "shop-slow-delivery", label: `The shop says delivery can take up to ${days} days, typical of goods sent from overseas suppliers`, points: 5 });
  }
  if (days) signals.push({ label: "Longest delivery estimate", value: `${days} days` });

  if (HARD_REFUNDS.test(all)) {
    findings.push({
      code: "shop-hard-refunds",
      label: "The refund policy limits refunds, for example to store credit or only the faulty part of an order",
      points: 5,
    });
  }

  return { identity, refundPolicy, findings, signals };
}

/** Same-site links to policy-like pages on the home page (for shops that are not on Shopify). */
export function policyLinks(html, baseHref) {
  const base = new URL(baseHref);
  const found = [];
  for (const match of html.matchAll(/href=["']([^"'#?\s]+)["']/gi)) {
    let url;
    try {
      url = new URL(match[1], base);
    } catch {
      continue;
    }
    if (url.host !== base.host || !POLICY_LINK.test(url.pathname) || url.pathname === base.pathname) continue;
    if (!found.includes(url.pathname)) found.push(url.pathname);
    if (found.length >= MAX_POLICY_PAGES) break;
  }
  return found;
}

/** Download one page on the same site, following at most two redirects that stay on the site. */
async function fetchSamePage(target, path) {
  const start = normalizeUrl(new URL(path, target.href).href);
  const chain = await withTimeout(followRedirects(start, { maxRedirects: 2 }), POLICY_TIMEOUT_MS, "Policy page timed out");
  const final = chain.final;
  if (!final || final.response.status !== 200) return null;
  if (final.target.registrableDomain !== target.registrableDomain) return null;
  return { html: final.response.body, url: final.target.href };
}

async function readPolicyPages(target, html, platform, fetchPage) {
  const paths = platform === "Shopify" ? SHOPIFY_POLICY_PATHS : policyLinks(html, target.href);
  const results = await Promise.all(
    paths.slice(0, MAX_POLICY_PAGES).map(async (path) => {
      try {
        const page = await fetchPage(target, path);
        if (!page) return null;
        const text = policyText(page.html);
        // Shopify answers a missing policy with an empty page or the home page.
        if (platform === "Shopify" && !/shopify-policy__body/.test(page.html)) return null;
        return text.length >= 80 ? { path, text } : null;
      } catch {
        return null;
      }
    }),
  );
  return results.filter(Boolean);
}

/** Fold the policy-page result into the home-page result: policies can clear or confirm home-page warnings. */
export function mergePolicies(home, policies) {
  if (!policies || policies.pages === 0) return home;
  let findings = home.findings.filter((finding) => {
    if (finding.code === "shop-no-company" && policies.identity) return false;
    if (finding.code === "shop-no-refund-policy" && policies.refundPolicy) return false;
    return true;
  });
  findings = findings.map((finding) =>
    finding.code === "shop-no-company"
      ? { ...finding, label: "The shop does not say who runs it, on its pages or in its policies: no company name, registered address or phone number", points: 15 }
      : finding,
  );
  const known = new Set(findings.map((finding) => finding.code));
  findings.push(...policies.findings.filter((finding) => !known.has(finding.code)));
  const signals = home.signals.map((signal) => {
    if (signal.label === "Company details" && policies.identity) return { ...signal, value: "Found in the shop's policies" };
    if (signal.label === "Refund policy" && policies.refundPolicy && signal.value === "None found") return { ...signal, value: "Found in the shop's policies" };
    return signal;
  });
  return { ...home, findings, signals: [...signals, ...policies.signals] };
}

/* ---------- A new shop ---------- */

/**
 * The finding for an online shop on a newly registered domain, or null.
 *
 * Fake shops are set up on fresh domains and vanish within months: in our test set 17 of 20 reported
 * fake shops with a known registration date were under a year old, against none of 25 honest shops.
 * A young domain on its own stays a capped supporting signal (risk-score.js); a young domain that
 * SELLS is real evidence. On its own it can reach Medium Risk ("check before you pay"), never High:
 * High needs a second warning sign, so a new honest shop is not called a scam.
 */
export function newShopFinding(ageDays) {
  if (!Number.isFinite(ageDays) || ageDays < 0 || ageDays >= 180) return null;
  const days = Math.floor(ageDays);
  const points = ageDays < 30 ? 25 : ageDays < 90 ? 20 : 12;
  return {
    code: "shop-new-domain",
    label: `This online shop runs on a domain registered only ${days} day${days === 1 ? "" : "s"} ago. Most fake shops use brand-new domains and disappear within months`,
    points,
  };
}

/** Add the new-shop finding to a finished shop check, using the registration check's age. Pure. */
export function withShopAge(shopCheck, registrationCheck) {
  if (!shopCheck?.data?.isShop || shopCheck.status === "unavailable") return shopCheck;
  const finding = newShopFinding(registrationCheck?.data?.ageDays);
  if (!finding || shopCheck.findings.some((item) => item.code === finding.code)) return shopCheck;
  const findings = [...shopCheck.findings, finding];
  return {
    ...shopCheck,
    findings,
    // Age alone is a warning, never a failure: only the shop's other signs can make it "failed".
    status: shopCheck.status === "fail" ? "fail" : "warn",
    summary: `An online shop with ${findings.length} fake-shop warning sign${findings.length === 1 ? "" : "s"}.`,
    evidence: [...shopCheck.evidence, { label: "Domain age", value: `${Math.floor(registrationCheck.data.ageDays)} days` }],
  };
}

export async function checkShop(chain, { fetchPage = fetchSamePage } = {}) {
  if (!chain.final) {
    return unavailable({ id: ID, title: TITLE, summary: "The page could not be downloaded, so shop signals were not checked.", explanation: EXPLANATION });
  }
  const { response } = chain.final;
  const contentType = headerValue(response.headers["content-type"]) || "";
  if (!/html|xml|text\/plain/i.test(contentType) && !/^\s*<(!doctype|html)/i.test(response.body)) {
    return makeCheck({ id: ID, title: TITLE, status: "info", summary: "Not a web page, so there is no shop to check.", explanation: EXPLANATION });
  }

  // Behind a bot check, block page or error, the real page is unknown: never "not a shop".
  const access = assessPageAccess(response);
  if (access.state === "challenge" || access.state === "blocked" || access.state === "error") {
    return unavailable({
      id: ID,
      title: TITLE,
      summary: `Could not verify: ${access.reason.charAt(0).toLowerCase()}${access.reason.slice(1)} Whether it is an online shop, and how it behaves, is unknown.`,
      explanation: EXPLANATION,
      data: { access: access.state, provider: access.provider },
    });
  }

  // A page drawn by JavaScript is read only partly: what is missing from its HTML is not evidence.
  const scriptOnly = access.state === "script-only";
  const home = inspectShop(response.body, { truncated: Boolean(response.truncated) || scriptOnly });
  if (!home.isShop && scriptOnly) {
    return unavailable({
      id: ID,
      title: TITLE,
      summary: "Could not verify: the page builds its content with JavaScript, which the scanner does not run, so it is unknown whether it is an online shop.",
      explanation: EXPLANATION,
      data: { access: access.state },
    });
  }
  if (!home.isShop) {
    return makeCheck({
      id: ID,
      title: TITLE,
      status: "info",
      summary: "This page does not look like an online shop, so shop checks did not apply.",
      explanation: EXPLANATION,
      data: { isShop: false },
    });
  }

  const pages = await readPolicyPages(chain.final.target, response.body, home.platform, fetchPage);
  const result = mergePolicies(home, pages.length ? { pages: pages.length, ...inspectPolicies(pages) } : null);

  const count = result.findings.length;
  return makeCheck({
    id: ID,
    title: TITLE,
    findings: result.findings,
    summary:
      count === 0
        ? "An online shop with no fake-shop warning signs on its page."
        : `An online shop with ${count} fake-shop warning sign${count === 1 ? "" : "s"}.`,
    explanation: EXPLANATION,
    evidence: [...(result.platform ? [{ label: "Shop platform", value: result.platform }] : []), ...result.signals],
    data: { isShop: true, platform: result.platform },
  });
}
