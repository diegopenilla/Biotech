// Checks the built site in dist/ before it ships (part of npm run build, so CI runs it on every pull request):
//   · the app's head: description, theme colour, icons, manifest, Open Graph and Twitter tags naming
//     https://zoomarium.com, and no static canonical (the app sets it per page: src/state/head.ts)
//   · the icons and the share card exist at their sizes, and the manifest's icons exist
//   · the privacy, licence and Impressum pages exist in every live language, each with a title, a description, a
//     canonical link, hreflang alternates that are pages, and links that resolve; the Impressum is noindex
//   · the 404 page exists in every live language (noindex, no canonical), lists every ready entry, and Cloudflare
//     is told to serve it (wrangler.jsonc not_found_handling)
//   · no HTML file carries an inline script or an inline event handler (the CSP allows script-src 'self' only)
//   · sitemap.xml lists exactly the home page and every ready entry in every language, as the app addresses them,
//     plus the indexable static pages; every URL resolves to a page or a real entry; no Impressum
//   · robots.txt names the sitemap, licenses.txt and _headers (with its CSP) are in place
// Usage: node scripts/check-site.mjs   (after vite build)
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { NOINDEX, NOT_FOUND, PAGES, SITE, appPath, pagePath, siteLocales } from "../site/site.mjs";

const DIST = new URL("../dist/", import.meta.url).pathname;
const problems = [];
const fail = (msg) => problems.push(msg);
const has = (f) => existsSync(join(DIST, f));
const read = (f) => readFileSync(join(DIST, f), "utf8");

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
const files = walk(DIST).map((f) => relative(DIST, f).split("\\").join("/"));

const locales = siteLocales();
const source = locales[0].id;
const site = SITE.replace(/[.]/g, "\\.");

