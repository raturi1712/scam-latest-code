import { Suspense } from "react";
import { PublicScanner } from "@/components/scan/PublicScanner";
import { PageLoader } from "@/components/ui/Feedback";

export const metadata = {
  title: "Scan a website",
  description: "Check any website for scam and phishing indicators and get an explained trust score.",
  alternates: { canonical: "/check" },
  // The scanner renders in the browser, so crawlers get an empty shell that duplicates the homepage.
  // Keep it out of the index; links on it are still followed.
  robots: { index: false, follow: true },
};

export default function CheckPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading scanner" />}>
      <PublicScanner />
    </Suspense>
  );
}
