// LOGIN DISABLED FOR NOW: this route just sends visitors to the home page.
// To turn it back on, delete the redirect below and uncomment the original code.
import { redirect } from "next/navigation";

export default function Page() {
  redirect("/");
}

/* ---- Original code (commented out) ----
import { Suspense } from "react";
import { ForgotPasswordForm } from "@/components/auth/AuthForms";
import { PageLoader } from "@/components/ui/Feedback";

export const metadata = { title: "Reset password" };

export default function Page() {
  return (
    <Suspense fallback={<PageLoader />}>
      <ForgotPasswordForm />
    </Suspense>
  );
}
---- end of original code ---- */
