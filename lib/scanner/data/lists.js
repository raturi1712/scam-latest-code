/** Known URL shortening services (registrable domains). */
export const URL_SHORTENERS = new Set([
  "bit.ly", "bitly.com", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "v.gd", "buff.ly",
  "rebrand.ly", "rb.gy", "cutt.ly", "shorturl.at", "tiny.cc", "bl.ink", "lnkd.in", "t.ly",
  "s.id", "shorte.st", "adf.ly", "bit.do", "soo.gd", "clck.ru", "qr.ae", "trib.al", "dlvr.it",
  "snip.ly", "short.io", "tiny.one", "urlz.fr", "x.co", "chilp.it", "u.to", "kutt.it", "hyperurl.co",
  "linktr.ee", "lnk.to", "surl.li", "shorturl.com", "tr.ee", "zpr.io", "qrco.de", "me-qr.com",
  "t2m.io", "yourls.org", "1url.com", "rotf.lol", "wa.link", "fb.me", "youtu.be", "amzn.to",
  "amzn.in", "fkrt.it", "ift.tt", "cli.re", "shrtco.de", "ouo.io", "bc.vc", "tny.im", "lc.cx",
  "rplg.co", "t.me", "n9.cl", "cutt.us", "gg.gg", "han.gl", "vo.la", "dub.sh", "dub.co",
]);

/**
 * TLDs that are disproportionately used for abuse because registration is free or very cheap.
 * A TLD on this list is a weak signal on its own; plenty of legitimate sites use them.
 */
export const HIGH_ABUSE_TLDS = new Set([
  "tk", "ml", "ga", "cf", "gq", "top", "xyz", "click", "link", "work", "rest", "fit", "zip", "mov",
  "country", "stream", "download", "racing", "win", "bid", "loan", "date", "faith", "review",
  "party", "science", "cricket", "accountant", "men", "kim", "cam", "quest", "sbs", "cfd", "icu",
  "cyou", "monster", "buzz", "lol", "bond", "shop", "live", "support", "help", "vip", "pw", "cc",
  "su", "ws", "skin", "hair", "makeup", "beauty", "autos", "boats", "homes", "motorcycles",
  "yachts", "info", "online", "site", "website", "space", "fun", "club", "life", "today", "world",
]);

/** Words that phishing pages put in hostnames to sound official or urgent. */
export const SUSPICIOUS_KEYWORDS = [
  "login", "log-in", "signin", "sign-in", "verify", "verification", "secure", "security", "account",
  "update", "confirm", "banking", "wallet", "recover", "recovery", "unlock", "suspend", "billing",
  "invoice", "password", "authenticate", "auth", "validate", "webscr", "bonus", "giveaway", "prize",
  "winner", "claim", "airdrop", "reward", "refund", "kyc", "helpdesk", "customer-care", "customercare",
];

/** File extensions that deliver executable or installable content. */
export const RISKY_EXTENSIONS = [
  "exe", "scr", "bat", "cmd", "msi", "apk", "dmg", "pkg", "jar", "vbs", "ps1", "iso", "img", "lnk", "hta",
];

/**
 * Page markers of domain-parking and for-sale services: their scripts, image hosts and landers.
 * Each is specific to the service, so an ordinary site does not contain one by accident. Used only to
 * describe a page (see checks/parked.js); never scored.
 */
export const PARKING_PAGE_MARKERS = [
  ["Sedo", /sedoparking\.com/i],
  ["ParkingCrew", /parkingcrew\.net/i],
  ["Bodis", /\bbodis\.com|bodiscdn\.com/i],
  ["Above.com", /above\.com\/marketplace|abovedomains/i],
  ["ParkLogic", /parklogic\.com/i],
  ["GoDaddy parking", /parking-lander|img\d?\.wsimg\.com\/parking/i],
  ["Namecheap parking", /parkingpage\.namecheap\.com/i],
  ["Dan.com", /dan\.com\/(buy-domain|lander)|dan\.com\/[a-z0-9.-]+\/buy/i],
  ["Afternic", /afternic\.com\/(forsale|domain)/i],
  ["HugeDomains", /hugedomains\.com\/domain_profile/i],
  ["Hostinger parking", /parked domain name on hostinger/i],
];

/** Registrable domains of domain marketplaces: a site that redirects to one is a domain offered for sale. */
export const DOMAIN_MARKETPLACE_HOSTS = new Set([
  "dan.com", "afternic.com", "sedo.com", "hugedomains.com", "undeveloped.com", "buydomains.com",
  "domainmarket.com", "brandbucket.com", "squadhelp.com", "atom.com", "efty.com", "spaceship.com",
]);

/** Visible text of a domain offered for sale or parked. */
export const FOR_SALE_TEXT =
  /\b(this|the) domain( name)?( \S+)? (is|may be|might be|could be) for sale\b|\bbuy this domain\b|\bmake an offer\b[^.]{0,40}\bdomain\b|\bdomain (is )?parked\b|\bparked free(ly)?\b|\bthis (web ?page|domain) is parked\b|\binquire about this domain\b|\bthis domain has (just )?been registered\b/i;

/** Default pages of web servers and hosting panels: the server is set up, but no site is published. */
export const SERVER_DEFAULT_PAGES = [
  ["nginx", /<title>\s*Welcome to nginx!?\s*<\/title>/i],
  ["apache", /<title>\s*(Apache2? (Ubuntu|Debian|Default)[^<]*|Test Page for the Apache HTTP Server[^<]*)<\/title>|<h1>\s*It works!\s*<\/h1>/i],
  ["iis", /<title>\s*(IIS Windows Server|Internet Information Services|IIS\d*)\s*<\/title>/i],
  ["cpanel", /<title>\s*Default Web Site Page\s*<\/title>|future home of something quite cool/i],
  ["plesk", /<title>\s*Domain Default page\s*<\/title>/i],
  ["directory-listing", /<title>\s*Index of \//i],
  ["coming-soon", /<title>\s*(website )?(coming soon|under construction)\s*!?\s*<\/title>/i],
];

/**
 * Name-server domains of parking and for-sale services: a domain delegated to one is usually parked.
 * Only a supporting signal, never enough on its own (see lib/domains/review.js). Registrars' default
 * name servers are NOT parking services and are deliberately left out: Hostinger's dns-parking.com,
 * GoDaddy's domaincontrol.com and Namecheap's registrar-servers.com serve many live sites.
 */
export const PARKING_NAMESERVERS = [
  "sedoparking.com", "bodis.com", "parkingcrew.net", "above.com", "dan.com", "undeveloped.com",
  "hugedomains.com", "parklogic.com", "afternic.com", "buydomains.com", "domainmarket.com",
];
