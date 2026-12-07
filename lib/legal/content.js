/**
 * Text of the legal pages (/privacy-policy, /terms-and-conditions, /disclaimer), kept as plain data so
 * the pages, the footer, the sitemap and the tests all use one source. Every statement about data
 * describes what the code actually does (see the files named in the comments); nothing about the
 * operator's company, address or certifications is stated because it is not known.
 *
 * Text format: paragraphs and list items are strings; "[label](/path)" makes a link.
 * Plain module (relative imports) so the tests can load it.
 */
import { SITE_NAME } from "../site.js";

/* ---------------------------------------------------------------- Privacy Policy */

const PRIVACY = {
  path: "/privacy-policy",
  label: "Privacy Policy",
  title: "Privacy Policy",
  description: `How ${SITE_NAME} handles the website addresses you check, the scam reports you send and the technical data needed to run the site.`,
  intro: [
    `This policy explains what information ${SITE_NAME} ("we", "us") handles when you use www.scammentor.com, why, and who else is involved. We have tried to write it plainly. If anything is unclear, please [contact us](/contact-us).`,
  ],
  sections: [
    {
      id: "summary",
      heading: "The short version",
      blocks: [
        {
          list: [
            "You can check websites and report scams without creating an account or giving us your name.",
            "We store the website addresses you check and the reports you send, so we can show results and protect other people.",
            "An email address is only stored if you choose to add one to a scam report.",
            "We do not use advertising, analytics or tracking cookies, and we do not sell your information.",
            "To check a website we look it up with outside security and registry services. They receive the website address, not information about you.",
          ],
        },
      ],
    },
    {
      id: "information-we-collect",
      heading: "Information we collect",
      blocks: [
        { subheading: "Website addresses you check" },
        {
          p: "When you check a website, we receive the address you enter and store it together with the scan result and the time of the scan. If the address contains extra parts after the domain (such as a path or query string), the full address is stored privately with your scan.",
        },
        { subheading: "Scam reports" },
        { p: "When you report a website we store what you enter in the form:" },
        {
          list: [
            "the website address you report;",
            "the category and reason you choose;",
            "the description you write (up to 2,000 characters). Please do not include personal details such as card numbers, passwords or other people's information;",
            "your email address, only if you choose to add it.",
          ],
        },
        { subheading: "A guest identifier for your browser" },
        {
          p: "There are no user accounts. To link your scans and reports to the same visitor, your browser is automatically given an anonymous guest identifier by Firebase Authentication, a Google service. It is a random code, not your name or email, and it is kept in your browser's storage.",
        },
        { subheading: "Technical information" },
        {
          p: "Like any website, our servers receive your IP address and basic request details when you visit. We use your IP address to limit abuse (for example, too many scans or reports in a short time). For scam reports we store a one-way, salted hash of your IP address and of your network, not the address itself, so repeated or coordinated reports can be recognised. Our hosting provider also processes this technical information to deliver the website.",
        },
      ],
    },
    {
      id: "cookies",
      heading: "Cookies and browser storage",
      blocks: [
        {
          p: `${SITE_NAME} does not use advertising, analytics or tracking cookies. Your browser stores two things for the site to work:`,
        },
        {
          list: [
            "your light or dark theme choice, saved in your browser's local storage;",
            "the anonymous guest identifier described above, saved by Firebase Authentication.",
          ],
        },
        { p: "You can remove both at any time by clearing this site's data in your browser settings." },
      ],
    },
    {
      id: "how-we-use-information",
      heading: "How we use information",
      blocks: [
        {
          list: [
            "to scan websites and show you the result;",
            "to publish public website reviews (see below);",
            "to include community reports in a website's trust score and to show how many reports a website has received;",
            "to review reports, detect fake or coordinated reports, and contact you about your report if you gave an email address;",
            "to prevent abuse, keep the service secure and fix problems.",
          ],
        },
      ],
    },
    {
      id: "public-information",
      heading: "What is shown publicly",
      blocks: [
        {
          p: "When a website's main address (for example example.com) is checked, its result becomes a public review page at /check-website/{domain}, which anyone can see and search engines can index. Public reviews never show who checked the website.",
        },
        {
          p: "When you check a longer address (with a path or query string), that full address is not published. Only the website's main domain may later get its own review.",
        },
        {
          p: "For scam reports, review pages only show totals, such as the number of reports and the categories chosen. Your description, email address and guest identifier are never shown publicly.",
        },
      ],
    },
    {
      id: "third-party-services",
      heading: "Third-party services",
      blocks: [
        { p: "We rely on these services to run the site and to check websites:" },
        {
          list: [
            "Vercel hosts the website.",
            "Google Firebase (Firestore and Firebase Authentication) stores scans, reports and review pages, and provides the anonymous guest identifier.",
            "To check a website, its address or domain is looked up with domain registries (RDAP), DNS, URLhaus (abuse.ch), the Tranco popularity list and, when enabled, Google Safe Browsing and VirusTotal. Our server also connects to the website itself. These services receive the website address being checked, not your IP address or identity.",
            "When a new public review page is published, its address is announced to search engines through IndexNow.",
          ],
        },
        { p: "Each service handles information under its own privacy policy." },
      ],
    },
    {
      id: "sharing",
      heading: "Sharing and disclosure",
      blocks: [
        {
          p: "We do not sell or rent your information, and we do not share it for advertising. Besides the services listed above, we may disclose information only if required by law, or where necessary to protect people from fraud or to protect the safety and security of the service.",
        },
      ],
    },
    {
      id: "storage-and-security",
      heading: "Storage and security",
      blocks: [
        {
          p: "Information is stored in Google Firebase. Access is restricted: visitors cannot read other people's scans or reports, and reports can only be read by moderators. Connections to the site are encrypted (HTTPS). No method of storing or sending information is completely secure, so we cannot guarantee absolute security.",
        },
      ],
    },
    {
      id: "retention",
      heading: "How long we keep information",
      blocks: [
        {
          p: "Scans, scam reports and public review pages are currently kept until they are deleted; we do not delete them automatically. Public review pages are updated when a website is checked again.",
        },
        { p: "You can ask us to delete information you submitted at any time (see below)." },
      ],
    },
    {
      id: "your-rights",
      heading: "Your choices and rights",
      blocks: [
        {
          p: "Depending on where you live, you may have the right to ask for access to, correction of or deletion of information about you, or to object to how it is used. To make a request, please [contact us](/contact-us). Because we do not ask for names or accounts, it helps to include the website address you checked or reported, roughly when, and the email address you used (if any), so we can find it.",
        },
        { p: "You can also clear this site's data in your browser at any time to remove your guest identifier and theme setting." },
      ],
    },
    {
      id: "changes",
      heading: "Changes to this policy",
      blocks: [
        {
          p: "We may update this policy when the service changes. The current version is always published on this page. If a change is significant, we will make it clear on the website.",
        },
      ],
    },
    {
      id: "contact",
      heading: "Contact",
      blocks: [{ p: "Questions about this policy or your information: please use our [Contact page](/contact-us)." }],
    },
  ],
};

