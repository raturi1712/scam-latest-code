import { LegalPage } from "@/components/legal/LegalPage";
import { LEGAL_PAGE, legalMetadata } from "@/lib/legal/content";

/** /terms-and-conditions: text in lib/legal/content.js. */
export const metadata = legalMetadata(LEGAL_PAGE.terms);

export default function TermsAndConditionsPage() {
  return <LegalPage page={LEGAL_PAGE.terms} />;
}