/* The app's head. */
const index = read("index.html");
const need = [
  ["description", /<meta name="description" content="[^"]{60,}"/],
  ["theme-color", /<meta name="theme-color" content="#[0-9a-f]{6}"/i],
  ["SVG favicon", /<link rel="icon" href="\/favicon\.svg"/],
  ["apple-touch-icon", /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png"/],
  ["manifest", /<link rel="manifest" href="\/manifest\.webmanifest"/],
  ["og:title", /<meta property="og:title" content="[^"]+"/],
  ["og:description", /<meta property="og:description" content="[^"]{40,}"/],
  ["og:url", new RegExp(`<meta property="og:url" content="${site}/"`)],
  ["og:image", new RegExp(`<meta property="og:image" content="${site}/og\\.png"`)],
  ["twitter:card", /<meta name="twitter:card" content="summary_large_image"/],
  ["twitter:image", new RegExp(`<meta name="twitter:image" content="${site}/og\\.png"`)],
];
for (const [what, re] of need) if (!re.test(index)) fail(`index.html: no ${what}`);
if (/<link rel="canonical"/.test(index)) fail("index.html: a static canonical would name the home page for every entry");

/* Icons, the share card and the manifest. */
function pngSize(f) {
  const b = readFileSync(join(DIST, f));
  return b.toString("ascii", 1, 4) === "PNG" ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null;
}
for (const [f, w, h] of [
  ["icon-192.png", 192, 192], ["icon-512.png", 512, 512], ["icon-maskable-512.png", 512, 512],
  ["apple-touch-icon.png", 180, 180], ["og.png", 1200, 630],
]) {
  if (!has(f)) { fail(`no ${f}`); continue; }
  const size = pngSize(f);
  if (!size || size[0] !== w || size[1] !== h) fail(`${f}: ${size ? size.join("×") : "not a PNG"}, expected ${w}×${h}`);
}
if (!has("favicon.svg")) fail("no favicon.svg");
try {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  for (const icon of manifest.icons ?? []) if (!has(icon.src.replace(/^\//, ""))) fail(`manifest: missing icon ${icon.src}`);
  if (!manifest.icons?.some((i) => i.purpose === "maskable")) fail("manifest: no maskable icon");
} catch (e) {
  fail(`manifest.webmanifest: ${e.message}`);
}

/* The static pages, in every language. */
const html = files.filter((f) => f.endsWith(".html"));
const served = (path) => {
  const p = path.replace(/^\//, "");
  return p === "" || html.includes(`${p}.html`) || files.includes(p);
};
for (const { id } of locales) for (const page of [...PAGES, NOT_FOUND]) {
  const f = `${pagePath(id, page, source).slice(1)}.html`;
  if (!has(f)) fail(`no ${page} page in ${id} (${f})`);
}
for (const f of html) {
  const doc = read(f);
  // Inline scripts and handlers: the CSP would block them, so they would silently not run.
  for (const m of doc.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!/\bsrc=/.test(m[1]) || m[2].trim()) fail(`${f}: inline script`);
  }
  if (/<[^>]+\son[a-z]+\s*=/i.test(doc)) fail(`${f}: inline event handler`);
  if (/\b(src|href)="(https?:)?\/\/(?!zoomarium\.com)[^"]+"/.test(doc.replace(/<a\b[^>]*>/g, "")))
    fail(`${f}: loads something from another origin`);
  if (f === "index.html") continue;
  const lang = /<html lang="([\w-]+)"/.exec(doc)?.[1];
  const page = f.replace(/\.html$/, "").split("/").pop();
  const missing = page === NOT_FOUND;
  const want = [
    ["<title>", /<title>[^<]{8,}<\/title>/],
    ["description", /<meta name="description" content="[^"]{30,}"/],
    ["canonical", new RegExp(`<link rel="canonical" href="${site}${pagePath(lang, page, source)}"`)],
    ["hreflang x-default", /hreflang="x-default"/],
    ["og:image", new RegExp(`<meta property="og:image" content="${site}/og\\.png"`)],
  ].filter(([what]) => !missing || !/canonical|hreflang/.test(what)); // the 404 page answers for any address
  for (const [what, re] of want) if (!re.test(doc)) fail(`${f}: no ${what}`);
  if (missing && /rel="(canonical|alternate)"/.test(doc)) fail(`${f}: the 404 page names an address of its own`);
  if (!lang || !locales.some((l) => l.id === lang)) fail(`${f}: language ${lang} is not offered`);
  for (const m of doc.matchAll(/<link rel="alternate" hreflang="([\w-]+)" href="https:\/\/[^/"]+([^"]*)"/g))
    if (!served(m[2])) fail(`${f}: hreflang ${m[1]} points at ${m[2]}, which is not a page`);
  const noindex = /<meta name="robots" content="noindex">/.test(doc);
  if (noindex !== (missing || NOINDEX.has(page))) fail(`${f}: ${noindex ? "noindex but should be indexed" : "should be noindex"}`);
  for (const m of doc.matchAll(/href="(\/[^"#]*)"/g)) {
    const [path, query] = m[1].split("?");
    if (path === "/" && query) continue; // the app (home in a language): checked through the sitemap below
    if (!served(path)) fail(`${f}: broken link ${m[1]}`);
  }
}

/* The sitemap: exactly the app's pages and the indexable static pages, in every language. */
const ready = (lang) =>
  new Set(JSON.parse(read(`codex/${lang}/index.json`)).entries.filter((e) => e.status === "available").map((e) => e.id));
const readyBy = Object.fromEntries(locales.map((l) => [l.id, ready(l.id)]));
const sitemap = has("sitemap.xml") ? read("sitemap.xml") : (fail("no sitemap.xml"), "");
const unescape = (s) => s.replace(/&amp;/g, "&");
const listed = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => unescape(m[1])));
const alternates = [...sitemap.matchAll(/hreflang="([\w-]+)" href="([^"]+)"/g)].map((m) => [m[1], unescape(m[2])]);
const expected = new Set();
for (const { id } of locales) {
  expected.add(SITE + appPath(id, null, source));
  for (const e of readyBy[source]) expected.add(SITE + appPath(id, e, source));
  for (const p of PAGES) if (!NOINDEX.has(p)) expected.add(SITE + pagePath(id, p, source));
}
for (const u of expected) if (!listed.has(u)) fail(`sitemap.xml: missing ${u}`);
if (listed.has(`${SITE}/${NOT_FOUND}`)) fail("sitemap.xml lists the 404 page");
for (const u of listed) if (!expected.has(u)) fail(`sitemap.xml: lists ${u}, which it should not`);
for (const [hreflang, u] of [...[...listed].map((u) => ["loc", u]), ...alternates]) {
  if (!u.startsWith(`${SITE}/`)) { fail(`sitemap.xml: ${u} is not on ${SITE}`); continue; }
  const url = new URL(u);
  if (NOINDEX.has(url.pathname.split("/").pop())) fail(`sitemap.xml: ${u} is noindex`);
  if (url.pathname !== "/") { if (!served(url.pathname)) fail(`sitemap.xml: ${u} is not a page`); continue; }
  const lang = url.searchParams.get("lang") ?? source;
  if (!readyBy[lang]) { fail(`sitemap.xml: ${u}: language ${lang} is not offered`); continue; }
  if (hreflang !== "loc" && hreflang !== "x-default" && hreflang !== lang) fail(`sitemap.xml: hreflang ${hreflang} names ${u}`);
  const entry = url.searchParams.get("entry");
  if (entry !== null && !readyBy[lang].has(entry)) fail(`sitemap.xml: ${u}: no ready entry "${entry}" in ${lang}`);
}

/* The 404 page: every ready entry, and Cloudflare told to serve it. */
for (const { id } of locales) {
  const f = `${pagePath(id, NOT_FOUND, source).slice(1)}.html`;
  if (!has(f)) continue;
  const linked = new Set([...read(f).matchAll(/href="\/\?([^"]+)"/g)].map((m) => new URLSearchParams(unescape(m[1])).get("entry")));
  for (const e of readyBy[id]) if (!linked.has(e)) fail(`${f}: no link to ${e}`);
}
const wrangler = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
if (!/"not_found_handling":\s*"404-page"/.test(wrangler)) fail('wrangler.jsonc: assets.not_found_handling is not "404-page", so unknown addresses get an empty page');

/* robots.txt, licenses.txt, _headers. */
if (!has("robots.txt") || !read("robots.txt").includes(`Sitemap: ${SITE}/sitemap.xml`)) fail("robots.txt does not name the sitemap");
if (!has("licenses.txt") || read("licenses.txt").length < 50_000) fail("licenses.txt is missing or too short");
if (!has("_headers") || !/Content-Security-Policy: default-src 'self'/.test(read("_headers"))) fail("_headers: no CSP");

const pages = html.length - 1;
console.log(`${pages} static pages (${locales.length} languages), ${listed.size} sitemap URLs (${alternates.length} alternates)`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n${problems.slice(0, 40).map((p) => `  · ${p}`).join("\n")}${problems.length > 40 ? "\n  …" : ""}`);
  process.exit(1);
}
console.log("Site checks pass.");
