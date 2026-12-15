"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { CircleHelp, Download, ExternalLink, Flag, Link2, ListChecks, RefreshCw } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { IconSquare } from "@/components/ui/IconSquare";
import { useToast } from "@/components/ui/Toast";
import { getLevel, trustScore } from "@/lib/scoring/levels";
import { buildReviewRecommendations } from "@/lib/seo/review-facts";
import { cn } from "@/lib/utils/cn";
import { formatDateTime, formatUtcDateTime } from "@/lib/utils/format";
import { AdvancedDetails } from "./AdvancedDetails";
import { DomainIntelligence } from "./DomainIntelligence";
import { ReviewDetails } from "./ReviewDetails";
import { LinkAnatomy } from "./LinkAnatomy";
import { LEVEL_COLORS, LEVEL_ICONS, RiskScale } from "./RiskBadge";
import { buildSignals, checkLabel, getDomainInfo, splitChecks, tallyChecks } from "./report-utils";
import { SecurityChecks } from "./SecurityChecks";
import { WhyThisResult } from "./WhyThisResult";

/** The verdict in plain words, so nobody has to know what a number means. */
const HEADLINES = {
  safe: "No warning signs found",
  medium: "Be careful with this website",
  high: "Likely dangerous: avoid this website",
};

const SECTIONS = [
  { id: "why", label: "Why this result" },
  { id: "review", label: "Full review" },
  { id: "domain", label: "Domain" },
  { id: "checks", label: "Security checks" },
  { id: "next", label: "What to do" },
  { id: "technical", label: "Technical" },
];

