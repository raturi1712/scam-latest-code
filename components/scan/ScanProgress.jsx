"use client";

import { useEffect, useState } from "react";
import { ArrowRightLeft, CalendarClock, Calculator, Lock, Network, ShieldCheck, UserRoundX } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { LinkAnatomy } from "./LinkAnatomy";
import { checkLabel } from "./report-utils";

const STATUS = {
  pass: { tone: "success", text: "Passed" },
  info: { tone: "neutral", text: "Info" },
  warn: { tone: "warning", text: "Warning" },
  fail: { tone: "danger", text: "Failed" },
  unavailable: { tone: "neutral", text: "Not available" },
  skipped: { tone: "neutral", text: "Not available" },
};

const STEPS = [
  { icon: ShieldCheck, label: "Validating the address" },
  { icon: ArrowRightLeft, label: "Following redirects" },
  { icon: CalendarClock, label: "Reading domain registration" },
  { icon: Lock, label: "Inspecting the SSL certificate" },
  { icon: Network, label: "Looking up DNS and IP network" },
  { icon: UserRoundX, label: "Comparing against known brands" },
  { icon: Calculator, label: "Calculating the trust score" },
];

/**
 * Shown while a scan is running. The list describes the work and the clock shows real elapsed time;
 * nothing fakes per-step progress. `checks` are the real results received so far (streamed scans);
 * the trust score is only shown once every check has finished.
 */
export function ScanProgress({ url, checks = [] }) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(timer);
  }, [url]);

  return (
    <Card shadow="lg" className="fade-up overflow-hidden" role="status" aria-live="polite">
      <div className="scan-sweep h-1 bg-primary/15" aria-hidden="true" />
      <div className="px-5 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="relative inline-flex size-10 shrink-0 items-center justify-center" aria-hidden="true">
              <span className="absolute inset-0 rounded-full bg-primary/25 [animation:ss-pulse-ring_1.8s_ease-out_infinite]" />
              <span className="relative inline-flex size-10 items-center justify-center rounded-full bg-primary-soft ring-1 ring-primary/30">
                <span className="size-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
              </span>
            </span>
            <div>
              <h2 className="text-lg font-semibold text-fg sm:text-xl">Scanning this website</h2>
              <p className="text-sm text-muted">Usually 5 to 20 seconds, depending on how fast the site and its registry respond.</p>
            </div>
          </div>
          <p className="font-url text-sm tabular-nums text-muted" aria-hidden="true">
            {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}
          </p>
        </div>

        <div className="scanline mt-7 rounded-2xl border border-line bg-canvas px-4 py-6 sm:px-6">
          <LinkAnatomy url={url} animate />
        </div>

        {checks.length > 0 ? (
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-fg">
              Results so far <span className="font-normal text-muted">· {checks.length} checks finished, the trust score follows when all are done</span>
            </h3>
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
              {checks.map((check) => {
                const shown = STATUS[check.status] || STATUS.info;
                return (
                  <li key={check.id} className="fade-up flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-fg">{checkLabel(check)}</p>
                      <p className="text-xs leading-relaxed text-muted">{check.summary}</p>
                    </div>
                    <Badge tone={shown.tone}>{shown.text}</Badge>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <ul className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.label} className="flex items-center gap-2.5 rounded-lg bg-surface-2/70 px-3 py-2 text-sm text-fg/90">
              <step.icon className="size-4 shrink-0 text-primary-ink" strokeWidth={1.9} aria-hidden="true" />
              <span className="min-w-0 flex-1">{step.label}</span>
              <span
                className="size-1.5 shrink-0 animate-pulse rounded-full bg-accent"
                style={{ animationDelay: `${index * 180}ms` }}
                aria-hidden="true"
              />
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
