"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ScanReport } from "@/components/scan/ScanReport";
import { useToast } from "@/components/ui/Toast";
import { runScan } from "@/lib/services/scan-service";

/**
 * The full report on a public review page. The server renders it from the saved review; Rescan asks
 * for a fresh scan of the bare domain, shows it, and refreshes the server-rendered parts of the page.
 */
export function DomainReviewReport({ scan: saved, domainKey, shareUrl }) {
  const router = useRouter();
  const toast = useToast();
  const [scan, setScan] = useState(saved);
  const [rescanning, setRescanning] = useState(false);

  async function rescan() {
    setRescanning(true);
    try {
      const result = await runScan(`https://${domainKey}/`, { fresh: true });
      setScan(result);
      toast.success(result.cached ? "This website was checked a few minutes ago. Showing that result." : "Rescan complete.");
      router.refresh();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setRescanning(false);
    }
  }

  return <ScanReport scan={scan} onRescan={rescan} rescanning={rescanning} shareUrl={shareUrl} compact reviewKey={domainKey} />;
}
