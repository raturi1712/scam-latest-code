import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageHeading } from "@/components/ui/PageHeading";
import { CHECK_INFO, MAIN_CHECK_IDS } from "@/lib/scanner/check-info";
import { MAX_REPORTERS_PER_NETWORK, PROTECTED_RANK, REPORT_WINDOW_DAYS, BURST_LIMIT, BURST_WINDOW_HOURS } from "@/lib/scanner/checks/community-reports";
import { CRITICAL_FLOOR, PER_CHECK_CAP, REPUTATION_CAP, SUPPORTING_CAP } from "@/lib/scoring/risk-score";
import { RISK_LEVELS } from "@/lib/scoring/levels";
import {
  ESTABLISHED_MAX_RANK,
  ESTABLISHED_MIN_AGE_DAYS,
  MIN_READABLE_TEXT,
  RESERVED_EXAMPLE_DOMAINS,
  SHORT_REVIEW_TTL_MS,
  STABLE_REVIEW_TTL_MS,
} from "@/lib/domains/review";
import { PUBLISH_LIMITS } from "@/lib/server/visitor-check";
import { SITE_NAME } from "@/lib/site";

/**
 * /how-we-check-websites: how a ScamMentor review is made, written once so the individual reviews
 * (/check-website/{domain}) can link here instead of repeating it. Every number on this page is read
 * from the code that applies it (scanner, scoring, community reports, review freshness, search
 * eligibility, publishing limits), so the page
 * cannot drift from what the scanner actually does.
 */

export const metadata = {
  title: "How we check websites",
  description: `How ${SITE_NAME} checks a website: the ${MAIN_CHECK_IDS.length} security checks, how the trust score is calculated, how community reports are counted, which reviews appear in search, how reviews are published, and what an automated review cannot tell you.`,
  alternates: { canonical: "/how-we-check-websites" },
};

const OPTIONAL_IDS = Object.keys(CHECK_INFO).filter((id) => CHECK_INFO[id].tier === "optional");
const HOURS = (ms) => Math.round(ms / 3_600_000);

const SECTIONS = [
  { id: "checks", label: "The checks" },
  { id: "scoring", label: "The trust score" },
  { id: "unknown", label: "Checks that cannot run" },
  { id: "community-reports", label: "Community reports" },
  { id: "reviews", label: "Public reviews" },
  { id: "search", label: "Reviews in search results" },
  { id: "publishing", label: "How reviews are published" },
  { id: "limits", label: "Limits" },
];

