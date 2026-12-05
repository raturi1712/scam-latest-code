import { Suspense } from "react";
import { domainToUnicode } from "node:url";
import { notFound } from "next/navigation";
import { CheckDomainNow } from "@/components/review/CheckDomainNow";
import { DomainReviewView } from "@/components/review/DomainReviewView";
import { Skeleton } from "@/components/ui/Feedback";
import { domainKeyFromParam, reviewPath } from "@/lib/domains/review";
import { getDomainReview } from "@/lib/server/domain-reviews";
import { absoluteUrl, SITE_NAME, SITE_URL } from "@/lib/site";

/**
 * /check-website/{domain}: the public review of one domain, built automatically from its latest
 * bare-domain scan. Server-rendered from the cached review (see lib/server/domain-reviews.js).
 * Invalid domains get a real 404 from proxy.js; a valid domain that was never checked shows a
 * "check it now" page that is not indexed.
 */

/** The reviewed domain as people write it. Not the scan's final hostname, which may be a redirect target such as www. */
const displayName = (key) => domainToUnicode(key) || key;

function seoText(name) {
  return {
    title: `${name} Reviews | Check if the site is a scam or legit`,
    description: `Check ${name} with our free website checker and find out whether it is safe, suspicious or potentially a scam.`,
  };
}

export async function generateMetadata({ params }) {
  const { domain } = await params;
  const key = domainKeyFromParam(domain);
  if (!key) return { title: "Website not found", robots: { index: false, follow: false } };

  const review = await getDomainReview(key);
  const name = displayName(key);
  const { title, description } = seoText(name);
  const path = reviewPath(key);
  // Only reviews with real results are indexed; a domain that was never checked would be an empty page.
  const indexable = Boolean(review?.indexable);

  return {
    title,
    description,
    keywords: [`${name} reviews`, `${name} scam`, `${name} safe`, `${name} legit`, "website reputation", "scam reviews"],
    publisher: SITE_NAME,
    alternates: { canonical: path },
    robots: indexable
      ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-snippet": -1, "max-image-preview": "large" } }
      : { index: false, follow: true },
    openGraph: { type: "website", url: path, siteName: SITE_NAME, locale: "en_US", title: `${title} | ${SITE_NAME}`, description },
    twitter: { card: "summary", title: `${title} | ${SITE_NAME}`, description },
  };
}

export default function DomainReviewPage({ params }) {
  return (
    <Suspense fallback={<ReviewSkeleton />}>
      <DomainReviewContent params={params} />
    </Suspense>
  );
}

async function DomainReviewContent({ params }) {
  const { domain } = await params;
  const key = domainKeyFromParam(domain);
  if (!key) notFound();

  const review = await getDomainReview(key);
  const name = displayName(key);

  if (!review) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
        <header>
          <p className="eyebrow mb-2">Website review</p>
          <h1 className="break-words text-3xl font-bold tracking-tight text-fg sm:text-[2.5rem]">Is {name} a scam or legit?</h1>
        </header>
        <CheckDomainNow domainKey={key} displayName={name} />
      </div>
    );
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structuredData(key, name, review)) }} />
      <DomainReviewView review={review} community={review.community} displayName={name} />
    </>
  );
}

/** Schema.org description of the page: the review page itself, its breadcrumb trail and its publisher. */
function structuredData(key, name, review) {
  const url = absoluteUrl(reviewPath(key));
  const { title, description } = seoText(name);
  const firstSeen = Number.isFinite(review.firstSeenAt) ? new Date(review.firstSeenAt).toISOString() : undefined;
  const publisher = { "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: SITE_NAME, url: SITE_URL, logo: absoluteUrl("/icon.svg") };
  return {
    "@context": "https://schema.org",
    "@graph": [
      publisher,
      {
        "@type": "WebPage",
        "@id": url,
        url,
        name: `${title} | ${SITE_NAME}`,
        description,
        inLanguage: "en",
        isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
        about: { "@type": "WebSite", name, url: `https://${key}/` },
        ...(firstSeen ? { datePublished: firstSeen } : {}),
        dateModified: review.scan.scannedAt,
        publisher: { "@id": `${SITE_URL}/#organization` },
        breadcrumb: { "@id": `${url}#breadcrumb` },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
          { "@type": "ListItem", position: 2, name: "Website reviews", item: absoluteUrl("/check-website") },
          { "@type": "ListItem", position: 3, name, item: url },
        ],
      },
    ],
  };
}

/** JSON for a <script> tag: "<" is escaped so no value can close the tag. */
function jsonLd(data) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function ReviewSkeleton() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8" aria-busy="true">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-10 w-3/4" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
