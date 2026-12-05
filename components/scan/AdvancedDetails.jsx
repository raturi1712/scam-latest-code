"use client";

import { useState } from "react";
import { ChevronDown, Wrench } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { cn } from "@/lib/utils/cn";
import { EvidenceList } from "./CheckCard";

function Group({ title, note, children }) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold text-fg">{title}</h3>
      {note ? <p className="mt-0.5 text-xs text-muted">{note}</p> : null}
      <div className="mt-2.5">{children}</div>
    </div>
  );
}

/**
 * Everything technical, kept out of the way: hosting, DNS, HTTP, redirects, certificate details,
 * and registry data. (The score arithmetic has its own card.) Collapsed by default, and always printed.
 */
export function AdvancedDetails({ scan, main, technical }) {
  const [open, setOpen] = useState(false);
  const find = (id) => [...main, ...technical].find((check) => check.id === id);

  const groups = [
    { id: "ip", title: "Hosting and IP address" },
    { id: "dns", title: "DNS records" },
    { id: "http", title: "HTTP response" },
    { id: "redirects", title: "Redirect details" },
    { id: "ssl", title: "Certificate" },
    { id: "domain-age", title: "Registry record" },
    { id: "shortener", title: "Link shortener" },
  ]
    .map((group) => ({ ...group, check: find(group.id) }))
    .filter((group) => group.check && group.check.evidence.length > 0);

  return (
    <Card as="section" aria-labelledby="advanced-heading">
      <h2 id="advanced-heading">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="advanced-panel"
          className="flex w-full items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-surface-2/40 sm:px-6"
        >
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted" aria-hidden="true">
            <Wrench className="size-4" strokeWidth={1.9} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-fg">Advanced technical details</span>
            <span className="mt-0.5 block text-sm font-normal text-muted">IP address, DNS, HTTP, redirects, certificate and registry data.</span>
          </span>
          <ChevronDown className={cn("size-5 shrink-0 text-subtle transition-transform", open ? "rotate-180" : "")} strokeWidth={2} aria-hidden="true" />
        </button>
      </h2>

      <div id="advanced-panel" className={cn("print-open border-t border-line", open ? "block" : "hidden")}>
        <div className="grid gap-x-8 gap-y-7 px-5 py-6 sm:px-6 lg:grid-cols-2">
          {groups.map((group) => (
            <Group key={group.id} title={group.title}>
              <EvidenceList items={group.check.evidence} />
            </Group>
          ))}

        </div>
      </div>
    </Card>
  );
}
