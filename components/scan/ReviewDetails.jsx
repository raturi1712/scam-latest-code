"use client";

import { useState } from "react";
import { ChevronDown, FileText, Globe, ShieldCheck, Store } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { cn } from "@/lib/utils/cn";

/**
 * "Review details": the scan written up as a short review in plain sentences, grouped the way a
 * person would explain it (the website and shop, the technical set-up, its reputation). Every
 * paragraph comes from what a check actually found; a check that could not run says so and is
 * never described as safe.
 */

const ev = (check, label) => check?.evidence?.find((item) => item.label === label)?.value ?? null;
const has = (check, code) => Boolean(check?.findings?.some((finding) => finding.code === code || finding.code.startsWith(`${code}-`)));
const labels = (check) => (check?.findings || []).map((finding) => finding.label);
const sentenceList = (items) => items.map((item) => (/[.!?]$/.test(item) ? item : `${item}.`)).join(" ");

/* ---------- Website and shop ---------- */

function popularityText(check) {
  if (!check || check.status === "unavailable") return null;
  const rank = check.data?.rank;
  if (rank && rank <= 100_000) {
    return {
      tone: "good",
      text: `This website is visited by a lot of people: the Tranco ranking places it at #${rank.toLocaleString("en-US")} worldwide. Popular websites are rarely scams, because scam sites tend to be reported and shut down before they grow this big.`,
    };
  }
  if (rank && rank <= 1_000_000) {
    return {
      tone: "neutral",
      text: `This website gets a moderate number of visitors (Tranco rank #${rank.toLocaleString("en-US")}). That is normal for a smaller business and says little either way.`,
    };
  }
  return {
    tone: "bad",
    text: `According to Tranco, this site has a low rank${rank ? ` (#${rank.toLocaleString("en-US")})` : ""}. This means the number of visitors to this website is quite low. You can expect this from a small, new or niche website, but a popular, established shop should rank higher. Scam shops rarely get many visitors before they disappear.`,
  };
}

function ownerHiddenText(check) {
  return has(check, "owner-hidden")
    ? " The owner's identity is also hidden in the public registration record, so it is hard to find out who is behind the site."
    : "";
}

function domainAgeText(check) {
  if (!check) return null;
  if (check.status === "unavailable") {
    return { tone: "neutral", text: "We could not find out when this domain was registered. Treat that as unknown, not as a good sign." };
  }
  if (check.status === "info") return null;
  const age = check.data?.ageText || ev(check, "Age");
  if (has(check, "domain-hold")) return { tone: "bad", text: "The registry has suspended this domain, which usually happens after abuse reports. Do not use this site." };
  if (has(check, "domain-expired")) {
    return { tone: "bad", text: "The registration of this domain has expired, so it may no longer belong to the original owner." };
  }
  if (has(check, "domain-new") || has(check, "domain-young")) {
    return {
      tone: "bad",
      text: `This website was set up only recently${age ? ` (${age} ago)` : ""}. Most scam sites are only a few weeks or months old, because they are shut down once people report them. A new website is not automatically a scam, but it has no track record yet, so be careful.${ownerHiddenText(check)}`,
    };
  }
  if (has(check, "domain-recent")) {
    return {
      tone: "neutral",
      text: `This website was set up ${age ? `${age} ago` : "less than two years ago"}. That is past the age at which most scam sites disappear, but it is still a short track record, so it counts slightly against the trust score.${ownerHiddenText(check)}`,
    };
  }
  return {
    tone: "good",
    text: `This website has been set up ${age ? `${age} ago` : "several years ago"}. We consider this a positive sign: the longer a website exists, the more likely it is to be legitimate. However, age is no guarantee. Scammers sometimes buy old domain names and start their practice there, so checking a website remains necessary.`,
  };
}

function shopTexts(check) {
  if (!check || check.status === "unavailable" || !check.data?.isShop) return [];
  const out = [];
  const platform = ev(check, "Shop platform");

  // Who runs it.
  if (has(check, "shop-no-company")) {
    out.push({
      tone: "bad",
      text: `This website is an online shop${platform ? ` built on ${platform}` : ""}, but it does not tell you who runs it. We found no company name, registered address or phone number on the page. Honest shops usually show this, often because the law requires it. Without it there is nobody to hold responsible if your order never arrives.`,
    });
  } else {
    const details = ev(check, "Company details");
    out.push({
      tone: details?.startsWith("Not verified") ? "neutral" : "good",
      text: details?.startsWith("Not verified")
        ? `This website is an online shop${platform ? ` built on ${platform}` : ""}. The page was too large to read completely, so we could not verify whether it shows who runs the business.`
        : `This website is an online shop${platform ? ` built on ${platform}` : ""}. It shows contact details (${details}), which is a good sign. Still check that the company really exists before you buy.`,
    });
  }
  if (has(check, "shop-free-email")) {
    out.push({ tone: "bad", text: "The only contact address is a free email account rather than one on the shop's own domain. Real businesses rarely work that way." });
  }

  // Reviews.
  if (has(check, "shop-imported-reviews")) {
    out.push({
      tone: "bad",
      text: "The reviews on this shop are added with a tool that copies reviews from marketplaces such as AliExpress. Those reviews may be about a different seller or product, so they tell you little about this shop.",
    });
  } else if (has(check, "shop-internal-reviews") || /run by the shop itself/i.test(ev(check, "Reviews") || "")) {
    const tool = String(ev(check, "Reviews") || "").replace(/\s*\(run by the shop itself.*\)$/i, "");
    // Informational, not a warning: most honest shops use these apps too, so it does not lower the score.
    out.push({
      tone: "neutral",
      text: `The reviews on this site are collected by the shop itself${tool ? ` (${tool})` : ""}, which is common for honest shops too. The owner can choose which reviews to show, so also read reviews on independent sites such as Trustpilot or Sitejabber before you buy.`,
    });
  } else if (/independent/i.test(ev(check, "Reviews") || "")) {
    out.push({ tone: "good", text: "The shop links to an independent review service, so customers can leave reviews the owner cannot simply delete. Read the negative reviews too." });
  }

  // Payment.
  if (has(check, "shop-risky-payment-only")) {
    out.push({
      tone: "bad",
      text: "The only payment methods mentioned are ones without buyer protection, such as cryptocurrency, bank transfer or money transfer services. If the product never arrives, money sent this way is almost impossible to get back. Fake shops prefer these methods for exactly that reason.",
    });
  } else if (/card or paypal/i.test(ev(check, "Payment methods") || "")) {
    out.push({
      tone: "good",
      text: `We have identified payment methods such as cards or PayPal that offer you the option to get your money back if a product is not delivered or another dispute arises with the merchant. There is never a 100% guarantee, and a shop may still push you towards another payment method, so make sure you pay with the method you want.${has(check, "shop-crypto-payment") ? " The shop also accepts cryptocurrency: avoid paying that way, because it cannot be refunded." : ""}`,
    });
  }

  // Price, refunds, pressure.
  if (has(check, "shop-huge-discount")) {
    out.push({
      tone: "bad",
      text: `The shop advertises discounts of up to ${ev(check, "Biggest discount advertised")}. Prices far below what other shops charge are the most common lure of fake shops. If a deal looks too good to be true, it usually is.`,
    });
  }
  if (has(check, "shop-no-refunds")) {
    out.push({ tone: "bad", text: "The shop states that purchases cannot be refunded or returned. That leaves you with no way out if something goes wrong." });
  } else if (has(check, "shop-no-refund-policy")) {
    out.push({ tone: "bad", text: "We could not find a refund or return policy. Legitimate shops explain how you can return a product and get your money back." });
  } else if (ev(check, "Refund policy") === "Found") {
    out.push({ tone: "good", text: "The shop has a refund or return policy. Read it before you buy: some shops make returns so expensive that a refund is not worth it." });
  }
  if (has(check, "shop-pressure")) {
    out.push({
      tone: "bad",
      text: "The page uses pressure tactics such as countdown timers or \"only a few left\" messages. These are designed to make you buy before you have time to check the shop.",
    });
  }
  return out;
}

/* ---------- Technical ---------- */

function sslText(check) {
  if (!check) return null;
  if (check.status === "unavailable") return { tone: "neutral", text: "We could not check the website's security certificate this time." };
  if (check.status === "pass") {
    return {
      tone: "good",
      text: `A valid SSL certificate was found${ev(check, "Issued by") ? `, issued by ${ev(check, "Issued by")}` : ""}. It encrypts the communication between your computer and the website. However, scammers can get a free certificate too, so the padlock alone does not prove a site is honest. Never enter your details on a site without one.`,
    };
  }
  return { tone: "bad", text: `${sentenceList(labels(check))} Do not enter passwords or card details on this site.` };
}

function addressText(patterns, impersonation, redirects) {
  const bad = [...labels(patterns), ...labels(impersonation), ...labels(redirects)];
  if (bad.length > 0) {
    return { tone: "bad", text: `We found tricks in the web address that scammers often use. ${sentenceList(bad.slice(0, 4))}` };
  }
  if (!patterns && !impersonation) return null;
  return {
    tone: "good",
    text: "The web address looks normal. It does not imitate a well-known brand with a look-alike spelling, and it does not use hidden redirects or other link tricks to disguise where it leads.",
  };
}

function contentText(check) {
  if (!check || check.status === "info") return null;
  if (check.status === "unavailable") return { tone: "neutral", text: "We could not read the page itself, so login forms and copied brand pages were not checked." };
  if (check.findings.length > 0) return { tone: "bad", text: `${sentenceList(labels(check))} This is a classic sign of a phishing page built to steal what you type.` };
  return { tone: "good", text: "The page does not contain a fake login form, and it does not pose as a brand it does not belong to." };
}

/* ---------- Reputation ---------- */

function blocklistText(safeBrowsing, lists, virusTotal) {
  const bad = [...labels(safeBrowsing), ...labels(lists), ...labels(virusTotal)];
  if (bad.length > 0) {
    return {
      tone: "bad",
      text: `This website appears on security blocklists. ${sentenceList(bad)} Security researchers have confirmed it is dangerous: do not sign in, pay or download anything here.`,
    };
  }
  const checked = [
    safeBrowsing?.status === "pass" && "Google Safe Browsing",
    lists?.status === "pass" && "the Phishing.Database and URLhaus blocklists",
    virusTotal?.status === "pass" && "VirusTotal",
  ].filter(Boolean);
  if (checked.length === 0) return { tone: "neutral", text: "We could not consult the security blocklists this time, so this site's reputation is unknown." };
  return {
    tone: "good",
    text: `This website is not listed on ${checked.join(", ").replace(/, ([^,]*)$/, " or $1")}. That is a good sign, but new scam sites are often not listed yet, so it is not a guarantee.`,
  };
}

function reportsText(check) {
  if (!check || check.status === "unavailable") return null;
  const reporters = check.data?.reporters || 0;
  if (reporters === 0) return null;
  if (check.data?.protectedSite) {
    return {
      tone: "neutral",
      text: "Some people have reported this website. Because it is a very well-known site, reports are reviewed by our team by hand and do not change its score automatically.",
    };
  }
  if (check.data?.verified) {
    return {
      tone: "bad",
      text: "People reported this website as a scam, and our team checked and confirmed those reports. Do not trust this site.",
    };
  }
  if (check.findings.length > 0) {
    return {
      tone: "bad",
      text: `${reporters} different people have reported this website as a scam in recent months. Each person, and each home or office network, is counted only once, so these are separate reports. Take them seriously.`,
    };
  }
  return { tone: "neutral", text: "One person has reported this website as a possible scam. A single report is not verified, so we do not count it, but stay alert." };
}

/* ---------- Layout ---------- */

const TONE_DOT = { good: "bg-success", bad: "bg-danger", neutral: "bg-line-strong" };
const TONE_LABEL = { good: "Good sign", bad: "Warning sign", neutral: "Note" };

function Section({ icon: Icon, title, items }) {
  const visible = items.filter(Boolean);
  if (visible.length === 0) return null;
  return (
    <div>
      <h3 className="flex items-center gap-2 text-[0.9375rem] font-semibold text-fg">
        <Icon className="size-4 text-primary-ink" strokeWidth={2} aria-hidden="true" />
        {title}
      </h3>
      <div className="mt-3 space-y-3">
        {visible.map((item, index) => (
          <p key={index} className="flex gap-3 text-sm leading-relaxed text-muted">
            <span className={cn("mt-[0.45rem] size-2 shrink-0 rounded-full", TONE_DOT[item.tone])} aria-hidden="true" />
            <span>
              <span className="sr-only">{TONE_LABEL[item.tone]}: </span>
              {item.text}
            </span>
          </p>
        ))}
      </div>
    </div>
  );
}

export function ReviewDetails({ checks }) {
  const [open, setOpen] = useState(true);
  const find = (id) => checks.find((check) => check.id === id);
  const shop = find("shop");
  const isShop = Boolean(shop?.data?.isShop);

  const website = [popularityText(find("popularity")), domainAgeText(find("domain-age")), ...shopTexts(shop)];
  const technical = [sslText(find("ssl")), addressText(find("url-patterns"), find("impersonation"), find("redirects")), contentText(find("content"))];
  const reputation = [blocklistText(find("safe-browsing"), find("threat-lists"), find("virustotal")), reportsText(find("community-reports"))];

  return (
    <Card as="section" aria-labelledby="review-heading">
      <h2 id="review-heading">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="review-panel"
          className="flex w-full items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-surface-2/40 sm:px-6"
        >
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-ink" aria-hidden="true">
            <FileText className="size-4" strokeWidth={1.9} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-fg">Review details</span>
            <span className="mt-0.5 block text-sm font-normal text-muted">What we found, explained in plain words.</span>
          </span>
          <ChevronDown className={cn("size-5 shrink-0 text-subtle transition-transform", open ? "rotate-180" : "")} strokeWidth={2} aria-hidden="true" />
        </button>
      </h2>
      <div id="review-panel" className={cn("print-open space-y-7 border-t border-line px-5 py-6 sm:px-6", open ? "block" : "hidden")}>
        <Section icon={isShop ? Store : Globe} title={isShop ? "Webshop analysis" : "Website analysis"} items={website} />
        <Section icon={ShieldCheck} title="Technical analysis" items={technical} />
        <Section icon={Globe} title="Reputation" items={reputation} />
      </div>
    </Card>
  );
}
