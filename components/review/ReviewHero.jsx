import Link from "next/link";
import { CircleCheck, CircleX, ExternalLink, Flag, ShieldQuestion } from "lucide-react";
import { RiskBadge, RiskGauge, LEVEL_COLORS } from "@/components/scan/RiskBadge";
import { buildSignals, getDomainInfo, splitChecks, tallyChecks } from "@/components/scan/report-utils";
import { buttonClasses } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { trustScore } from "@/lib/scoring/levels";
import { formatUtcDateTime } from "@/lib/utils/format";

/**
 * The top of a public review: the verdict first, the way people read a scam checker. A gauge with
 * the trust score, the verdict in two words, the domain, Visit / Report actions, then the score bar,
 * the good and bad signs side by side, and a one-sentence summary. Server-rendered, so all of it is
 * in the HTML for search engines.
 */

const VERDICT = {
  safe: "Likely safe",
  medium: "Be careful",
  high: "Likely a scam",
};

/** "The trust score of x is ___." Words for the number, so it means something without knowing the scale. */
function scoreWord(trust) {
  if (trust >= 90) return "very good";
  if (trust >= 81) return "good";
  if (trust >= 66) return "fair";
  if (trust >= 51) return "low";
  return "very low";
}

function summaryLine(name, level, concerns) {
  if (level === "high") return `In summary, ${name} shows strong signs of being unsafe or a scam. We advise you not to use it.`;
  if (level === "medium") return `In summary, ${name} may be legitimate, but it shows warning signs. Check it carefully before you sign in or pay.`;
  if (concerns > 0) return `In summary, ${name} is probably not a scam but legit. The minor points above are worth a look before you pay.`;
  return `In summary, ${name} is probably not a scam but legit.`;
}

/** The domain's age as a good sign, only when the registration check passed with a known date. */
function agePositive(domainInfo) {
  if (!domainInfo || domainInfo.status !== "pass" || !domainInfo.ageText) return null;
  return { id: "domain-age", text: `The domain has existed for ${domainInfo.ageText}` };
}