export default function HowWeCheckPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <PageHeading
        eyebrow="Methodology"
        title="How we check websites"
        description={`Every ${SITE_NAME} review is made by the same automated, rule-based scan. This page explains what it looks at, how the result is scored, and where its limits are.`}
      />

      <nav aria-label="On this page" className="rounded-xl border border-line bg-surface px-5 py-4">
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className="font-medium text-primary-ink hover:underline">
                {section.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Card as="section" id="checks" aria-labelledby="checks-heading" className="scroll-mt-24">
        <CardHeader
          title={<span id="checks-heading">The checks</span>}
          description={`${MAIN_CHECK_IDS.length} checks run on every scan. ${OPTIONAL_IDS.length} more are add-ons that count only when they actually ran.`}
        />
        <dl className="divide-y divide-line">
          {[...MAIN_CHECK_IDS, ...OPTIONAL_IDS].map((id) => (
            <div key={id} className="px-5 py-4 sm:px-6">
              <dt className="text-sm font-semibold text-fg">
                {CHECK_INFO[id].label}
                {CHECK_INFO[id].tier === "optional" ? <span className="ml-2 text-xs font-medium text-subtle">add-on</span> : null}
              </dt>
              <dd className="mt-1 text-sm leading-relaxed text-fg/85">{CHECK_INFO[id].what}</dd>
              <dd className="mt-1 text-sm leading-relaxed text-muted">{CHECK_INFO[id].matters}</dd>
            </div>
          ))}
        </dl>
        <p className="border-t border-line px-5 py-4 text-sm leading-relaxed text-muted sm:px-6">
          Each review also records context that does not change the score: the hosting network, the server&apos;s HTTP answer and
          security headers, and the domain&apos;s DNS and email records (SPF and DMARC). A page on a free hosting platform never borrows
          the platform&apos;s age or popularity: those checks are marked as not verified for it.
        </p>
      </Card>

      <Card as="section" id="scoring" aria-labelledby="scoring-heading" className="scroll-mt-24">
        <CardHeader title={<span id="scoring-heading">The trust score</span>} description="Transparent, additive and rule-based. No machine learning." />
        <div className="space-y-3 px-5 py-5 text-sm leading-relaxed text-fg/85 sm:px-6">
          <p>
            Each warning sign a check finds carries a fixed number of risk points. The points are added up, and the trust score is 100
            minus that total, so 100 means no warning signs were found.
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>A warning sign is counted once, even when two checks report it.</li>
            <li>
              When several blocklists flag the same site, only the strongest listing is scored; the others are shown as confirmation.
            </li>
            <li>
              Weak context signals (a young domain, very few visitors, a hidden owner, free hosting) add at most {SUPPORTING_CAP} points
              together, so on their own they can never move a site out of Low Risk.
            </li>
            <li>
              One check adds at most {PER_CHECK_CAP} points ({REPUTATION_CAP} for blocklists), so a single noisy check cannot decide the
              result alone.
            </li>
            <li>Nothing subtracts points: a valid HTTPS certificate is worth exactly zero, because scam sites get them for free too.</li>
            <li>
              A confirmed phishing or malware listing always sets the risk to at least {CRITICAL_FLOOR} points (High Risk), whatever
              else looks fine.
            </li>
          </ul>
          <dl className="mt-2 grid gap-3 sm:grid-cols-3">
            {RISK_LEVELS.map((level) => (
              <div key={level.id} className="rounded-xl border border-line px-4 py-3">
                <dt className="font-semibold text-fg">{level.label}</dt>
                <dd className="mt-0.5 text-muted">
                  Trust score {level.trustMin}–{level.trustMax}. {level.blurb}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>

      <Card as="section" id="unknown" aria-labelledby="unknown-heading" className="scroll-mt-24">
        <CardHeader title={<span id="unknown-heading">Checks that cannot run</span>} />
        <div className="space-y-3 px-5 py-5 text-sm leading-relaxed text-fg/85 sm:px-6">
          <p>
            Sometimes a check cannot complete: a registry offers no public lookup, a site blocks automated visitors, or a service does
            not answer in time. That check adds no points and is never counted as passed. Unknown is not the same as safe.
          </p>
          <p>
            The review says which checks could not run and why, marks the result as a partial scan, and a trust score built on limited
            information is labelled as such. Run the check again later before relying on it.
          </p>
        </div>
      </Card>

      <Card as="section" id="community-reports" aria-labelledby="reports-heading" className="scroll-mt-24">
        <CardHeader title={<span id="reports-heading">Community reports</span>} description={`Reports sent through the Report a Website form in the last ${REPORT_WINDOW_DAYS} days.`} />
        <div className="space-y-3 px-5 py-5 text-sm leading-relaxed text-fg/85 sm:px-6">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>A single report never changes the score. Reports count from two independent reporters, and more reporters count more.</li>
            <li>
              Each person counts once per site. Anonymous reports from the same home or office network count as one reporter, and one
              network never counts as more than {MAX_REPORTERS_PER_NETWORK}.
            </li>
            <li>
              More than {BURST_LIMIT} reports about one site within {BURST_WINDOW_HOURS} hours are held until a moderator reviews them.
            </li>
            <li>Moderators can confirm or reject reports. Rejected reports never count.</li>
            <li>
              Official brand domains and the {PROTECTED_RANK.toLocaleString("en-US")} most visited websites are protected: reports about
              them are reviewed by hand and never change their score automatically.
            </li>
          </ul>
          <p>
            Seen a scam? <Link href="/report-website" className="font-medium text-primary-ink hover:underline">Report a website</Link>.
          </p>
        </div>
      </Card>

      <Card as="section" id="reviews" aria-labelledby="reviews-heading" className="scroll-mt-24">
        <CardHeader title={<span id="reviews-heading">Public reviews</span>} />
        <div className="space-y-3 px-5 py-5 text-sm leading-relaxed text-fg/85 sm:px-6">
          <p>
            Each domain has one public review at <span className="font-url">/check-website/&#123;domain&#125;</span>, built from a scan
            of the domain&apos;s home page, never from a link a visitor pasted, because pasted links can carry private details.
          </p>
          <p>
            A Low Risk review where every core check completed is reused for up to {HOURS(STABLE_REVIEW_TTL_MS) / 24} days; any other
            review for up to {HOURS(SHORT_REVIEW_TTL_MS)} hours. After that, the next check runs a fresh scan. Anyone can ask for a rescan
            from the review page, and every review shows when it was last checked.
          </p>
          <p>
            Every sentence on a review is generated from that scan&apos;s recorded results: registry dates, certificates, DNS and email
            records, hosting, page content and blocklist answers. Nothing is written by hand and nothing is filled in when data is
            missing.
          </p>
        </div>
      </Card>

      <Card as="section" id="search" aria-labelledby="search-heading" className="scroll-mt-24">
        <CardHeader
          title={<span id="search-heading">Reviews in search results</span>}
          description="Every review can be opened. Only reviews with enough real information are offered to search engines."
        />
        <div className="space-y-3 px-5 py-5 text-sm leading-relaxed text-fg/85 sm:px-6">
          <p>
            <strong className="font-semibold text-fg">Not being in search results does not mean a website is a scam.</strong> These rules
            only decide whether a review page has enough to say to be worth showing in search engines. They never change the trust
            score or the risk level, and a review that is left out of search can still be opened and shared like any other.
          </p>
          <p>A review is kept out of search results (marked &ldquo;noindex&rdquo;) when:</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <span className="font-medium text-fg">The site could not be checked.</span> The domain does not resolve, the site never
              answered, or more than one of the core checks (registration, SSL certificate, DNS, HTTP response) could not run. Link
              shorteners are left out too, because their page would describe someone else&apos;s site.
            </li>
            <li>
              <span className="font-medium text-fg">It is a reserved example domain.</span>{" "}
              {RESERVED_EXAMPLE_DOMAINS.join(", ")} and their subdomains are set aside for documentation and examples, so they host no
              real website.
            </li>
            <li>
              <span className="font-medium text-fg">The domain is parked or offered for sale.</span> This needs at least two independent
              signs, and at least one must come from the page itself: the page is served by a domain-parking service, it says the domain
              is for sale or parked, or the site answered from a domain marketplace. A domain that uses a parking service&apos;s name
              servers, or a page that is almost empty, supports that conclusion but never decides it alone. The default name servers of
              registrars and hosting companies are not counted as parking.
            </li>
            <li>
              <span className="font-medium text-fg">The page has almost no readable text.</span> The home page could be read but has
              fewer than {MIN_READABLE_TEXT} characters of visible text, so there is nothing about the site to describe.
            </li>
            <li>
              <span className="font-medium text-fg">The page is a default page.</span> A web server&apos;s or hosting panel&apos;s
              placeholder (such as &ldquo;Welcome to nginx&rdquo; or &ldquo;It works!&rdquo;), a bare file listing, or a page titled
              &ldquo;Coming soon&rdquo; or &ldquo;Under construction&rdquo;: the server is set up, but no website is published yet.
            </li>
            <li>
              <span className="font-medium text-fg">The home page does not exist or the server failed.</span> The home page answered
              &ldquo;not found&rdquo; (HTTP 404 or 410), or the server answered with an error (HTTP 5xx) and the site is not an
              established one.
            </li>
            <li>
              <span className="font-medium text-fg">The page could not be read and the site is not established.</span> Bot
              protection, a block page or a page built entirely with JavaScript means the content is unknown, not empty, and it is not
              held against the site. Such a review is still shown in search when the site is established.
            </li>
            <li>
              <span className="font-medium text-fg">The address is not a web page.</span> It answered with a file or data, such as a
              PDF or JSON, instead of a page.
            </li>
          </ul>
          <p>
            A site counts as <span className="font-medium text-fg">established</span> when every core check ran and it is either among
            the {ESTABLISHED_MAX_RANK.toLocaleString("en-US")} most visited websites in the Tranco ranking or was registered at least{" "}
            {ESTABLISHED_MIN_AGE_DAYS} days ago. A short server outage or a site that blocks automated visitors therefore does not remove
            an established site&apos;s review from search.
          </p>
          <p>
            These rules are applied each time a review is saved, so a review can move into or out of search results after a rescan. A
            domain that has never been checked has no review yet: its page only offers to check it and is not shown in search.
          </p>
        </div>
      </Card>

      <Card as="section" id="publishing" aria-labelledby="publishing-heading" className="scroll-mt-24">
        <CardHeader
          title={<span id="publishing-heading">How reviews are published</span>}
          description="Anyone can scan a website. Public reviews are protected against automated mass creation."
        />
        <div className="space-y-3 px-5 py-5 text-sm leading-relaxed text-fg/85 sm:px-6">
          <p>
            Every scan returns its full result. Whether that scan also becomes, or refreshes, the domain&apos;s public review depends on
            two safeguards.
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <span className="font-medium text-fg">The request must come from this website.</span> When you scan from {SITE_NAME}, your
              browser tells our server which website sent the request. Scans sent without that information, for example by scripts or
              other tools, still get their result but publish nothing; requests sent from another website are refused. This only shows
              where a request says it was sent from. It does not identify you, and it cannot prove that a request came from a real
              person, which is why the daily limits below also apply.
            </li>
            <li>
              <span className="font-medium text-fg">New reviews are limited per day.</span> At most {PUBLISH_LIMITS.perVisitorDaily} new
              public reviews can be created from one network each day, and at most {PUBLISH_LIMITS.globalDaily} across the whole site.
              A network means IPv4 addresses that share their first three numbers (a /24 range) or IPv6 addresses that share their first
              48 bits (a /48 range), so switching between addresses on the same connection does not reset the limit. The network is
              recorded only as a salted, one-way hash for this count. People who share a network, such as an office, share its limit.
            </li>
            <li>
              <span className="font-medium text-fg">Refreshing a review uses no new-review slot.</span> Rescanning a domain that already
              has a review updates it, subject to the first safeguard, without using one of the day&apos;s new-review slots.
            </li>
          </ul>
          <p>
            Scanning a deeper link on a site that has no review yet can start a review of that site&apos;s home page in the background;
            it follows the same rules and counts as a new review. If the daily limits cannot be checked for a moment, the scan still
            works, but no new review is created until they can.
          </p>
        </div>
      </Card>

      <section id="limits" aria-labelledby="limits-heading" className="scroll-mt-24 rounded-xl border border-line bg-surface px-5 py-5 sm:px-6">
        <h2 id="limits-heading" className="text-base font-semibold text-fg">
          What an automated review cannot tell you
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          A review describes public technical data at the moment of the scan. It is not a review of a company&apos;s products or
          service, it cannot confirm who runs a website, and it can change when the site does. New scam sites are often not on any
          blocklist yet, and honest new businesses can show the same signs as scams. Use a review as one input alongside your own
          research. See our <Link href="/disclaimer" className="text-primary-ink hover:underline">disclaimer</Link>.
        </p>
      </section>
    </div>
  );
}
