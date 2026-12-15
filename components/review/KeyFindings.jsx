import Link from "next/link";
import { CircleCheck, OctagonAlert, ShieldQuestion } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { cn } from "@/lib/utils/cn";

/**
 * "Key findings for {name}": every finding that lowered the trust score, strongest first, with the
 * evidence the scan recorded for it and what to do about it; then the checks that could not run and
 * the reason each gave. `findings` come from buildKeyFindings.
 */

const IMPACT = {
  major: { label: "Major", className: "bg-danger-soft text-danger-fg", bar: "var(--ss-danger)" },
  moderate: { label: "Moderate", className: "bg-warning-soft text-warning-fg", bar: "var(--ss-warning)" },
  minor: { label: "Minor", className: "bg-surface-2 text-muted", bar: "var(--ss-line-strong)" },
};

export function KeyFindings({ name, findings }) {
  const { concerns, unverified } = findings;
  return (
    <Card as="section" aria-labelledby="findings-heading">
      <CardHeader
        title={<span id="findings-heading">Key findings for {name}</span>}
        description={
          concerns.length
            ? `${concerns.length} finding${concerns.length === 1 ? "" : "s"} lowered the trust score, strongest first.`
            : "No finding lowered the trust score."
        }
      />
      <div className="space-y-4 px-5 py-5 sm:px-6">
        {concerns.length ? (
          <ol className="space-y-3">
            {concerns.map((concern) => {
              const impact = IMPACT[concern.impact];
              return (
                <li key={concern.code} className="rounded-xl border border-line bg-surface px-4 py-3.5" style={{ boxShadow: `inset 3px 0 0 ${impact.bar}` }}>
                  <div className="flex items-start gap-3">
                    <OctagonAlert className="mt-0.5 size-4 shrink-0 text-muted" strokeWidth={2} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-snug text-fg">{concern.text}</p>
                      <p className="mt-1 text-xs text-subtle">
                        {concern.checkName}
                        {concern.supporting ? " · supporting sign, not proof on its own" : ""}
                        {concern.alsoBy.length ? ` · also confirmed by ${concern.alsoBy.join(", ")}` : ""}
                      </p>
                      {concern.evidence.length ? (
                        <dl className="mt-2.5 grid gap-x-4 gap-y-1 text-[0.8125rem] sm:grid-cols-[auto_minmax(0,1fr)]">
                          {concern.evidence.map((item) => (
                            <div key={item.label} className="contents">
                              <dt className="text-muted">{item.label}</dt>
                              <dd className="break-words text-fg">{item.value}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : null}
                      {concern.advice ? <p className="mt-2.5 text-sm leading-relaxed text-fg/85">{concern.advice}</p> : null}
                    </div>
                    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold", impact.className)}>{impact.label}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="flex items-start gap-2.5 text-sm leading-relaxed text-fg/85">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={2} aria-hidden="true" />
            None of the checks that ran on {name} found a warning sign.
          </p>
        )}

        {unverified.length ? (
          <div className="rounded-xl border border-dashed border-line-strong px-4 py-3.5">
            <p className="flex items-center gap-2 text-sm font-semibold text-fg">
              <ShieldQuestion className="size-4 shrink-0 text-muted" strokeWidth={2} aria-hidden="true" />
              Could not be checked this time
            </p>
            <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-muted">
              {unverified.map((item) => (
                <li key={item.checkId}>
                  <span className="font-medium text-fg">{item.checkName}:</span> {item.reason}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-subtle">
              Unknown is not the same as safe.{" "}
              <Link href="/how-we-check-websites#unknown" className="text-primary-ink hover:underline">
                Why missing checks are never counted as passed
              </Link>
            </p>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
