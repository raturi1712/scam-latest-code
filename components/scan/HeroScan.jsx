"use client";

import { useRouter } from "next/navigation";
import { ScanForm } from "./ScanForm";

/** Well-known sites anyone can scan to see what a clean report looks like. */
export const EXAMPLE_SITES = ["wikipedia.org", "github.com", "bbc.co.uk"];

/** One-click example scans. `onPick` receives the address. */
export function ExampleSites({ onPick, className = "" }) {
  return (
    <p className={`flex flex-wrap items-center gap-x-2 gap-y-2 text-sm text-muted ${className}`}>
      <span>Try an example:</span>
      {EXAMPLE_SITES.map((site) => (
        <button
          key={site}
          type="button"
          onClick={() => onPick(site)}
          className="rounded-md border border-line bg-surface px-2 py-0.5 font-url text-[0.8125rem] text-fg transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-primary-ink"
        >
          {site}
        </button>
      ))}
    </p>
  );
}

/** Landing-page scan box: sends the visitor to the scanner with the URL prefilled. */
export function HeroScan() {
  const router = useRouter();
  const go = (url) => router.push(`/check?url=${encodeURIComponent(url)}`);
  return (
    <div>
      <ScanForm size="lg" onScan={go} />
      <ExampleSites onPick={go} className="mt-4" />
    </div>
  );
}
