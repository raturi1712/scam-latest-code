import { Logo } from "@/components/layout/Logo";

export const metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

/** Moderator area. Not linked from the public site and blocked in robots.txt; the API checks the admin claim. */
export default function AdminLayout({ children }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4 sm:px-6">
          <Logo />
          <span className="text-sm font-medium text-muted">Moderation</span>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {children}
      </main>
    </div>
  );
}
