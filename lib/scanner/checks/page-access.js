import { headerValue } from "../safe-request.js";

/**
 * Did the scanner see the real page, or something standing in front of it?
 *
 * Phishing kits hide from scanners: they answer bots with an error, a "verify you are human" screen
 * or an empty page that only JavaScript fills in. Honest sites use real bot protection too
 * (Cloudflare, hCaptcha...). In every such case the page content is UNKNOWN: the content and shop
 * checks then report "could not verify", never "passed".
 *
 * Two cases are evidence in their own right, with their reason shown to the user:
 *   - fake-captcha: a "verify you are human" screen that does not come from any known CAPTCHA or
 *     bot-protection provider, the screen phishing kits use to keep scanners out;
 *   - clickfix: a page that copies a command to the clipboard and tells the visitor to run it
 *     (Win+R, PowerShell), a malware delivery trick.
 *
 * Pure: reads the final response only. Returns { state, reason, provider, findings }, state being
 * ok | challenge | blocked | error | script-only.
 */

const CHALLENGE_WORDS =
  /just a moment|attention required|verify (that )?you are (a )?human|are you (a )?(human|robot)|human verification|checking (if the site connection is secure|your browser)|security check|bot (protection|verification)|i'?m not a robot|press (and|&) hold|ddos protection/i;
const PROVIDER_MARKERS = [
  ["Cloudflare", /challenges\.cloudflare\.com|cdn-cgi\/challenge-platform|_cf_chl|cf-browser-verification|cf_chl_opt|turnstile/i],
  ["hCaptcha", /hcaptcha\.com/i],
  ["Google reCAPTCHA", /google\.com\/recaptcha|gstatic\.com\/recaptcha|recaptcha\.net/i],
  ["DDoS-Guard", /ddos-guard/i],
  ["DataDome", /captcha-delivery\.com|datadome/i],
  ["Imperva", /incapsula|_incap_|imperva/i],
  ["AWS WAF", /awswaf|aws-waf-token/i],
  ["Sucuri", /sucuri/i],
  ["PerimeterX", /perimeterx|px-captcha/i],
  ["Akamai", /akamai|_abck/i],
  ["Vercel", /vercel-challenge|x-vercel-challenge/i],
];
const BOT_BLOCK =
  /"?(bot_blocked|access_denied)"?|request blocked by anti-bot|automated (requests|access) (are|is) (not allowed|blocked)|you have been blocked|access denied/i;
const VERIFY_STORY = /verify (that )?you(?:'| a)re (a )?human|captcha|not a robot|are you (a )?(human|robot)|human (check|verification)|verification (step|id|code)|fix (the )?(error|issue|problem)/i;
const CLIPBOARD = /navigator\.clipboard\.writeText|document\.execCommand\(\s*["']copy["']/i;
const RUN_COMMAND = /\bpowershell\b|\bmshta\b|cmd(\.exe)?\s+\/c|win(dows)?\s*(key)?\s*\+\s*r\b|press\s+win|ctrl\s*\+\s*v.*enter|run dialog/i;

function visibleLength(html) {
  return html
    .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim().length;
}

export function assessPageAccess(response) {
  const body = String(response?.body || "");
  const status = Number(response?.status) || 0;
  const head = body.slice(0, 200_000);
  const title = (head.match(/<title[^>]*>([\s\S]{0,200}?)<\/title>/i)?.[1] || "").replace(/\s+/g, " ").trim();
  const server = String(headerValue(response?.headers?.server) || "");
  const findings = [];

  // ClickFix: always evidence, whatever else the page is.
  // All three together: copy-to-clipboard, an instruction to run a command, and a "verification" story.
  // Documentation sites have copy buttons next to PowerShell commands, but never pose as a CAPTCHA.
  if (CLIPBOARD.test(head) && RUN_COMMAND.test(head) && VERIFY_STORY.test(head)) {
    findings.push({
      code: "clickfix",
      label: "The page copies a command to your clipboard and tells you to run it on your computer, a known way of installing malware",
      points: 45,
    });
  }

  const provider =
    PROVIDER_MARKERS.find(([, pattern]) => pattern.test(head))?.[0] ||
    (/cloudflare/i.test(server) && (status === 403 || status === 503) ? "Cloudflare" : null);
  const looksLikeChallenge = CHALLENGE_WORDS.test(title) || (body.length < 60_000 && CHALLENGE_WORDS.test(head.slice(0, 20_000)));

  if (BOT_BLOCK.test(body.slice(0, 3000)) && visibleLength(head) < 1500) {
    return { state: "blocked", provider: provider || null, reason: "The site refused to show its page to an automated check.", findings };
  }

  if (looksLikeChallenge && visibleLength(head) < 2000) {
    if (provider) {
      return { state: "challenge", provider, reason: `The site showed a ${provider} bot-protection check instead of its page.`, findings };
    }
    findings.push({
      code: "fake-captcha",
      label: "The page hides behind a \"verify you are human\" screen that does not come from any known CAPTCHA provider, a screen phishing kits use to keep security scanners out",
      points: 15,
    });
    return { state: "challenge", provider: null, reason: "The site showed a \"verify you are human\" screen instead of its page.", findings };
  }


  if (status >= 400) {
    return { state: "error", provider: provider || null, reason: `The site answered with an error (HTTP ${status}) instead of its page.`, findings };
  }

  if (/<script\b/i.test(head) && visibleLength(head) < 150) {
    return { state: "script-only", provider: null, reason: "The page builds its content with JavaScript, which the scanner does not run.", findings };
  }

  return { state: "ok", provider: provider || null, reason: null, findings };
}
