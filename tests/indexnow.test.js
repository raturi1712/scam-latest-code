import assert from "node:assert/strict";
import { test } from "node:test";
import { indexNowEnabled, indexNowKey, indexNowPayload, KEY_PATH } from "../lib/server/indexnow.js";

const KEY = "0123456789abcdef0123456789abcdef";

test("the IndexNow key must be 8-128 letters, digits or dashes", () => {
  assert.equal(indexNowKey({ INDEXNOW_KEY: ` ${KEY} ` }), KEY);
  assert.equal(indexNowKey({ INDEXNOW_KEY: "short" }), null);
  assert.equal(indexNowKey({ INDEXNOW_KEY: "has spaces in it" }), null);
  assert.equal(indexNowKey({}), null);
});

test("IndexNow only runs on the production deployment", () => {
  assert.equal(indexNowEnabled({ INDEXNOW_KEY: KEY, NODE_ENV: "production", VERCEL_ENV: "production" }), true);
  assert.equal(indexNowEnabled({ INDEXNOW_KEY: KEY, NODE_ENV: "production" }), true, "self-hosted production");
  assert.equal(indexNowEnabled({ INDEXNOW_KEY: KEY, NODE_ENV: "production", VERCEL_ENV: "preview" }), false);
  assert.equal(indexNowEnabled({ INDEXNOW_KEY: KEY, NODE_ENV: "development" }), false);
  assert.equal(indexNowEnabled({ NODE_ENV: "production", VERCEL_ENV: "production" }), false, "no key");
});

test("the payload names the host, the key file and absolute page URLs", () => {
  assert.deepEqual(indexNowPayload(["/check-website/example.com", "/check-website"], KEY, "https://www.scammentor.com"), {
    host: "www.scammentor.com",
    key: KEY,
    keyLocation: `https://www.scammentor.com${KEY_PATH}`,
    urlList: ["https://www.scammentor.com/check-website/example.com", "https://www.scammentor.com/check-website"],
  });
});
