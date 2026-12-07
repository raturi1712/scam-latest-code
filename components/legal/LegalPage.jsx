import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { PageHeading } from "@/components/ui/PageHeading";
import { LEGAL_PAGES, parseLinks } from "@/lib/legal/content";

/** Text with "[label](/path)" links rendered as site links. */
function RichText({ text }) {
  return parseLinks(text).map((part, index) =>
    typeof part === "string" ? (
      part
    ) : (
      <Link key={index} href={part.href} className="font-medium text-primary-ink underline-offset-2 hover:underline">
        {part.label}
      </Link>
    ),
  );
}

function Block({ block }) {
  if (block.subheading) {
    return <h3 className="pt-2 text-[0.9375rem] font-semibold text-fg">{block.subheading}</h3>;
  }
  if (block.list) {
    return (
      <ul className="list-disc space-y-1.5 pl-5 marker:text-muted">
        {block.list.map((item) => (
          <li key={item}>
            <RichText text={item} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <p>
      <RichText text={block.p} />
    </p>
  );
}

/**
 * Layout shared by the legal pages: title, a section index (sticky beside the text on large screens,
 * above it on small ones), the sections, and links to the other legal pages. Colours come from the
 * theme tokens, so light and dark mode follow the rest of the site.
 */
export function LegalPage({ page }) {
  const others = LEGAL_PAGES.filter((other) => other.path !== page.path);

  return (
    <div className="mx-auto max-w-(--ss-content-max) px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <PageHeading eyebrow="Legal" title={page.title} description={page.description} />

      <div className="grid items-start gap-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12">
        <nav aria-label="On this page" className="lg:sticky lg:top-24">
          <Card tone="subtle" shadow="none" className="px-5 py-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">On this page</h2>
            <ol className="mt-3 space-y-1.5 text-sm">
              {page.sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className="text-muted transition-colors hover:text-fg">
                    {section.heading}
                  </a>
                </li>
              ))}
            </ol>
          </Card>
        </nav>

        <article className="min-w-0 max-w-3xl text-[0.9375rem] leading-relaxed text-fg">
          <div className="space-y-4">
            {page.intro.map((text) => (
              <p key={text}>
                <RichText text={text} />
              </p>
            ))}
          </div>

          {page.sections.map((section) => (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`} className="mt-10 scroll-mt-24">
              <h2 id={`${section.id}-heading`} className="text-lg font-semibold tracking-tight text-fg">
                {section.heading}
              </h2>
              <div className="mt-3 space-y-3 text-fg">
                {section.blocks.map((block, index) => (
                  <Block key={index} block={block} />
                ))}
              </div>
            </section>
          ))}

          <aside className="mt-12 border-t border-line pt-6 text-sm text-muted">
            <p>
              See also:{" "}
              {others.map((other, index) => (
                <span key={other.path}>
                  {index > 0 ? " · " : null}
                  <Link href={other.path} className="font-medium text-primary-ink hover:underline">
                    {other.label}
                  </Link>
                </span>
              ))}
            </p>
          </aside>
        </article>
      </div>
    </div>
  );
}
