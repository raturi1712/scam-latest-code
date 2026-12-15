import { Card, CardHeader } from "@/components/ui/Card";
import { formatDay } from "@/lib/seo/review-facts";

/**
 * "{name} domain profile": the facts the scan recorded about this domain (registration, certificate,
 * hosting, DNS, email, redirects, home page, shop, blocklists), each section opening with a sentence
 * built from its own values. Server-rendered and visible, so readers and search engines see the
 * evidence behind the verdict, not only the verdict. `sections` come from buildDomainProfile.
 */
export function DomainProfile({ name, sections, scannedAt }) {
  if (!sections.length) return null;
  return (
    <Card as="section" aria-labelledby="profile-heading">
      <CardHeader
        title={<span id="profile-heading">{name} domain profile</span>}
        description={`What the scan recorded on ${formatDay(scannedAt) || "the date shown"}. Facts only: the findings that affect the score are listed separately.`}
      />
      <div className="grid gap-x-8 gap-y-7 px-5 py-6 sm:px-6 lg:grid-cols-2">
        {sections.map((section) => (
          <section key={section.id} aria-labelledby={`profile-${section.id}`} className="min-w-0">
            <h3 id={`profile-${section.id}`} className="text-sm font-semibold uppercase tracking-[0.06em] text-subtle">
              {section.title}
            </h3>
            {section.intro ? <p className="mt-2 text-sm leading-relaxed text-fg/90">{section.intro}</p> : null}
            {section.rows.length ? (
              <dl className="mt-3 divide-y divide-line rounded-xl border border-line">
                {section.rows.map((row) => (
                  <div key={row.label} className="grid gap-0.5 px-3.5 py-2.5 sm:grid-cols-[10.5rem_minmax(0,1fr)] sm:gap-3">
                    <dt className="text-[0.8125rem] font-medium text-muted">{row.label}</dt>
                    <dd className="min-w-0 text-[0.8125rem] leading-relaxed text-fg">
                      <span className="break-words">{row.value}</span>
                      {row.note ? <span className="mt-0.5 block text-xs text-subtle">{row.note}</span> : null}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </section>
        ))}
      </div>
    </Card>
  );
}