/** Sticky jump links for the report. Highlights the section in view; hides links to sections this report does not have. */
function SectionNav({ hidden = [] }) {
  const [active, setActive] = useState(SECTIONS[0].id);
  const items = SECTIONS.filter((s) => !hidden.includes(s.id));

  useEffect(() => {
    const elements = SECTIONS.map((s) => document.getElementById(`section-${s.id}`)).filter(Boolean);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id.replace("section-", ""));
      },
      { rootMargin: "-120px 0px -55% 0px" },
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <nav aria-label="Report sections" className="no-print sticky top-16 z-30 -mx-4 border-y border-line bg-canvas/85 px-4 backdrop-blur-lg sm:mx-0 sm:rounded-xl sm:border sm:px-1.5">
      <ul className="flex gap-1 overflow-x-auto py-1.5 [scrollbar-width:none]">
        {items.map((s) => (
          <li key={s.id} className="shrink-0">
            <a
              href={`#section-${s.id}`}
              aria-current={active === s.id ? "true" : undefined}
              className={cn(
                "block rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                active === s.id ? "bg-surface text-fg shadow-card ring-1 ring-line" : "text-muted hover:bg-surface/70 hover:text-fg",
              )}
            >
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const subscribeNever = () => () => {};

/**
 * The scan time in the reader's own time zone. The server (and the first browser render) shows UTC,
 * so a server-rendered report hydrates without a mismatch, then switches to local time.
 */
function ScanTime({ value }) {
  const isClient = useSyncExternalStore(subscribeNever, () => true, () => false);
  return <time dateTime={value}>{isClient ? formatDateTime(value) : formatUtcDateTime(value)}</time>;
}

function Tally({ label, value, tone }) {
  const dot = { success: "bg-success", warning: "bg-warning", danger: "bg-danger", neutral: "bg-line-strong" }[tone];
  return (
    <div className="bg-surface px-4 py-3.5 sm:px-5">
      <p className="flex items-center gap-2 text-xs font-medium text-muted">
        <span className={cn("size-2 rounded-full", value > 0 ? dot : "bg-line-strong")} aria-hidden="true" />
        {label}
      </p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-fg">{value}</p>
    </div>
  );
}

/**
 * The scan report, in the order a reader asks questions: what is the verdict, why, the full review in
 * plain sentences, who is behind the domain, what exactly was checked and what to do next.
 * Technical detail is collapsed at the end. Visitors see the trust score (100 = no warning signs).
 * `shareUrl` is what "Copy report link" copies.
 *
 * `compact` is the public review page (/check-website/{domain}), which already shows the verdict, the
 * findings with their evidence and the domain's profile above this report. There the report leaves out
 * the sections the page covers (why this result, the plain-language review, domain intelligence, the
 * "could not verify" note and the closing disclaimer), and its advice is built from this domain's own
 * facts (`reviewKey` is the review's domain key). Private reports (compact false) are unchanged.
 */
export function ScanReport({ scan, onRescan, rescanning = false, shareUrl, compact = false, reviewKey = null }) {
  const toast = useToast();
  const level = getLevel(scan.level);
  const color = LEVEL_COLORS[scan.level];
  const LevelIcon = LEVEL_ICONS[scan.level];
  const redirected = scan.finalUrl && scan.finalUrl !== scan.url;
  const trust = trustScore(scan.score);

  const { main, technical } = splitChecks(scan.checks);
  const tally = tallyChecks(main);
  const domainInfo = getDomainInfo(scan, main);
  const { positives, concerns } = buildSignals(main, technical, domainInfo);
  // "No warning signs" would contradict a Low Risk result that still has minor notes.
  const headline = scan.level === "safe" && concerns.length > 0 ? "Likely safe, with minor notes" : HEADLINES[scan.level] || level.label;
  const recommendations = compact ? buildReviewRecommendations(scan, reviewKey || scan.domain) : scan.recommendations;

  async function copyLink() {
    const link = shareUrl || window.location.href;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Report link copied to clipboard.");
    } catch {
      toast.error("Could not copy automatically. Copy the address from your browser bar.");
    }
  }

  return (
    <div className="fade-up space-y-6">
      {/* A. Verdict */}
      <Card as="section" shadow="lg" className="overflow-hidden" aria-labelledby="verdict-heading">
        <div className="h-1.5" style={{ background: color.solid }} aria-hidden="true" />
        {compact ? (
          <div className="px-5 py-5 sm:px-8">
            <h2 id="verdict-heading" className="text-lg font-semibold text-fg">
              Full security report
            </h2>
            <p className="mt-1 text-sm text-muted">
              Scanned <ScanTime value={scan.scannedAt} /> · {tally.completed} of {tally.total} checks completed
            </p>
          </div>
        ) : (
        <div className="grid lg:grid-cols-[17rem_minmax(0,1fr)]">
          <div
            className="flex flex-col gap-5 border-b border-line px-6 py-7 lg:border-b-0 lg:border-r"
            style={{ background: `linear-gradient(180deg, ${color.soft}, transparent 90%)` }}
          >
            <span
              className="inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset"
              style={{ background: color.soft, color: color.fg, "--tw-ring-color": `color-mix(in srgb, ${color.solid} 35%, transparent)` }}
            >
              <LevelIcon className="size-4" strokeWidth={2.25} aria-hidden="true" />
              {level.label}
            </span>
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.08em] text-subtle">Trust score</p>
              <p className="mt-1 flex items-baseline gap-1" aria-label={`Trust score ${trust} out of 100`}>
                <span className="font-display text-7xl font-bold leading-none tracking-[-0.04em] tabular-nums" style={{ color: color.fg }}>
                  {trust}
                </span>
                <span className="text-lg font-medium text-subtle">/100</span>
              </p>
            </div>
            <RiskScale score={scan.score} showLabels={false} />
            <p className="text-xs leading-snug text-subtle">100 means no warning signs. The lower the score, the more dangerous.</p>
            {scan.confidence?.level === "limited" ? (
              <div className="rounded-xl border border-line bg-surface px-3 py-2.5 text-xs leading-snug">
                <p className="font-semibold text-fg">Limited information</p>
                <p className="mt-1 text-muted">
                  Could not verify: {scan.confidence.missing.map((item) => item.title).join(", ")}. Unknown is not the same as safe, so this
                  score may be too generous.
                </p>
              </div>
            ) : null}
            {Number.isFinite(scan.technical?.score) ? (
              <div className="border-t border-line pt-4 text-xs leading-snug">
                <p className="flex items-baseline justify-between gap-2">
                  <span className="font-medium uppercase tracking-[0.08em] text-subtle">Technical security</span>
                  <span className="font-semibold tabular-nums text-fg">
                    {scan.technical.score}
                    <span className="font-medium text-subtle">/100</span>
                  </span>
                </p>
                <p className="mt-1 text-subtle">
                  Certificate, DNS and server set-up only. It does not show whether the business is honest: most scam sites score well here.
                </p>
              </div>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-col gap-5 px-5 py-7 sm:px-8">
            <div className="min-w-0">
              <h2 id="verdict-heading" className="text-2xl font-bold tracking-tight text-fg sm:text-[2rem] sm:leading-tight">
                {headline}
              </h2>
              <p className="mt-3 max-w-3xl text-[0.9375rem] leading-relaxed text-fg/85">{scan.summary}</p>
            </div>

            <div className="rounded-2xl border border-line bg-canvas px-4 py-5 sm:px-5">
              <p className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-muted">
                <span className="uppercase tracking-[0.08em] text-subtle">{redirected ? "Where this link really ends up" : "The link, taken apart"}</span>
                {redirected ? (
                  <span className="min-w-0 break-all">
                    · started at <span className="font-url text-fg/80">{scan.url}</span>
                  </span>
                ) : null}
              </p>
              <LinkAnatomy url={scan.finalUrl || scan.url} highlight={color} />
            </div>

            <p className="text-xs text-subtle">
              Scanned <ScanTime value={scan.scannedAt} /> · {tally.completed} of {tally.total} checks completed
            </p>
          </div>
        </div>
        )}

        <div className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-4" aria-label="Check results summary">
          <Tally label="Passed" value={tally.passed} tone="success" />
          <Tally label="Warnings" value={tally.warnings} tone="warning" />
          <Tally label="Failed" value={tally.failed} tone="danger" />
          <Tally label="Unable to verify" value={tally.unavailable.length} tone="neutral" />
        </div>

        <div className="no-print flex flex-wrap gap-2.5 border-t border-line bg-surface-2/40 px-5 py-4 sm:px-8">
          {onRescan ? (
            <Button onClick={onRescan} loading={rescanning}>
              {rescanning ? null : <RefreshCw className="size-4" strokeWidth={2} aria-hidden="true" />}
              Rescan
            </Button>
          ) : null}
          <Button variant="secondary" onClick={copyLink}>
            <Link2 className="size-4" strokeWidth={2} aria-hidden="true" />
            Copy report link
          </Button>
          <Button variant="secondary" onClick={() => window.print()}>
            <Download className="size-4" strokeWidth={2} aria-hidden="true" />
            Export PDF
          </Button>
          <ButtonLink variant="ghost" href={`/report-website?url=${encodeURIComponent(scan.url)}`} className="sm:ml-auto">
            <Flag className="size-4" strokeWidth={2} aria-hidden="true" />
            Report this site
          </ButtonLink>
        </div>
      </Card>

      {tally.unavailable.length > 0 && !compact ? (
        <div className="flex items-start gap-3 rounded-xl border border-dashed border-line-strong bg-surface/60 px-4 py-3" role="note">
          <CircleHelp className="mt-0.5 size-5 shrink-0 text-muted" strokeWidth={2} aria-hidden="true" />
          <p className="text-sm text-muted">
            <strong className="font-semibold text-fg">We were unable to verify everything.</strong>{" "}
            {tally.unavailable.map(checkLabel).join(", ")} could not be checked this time. Unknown is not the same as safe, so try
            a rescan later before you trust this site.
          </p>
        </div>
      ) : null}

      <SectionNav hidden={compact ? ["why", "review", "domain"] : domainInfo ? [] : ["domain"]} />

      {/* B. Why this result */}
      {compact ? null : (
        <div id="section-why" className="scroll-mt-32">
          <WhyThisResult scan={scan} positives={positives} unavailableCount={tally.unavailable.length} />
        </div>
      )}

      {/* C. The review, in plain sentences */}
      {compact ? null : (
        <div id="section-review" className="scroll-mt-32">
          <ReviewDetails checks={scan.checks} />
        </div>
      )}

      {/* D. Domain intelligence */}
      {domainInfo && !compact ? (
        <div id="section-domain" className="scroll-mt-32">
          <DomainIntelligence info={domainInfo} domain={scan.domain} />
        </div>
      ) : null}

      {/* E. Security checks */}
      <div id="section-checks" className="scroll-mt-32">
        <SecurityChecks checks={main} compact={compact} />
      </div>

      {/* F. What to do next */}
      <section id="section-next" className="scroll-mt-32 overflow-hidden rounded-2xl border border-line bg-surface shadow-card" aria-labelledby="rec-heading">
        <div className="flex items-start gap-4 border-b border-line px-5 py-5 sm:px-6" style={{ background: `linear-gradient(90deg, ${color.soft}, transparent 70%)` }}>
          <IconSquare icon={ListChecks} />
          <div>
            <h2 id="rec-heading" className="text-lg font-semibold text-fg">
              What should you do next?
            </h2>
            <p className="mt-0.5 text-sm text-muted">Steps based on this result, most important first.</p>
          </div>
        </div>
        <ol className={cn("grid gap-3 p-4 sm:p-6", recommendations.length > 1 && "md:grid-cols-2")}>
          {recommendations.map((text, index) => (
            <li key={index} className="flex items-start gap-3 rounded-xl border border-line bg-canvas/60 p-4">
              <span
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-full font-display text-sm font-semibold"
                style={{ background: color.soft, color: color.fg }}
              >
                {index + 1}
              </span>
              <span className="pt-0.5 text-sm leading-relaxed text-fg/90">{text}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* G. Advanced technical details */}
      <div id="section-technical" className="scroll-mt-32">
        <AdvancedDetails scan={scan} main={main} technical={technical} />
      </div>

      {compact ? null : (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted">
          <ExternalLink className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>
            This report is an automated, rule-based assessment made at the time shown above. Websites change, and no scanner can
            guarantee that a site is safe. Seen something wrong?{" "}
            <Link href={`/report-website?url=${encodeURIComponent(scan.url)}`} className="no-print font-medium text-primary-ink hover:underline">
              Report this website
            </Link>
            .
          </span>
        </p>
      )}
    </div>
  );
}
