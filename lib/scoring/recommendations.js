/** Advice shown for a specific finding code. Prefix matches are supported (e.g. "brand-"). */
const ADVICE = [
  ["blocklisted", "This address is on a security blocklist. Close the page and do not download anything from it."],
  ["clickfix", "Never paste and run a command a website gives you. Close the page. If you already ran it, disconnect from the internet and get help to check your computer."],
  ["brand-login-page", "Do not sign in here. Open the real site by typing its address yourself or using your saved bookmark."],
  ["brand-impersonation-page", "This page is dressed up as a company it does not belong to. Do not sign in, pay or follow its instructions. Open the company's real site or app yourself."],
  ["brand-on-new-domain", "A brand-new domain using a famous name is a classic phishing setup. Do not sign in or pay; type the official address yourself."],
  ["fake-captcha", "Real sites rarely put a home-made \"verify you are human\" screen in front of everything. Be very careful, and never follow instructions to copy or run anything."],
  ["free-hosting", "Anyone can publish a page on this platform. Do not sign in or pay unless you are sure who made it."],
  ["brand-", "Compare the address letter by letter with the official domain before trusting it. When in doubt, type the official address yourself."],
  ["password-over-http", "Never type a password into a page that is not served over HTTPS."],
  ["form-external", "The login form sends data elsewhere. Do not enter credentials."],
  ["domain-new", "The domain was registered very recently. That alone is not proof of a scam, but avoid paying or signing in until you can verify the business independently."],
  ["domain-young", "The domain is fairly new. Look for independent reviews and a verifiable company address before buying anything."],
  ["domain-recent", "The domain has only been around for a short time. Check for an About page, a real company address and independent reviews before you pay."],
  ["owner-hidden", "The owner of this site has hidden their identity. Prefer payment methods with buyer protection, such as a credit card or PayPal."],
  ["domain-expired", "The domain registration has lapsed, so the site may no longer belong to its original owner. Do not trust it."],
  ["domain-hold", "The registry has suspended this domain. Do not use the site."],
  ["ssl-invalid", "The certificate is not valid. Do not enter any personal or payment information."],
  ["ssl-missing", "The site has no working HTTPS. Do not submit forms on it."],
  ["shortener", "Short links hide their destination. Check the revealed destination in this report before opening the link."],
  ["ip-host", "Legitimate services almost never ask you to visit a raw IP address. Do not enter credentials."],
  ["embedded-credentials", "The part before the '@' is not the destination. Read the domain that comes after it."],
  ["punycode", "Look-alike characters can imitate a familiar name. Check the real domain shown in this report."],
  ["risky-download", "Do not open downloaded files from this link unless you fully trust the sender and the site."],
  ["redirect-blocked", "The link redirects somewhere a public website should not. Avoid it."],
  ["phishing-listed", "This site is on a list of active phishing sites. Do not sign in, pay or enter any personal details here."],
  ["malware-listed", "This site is spreading malware right now. Close it and do not download or open anything from it."],
  ["malware-history", "This site spread malware in the past. Avoid downloading anything from it."],
  ["shop-risky-payment-only", "Do not pay by crypto, wire transfer, gift card or money transfer services: that money cannot be recovered. Use a card or PayPal, or shop elsewhere."],
  ["shop-huge-discount", "Prices far below normal are the most common fake-shop lure. Compare the price with well-known retailers before buying."],
  ["shop-no-company", "The shop does not say who runs it. Search for independent reviews of it before buying, and pay only by card or PayPal so you can claim your money back."],
  ["shop-imported-reviews", "The reviews on this site may be copied from elsewhere. Look for reviews on independent sites such as Trustpilot or Reddit."],
  ["shop-internal-reviews", "The shop controls its own reviews. Check independent review sites before buying."],
  ["shop-no-refunds", "The shop refuses refunds. Pay by card or PayPal so you can dispute the payment if needed."],
  ["shop-new-domain", "This shop is brand new. That alone is not proof of fraud, but most fake shops look exactly like this. Search for independent reviews, check that the company really exists, and pay only by card or PayPal."],
  ["shop-dropship", "This shop appears to resell goods shipped by overseas suppliers. Expect long delivery and products that may differ from the photos; read independent reviews and pay by card or PayPal."],
  ["shop-slow-delivery", "Delivery can take weeks. Keep your receipt and pay by card or PayPal, and note the dispute deadline for your payment method."],
  ["shop-hard-refunds", "Refunds are restricted. Read the refund policy before ordering and pay by card or PayPal so you can dispute the payment if needed."],
  ["shop-no-refund-policy", "There is no clear refund policy. Pay by card or PayPal so you can dispute the payment if needed."],
  ["shop-", "Check independent reviews of this shop before buying, and pay only with a method that lets you get your money back."],
  ["community-reported", "Several people have reported this site as a scam. Check independent reviews and the company's details before paying."],
  ["low-traffic", "Very few people visit this site. Look for independent reviews and a verifiable company address before buying anything."],
  ["virustotal-", "Security vendors have flagged this address. Do not sign in, pay or download anything here."],
  ["redirect-downgrade", "The link ends on an unencrypted page. Do not submit information there."],
  ["redirect-cross-domain", "The link does not end where it starts. Judge the final destination, not the first address."],
  ["dns-no-address", "The site is currently offline or does not exist. Re-check the spelling of the address."],
  ["host-keywords", "Words like \"secure\", \"verify\" or \"login\" in an address are common in scam links. Go to the company's site yourself instead of following this link."],
  ["no-https-upgrade", "The site does not use HTTPS. Do not enter passwords or card details on it."],
  ["meta-refresh", "The page forwards you to another domain automatically. Check where you end up before entering anything."],
];