export function ReviewHero({ name, domainKey, scan, status }) {
  const trust = trustScore(scan.score);
  const color = LEVEL_COLORS[scan.level] || LEVEL_COLORS.safe;
  const { main, technical } = splitChecks(scan.checks);
  const tally = tallyChecks(main);
  const domainInfo = getDomainInfo(scan, main);
  const signals = buildSignals(main, technical, domainInfo);
  const age = agePositive(domainInfo);
  const positives = age ? [age, ...signals.positives].slice(0, 6) : signals.positives;
  const { concerns } = signals;
  const reportHref = `/report-website?url=${encodeURIComponent(`https://${domainKey}/`)}`;

  return (
    <section aria-labelledby="review-title" className="space-y-6">
      {/* Verdict */}
      <div className="relative overflow-hidden rounded-3xl border border-line bg-surface px-5 pb-8 pt-8 text-center shadow-card sm:px-10">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-64"
          style={{ background: `radial-gradient(60% 100% at 50% 0%, ${color.soft}, transparent 75%)` }}
          aria-hidden="true"
        />
        <div className="relative">
          <RiskGauge score={scan.score} level={scan.level} size="md" showLabel={false} />
          <p className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: color.fg }}>
            {VERDICT[scan.level] || scan.levelLabel}
          </p>
          <p className="mt-1 break-all font-url text-lg text-muted sm:text-xl">{name}</p>
          <h1 id="review-title" className="mx-auto mt-4 max-w-3xl break-words text-xl font-semibold tracking-tight text-fg sm:text-2xl">
            {name} reviews: is {name} a scam or legit?
          </h1>

          <div className="no-print mt-6 flex flex-wrap items-center justify-center gap-3">
            {scan.level === "high" ? null : (
              <a
                href={`https://${domainKey}/`}
                target="_blank"
                rel="nofollow noopener noreferrer ugc"
                className={buttonClasses({ variant: "secondary", size: "lg", className: "min-w-36 rounded-full" })}
              >
                Visit site
                <ExternalLink className="size-4" strokeWidth={2} aria-hidden="true" />
              </a>
            )}
            <Link href={reportHref} className={buttonClasses({ variant: "danger", size: "lg", className: "min-w-36 rounded-full" })}>
              <Flag className="size-4" strokeWidth={2} aria-hidden="true" />
              Report
            </Link>
          </div>
        </div>
      </div>

      {/* Score, highlights, summary */}
      <div className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-8">
        <h2 className="text-lg font-semibold text-fg sm:text-xl">
          The trust score of {name} is {scoreWord(trust)}.{" "}
          <a href="#section-why" className="no-print text-primary-ink hover:underline">
            Why?
          </a>
        </h2>

        <div className="mt-5 rounded-2xl border border-line bg-canvas/60 px-5 py-5 sm:px-6">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-medium text-fg">Trust score</p>
            <p className="flex items-baseline gap-1" aria-label={`Trust score ${trust} out of 100`}>
              <span className="font-display text-4xl font-bold tabular-nums" style={{ color: color.fg }}>
                {trust}
              </span>
              <span className="text-sm font-medium text-subtle">/100</span>
            </p>
          </div>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
            <div className="h-full rounded-full" style={{ width: `${Math.max(trust, 2)}%`, background: color.solid }} />
          </div>
          <p className="mt-2 text-xs text-subtle">100 means no warning signs were found. Each warning sign lowers the score.</p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5 text-sm text-muted">
          <RiskBadge level={scan.level} score={scan.score} />
          <Badge tone={status === "complete" ? "success" : "warning"}>
            {status === "complete" ? "Complete scan" : "Partial scan"} · {tally.completed}/{tally.total} checks
          </Badge>
          <span>
            Last checked <time dateTime={scan.scannedAt}>{formatUtcDateTime(scan.scannedAt)}</time>
          </span>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-2">
          <Highlights
            title="Positive highlights"
            tone="good"
            items={positives}
            empty="No check passed outright in this scan."
          />
          <Highlights
            title="Negative highlights"
            tone="bad"
            items={concerns}
            empty="No negative signals were found in the checks we ran."
          />
        </div>

        {tally.unavailable.length > 0 ? (
          <p className="mt-4 flex items-start gap-2 text-sm text-muted">
            <ShieldQuestion className="mt-0.5 size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            {tally.unavailable.length} check{tally.unavailable.length === 1 ? "" : "s"} could not be completed. Unknown is not the same as safe.
          </p>
        ) : null}

        <p className="mt-6 text-lg font-medium text-fg">{summaryLine(name, scan.level, concerns.length)}</p>
      </div>
    </section>
  );
}

const TONES = {
  good: { Icon: CircleCheck, icon: "text-success", tint: "var(--ss-success-soft)" },
  bad: { Icon: CircleX, icon: "text-danger", tint: "var(--ss-danger-soft)" },
};

function Highlights({ title, tone, items, empty }) {
  const { Icon, icon, tint } = TONES[tone];
  return (
    <div>
      <h3 className="mb-3 text-base font-semibold text-fg">{title}</h3>
      <div
        className="h-[calc(100%-2.25rem)] rounded-2xl border border-line px-5 py-4"
        style={{ background: `linear-gradient(110deg, var(--ss-surface) 45%, ${tint})` }}
      >
        {items.length ? (
          <ul className="space-y-3.5">
            {items.map((item) => (
              <li key={item.id} className="flex items-start gap-3 text-sm leading-relaxed text-fg/90">
                <Icon className={`mt-0.5 size-4.5 shrink-0 ${icon}`} strokeWidth={2.25} aria-hidden="true" />
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{empty}</p>
        )}
      </div>
    </div>
  );
}
