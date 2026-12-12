import Link from "next/link";
import { ChevronRight, Users } from "lucide-react";
import { RiskBadge } from "@/components/scan/RiskBadge";
import { checkLabel, getDomainInfo, splitChecks, tallyChecks } from "@/components/scan/report-utils";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { reviewPath } from "@/lib/domains/review";
import { isOptionalCheck } from "@/lib/scanner/check-info";
import { trustScore } from "@/lib/scoring/levels";
import { absoluteUrl, SITE_NAME } from "@/lib/site";
import { classifyEvidence, reviewQuestions } from "@/lib/seo/review-seo";
import { formatUtcDateTime } from "@/lib/utils/format";
import { DomainReviewReport } from "./DomainReviewReport";

/**
 * The public review of one domain, rendered on the server so search engines and visitors get the full
 * content in the HTML: what the domain is, its trust score and verdict, the key facts behind it, the
 * community reports, when it was checked, and then the complete interactive report.
 */

const STATUS = {
  pass: { tone: "success", text: "Passed" },
  info: { tone: "neutral", text: "Info" },
  warn: { tone: "warning", text: "Warning" },
  fail: { tone: "danger", text: "Failed" },
  unavailable: { tone: "neutral", text: "Not available" },
  skipped: { tone: "neutral", text: "Not available" },
};

/** The facts a reader looks for first, in order. A check that was not part of this scan is left out. */
const FACTS = [
  ["domain-age", "Domain registration"],
  ["ssl", "SSL certificate"],
  ["safe-browsing", "Google Safe Browsing"],
  ["threat-lists", "Phishing and malware lists"],
  ["virustotal", "VirusTotal"],
  ["dns", "DNS records"],
  ["redirects", "Redirects"],
  ["url-patterns", "Suspicious URL patterns"],
  ["impersonation", "Brand impersonation"],
  ["content", "Page content"],
  ["shop", "Online shop signals"],
  ["popularity", "Website popularity"],
];

const VERDICTS = {
  safe: (name) => `${name} looks legitimate based on our checks: no major risk signals were found.`,
  medium: (name) => `${name} shows some warning signs. Be careful before you sign in, share personal details or pay.`,
  high: (name) => `${name} shows strong signs of being unsafe or a scam. We advise you not to use it.`,
};

function registrationSentence(info) {
  if (!info?.registered) return null;
  const parts = [`registered ${info.ageText ? `${info.ageText} ago` : "on " + info.registered.slice(0, 10)}`];
  if (info.registrar) parts.push(`through ${info.registrar}`);
  return `The domain was ${parts.join(" ")}.`;
}