/* ---------------------------------------------------------------- Terms & Conditions */

const TERMS = {
  path: "/terms-and-conditions",
  label: "Terms & Conditions",
  title: "Terms and Conditions",
  description: `The terms for using ${SITE_NAME}: what the website checker does, how to read trust scores, rules for scam reports, and the limits of our service.`,
  intro: [
    `These terms apply to your use of ${SITE_NAME} at www.scammentor.com. Please read them together with our [Privacy Policy](/privacy-policy) and [Disclaimer](/disclaimer).`,
  ],
  sections: [
    {
      id: "acceptance",
      heading: "Acceptance of these terms",
      blocks: [{ p: "By using the website you agree to these terms. If you do not agree, please do not use the service." }],
    },
    {
      id: "service",
      heading: "What ScamMentor does",
      blocks: [
        {
          p: `${SITE_NAME} is a free tool that checks websites for signs of scams, phishing and malware. It looks at public technical information, such as domain registration, security certificates, DNS records, redirects, look-alike domain names, threat lists and reports from other visitors, and summarises the result as a trust score with an explanation.`,
        },
        { p: "You can use the website checker and send scam reports without creating an account." },
      ],
    },
    {
      id: "scores",
      heading: "Trust scores and risk assessments",
      blocks: [
        {
          p: "A trust score is an automated assessment based on the checks that could run at the time of the scan. It is an indicator, not a guarantee and not a finding of fact about the website or its owner.",
        },
        {
          list: [
            "A good score does not prove that a website is safe or legitimate.",
            "A poor score does not prove that a website is fraudulent.",
            "Some checks depend on outside services and may not run every time. Results can also change as websites change.",
          ],
        },
      ],
    },
    {
      id: "your-responsibility",
      heading: "Your responsibility",
      blocks: [
        {
          p: "You remain responsible for your own decisions. Before you share personal information, sign in, download anything or make a payment on any website, assess the risk yourself and verify the website through other trusted sources. Our results are one input to that decision, not a replacement for it.",
        },
      ],
    },
    {
      id: "acceptable-use",
      heading: "Acceptable use",
      blocks: [
        { p: "When using the service you agree not to:" },
        {
          list: [
            "submit false, misleading or malicious reports, or reports meant to harm a legitimate website or business;",
            "include other people's personal information, passwords, card numbers or other sensitive data in reports;",
            "use the service to attack, overload or probe websites, or to scan addresses you are not allowed to access;",
            "send automated or excessive requests, bypass rate limits, or interfere with the security of the service;",
            "copy the service or its results in bulk, or present them as your own;",
            "use the service for anything unlawful.",
          ],
        },
        { p: "We may limit or block access where we see misuse." },
      ],
    },
    {
      id: "reports",
      heading: "Scam reports and submitted content",
      blocks: [
        {
          p: "Reports must be honest and based on your own experience or knowledge. Reports are checked for abuse before they count, and we may hold, reject or remove any report. Totals of reports may appear on a website's public review page and may affect its trust score. Your description and contact details are not published.",
        },
        {
          p: "By sending a report you allow us to store it, use it to assess the website and show it in summarised form, as described in our [Privacy Policy](/privacy-policy).",
        },
      ],
    },
    {
      id: "reviews",
      heading: "Public website reviews",
      blocks: [
        {
          p: "Websites that are checked receive an automatically generated public review page. If you are responsible for a website and believe its review is inaccurate, you can check the site again from its review page after fixing an issue, or [contact us](/contact-us).",
        },
      ],
    },
    {
      id: "intellectual-property",
      heading: "Intellectual property",
      blocks: [
        {
          p: `The ${SITE_NAME} name, logo, design and the text and software of this website belong to ${SITE_NAME} or its licensors. You may share links to review pages and quote individual results with a link back to the source. Website names and trademarks shown in reviews belong to their owners and are used only to identify the website being checked.`,
        },
      ],
    },
    {
      id: "external-links",
      heading: "External websites",
      blocks: [
        {
          p: "Results and pages may mention or link to other websites. We do not control them and are not responsible for their content, security or practices. Opening a website we have flagged as risky is at your own risk.",
        },
      ],
    },
    {
      id: "availability",
      heading: "Service availability",
      blocks: [
        {
          p: "The service is provided free of charge, \"as is\" and \"as available\". We do not promise that it will always be available, uninterrupted or free of errors, and we may change, suspend or stop any part of it at any time.",
        },
      ],
    },
    {
      id: "liability",
      heading: "Limitation of liability",
      blocks: [
        {
          p: `To the fullest extent permitted by applicable law, ${SITE_NAME} is not liable for any loss or damage arising from your use of, or reliance on, the service or its results, including losses from transactions with, or information shared with, any website. Nothing in these terms excludes or limits any liability that cannot be excluded or limited under applicable law.`,
        },
      ],
    },
    {
      id: "changes",
      heading: "Changes to these terms",
      blocks: [
        {
          p: "We may update these terms when the service changes. The current version is always published on this page, and continuing to use the service after a change means you accept the updated terms.",
        },
      ],
    },
    {
      id: "contact",
      heading: "Contact",
      blocks: [{ p: "Questions about these terms: please use our [Contact page](/contact-us)." }],
    },
  ],
};

