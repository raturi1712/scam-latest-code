// LOGIN DISABLED FOR NOW: this route just sends visitors to the home page.
// To turn it back on, delete the redirect below and uncomment the original code.
import { redirect } from "next/navigation";

export default function Page() {
  redirect("/");
}

/* ---- Original code (commented out) ----
import { Suspense } from "react";
import { RegisterForm } from "@/components/auth/AuthForms";
import { PageLoader } from "@/components/ui/Feedback";

export const metadata = { title: "Create account" };

export default function Page() {
  return (
    <Suspense fallback={<PageLoader />}>
      <RegisterForm />
    </Suspense>
  );
}
---- end of original code ---- */
