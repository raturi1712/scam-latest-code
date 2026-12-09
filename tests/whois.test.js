import assert from "node:assert/strict";
import { test } from "node:test";
import { lookupRegistration } from "../lib/scanner/checks/rdap.js";
import { parseIanaReferral, parseWhoisText, queryWhois } from "../lib/scanner/checks/whois.js";

const VC_RECORD = `Domain Name: cinehd.vc
Registry Domain ID: REDACTED
Updated Date: 2026-12-08T17:36:41Z
Creation Date: 2026-07-30T20:01:04Z
Registry Expiry Date: 2027-07-30T20:01:04Z
Registrar: Immaterialism Limited
Domain Status: ok https://icann.org/epp#ok
`;

test("parseIanaReferral reads the whois line and rejects junk", () => {
  assert.equal(parseIanaReferral("% IANA\nwhois:        whois.identitydigital.services\n"), "whois.identitydigital.services");
  assert.equal(parseIanaReferral("whois:  \n"), null);
  assert.equal(parseIanaReferral("whois: 127.0.0.1\n"), null);
});

test("parseWhoisText reads ICANN-style records", () => {
  const info = parseWhoisText(VC_RECORD);
  assert.equal(info.registered.toISOString(), "2026-07-30T20:01:04.000Z");
  assert.equal(info.expires.toISOString(), "2027-07-30T20:01:04.000Z");
  assert.equal(info.updated.toISOString(), "2026-12-08T17:36:41.000Z");
  assert.equal(info.registrar, "Immaterialism Limited");
  assert.deepEqual(info.statuses, ["ok"]);
  assert.equal(info.privacyProtected, true);
});

test("parseWhoisText handles other date formats and missing records", () => {
  assert.equal(parseWhoisText("created: 30-Jul-2026\nexpires: 2027.07.30\n").registered.toISOString(), "2026-07-30T00:00:00.000Z");
  assert.equal(parseWhoisText("No match for \"nothing.vc\".\n"), null);
  assert.equal(parseWhoisText("Some banner text only\n"), null);
});

test("queryWhois asks IANA for the server, then the registry", async () => {
  const calls = [];
  const query = async (host, q) => {
    calls.push([host, q]);
    return host === "whois.iana.org" ? "whois: whois.example-registry.test\n" : VC_RECORD;
  };
  const result = await queryWhois("CineHD.zz", { query });
  assert.equal(result.ok, true);
  assert.equal(result.server, "whois.example-registry.test");
  assert.deepEqual(calls, [["whois.iana.org", "zz"], ["whois.example-registry.test", "cinehd.zz"]]);
});

test("lookupRegistration falls back to WHOIS only when RDAP has no service", async () => {
  const whoisOk = async () => ({ ok: true, info: parseWhoisText(VC_RECORD), server: "w.test", reason: "ok" });
  const viaWhois = await lookupRegistration("a.vc", { rdap: async () => ({ ok: false, reason: "unsupported" }), whois: whoisOk });
  assert.equal(viaWhois.via, "whois");
  assert.equal(viaWhois.ok, true);

  let used = false;
  const timedOut = await lookupRegistration("a.com", {
    rdap: async () => ({ ok: false, reason: "timeout" }),
    whois: async () => ((used = true), { ok: false }),
  });
  assert.equal(timedOut.reason, "timeout");
  assert.equal(used, false);
});
