// node --test worker/*.test.js   (part of npm run build)
import assert from "node:assert/strict";
import { test } from "node:test";
import { dayOf, readHit } from "./hit.js";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const req = (over = {}) => ({ host: "zoomarium.com", ua: UA, site: "same-origin", body: JSON.stringify({ p: "/es/hemoglobin", f: "www.google.com" }), ...over });

test("a page shown on the site counts its address and where the visit came from", () => {
  assert.deepEqual(readHit(req()), { path: "/es/hemoglobin", src: "google.com" });
  for (const p of ["/", "/hemoglobin", "/es/", "/pt-BR/atp-synthase"]) assert.equal(readHit(req({ body: JSON.stringify({ p, f: "" }) }))?.path, p);
});

test("the source is one word", () => {
  const src = (f) => readHit(req({ body: JSON.stringify({ p: "/", f }) }))?.src;
  assert.equal(src(""), "direct");
  assert.equal(src(undefined), "direct");
  assert.equal(src("app"), "app");
  assert.equal(src("zoomarium.com"), "site");
  assert.equal(src("www.zoomarium.com"), "site");
  assert.equal(src("Bing.com"), "bing.com");
  assert.equal(src("not a host/"), "other");
});

test("nothing counts from another host, another site's page, a crawler or a malformed body", () => {
  assert.equal(readHit(req({ host: "pr-12-biotech.jdchipox.workers.dev" })), null);
  assert.equal(readHit(req({ site: "cross-site" })), null);
  assert.equal(readHit(req({ ua: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" })), null);
  assert.equal(readHit(req({ ua: "" })), null);
  assert.equal(readHit(req({ body: "{" })), null);
  assert.equal(readHit(req({ body: "x".repeat(600) })), null);
  for (const p of ["/es/hemoglobin?persist=0", "/a/b/c", "https://zoomarium.com/", "/<script>", 42]) {
    assert.equal(readHit(req({ body: JSON.stringify({ p, f: "" }) })), null, String(p));
  }
});

test("a count belongs to its UTC day", () => {
  assert.equal(dayOf(new Date("2026-12-06T23:59:59Z")), "2026-12-06");
});
