import { BadgeCheck, FileSearch, ShieldAlert, Users } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { IconSquare } from "@/components/ui/IconSquare";
import { PageHeading } from "@/components/ui/PageHeading";
import { SITE_NAME } from "@/lib/site";

export const metadata = {
  title: "About us",
  description: `${SITE_NAME} is a free website checker that helps you find out whether a site is safe, suspicious or likely a scam before you sign in or pay.`,
  alternates: { canonical: "/about-us" },
};

const PRINCIPLES = [
  {
    icon: FileSearch,
    title: "Every result is explained",
    text: "Each review says what we found, why it matters and what to do next, with the evidence behind every check: registry dates, certificates, DNS records and redirects.",
  },
  {
    icon: ShieldAlert,
    title: "Missing data is never counted as safe",
    text: "When a check cannot run, it is marked as not run instead of being scored as a pass. A padlock (HTTPS) on its own never raises the trust score.",
  },
  {
    icon: BadgeCheck,
    title: "Confirmed threats come first",
    text: "A site on a phishing or malware blocklist is always rated High Risk, whatever else looks fine.",
  },
  {
    icon: Users,
    title: "People help each other",
    text: "Anyone can report a suspicious website. Reports are checked for abuse and shown on the site's public review to warn others.",
  },
];

/** /about-us: what ScamMentor is and how it works. Also the destination of the previous site's About page. */
export default function AboutUsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <PageHeading
        eyebrow={`About ${SITE_NAME}`}
        title="Know if a website is safe before you trust it"
        description={`${SITE_NAME} is a free website checker. Paste any link and we explain, in plain words, whether it is safe to sign in or pay.`}
      />

      <div className="space-y-5 text-[0.9375rem] leading-relaxed text-fg">
        <p>
          Fake shops, phishing pages and investment scams look more convincing every year. Many of them are only days or weeks old,
          copy the design of real brands and disappear once enough people have paid. {SITE_NAME} helps you spot the warning signs
          before you hand over money or a password.
        </p>
        <p>
          When you check a website, our server looks it up the way an investigator would: when the domain was registered, who
          hosts it, whether its certificate and DNS records make sense, where its links and redirects really lead, whether it
          imitates a known brand, and whether it appears on phishing and malware blocklists or in reports from other visitors. You
          never have to open the suspicious site yourself.
        </p>
        <p>
          The result is a trust score from 0 to 100 with a written review of what we found. Every website that is checked gets a
          public review page, so the next person who searches for it can see the result straight away.
        </p>
      </div>

      <h2 className="mt-12 text-lg font-semibold text-fg">How we work</h2>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2">
        {PRINCIPLES.map((item) => (
          <li key={item.title}>
            <Card className="h-full px-5 py-5">
              <IconSquare icon={item.icon} size="sm" />
              <h3 className="mt-3 text-sm font-semibold text-fg">{item.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">{item.text}</p>
            </Card>
          </li>
        ))}
      </ul>

      <Card tone="subtle" className="mt-12 px-5 py-5">
        <h2 className="text-sm font-semibold text-fg">What our results are, and are not</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Our results are automated indicators based on public data, not a guarantee and not a legal finding. A high score means the
          checks that ran found no meaningful warning signs; websites change, so stay alert for unusual requests. If you think a
          review is wrong, please tell us.
        </p>
      </Card>

      <div className="mt-10 flex flex-wrap gap-3">
        <ButtonLink href="/check">Check a website</ButtonLink>
        <ButtonLink href="/check-website" variant="secondary">
          Browse website reviews
        </ButtonLink>
        <ButtonLink href="/contact-us" variant="secondary">
          Contact us
        </ButtonLink>
      </div>
    </div>
  );
}
