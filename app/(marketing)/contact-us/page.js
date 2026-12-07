import { Flag, Mail, MessageSquareWarning, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { IconSquare } from "@/components/ui/IconSquare";
import { PageHeading } from "@/components/ui/PageHeading";
import { SITE_NAME } from "@/lib/site";

export const metadata = {
  title: "Contact us",
  description: `How to reach ${SITE_NAME}: report a scam website, ask for a review to be corrected, or send us a question.`,
  alternates: { canonical: "/contact-us" },
};

/** The public contact address, from CONTACT_EMAIL. Without it the page points to the report form only. */
function contactEmail() {
  const email = (process.env.CONTACT_EMAIL || "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** /contact-us: how to reach the site. Also the destination of the previous site's Contact page. */
export default function ContactUsPage() {
  const email = contactEmail();

  const options = [
    {
      icon: Flag,
      title: "Report a scam website",
      text: "The fastest way to warn others. Reports appear on the site's public review once they pass our abuse checks.",
      action: (
        <Link href="/report-website" className="font-semibold text-primary-ink hover:underline">
          Report a website
        </Link>
      ),
    },
    {
      icon: MessageSquareWarning,
      title: "A review about your website looks wrong",
      text: email
        ? "Email us the address of the review page and what you believe is incorrect. Reviews are automated, so you can also check the site again from its review page after fixing the issue."
        : "Reviews are automated: after fixing the issue, check the site again from its review page to refresh the result.",
      action: email ? (
        <a href={`mailto:${email}?subject=${encodeURIComponent("Review correction")}`} className="font-semibold text-primary-ink hover:underline">
          {email}
        </a>
      ) : null,
    },
    ...(email
      ? [
          {
            icon: Mail,
            title: "Questions, press and partnerships",
            text: "For anything else, write to us and we will get back to you.",
            action: (
              <a href={`mailto:${email}`} className="font-semibold text-primary-ink hover:underline">
                {email}
              </a>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <PageHeading
        eyebrow="Contact"
        title={`Contact ${SITE_NAME}`}
        description="Tell us about a scam website, ask for a review to be corrected, or send us a question."
      />

      <ul className="grid gap-4">
        {options.map((option) => (
          <li key={option.title}>
            <Card className="flex gap-4 px-5 py-5">
              <IconSquare icon={option.icon} size="sm" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-fg">{option.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">{option.text}</p>
                {option.action ? <p className="mt-2 break-all text-sm">{option.action}</p> : null}
              </div>
            </Card>
          </li>
        ))}
      </ul>

      <Card tone="subtle" className="mt-8 flex gap-4 px-5 py-5">
        <IconSquare icon={ShieldAlert} size="sm" tone="warning" />
        <div>
          <h2 className="text-sm font-semibold text-fg">Lost money or shared a password?</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            We cannot recover money or act on your behalf. Contact your bank or card issuer straight away, change any password you
            entered, and report the fraud to your national authority, such as{" "}
            <a href="https://cybercrime.gov.in/" target="_blank" rel="noopener noreferrer" className="text-primary-ink hover:underline">
              cybercrime.gov.in
            </a>{" "}
            (India) or{" "}
            <a href="https://reportfraud.ftc.gov/" target="_blank" rel="noopener noreferrer" className="text-primary-ink hover:underline">
              reportfraud.ftc.gov
            </a>{" "}
            (US). Be wary of anyone who contacts you offering to recover lost funds for a fee: that is a common follow-up scam.
          </p>
        </div>
      </Card>
    </div>
  );
}
