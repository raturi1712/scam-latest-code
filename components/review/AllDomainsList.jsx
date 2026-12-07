import { domainToUnicode } from "node:url";
import Link from "next/link";
import { RiskBadge } from "@/components/scan/RiskBadge";
import { Card } from "@/components/ui/Card";
import { reviewPath } from "@/lib/domains/review";

/** The A–Z list URL for a page number: page 1 is /check-website itself. */
export const allDomainsPagePath = (page) => (page <= 1 ? "/check-website" : `/check-website/all/${page}`);

/** "A"–"Z" for names starting with a letter, "#" for digits and anything else. */
function groupLetter(name) {
  const first = name.charAt(0).toUpperCase();
  return first >= "A" && first <= "Z" ? first : "#";
}

/**
 * Every reviewed domain on this page of the A–Z list, grouped by first letter, each linking to its
 * review page. Server component: the links are plain HTML, so crawlers reach every review.
 */
export function AllDomainsList({ domains, page, pageCount }) {
  if (domains.length === 0) {
    return <p className="mt-3 text-sm text-muted">No website reviews have been published yet.</p>;
  }

  const groups = [];
  for (const domain of domains) {
    const name = domainToUnicode(domain.key) || domain.key;
    const letter = groupLetter(domain.key);
    const last = groups.at(-1);
    if (last?.letter === letter) last.items.push({ ...domain, name });
    else groups.push({ letter, items: [{ ...domain, name }] });
  }

  return (
    <>
      <Card className="mt-4 divide-y divide-line">
        {groups.map((group) => (
          <section key={group.letter} aria-label={group.letter === "#" ? "Numbers and symbols" : `Letter ${group.letter}`} className="px-5 py-4">
            <h3 className="font-url text-sm font-semibold text-muted">{group.letter}</h3>
            <ul className="mt-2 grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {group.items.map((domain) => (
                <li key={domain.key} className="flex min-w-0 items-center justify-between gap-3">
                  <Link href={reviewPath(domain.key)} className="min-w-0 break-all font-url text-sm text-fg hover:text-primary-ink hover:underline">
                    {domain.name}
                  </Link>
                  <RiskBadge level={domain.level} score={domain.score} size="sm" />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </Card>
      {pageCount > 1 ? <Pagination page={page} pageCount={pageCount} /> : null}
    </>
  );
}

function Pagination({ page, pageCount }) {
  const pages = Array.from({ length: pageCount }, (_, index) => index + 1);
  return (
    <nav aria-label="All website reviews pages" className="mt-4 flex flex-wrap items-center gap-2 text-sm">
      {page > 1 ? (
        <Link href={allDomainsPagePath(page - 1)} rel="prev" className="rounded-lg border border-line px-3 py-1.5 text-fg hover:border-primary">
          Previous
        </Link>
      ) : null}
      {pages.map((number) =>
        number === page ? (
          <span key={number} aria-current="page" className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-white">
            {number}
          </span>
        ) : (
          <Link key={number} href={allDomainsPagePath(number)} className="rounded-lg border border-line px-3 py-1.5 text-fg hover:border-primary">
            {number}
          </Link>
        ),
      )}
      {page < pageCount ? (
        <Link href={allDomainsPagePath(page + 1)} rel="next" className="rounded-lg border border-line px-3 py-1.5 text-fg hover:border-primary">
          Next
        </Link>
      ) : null}
    </nav>
  );
}
