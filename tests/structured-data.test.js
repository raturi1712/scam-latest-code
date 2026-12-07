import assert from "node:assert/strict";
import { test } from "node:test";
import { SITE_NAME } from "../lib/site.js";
import {
  homeStructuredData,
  jsonLd,
  LOGO_PATH,
  organizationId,
  organizationNode,
  SITE_ALTERNATE_NAME,
  websiteId,
  websiteNode,
} from "../lib/seo/structured-data.js";

const SITE = "https://www.scammentor.com";

test("the WebSite node has the site's name, alternate name and homepage URL", () => {
  assert.deepEqual(websiteNode(SITE), {
    "@type": "WebSite",
    "@id": "https://www.scammentor.com/#website",
    name: "ScamMentor",
    alternateName: "Scam Mentor",
    url: "https://www.scammentor.com/",
    inLanguage: "en",
    publisher: { "@id": "https://www.scammentor.com/#organization" },
  });
});

test("the Organization node has the name, URL and existing logo only", () => {
  assert.deepEqual(organizationNode(SITE), {
    "@type": "Organization",
    "@id": "https://www.scammentor.com/#organization",
    name: "ScamMentor",
    alternateName: "Scam Mentor",
    url: "https://www.scammentor.com/",
    logo: {
      "@type": "ImageObject",
      "@id": "https://www.scammentor.com/#logo",
      url: "https://www.scammentor.com/icon.svg",
      contentUrl: "https://www.scammentor.com/icon.svg",
      caption: "ScamMentor",
    },
  });
  for (const invented of ["address", "sameAs", "contactPoint", "email", "telephone", "founder", "foundingDate", "legalName"]) {
    assert.ok(!(invented in organizationNode(SITE)), `${invented} must not be invented`);
  }
});

test("the name matches the site name used in titles and Open Graph", () => {
  assert.equal(SITE_NAME, "ScamMentor");
  assert.equal(websiteNode(SITE).name, SITE_NAME);
  assert.equal(organizationNode(SITE).name, SITE_NAME);
  assert.equal(SITE_ALTERNATE_NAME, "Scam Mentor");
});

test("the homepage graph holds exactly one WebSite and one Organization, linked by @id", () => {
  const data = homeStructuredData(SITE);
  assert.equal(data["@context"], "https://schema.org");
  const types = data["@graph"].map((node) => node["@type"]);
  assert.deepEqual(types.sort(), ["Organization", "WebSite"]);
  const website = data["@graph"].find((node) => node["@type"] === "WebSite");
  const organization = data["@graph"].find((node) => node["@type"] === "Organization");
  assert.equal(website.publisher["@id"], organization["@id"]);
});

test("ids and URLs use the canonical origin whatever form the site URL takes", () => {
  assert.equal(organizationId("https://www.scammentor.com/"), "https://www.scammentor.com/#organization");
  assert.equal(websiteId("https://www.scammentor.com/some/path"), "https://www.scammentor.com/#website");
  assert.equal(websiteNode("https://www.scammentor.com/").url, "https://www.scammentor.com/");
  assert.equal(LOGO_PATH, "/icon.svg");
});

test("the JSON cannot close its script tag", () => {
  const out = jsonLd({ name: "</script><script>alert(1)</script>" });
  assert.ok(!out.includes("<"));
  assert.deepEqual(JSON.parse(out), { name: "</script><script>alert(1)</script>" });
});
