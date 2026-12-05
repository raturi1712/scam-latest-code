import { Suspense } from "react";
import { PublicScanner } from "@/components/scan/PublicScanner";
import { PageLoader } from "@/components/ui/Feedback";

export const metadata = {
  title: "Scan a website",
  description: "Check any website for scam and phishing indicators and get an explained trust score.",
};

export default function CheckPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading scanner" />}>
      <PublicScanner />
    </Suspense>
  );
}