/* ---------------------------------------------------------------- Disclaimer */

const DISCLAIMER = {
  path: "/disclaimer",
  label: "Disclaimer",
  title: "Disclaimer",
  description: `${SITE_NAME} trust scores are automated risk assessments, not guarantees. Read what our website checks can and cannot tell you before you trust a site.`,
  intro: [
    `${SITE_NAME} helps you spot warning signs before you trust a website. Please read this disclaimer to understand what our results mean, and what they do not.`,
  ],
  sections: [
    {
      id: "what-we-are",
      heading: "A risk-assessment tool",
      blocks: [
        {
          p: `${SITE_NAME} is an automated website-analysis and risk-assessment tool. It reviews public technical information about a website and reports from other visitors, and summarises what it finds as a trust score with an explanation.`,
        },
      ],
    },
    {
      id: "no-guarantee",
      heading: "Results are not guarantees",
      blocks: [
        {
          list: [
            "A safe or low-risk result does not guarantee that a website is legitimate, honest or secure.",
            "A risky result does not by itself establish that a website is fraudulent or that its owner has done anything wrong.",
            "Trust scores are assessments based on the information available at the time of the scan, not statements of fact.",
          ],
        },
      ],
    },
    {
      id: "limitations",
      heading: "Limitations",
      blocks: [
        {
          list: [
            "Results depend on the technical information we can collect and on third-party data, such as domain registries and threat lists, which can be incomplete, delayed or wrong.",
            "Some checks may not run during a scan; they are then marked as not run rather than counted as safe.",
            "New or well-disguised malicious websites may not be detected.",
            "Website ownership, content, reputation and security can change at any time after a scan.",
            "Community reports come from visitors. They are checked for abuse but cannot all be independently verified.",
          ],
        },
      ],
    },
    {
      id: "not-advice",
      heading: "Not professional advice",
      blocks: [
        {
          p: `${SITE_NAME} does not provide financial, legal or professional cybersecurity advice. If you need advice about a specific situation, please consult a qualified professional.`,
        },
      ],
    },
    {
      id: "verify",
      heading: "Always verify before you trust",
      blocks: [
        {
          p: "Before you make a payment, sign in or share sensitive information, verify the website yourself: check the exact address, look for independent reviews, contact the business through details you already trust, and prefer payment methods that offer buyer protection.",
        },
        {
          p: "If you have already lost money or shared financial details, contact your bank or card issuer immediately and report the fraud to your national authority, such as cybercrime.gov.in in India or reportfraud.ftc.gov in the US.",
        },
      ],
    },
    {
      id: "more",
      heading: "More information",
      blocks: [
        {
          p: "See our [Terms and Conditions](/terms-and-conditions) and [Privacy Policy](/privacy-policy). If you believe a review is wrong, please [contact us](/contact-us).",
        },
      ],
    },
  ],
};

