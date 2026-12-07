import { LegalPage } from "@/components/legal/LegalPage";
import { LEGAL_PAGE, legalMetadata } from "@/lib/legal/content";

/** /disclaimer: text in lib/legal/content.js. */
export const metadata = legalMetadata(LEGAL_PAGE.disclaimer);

export default function DisclaimerPage() {
  return <LegalPage page={LEGAL_PAGE.disclaimer} />;
}
