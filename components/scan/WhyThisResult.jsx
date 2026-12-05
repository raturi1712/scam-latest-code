import { CircleCheck, OctagonAlert, Sparkles } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { cn } from "@/lib/utils/cn";
import { CHECK_ICONS } from "./CheckCard";
import { checkLabel } from "./report-utils";

/**
 * "Why we gave this result": every reason behind the verdict, in plain words, with how much it
 * matters (major, moderate, minor). The arithmetic stays behind the scenes: readers see reasons,
 * not points. Good signs sit next to the concerns so the picture is balanced.
 */

const IMPACT = {
  major: { label: "Major", className: "bg-danger-soft text-danger-fg", bar: "var(--ss-danger)" },
  moderate: { label: "Moderate", className: "bg-warning-soft text-warning-fg", bar: "var(--ss-warning)" },
  minor: { label: "Minor", className: "bg-surface-2 text-muted", bar: "var(--ss-line-strong)" },
};

function impactOf(points) {
  if (points >= 30) return "major";
  if (points >= 10) return "moderate";
  return "minor";
}

/** Plain-language reasons from a scan, strongest first. Pure. */
export function reasonsFromScan(scan) {
  const corroborations = scan.corroborations || [];
  return (scan.breakdown || [])
    .flatMap((item) =>
      item.reasons.map((reason) => ({
        key: `${item.checkId}-${reason.code}`,
        checkId: item.checkId,
        checkName: checkLabel({ id: item.checkId, title: item.title }),
        text: reason.label,
        impact: impactOf(reason.points),
        points: reason.points,
        supporting: Boolean(reason.supporting),
        alsoBy: corroborations.filter((entry) => entry.countedUnder === item.checkId).map((entry) => checkLabel({ id: entry.checkId, title: entry.title })),
      })),
    )
    .sort((a, b) => b.points - a.points);
}

function ReasonRow({ reason }) {
  const Icon = CHECK_ICONS[reason.checkId] || Sparkles;
  const impact = IMPACT[reason.impact];
  return (
    <li className="flex items-start gap-3 rounded-xl border border-line bg-surface px-3.5 py-3" style={{ boxShadow: `inset 3px 0 0 ${impact.bar}` }}>
      <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted" aria-hidden="true">
        <Icon className="size-4" strokeWidth={2} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-snug text-fg">{reason.text}</p>
        <p className="mt-1 text-xs text-subtle">
          {reason.checkName}
          {reason.supporting ? " · supporting sign, not proof on its own" : ""}
          {reason.alsoBy.length > 0 ? ` · also confirmed by ${reason.alsoBy.join(", ")}` : ""}
        </p>
      </div>
      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold", impact.className)}>{impact.label}</span>
    </li>
  );
}

export function WhyThisResult({ scan, positives, unavailableCount }) {
  const reasons = reasonsFromScan(scan);

  return (
    <Card as="section" aria-labelledby="why-heading">
      <CardHeader
        title={<span id="why-heading">Why we gave this result</span>}
        description="The reasons behind the verdict, most important first."
      />

      {scan.critical ? (
        <div className="flex items-start gap-3 border-b border-line bg-danger-soft px-5 py-4 sm:px-6" role="alert">
          <OctagonAlert className="mt-0.5 size-5 shrink-0 text-danger-fg" strokeWidth={2.25} aria-hidden="true" />
          <p className="text-sm leading-relaxed text-danger-fg">
            <strong className="font-semibold">Confirmed threat.</strong> This site is on a phishing or malware blocklist. That alone makes it High Risk,
            whatever the other checks found.
          </p>
        </div>
      ) : null}

      <div className="grid gap-x-8 gap-y-6 px-5 py-5 sm:px-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-fg">What raised concern</h3>
          {reasons.length === 0 ? (
            <div className="mt-3 flex items-start gap-3 rounded-xl bg-success-soft px-4 py-3">
              <CircleCheck className="mt-0.5 size-5 shrink-0 text-success-fg" strokeWidth={2.25} aria-hidden="true" />
              <p className="text-sm leading-relaxed text-success-fg">
                Nothing. None of our checks found a warning sign
                {unavailableCount > 0 ? ", although some checks could not be completed" : ""}.
              </p>
            </div>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {reasons.map((reason) => (
                <ReasonRow key={reason.key} reason={reason} />
              ))}
            </ul>
          )}
        </div>

        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-fg">What looks good</h3>
          {positives.length === 0 ? (
            <p className="mt-3 text-sm leading-relaxed text-muted">None of the completed checks gave a clear good sign.</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {positives.map((item) => (
                <li key={item.id} className="flex items-start gap-2.5 text-sm leading-snug text-fg/90">
                  <CircleCheck className="mt-0.5 size-4 shrink-0 text-success-fg" strokeWidth={2.25} aria-hidden="true" />
                  <span className="min-w-0">{item.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}
