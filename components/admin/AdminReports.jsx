"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/AuthProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Alert, EmptyState, PageLoader, Spinner } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { authErrorMessage, signInWithEmail, signOut } from "@/lib/services/auth-service";
import { apiFetch } from "@/lib/services/scan-service";
import { cn } from "@/lib/utils/cn";
import { formatDateTime } from "@/lib/utils/format";
import { REPORT_CATEGORIES, REPORT_REASONS } from "@/lib/utils/validation";

const FILTERS = [
  { id: "new", label: "New" },
  { id: "held", label: "Held (burst)" },
  { id: "protected", label: "Protected sites" },
  { id: "verified", label: "Verified" },
  { id: "rejected", label: "Rejected" },
];

const labelOf = (options, value) => options.find((option) => option.value === value)?.label || value || "Unknown";

/**
 * Moderation queue for community reports. Only accounts with the `admin` custom claim can load it;
 * the server checks the claim on every request. Decisions update the domain's review page immediately.
 */
export function AdminReports() {
  const { user, loading } = useAuth();
  const signedIn = Boolean(user && !user.isAnonymous);

  if (loading) return <PageLoader label="Checking your session" />;
  if (!signedIn) return <AdminSignIn />;
  return <ReportQueue email={user.email} />;
}

function AdminSignIn() {
  const [values, setValues] = useState({ email: "", password: "" });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signInWithEmail(values);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card shadow="lg" className="mx-auto max-w-md px-6 py-7">
      <h2 className="text-lg font-semibold text-fg">Moderator sign-in</h2>
      <p className="mt-1 text-sm text-muted">Sign in with an account that has been granted admin access.</p>
      <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Email">
          {(props) => (
            <Input {...props} type="email" autoComplete="email" value={values.email} onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))} />
          )}
        </Field>
        <Field label="Password">
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="current-password"
              value={values.password}
              onChange={(e) => setValues((v) => ({ ...v, password: e.target.value }))}
            />
          )}
        </Field>
        <Button type="submit" loading={busy} className="w-full">
          Sign in
        </Button>
      </form>
    </Card>
  );
}

function ReportQueue({ email }) {
  const toast = useToast();
  const [filter, setFilter] = useState("new");
  const [state, setState] = useState({ status: "loading", reports: [], error: null });
  const [pending, setPending] = useState(null);

  // Resolves to the next state; it never throws, so callers can simply set it.
  const fetchQueue = useCallback(async (which) => {
    try {
      const data = await apiFetch(`/api/admin/reports?filter=${which}`);
      return { status: "ready", reports: data.reports, error: null };
    } catch (error) {
      return { status: error.status === 403 ? "forbidden" : "error", reports: [], error: error.message };
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchQueue(filter).then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [filter, fetchQueue]);

  function selectFilter(id) {
    if (id === filter) return;
    setState({ status: "loading", reports: [], error: null });
    setFilter(id);
  }

  async function decide(report, change) {
    setPending(report.id);
    try {
      await apiFetch(`/api/admin/reports/${report.id}`, { method: "PATCH", body: change });
      toast.success(`Report about ${report.domain} updated.`);
      setState(await fetchQueue(filter));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setPending(null);
    }
  }

  if (state.status === "forbidden") {
    return (
      <Alert tone="error" title="No admin access">
        {email} is signed in but is not an admin. Ask the site owner to run scripts/set-admin.mjs for this account, then sign out
        and in again.
        <div className="mt-3">
          <Button variant="secondary" size="sm" onClick={() => signOut()}>
            Sign out
          </Button>
        </div>
      </Alert>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Report status" className="flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              onClick={() => selectFilter(item.id)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                filter === item.id ? "bg-primary-soft text-primary-ink" : "text-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="flex items-center gap-3 text-sm text-muted">
          {email}
          <Button variant="ghost" size="sm" onClick={() => signOut()}>
            Sign out
          </Button>
        </p>
      </div>

      {state.status === "error" ? <Alert tone="error">{state.error}</Alert> : null}
      {state.status === "loading" ? <Spinner label="Loading reports" /> : null}
      {state.status === "ready" && state.reports.length === 0 ? <EmptyState title="Nothing here" description="No reports with this status." /> : null}

      {state.status === "ready" && state.reports.length > 0 ? (
        <ul className="space-y-3">
          {state.reports.map((report) => (
            <li key={report.id}>
              <Card className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/check-website/${report.domain}`} className="font-url text-sm font-semibold text-fg hover:underline">
                      {report.domain}
                    </Link>
                    <p className="mt-0.5 break-all text-xs text-subtle">{report.url}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={report.status === "verified" ? "danger" : report.status === "rejected" ? "neutral" : "primary"}>{report.status}</Badge>
                    {report.held ? <Badge tone="warning">held</Badge> : null}
                    {report.protectedSite ? <Badge tone="warning">protected site</Badge> : null}
                    <Badge tone={report.reporterVerified ? "success" : "neutral"}>
                      {report.reporterVerified ? "verified account" : report.signedIn ? "guest / unverified account" : "anonymous"}
                    </Badge>
                  </div>
                </div>
                <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="inline text-muted">Category: </dt>
                    <dd className="inline text-fg">{labelOf(REPORT_CATEGORIES, report.category)}</dd>
                  </div>
                  <div>
                    <dt className="inline text-muted">Reason: </dt>
                    <dd className="inline text-fg">{labelOf(REPORT_REASONS, report.reason)}</dd>
                  </div>
                  <div>
                    <dt className="inline text-muted">Reported: </dt>
                    <dd className="inline text-fg">{report.createdAt ? formatDateTime(report.createdAt) : "Unknown"}</dd>
                  </div>
                  {report.moderatedAt ? (
                    <div>
                      <dt className="inline text-muted">Last decision: </dt>
                      <dd className="inline text-fg">
                        {formatDateTime(report.moderatedAt)} by {report.moderatedBy}
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <p className="mt-3 whitespace-pre-wrap rounded-lg bg-surface-2 px-3 py-2 text-sm text-fg/90">{report.description}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {report.status !== "verified" ? (
                    <Button size="sm" variant="danger" loading={pending === report.id} onClick={() => decide(report, { status: "verified" })}>
                      Verify scam
                    </Button>
                  ) : null}
                  {report.status !== "rejected" ? (
                    <Button size="sm" variant="secondary" disabled={pending === report.id} onClick={() => decide(report, { status: "rejected" })}>
                      Reject
                    </Button>
                  ) : null}
                  {report.held && report.status === "new" ? (
                    <Button size="sm" variant="secondary" disabled={pending === report.id} onClick={() => decide(report, { held: false })}>
                      Release hold
                    </Button>
                  ) : null}
                  {report.status !== "new" ? (
                    <Button size="sm" variant="ghost" disabled={pending === report.id} onClick={() => decide(report, { status: "new" })}>
                      Back to new
                    </Button>
                  ) : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
