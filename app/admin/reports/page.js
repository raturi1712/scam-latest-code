import { AdminReports } from "@/components/admin/AdminReports";
import { PageHeading } from "@/components/ui/PageHeading";

export const metadata = { title: "Community reports" };

export default function AdminReportsPage() {
  return (
    <>
      <PageHeading
        title="Community reports"
        description="Verify reports you have confirmed as scams, reject fake or invalid ones, and release reports held after a sudden burst. Decisions update the website's public review straight away."
      />
      <AdminReports />
    </>
  );
}
