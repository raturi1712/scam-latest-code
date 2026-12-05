"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ScanSearch } from "lucide-react";
import { ScanProgress } from "@/components/scan/ScanProgress";
import { ScanReport } from "@/components/scan/ScanReport";
import { Button } from "@/components/ui/Button";
import { Alert, EmptyState } from "@/components/ui/Feedback";
import { runScan } from "@/lib/services/scan-service";

/**
 * Shown on the review page of a domain that has not been checked yet. The scan starts only when the
 * visitor asks for it, so crawlers that open random review URLs never trigger scans.
 */
export function CheckDomainNow({ domainKey, displayName }) {
  const router = useRouter();
  const [state, setState] = useState({ status: "idle", scan: null, error: null });
  const [partial, setPartial] = useState([]);

  async function check() {
    setState({ status: "scanning", scan: null, error: null });
    setPartial([]);
    try {
      const scan = await runScan(domainKey, { onCheck: (check) => setPartial((done) => [...done.filter((c) => c.id !== check.id), check]) });
      if (scan.reviewPath) {
        // The review is saved: reload the server-rendered page, which now shows it.
        router.refresh();
      }
      setState({ status: "done", scan, error: null });
    } catch (error) {
      setState({ status: "error", scan: null, error: error.message });
    }
  }

  if (state.status === "scanning") return <ScanProgress url={domainKey} checks={partial} />;
  if (state.status === "done") return <ScanReport scan={state.scan} onRescan={check} />;

  return (
    <div className="space-y-4">
      {state.status === "error" ? (
        <Alert tone="error" title="The check could not be completed">
          {state.error}
        </Alert>
      ) : null}
      <EmptyState
        icon={ScanSearch}
        title={`${displayName} has not been checked yet`}
        description="Run a free check now. It takes a few seconds, runs on our server, and you never have to open the site yourself."
        action={<Button onClick={check}>Check {displayName} now</Button>}
      />
    </div>
  );
}
