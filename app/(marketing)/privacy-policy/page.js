import { LegalPage } from "@/components/legal/LegalPage";
import { LEGAL_PAGE, legalMetadata } from "@/lib/legal/content";

/** /privacy-policy: text in lib/legal/content.js. */
export const metadata = legalMetadata(LEGAL_PAGE.privacy);

export default function PrivacyPolicyPage() {
  return <LegalPage page={LEGAL_PAGE.privacy} />;
}
