"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Globe, ScanSearch } from "lucide-react";
import { Alert, EmptyState } from "@/components/ui/Feedback";
import { runScan } from "@/lib/services/scan-service";
import { ExampleSites } from "./HeroScan";
import { ScanForm } from "./ScanForm";
import { ScanProgress } from "./ScanProgress";
import { ScanReport } from "./ScanReport";

/**
 * Public scanner used on /check. Reads ?url=, runs the scan and shows the report inline.
 * The site has no accounts: every visitor scans here and sees the report on this page.
 */
export function PublicScanner() {
  const router = useRouter();
  const params = useSearchParams();
  const queryUrl = params.get("url") || "";

  const [state, setState] = useState({ status: "idle", url: "", scan: null, error: null });
  // Checks that have already finished while a scan is still running.
  const [partial, setPartial] = useState([]);
  const started = useRef("");

  const scan = useCallback(async (url, { fresh = false } = {}) => {
    setState({ status: "scanning", url, scan: null, error: null });
    setPartial([]);
    try {
      const result = await runScan(url, { fresh, onCheck: (check) => setPartial((done) => [...done.filter((c) => c.id !== check.id), check]) });
      setState({ status: "done", url, scan: result, error: null });
    } catch (error) {
      setState({ status: "error", url, scan: null, error: error.message });
    }
  }, []);

  useEffect(() => {
    if (!queryUrl) return;
    if (started.current === queryUrl) return;
    started.current = queryUrl;
    scan(queryUrl);
  }, [queryUrl, scan]);

  function submit(url) {
    started.current = url;
    router.replace(`/check?url=${encodeURIComponent(url)}`, { scroll: false });
    scan(url);
  }

  const busy = state.status === "scanning";

  return (
    <>
      <section className="no-print relative overflow-hidden border-b border-line bg-surface">
        <div className="bg-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(55%_90%_at_50%_0%,#000,transparent)]" aria-hidden="true" />
        <div className="relative mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <p className="eyebrow mb-2">Website scanner</p>
          <h1 className="text-3xl font-bold tracking-tight text-fg sm:text-[2.5rem]">Check a website before you trust it</h1>
          <p className="mt-2 max-w-2xl text-[1.0625rem] text-muted">
            Paste a link or domain. The scan runs on our server, so you never have to open the site yourself.
          </p>
          <div className="mt-7 max-w-3xl">
            <ScanForm key={queryUrl} size="lg" defaultValue={queryUrl} onScan={submit} loading={busy} label="Website to scan" />
            {state.status === "idle" && !queryUrl ? <ExampleSites onPick={submit} className="mt-4" /> : null}
          </div>
        </div>
      </section>

      <div className="print-full mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {state.status === "idle" && !queryUrl ? (
          <EmptyState
            icon={ScanSearch}
            title="Your report will appear here"
            description="You will get a trust score from 0 to 100, a breakdown of the link, the reasons behind the verdict and what to do next."
          />
        ) : null}

        {busy || (state.status === "idle" && queryUrl) ? <ScanProgress url={state.url || queryUrl} checks={busy ? partial : []} /> : null}

        {state.status === "error" ? (
          <Alert tone="error" title="The scan could not be completed">
            {state.error}
          </Alert>
        ) : null}

        {state.status === "done" && state.scan.reviewPath ? (
          <p className="no-print flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">
            <Globe className="size-4 shrink-0 text-primary" strokeWidth={2} aria-hidden="true" />
            {state.scan.cached ? "Showing the saved result from the last check of this website." : "This result is now on the website's public review page."}
            <Link href={state.scan.reviewPath} prefetch={true} className="font-medium text-primary-ink hover:underline">
              Open public review page
            </Link>
          </p>
        ) : null}

        {state.status === "done" ? (
          <ScanReport
            scan={state.scan}
            onRescan={() => scan(state.scan.url, { fresh: true })}
            shareUrl={
              typeof window === "undefined"
                ? undefined
                : state.scan.reviewPath
                  ? `${window.location.origin}${state.scan.reviewPath}`
                  : `${window.location.origin}/check?url=${encodeURIComponent(state.scan.url)}`
            }
          />
        ) : null}
      </div>
    </>
  );
}
