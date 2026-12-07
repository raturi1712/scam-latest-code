import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AllDomainsList, allDomainsPagePath } from "@/components/review/AllDomainsList";
import { Skeleton } from "@/components/ui/Feedback";
import { PageHeading } from "@/components/ui/PageHeading";
import { getAllDomainsPage } from "@/lib/server/sitemaps";

/**
 * /check-website/all/{n}: page 2 onwards of the A–Z list of every website review (page 1 is
 * /check-website). Keeps every review page linked from the site once there are too many for one page.
 */

/** The page number from the URL, or null unless it is a whole number from 2 up (page 1 is /check-website). */
function pageNumber(param) {
  return /^[1-9]\d{0,5}$/.test(param || "") && Number(param) >= 2 ? Number(param) : null;
}

// Cache Components needs at least one param to validate the route; other pages render on request.
export function generateStaticParams() {
  return [{ page: "2" }];
}

export async function generateMetadata({ params }) {
  const page = pageNumber((await params).page);
  const { pageCount } = page ? await getAllDomainsPage(page) : { pageCount: 0 };
  if (!page || page > pageCount) return { title: "Page not found", robots: { index: false, follow: true } };
  return {
    title: `All website reviews A–Z, page ${page}`,
    description: `Page ${page} of every website checked on ScamMentor, from A to Z. Open any site to see its trust score and the evidence behind it.`,
    alternates: { canonical: allDomainsPagePath(page) },
  };
}

export default function AllDomainsPage({ params }) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <AllDomainsContent params={params} />
      </Suspense>
    </div>
  );
}

async function AllDomainsContent({ params }) {
  const page = pageNumber((await params).page);
  if (!page) notFound();
  const { domains, pageCount } = await getAllDomainsPage(page);
  if (page > pageCount) notFound();

  return (
    <>
      <PageHeading
        eyebrow="Website reviews"
        title={`All website reviews (A–Z), page ${page}`}
        description="Every website checked on ScamMentor. Open a site to see its trust score and the evidence behind it."
      />
      <p className="text-sm">
        <Link href="/check-website" className="text-primary-ink hover:underline">
          ← Back to website reviews
        </Link>
      </p>
      <AllDomainsList domains={domains} page={page} pageCount={pageCount} />
    </>
  );
}