/** `displayName` is the reviewed domain as people write it (Unicode for international names). */
export function DomainReviewView({ review, community, displayName, related = [] }) {
  const { key, scan, status } = review;
  const name = displayName || key;
  const trust = trustScore(scan.score);
  const { main } = splitChecks(scan.checks);
  const tally = tallyChecks(main);
  const domainInfo = getDomainInfo(scan, main);
  const byId = new Map(scan.checks.map((check) => [check.id, check]));
  // An optional add-on that did not run (for example no API key) says nothing about the site: leave it out.
  const facts = FACTS.map(([id, label]) => [label, byId.get(id)]).filter(
    ([, check]) => check && !(isOptionalCheck(check.id) && check.status === "unavailable"),
  );
  const evidence = classifyEvidence(scan);
  const reportCount = community?.recentReports ?? byId.get("community-reports")?.data?.reports ?? 0;
  const questions = reviewQuestions(name, scan, { reports: reportCount });
  const redirected = scan.finalUrl && scan.domain && scan.domain !== key && !key.endsWith(`.${scan.domain}`);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <nav aria-label="Breadcrumb" className="no-print">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted">
          <li>
            <Link href="/" className="hover:text-fg hover:underline">
              Home
            </Link>
          </li>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <li>
            <Link href="/check-website" className="hover:text-fg hover:underline">
              Website reviews
            </Link>
          </li>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <li aria-current="page" className="font-medium text-fg">
            {name}
          </li>
        </ol>
      </nav>

      <header className="space-y-4">
        <p className="eyebrow">Website review</p>
        <h1 className="break-words text-3xl font-bold tracking-tight text-fg sm:text-[2.5rem] sm:leading-tight">
          {name} reviews: is {name} a scam or legit?
        </h1>
        <p className="max-w-3xl text-[1.0625rem] leading-relaxed text-fg/85">
          {SITE_NAME} gave <strong className="font-semibold">{name}</strong> a trust score of{" "}
          <strong className="font-semibold">{trust}/100</strong> ({scan.levelLabel}) after {tally.completed} automated security checks.{" "}
          {(VERDICTS[scan.level] || VERDICTS.medium)(name)} {registrationSentence(domainInfo)}
          {redirected ? ` Visitors to ${name} are sent on to ${scan.domain}, which is the site these checks describe.` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2.5 text-sm text-muted">
          <RiskBadge level={scan.level} score={scan.score} />
          <Badge tone={status === "complete" ? "success" : "warning"}>{status === "complete" ? "Complete scan" : "Partial scan"}</Badge>
          <span>
            Last checked <time dateTime={scan.scannedAt}>{formatUtcDateTime(scan.scannedAt)}</time>
          </span>
        </div>
      </header>

      <Card as="section" aria-labelledby="facts-heading">
        <CardHeader
          title={<span id="facts-heading">{name} at a glance</span>}
          description={`${tally.completed} of ${tally.total} checks completed${tally.unavailable.length ? `; ${tally.unavailable.length} could not be verified this time` : ""}.`}
        />
        <dl className="divide-y divide-line">
          {facts.map(([label, check]) => {
            const shown = STATUS[check.status] || STATUS.info;
            return (
              <div key={check.id} className="grid gap-1.5 px-5 py-3.5 sm:grid-cols-[13rem_minmax(0,1fr)_auto] sm:items-start sm:gap-4 sm:px-6">
                <dt className="text-sm font-medium text-fg">{label}</dt>
                <dd className="text-sm leading-relaxed text-muted">{check.summary}</dd>
                <dd className="sm:justify-self-end">
                  <Badge tone={shown.tone}>{shown.text}</Badge>
                </dd>
              </div>
            );
          })}
        </dl>
      </Card>

      <Card as="section" aria-labelledby="questions-heading">
        <CardHeader
          title={<span id="questions-heading">Is {name} legit? What our checks found</span>}
          description="Answers built only from this scan's results. Warning signs are not proof of fraud."
        />
        <div className="space-y-5 px-5 py-5 sm:px-6">
          {questions.map(({ question, answer }) => (
            <div key={question}>
              <h3 className="text-base font-semibold text-fg">{question}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-fg/85">{answer}</p>
            </div>
          ))}
          <dl className="grid gap-3 sm:grid-cols-2">
            <EvidenceGroup title="Flagged by security lists or reporters" checks={evidence.listed} empty="None of the lists we checked flag this site." />
            <EvidenceGroup title="Technical warning signs" checks={evidence.warnings} empty="No technical warning signs found." />
            <EvidenceGroup title="Could not be verified" checks={evidence.unverified} empty="Every core check completed." />
            <EvidenceGroup title="No problems found" checks={evidence.passed} empty="No check passed outright." />
          </dl>
        </div>
      </Card>

      <CommunityReports name={name} community={community} check={byId.get("community-reports")} domainKey={key} />

      <DomainReviewReport scan={scan} domainKey={key} shareUrl={absoluteUrl(reviewPath(key))} />

      <section aria-labelledby="limits-heading" className="rounded-xl border border-line bg-surface px-5 py-4 sm:px-6">
        <h2 id="limits-heading" className="text-sm font-semibold text-fg">
          What this review can and cannot tell you
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          This review is generated automatically from public technical data (domain registration, SSL, DNS, hosting, security
          blocklists and reports sent to {SITE_NAME}) as it was on <time dateTime={scan.scannedAt}>{formatUtcDateTime(scan.scannedAt)}</time>.
          It is not a review of the company&apos;s products or service, cannot confirm who runs the site, and can change when the
          site does. Use it as one input alongside your own research. See our <Link href="/disclaimer" className="text-primary-ink hover:underline">disclaimer</Link>.
        </p>
      </section>

      {related.length > 0 ? (
        <nav aria-labelledby="related-heading" className="no-print">
          <h2 id="related-heading" className="text-lg font-semibold text-fg">
            Other recently checked websites
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {related.map((domain) => (
              <li key={domain.key}>
                <Link
                  href={reviewPath(domain.key)}
                  className="inline-block rounded-lg border border-line bg-surface px-3 py-1.5 font-url text-sm text-fg hover:text-primary-ink hover:underline"
                >
                  {domain.hostname || domain.key} review
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            <Link href="/check-website" className="font-medium text-primary-ink hover:underline">
              Browse all website reviews
            </Link>
          </p>
        </nav>
      ) : null}
    </div>
  );
}

function CommunityReports({ name, community, check, domainKey }) {
  const data = check?.data || {};
  const reports = community?.recentReports ?? data.reports ?? 0;
  const reporters = community?.reporters ?? data.reporters ?? 0;
  const categories = community?.categories || [];
  const reasons = community?.reasons || [];

  return (
    <Card as="section" aria-labelledby="community-heading">
      <CardHeader
        title={<span id="community-heading">Community reports about {name}</span>}
        description="Reports from people who used ScamMentor's Report a Site form in the last 6 months."
        action={
          <Link href={`/report-website?url=${encodeURIComponent(`https://${domainKey}/`)}`} className="no-print text-sm font-medium text-primary-ink hover:underline">
            Report this website
          </Link>
        }
      />
      <div className="space-y-4 px-5 py-5 sm:px-6">
        <p className="flex items-start gap-2.5 text-sm leading-relaxed text-fg/85">
          <Users className="mt-0.5 size-4 shrink-0 text-muted" strokeWidth={2} aria-hidden="true" />
          <span>
            {reports === 0
              ? `Nobody has reported ${name} recently.`
              : `${reports} report${reports === 1 ? "" : "s"} from ${reporters} independent reporter${reporters === 1 ? "" : "s"}.`}{" "}
            {check?.summary && reports > 0 ? check.summary : null}
          </span>
        </p>
        {categories.length > 0 || reasons.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <ReportList title="What people reported" items={categories} />
            <ReportList title="Why they reported it" items={reasons} />
          </div>
        ) : null}
        <p className="text-xs leading-relaxed text-subtle">
          Reports only lower the trust score when several independent people send them or our team confirms them. A single
          report never does, and reports about major official websites are reviewed by hand.
        </p>
      </div>
    </Card>
  );
}

function EvidenceGroup({ title, checks, empty }) {
  return (
    <div className="rounded-lg border border-line px-4 py-3">
      <dt className="text-sm font-semibold text-fg">{title}</dt>
      <dd className="mt-1 text-sm text-muted">{checks.length ? checks.map(checkLabel).join(", ") : empty}</dd>
    </div>
  );
}

function ReportList({ title, items }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold text-fg">{title}</h3>
      <ul className="mt-2 space-y-1.5">
        {items.map((item) => (
          <li key={item.value} className="flex items-center justify-between gap-3 text-sm text-muted">
            <span>{item.label}</span>
            <span className="font-medium tabular-nums text-fg">{item.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