export const LEGAL_PAGES = [PRIVACY, TERMS, DISCLAIMER];
export const LEGAL_PAGE = { privacy: PRIVACY, terms: TERMS, disclaimer: DISCLAIMER };

/** Footer links for the Legal group. */
export const LEGAL_LINKS = LEGAL_PAGES.map((page) => ({ href: page.path, label: page.label }));

/** Next.js metadata for a legal page: unique title and description, self-canonical, Open Graph, indexable. */
export function legalMetadata(page) {
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: page.path },
    robots: { index: true, follow: true },
    openGraph: {
      type: "website",
      url: page.path,
      siteName: SITE_NAME,
      locale: "en_US",
      title: `${page.title} | ${SITE_NAME}`,
      description: page.description,
    },
  };
}

/** Split text with "[label](/path)" links into parts: strings and { label, href }. */
export function parseLinks(text) {
  const parts = [];
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push({ label: match[1], href: match[2] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Every link href used in a page's text. */
export function pageLinks(page) {
  const texts = [
    ...page.intro,
    ...page.sections.flatMap((section) => section.blocks.flatMap((block) => block.list || [block.p || block.subheading || ""])),
  ];
  return texts.flatMap((text) => parseLinks(text).filter((part) => typeof part !== "string").map((part) => part.href));
}
