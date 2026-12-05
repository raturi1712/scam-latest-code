import Link from "next/link";
import { cn } from "@/lib/utils/cn";

/** A magnifying lens with a check inside: ScamMentor looks closely, then tells you if it is safe. */
export function LogoMark({ className }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden="true">
      <defs>
        <linearGradient id="sm-logo-grad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#14b8a6" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="29" height="29" rx="8" fill="url(#sm-logo-grad)" />
      <circle cx="14" cy="14" r="7.25" fill="none" stroke="#fff" strokeWidth="2.4" />
      <path d="m19.4 19.4 5.1 5.1" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
      <path
        d="m10.8 14.2 2.3 2.3 4.2-4.6"
        fill="none"
        stroke="#a5f3fc"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ href = "/", className, compact = false, tone = "auto" }) {
  return (
    <Link
      href={href}
      className={cn("inline-flex items-center gap-2.5 rounded-lg", className)}
      aria-label="ScamMentor home"
    >
      <LogoMark />
      {compact ? null : (
        <span className={cn("text-[1.0625rem] font-semibold tracking-tight", tone === "light" ? "text-white" : "text-fg")}>
          Scam<span className="text-primary">Mentor</span>
        </span>
      )}
    </Link>
  );
}