/** Advice for a check that could not run. Missing information is unknown, never safe. */
const UNAVAILABLE_ADVICE = {
  "domain-age": "The domain's registration date could not be found. Look the business up through an independent source before paying or signing in.",
  "safe-browsing": "Google's blocklist was not checked, so a known-dangerous site would not have been flagged here. Rescan later before you trust it.",
  "threat-lists": "The phishing and malware lists could not be checked. Rescan later before you trust the site.",
  ssl: "The site's security certificate could not be checked. Look for the padlock in your browser and avoid entering private details until you are sure.",
  shop: "The page could not be read, so online shop warning signs were not checked. Look for independent reviews before buying.",
  content: "The page itself could not be read, so login forms and brand copying were not checked. Be extra careful with anything it asks for.",
};

const BASELINE = {
  safe: ["No major risk signals were found, but no scanner can guarantee a site is safe. Stay alert for unusual requests, and only enter passwords on addresses you reached yourself."],
  medium: [
    "Do not enter passwords, card numbers or one-time codes until you have verified this site.",
    "If you arrived here from an unexpected email or text, go to the site directly instead of using the link.",
    "Verify the organization through an independent channel, such as its official app or a phone number you already trust.",
  ],
  high: [
    "Do not visit or interact with this site. Do not sign in, pay, or download anything.",
    "If you already entered a password here, change it now on the real service and turn on two-factor authentication.",
    "If you shared card or bank details, contact your bank immediately.",
  ],
};

/** The advice for one finding code, or null. Used for the per-check "what to do next" line. */
export function adviceForCode(code) {
  for (const [prefix, text] of ADVICE) {
    if (code === prefix || (prefix.endsWith("-") && code.startsWith(prefix))) return text;
  }
  return null;
}

export function buildRecommendations(level, breakdown, checks = []) {
  const specific = [];
  const codes = breakdown.flatMap((item) => item.reasons.map((reason) => reason.code));
  for (const [prefix, text] of ADVICE) {
    if (codes.some((code) => code === prefix || (prefix.endsWith("-") && code.startsWith(prefix)))) {
      if (!specific.includes(text)) specific.push(text);
    }
  }
  for (const check of checks) {
    if (check.status === "unavailable" && UNAVAILABLE_ADVICE[check.id]) specific.push(UNAVAILABLE_ADVICE[check.id]);
  }
  const baseline = BASELINE[level] || BASELINE.medium;
  const combined = level === "high" ? [...baseline, ...specific] : [...specific, ...baseline];
  if (level === "high" || level === "medium") {
    combined.push("Help protect others: report this site using the Report a Website form.");
  }
  return combined.slice(0, 7);
}
