import Link from "next/link";
import { ChevronRight, Users } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { reviewPath } from "@/lib/domains/review";
import { absoluteUrl, SITE_NAME } from "@/lib/site";
import { buildDomainProfile, buildKeyFindings, reviewLead } from "@/lib/seo/review-facts";
import { reviewQuestions } from "@/lib/seo/review-seo";
import { formatUtcDateTime } from "@/lib/utils/format";
import { DomainProfile } from "./DomainProfile";
import { DomainReviewReport } from "./DomainReviewReport";
import { KeyFindings } from "./KeyFindings";
import { ReviewHero } from "./ReviewHero";

/**
 * The public review of one domain, rendered on the server so search engines and visitors get the full
 * content in the HTML: the verdict, a summary built from this domain's own facts, the findings behind
 * the score with their evidence, the domain's profile (registration, certificate, hosting, DNS, email,
 * page and shop), answers to common questions, community reports, and then the interactive report.
 *
 * Every sentence specific to the domain comes from lib/seo/review-facts.js and lib/seo/review-seo.js,
 * which only state what the saved scan recorded. The general explanation of how checks work lives once,
 * on /how-we-check-websites, instead of being repeated on every review.
 */

/** `displayName` is the reviewed domain as people write it (Unicode for international names). */
export function DomainReviewView({ review, community, displayName, related = [] }) {
  const { key, scan, status } = review;
  const name = displayName || key;
  const byId = new Map(scan.checks.map((check) => [check.id, check]));
  const reportCount = community?.recentReports ?? byId.get("community-reports")?.data?.reports ?? 0;
  const questions = reviewQuestions(name, scan, { reports: reportCount });
  const findings = buildKeyFindings(scan);
  const profile = buildDomainProfile(scan, key);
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

      <ReviewHero name={name} domainKey={key} scan={scan} status={status} />

      <section aria-labelledby="about-heading" className="rounded-2xl border border-line bg-surface px-5 py-5 shadow-card sm:px-8">
        <h2 id="about-heading" className="text-base font-semibold text-fg">
          About this review
        </h2>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-fg/85">
          {reviewLead(name, scan, key)}
          {redirected ? ` Visitors to ${name} are sent on to ${scan.domain}, which is the site these checks describe.` : ""}
        </p>
      </section>

      <KeyFindings name={name} findings={findings} />

      <DomainProfile name={name} sections={profile} scannedAt={scan.scannedAt} />

      <Card as="section" aria-labelledby="questions-heading">
        <CardHeader
          title={<span id="questions-heading">Is {name} legit? Questions and answers</span>}
          description="Answers built only from this scan's results. Warning signs are not proof of fraud."
        />
        <div className="space-y-5 px-5 py-5 sm:px-6">
          {questions.map(({ question, answer }) => (
            <div key={question}>
              <h3 className="text-base font-semibold text-fg">{question}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-fg/85">{answer}</p>
            </div>
          ))}
        </div>
      </Card>

      <CommunityReports name={name} community={community} check={byId.get("community-reports")} domainKey={key} />

      <DomainReviewReport scan={scan} domainKey={key} shareUrl={absoluteUrl(reviewPath(key))} />

      <section aria-labelledby="limits-heading" className="rounded-xl border border-line bg-surface px-5 py-4 sm:px-6">
        <h2 id="limits-heading" className="text-sm font-semibold text-fg">
          What this review can and cannot tell you
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          An automated review of public technical data about {name} as it was on{" "}
          <time dateTime={scan.scannedAt}>{formatUtcDateTime(scan.scannedAt)}</time>. It does not review the company&apos;s products
          or confirm who runs the site. Read{" "}
          <Link href="/how-we-check-websites" className="text-primary-ink hover:underline">
            how {SITE_NAME} checks websites
          </Link>{" "}
          and our <Link href="/disclaimer" className="text-primary-ink hover:underline">disclaimer</Link>.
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
                  {domain.key} review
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
          A single report never changes the score.{" "}
          <Link href="/how-we-check-websites#community-reports" className="text-primary-ink hover:underline">
            How reports are counted
          </Link>
        </p>
      </div>
    </Card>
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
