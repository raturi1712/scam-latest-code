import net from "node:net";
import { domainToASCII } from "node:url";
import { resolvePublicAddresses } from "../safe-request.js";

/**
 * WHOIS (port 43) fallback for extensions whose registry has no RDAP service (for example .vc).
 * The registry's WHOIS server is looked up at IANA (whois.iana.org), never taken from user input,
 * and its address is checked to be public before connecting.
 */

const IANA_WHOIS = "whois.iana.org";
const MAX_RESPONSE_BYTES = 64 * 1024;
const SERVER_TTL_MS = 24 * 60 * 60 * 1000;
const serverCache = new Map(); // extension -> { host, at }

const isHostname = (value) => /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value);

/** Send one WHOIS query and read the plain-text answer. */
export function whoisQuery(host, query, { timeoutMs = 4000, lookup } = {}) {
  return (async () => {
    const [address] = await resolvePublicAddresses({ hostname: host, isIpHost: false }, lookup ? { lookup } : {});
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      const socket = net.connect({ host: address.address, port: 43, family: address.family });
      const finish = () => resolve(Buffer.concat(chunks).toString("utf8"));
      socket.setTimeout(timeoutMs, () => {
        const error = new Error("WHOIS timed out");
        error.code = "timeout";
        socket.destroy();
        reject(error);
      });
      socket.on("connect", () => socket.write(`${query}\r\n`));
      socket.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) {
          socket.destroy();
          finish();
          return;
        }
        chunks.push(chunk);
      });
      socket.on("end", finish);
      socket.on("close", finish);
      socket.on("error", reject);
    });
  })();
}

/** The "whois:" referral line from an IANA answer. Pure, for testing. */
export function parseIanaReferral(text) {
  const match = /^\s*(?:whois|refer):\s*(\S+)\s*$/im.exec(String(text || ""));
  const host = match?.[1]?.toLowerCase();
  return host && isHostname(host) ? host : null;
}

async function findWhoisServer(extension, { query = whoisQuery, timeoutMs } = {}) {
  const cached = serverCache.get(extension);
  if (cached && Date.now() - cached.at < SERVER_TTL_MS) return cached.host;
  const host = parseIanaReferral(await query(IANA_WHOIS, extension, { timeoutMs }));
  serverCache.set(extension, { host, at: Date.now() });
  return host;
}

const NOT_FOUND = /^\s*(no match|not found|no data found|no entries found|domain not found|no object found|status:\s*(free|available))|is available for registration|^%% no matching objects/im;

const FIELDS = {
  registered: [
    "creation date",
    "created date",
    "created on",
    "created",
    "registered on",
    "registered",
    "registration date",
    "registration time",
    "domain registration date",
    "domain create date",
    "domain name commencement date",
  ],
  expires: [
    "registry expiry date",
    "registrar registration expiration date",
    "expiration date",
    "expiry date",
    "expires on",
    "expires",
    "expire date",
    "expiration time",
    "paid-till",
    "domain expiration date",
  ],
  updated: ["updated date", "last updated", "last updated on", "last modified", "changed", "modified", "domain last updated date"],
  registrar: ["registrar", "registrar name", "sponsoring registrar", "registrar organization"],
};

function parseDate(value) {
  if (!value) return null;
  let text = value.trim().replace(/\s*\(.*\)$/, "");
  // 30-Jul-2026, 30.07.2026, 2026.07.30 and similar registry formats.
  const dmy = /^(\d{1,2})[-./](\d{1,2}|[a-z]{3})[-./](\d{4})/i.exec(text);
  if (dmy) {
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const month = /^\d+$/.test(dmy[2]) ? Number(dmy[2]) : months.indexOf(dmy[2].toLowerCase()) + 1;
    if (month >= 1 && month <= 12) text = `${dmy[3]}-${String(month).padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  text = text.replace(/^(\d{4})[./](\d{2})[./](\d{2})/, "$1-$2-$3");
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00:00Z` : text);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Turn a WHOIS answer into the same shape parseRdapDomain returns, or null if there is no record. Pure, for testing. */
export function parseWhoisText(text) {
  const raw = String(text || "");
  if (!raw.trim() || NOT_FOUND.test(raw)) return null;

  const values = new Map();
  const statuses = [];
  for (const line of raw.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z][A-Za-z .\-/]{1,60}?)\s*:\s*(.+?)\s*$/.exec(line);
    if (!match) continue;
    const key = match[1].toLowerCase().replace(/\s+/g, " ");
    const value = match[2];
    if (key === "domain status" || key === "status" || key === "state") statuses.push(value.split(/\s+/)[0]);
    if (!values.has(key)) values.set(key, value);
  }

  const pick = (names) => {
    for (const name of names) if (values.get(name)) return values.get(name);
    return null;
  };

  const registrar = pick(FIELDS.registrar);
  const info = {
    registered: parseDate(pick(FIELDS.registered)),
    expires: parseDate(pick(FIELDS.expires)),
    updated: parseDate(pick(FIELDS.updated)),
    registrar: registrar && !/redacted|not disclosed/i.test(registrar) ? registrar.slice(0, 120) : null,
    statuses: [...new Set(statuses)],
    privacyProtected: /redacted|privacy|non-public data|not disclosed/i.test(raw),
  };
  // A record with none of the fields is not something we understood.
  if (!info.registered && !info.expires && !info.updated && !info.registrar) return null;
  return info;
}

/**
 * Look a domain up over WHOIS. Returns { ok, info, server, reason } with reason one of
 * ok | not-found | unsupported | timeout | network.
 */
export async function queryWhois(domain, { query = whoisQuery, budgetMs = 7000 } = {}) {
  const deadline = Date.now() + budgetMs;
  const ascii = (domainToASCII(domain) || domain).toLowerCase();
  const extension = ascii.split(".").pop();
  const remaining = () => Math.max(500, Math.min(4000, deadline - Date.now()));

  try {
    const server = await findWhoisServer(extension, { query, timeoutMs: remaining() });
    if (!server) return { ok: false, reason: "unsupported" };
    let text = await query(server, ascii, { timeoutMs: remaining() });
    let answered = server;

    // Thin registries (like .com) point to the registrar's own WHOIS server for the full record.
    const info = parseWhoisText(text);
    const referral = /^\s*registrar whois server:\s*(\S+)\s*$/im.exec(text)?.[1]?.toLowerCase();
    if ((!info || !info.registered) && referral && isHostname(referral) && referral !== server && deadline - Date.now() > 1000) {
      try {
        const more = await query(referral, ascii, { timeoutMs: remaining() });
        if (parseWhoisText(more)?.registered) {
          text = more;
          answered = referral;
        }
      } catch {
        // keep the registry answer
      }
    }

    const parsed = parseWhoisText(text);
    if (!parsed) return { ok: false, reason: "not-found", server: answered };
    return { ok: true, info: parsed, server: answered, reason: "ok" };
  } catch (error) {
    return { ok: false, reason: error?.code === "timeout" ? "timeout" : "network" };
  }
}
