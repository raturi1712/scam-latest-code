import { Suspense } from "react";
import Link from "next/link";
import { HeroScan } from "@/components/scan/HeroScan";
import { RiskBadge } from "@/components/scan/RiskBadge";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Feedback";
import { PageHeading } from "@/components/ui/PageHeading";
import { reviewPath } from "@/lib/domains/review";
import { AllDomainsList } from "@/components/review/AllDomainsList";
import { getAllDomainsPage, getRecentDomains } from "@/lib/server/sitemaps";
import { formatUtcDateTime } from "@/lib/utils/format";

export const metadata = {
  title: "Website reviews: check if a site is a scam or legit",
  description:
    "Browse the latest website reviews and check any site for free. See its trust score, domain age, SSL, blocklist results and community scam reports.",
  alternates: { canonical: "/check-website" },
};

/** /check-website: a directory of recently checked websites, so every review page is reachable by a link. */
export default function WebsiteReviewsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <PageHeading
        eyebrow="Website reviews"
        title="Is this website a scam or legit?"
        description="Every website checked on ScamMentor gets a public review with its trust score and the evidence behind it. Check a site, or browse the latest reviews."
      />
      <div className="max-w-3xl">
        <HeroScan />
      </div>
      <section aria-labelledby="recent-heading" className="mt-12">
        <h2 id="recent-heading" className="text-lg font-semibold text-fg">
          Recently checked websites
        </h2>
        <Suspense fallback={<Skeleton className="mt-4 h-64 w-full" />}>
          <RecentDomains />
        </Suspense>
      </section>
      <section aria-labelledby="all-heading" className="mt-12">
        <h2 id="all-heading" className="text-lg font-semibold text-fg">
          All website reviews (A–Z)
        </h2>
        <Suspense fallback={<Skeleton className="mt-4 h-64 w-full" />}>
          <AllDomains />
        </Suspense>
      </section>
    </div>
  );
}

async function AllDomains() {
  const { domains, pageCount } = await getAllDomainsPage(1);
  return <AllDomainsList domains={domains} page={1} pageCount={pageCount} />;
}

async function RecentDomains() {
  const domains = await getRecentDomains();
  if (domains.length === 0) {
    return <p className="mt-3 text-sm text-muted">No website reviews have been published yet. Check a website above to create the first one.</p>;
  }
  return (
    <Card className="mt-4">
      <ul className="divide-y divide-line">
        {domains.map((domain) => (
          <li key={domain.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-5 py-3">
            <Link href={reviewPath(domain.key)} className="min-w-0 break-all font-url text-sm font-medium text-fg hover:text-primary-ink hover:underline">
              {domain.hostname}
            </Link>
            <span className="flex items-center gap-3 text-xs text-muted">
              <time dateTime={domain.scannedAt}>{formatUtcDateTime(domain.scannedAt)}</time>
              <RiskBadge level={domain.level} score={domain.score} size="sm" />
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
