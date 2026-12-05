import { parse } from "tldts";
import { cn } from "@/lib/utils/cn";

const MAX_PATH = 48;

/**
 * Split an address into the parts a reader should look at: connection, subdomain, the registered
 * domain (the only part that says who owns the site), port and page. Returns null when the input
 * is not a URL. Pure, so it can run on the server or in the browser.
 */
export function linkParts(raw) {
  if (!raw) return null;
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }

  const info = parse(url.hostname);
  const parts = [{ role: "protocol", text: `${url.protocol}//`, secure: url.protocol === "https:" }];

  if (info.isIp || !info.domain) {
    parts.push({ role: "host", text: url.hostname });
  } else {
    if (info.subdomain) parts.push({ role: "subdomain", text: `${info.subdomain}.` });
    parts.push({ role: "domain", text: info.domain });
  }
  if (url.port) parts.push({ role: "port", text: `:${url.port}` });

  let rest = `${url.pathname === "/" ? "" : url.pathname}${url.search}${url.hash}`;
  if (rest.length > MAX_PATH) rest = `${rest.slice(0, MAX_PATH - 1)}…`;
  if (rest) parts.push({ role: "path", text: rest });
  return parts;
}

function defaultNote(part) {
  switch (part.role) {
    case "protocol":
      return part.secure ? "Encrypted. Not a sign of trust" : "Not encrypted";
    case "subdomain":
      return "Anyone can write anything here";
    case "domain":
      return "Who really runs the site";
    case "host":
      return "A bare server address, no name";
    case "port":
      return "Unusual door into the server";
    default:
      return "A page on that site";
  }
}

const LABELS = {
  protocol: "Connection",
  subdomain: "Subdomain",
  domain: "Registered domain",
  host: "IP address",
  port: "Port",
  path: "Page",
};

const SIZES = {
  lg: "text-base sm:text-xl lg:text-[1.5rem]",
  md: "text-[0.9375rem] sm:text-lg",
};

/**
 * The address, taken apart. The registered domain is highlighted because it is the one part a
 * scammer cannot fake; everything around it is decoration they choose freely.
 *
 * `highlight` colours the registered domain ({ fg, soft, solid }), `notes` overrides the caption
 * under any part by role, and `animate` staggers the parts in on first paint.
 */
export function LinkAnatomy({ url, size = "md", highlight, notes = {}, animate = false, className }) {
  const parts = linkParts(url);
  if (!parts) return null;
  const tint = highlight || { fg: "var(--ss-primary-ink)", soft: "var(--ss-primary-soft)", solid: "var(--ss-primary)" };

  return (
    <ol className={cn("flex flex-wrap items-start gap-x-1 gap-y-5", className)} aria-label="Parts of this address">
      {parts.map((part, index) => {
        const isKey = part.role === "domain" || part.role === "host";
        const note = notes[part.role] ?? defaultNote(part);
        return (
          <li
            key={part.role}
            className={cn("flex min-w-0 max-w-full flex-col", animate && "anatomy-part")}
            style={animate ? { animationDelay: `${150 + index * 140}ms` } : undefined}
          >
            <span className="inline-flex min-w-0 max-w-full flex-col self-start">
              <span
                className={cn(
                  "break-all font-url leading-snug",
                  SIZES[size],
                  isKey ? "rounded-md px-1.5 font-bold" : part.role === "subdomain" ? "text-fg" : "text-muted",
                )}
                style={isKey ? { background: tint.soft, color: tint.fg, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${tint.solid} 35%, transparent)` } : undefined}
              >
                {part.text}
              </span>
              <span
                className="mt-1.5 h-2 rounded-b-[3px] border-x-[1.5px] border-b-[1.5px]"
                style={{ borderColor: isKey ? tint.solid : "var(--ss-line-strong)" }}
                aria-hidden="true"
              />
            </span>
            <span className="mt-2 max-w-[13rem] pr-3">
              <span className="block text-[0.6875rem] font-semibold uppercase tracking-[0.08em]" style={{ color: isKey ? tint.fg : "var(--ss-subtle)" }}>
                {LABELS[part.role]}
              </span>
              {note ? <span className="mt-0.5 block text-[0.8125rem] leading-snug text-muted">{note}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
