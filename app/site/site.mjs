// The site around the app, written at build time from one source (site/words.mjs, the app's catalogs and the
// compiled codex in public/codex/):
//   /privacy, /licenses, /impressum            the static pages, in English
//   /<lang>/privacy, /<lang>/licenses, …       the same pages in every other live language (/es, /pt-BR, /fr, /de)
//   /404.html, /<lang>/404.html                the page for an address that has none, with the atlas's contents;
//                                              Cloudflare serves the nearest one with status 404 (wrangler.jsonc
//                                              not_found_handling), and so does `vite preview` (sitePlugin below)
//   /<entry>, /<lang>/<entry>                  every ready entry's page: the app's own index.html with that page's
//   /, /<lang>/                                head (title, description, canonical, alternates, share card, JSON-LD)
//                                              and its words as plain HTML under the opening screen, so a search
//                                              engine, a link preview and a browser without script all get the page
//                                              (appPages below; written after the build, from dist/index.html).
//                                              The home pages carry the contents: a link to every ready entry.
//   /sitemap.xml                               those pages with their language alternates, and the privacy and
//                                              licence pages. The Impressum is noindex and left out.
//   /robots.txt                                points at the sitemap
//   /licenses.txt                              every copyright notice and licence text the build ships, and the list
//                                              of PDB structures
//
// A language's pages live under its locale id exactly as the app spells it everywhere else (?lang=pt-BR,
// public/codex/pt-BR/, hreflang="pt-BR"), so one spelling serves the URL, the files and the alternates. English, the
// source language, has no prefix, as the bare address is English.
//
// The static pages are plain HTML with an inline stylesheet and no script at all (the CSP allows script-src 'self'
// only); the app's pages add nothing executable either (JSON-LD is a data block, which no browser runs).
// Vite builds them (sitePlugin in vite.config.ts) and serves them in dev; scripts/check-site.mjs checks dist/.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parse } from "yaml";
import { IMPRESSUM, OPERATOR, WORDS } from "./words.mjs";

/** The production address. Canonical links, Open Graph and the sitemap name it on every host (previews too). */
export const SITE = "https://zoomarium.com";
export const PAGES = ["privacy", "licenses", "impressum", "predicted"];
/** The pages the footer's legal row links to; the others are reached from where they are relevant. */
const FOOT_PAGES = ["privacy", "licenses", "impressum"];
/** Pages search engines are asked to skip (and the sitemap leaves out). */
export const NOINDEX = new Set(["impressum"]);
/** The page served for an address that has none, as `404.html` in each language's folder. */
export const NOT_FOUND = "404";
const CATALOG_KEY = {
  privacy: "legal.privacy",
  licenses: "legal.licenses",
  impressum: "legal.impressum",
  predicted: "pages.predicted",
};

const APP = new URL("..", import.meta.url).pathname;
const read = (p) => readFileSync(join(APP, p), "utf8");

/** The languages offered in the app (live and beta in content/i18n/locales.yaml), the source first. */
export function siteLocales() {
  const file = parse(read("../content/i18n/locales.yaml"));
  const offered = file.locales.filter((l) => l.visibility === "live" || l.visibility === "beta");
  const source = offered.find((l) => l.id === file.source);
  return [source, ...offered.filter((l) => l !== source)].map(({ id, name }) => ({ id, name }));
}

export const pagePath = (lang, page, source) => (lang === source ? `/${page}` : `/${lang}/${page}`);
/**
 * The app's address for the home page or an entry, in a language (the source language has no prefix), as the app
 * spells it too (src/state/params.ts pageHref). An older link, /?entry=<id>&lang=<lang>, still opens the same page.
 */
export const appPath = (lang, entry, source) => `/${lang === source ? "" : `${lang}/`}${entry ?? ""}`;
/** The file that answers an app address: /es/ is es/index.html, /es/<entry> is es/<entry>.html. */
export const appFile = (lang, entry, source) => `${appPath(lang, entry ?? "index", source).slice(1)}.html`;
/** Names an entry cannot take, because the address /<name> already means something else. */
const RESERVED = new Set([...PAGES, NOT_FOUND, "index", "assets", "codex", "packs", "og", "xr-profiles"]);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Inline markup: [label](url), [label](@page), `code`, everything else escaped. */
function inline(text, lang, source, vars) {
  const filled = text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  let out = "";
  const re = /\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`/g;
  let at = 0;
  for (const m of filled.matchAll(re)) {
    out += esc(filled.slice(at, m.index));
    if (m[3] !== undefined) out += `<code>${esc(m[3])}</code>`;
    else {
      const href = m[2].startsWith("@") ? pagePath(lang, m[2].slice(1), source) : m[2];
      const ext = /^https?:/.test(href) ? ' rel="noopener noreferrer"' : "";
      out += `<a href="${esc(href)}"${ext}>${esc(m[1])}</a>`;
    }
    at = m.index + m[0].length;
  }
  return out + esc(filled.slice(at));
}

function catalogs(locales) {
  const en = JSON.parse(read("src/i18n/catalogs/en.json"));
  return Object.fromEntries(
    locales.map(({ id }) => [id, { ...en, ...(id === "en" ? {} : JSON.parse(read(`src/i18n/catalogs/${id}.json`))) }]),
  );
}

/** The structures the packs are built from (public/packs/<entry>/<variant>/meta.json), one line each. */
function structures() {
  const seen = new Map();
  const root = join(APP, "public/packs");
  for (const entry of readdirSync(root)) {
    for (const variant of readdirSync(join(root, entry))) {
      const file = join(root, entry, variant, "meta.json");
      if (!existsSync(file)) continue;
      const s = JSON.parse(readFileSync(file, "utf8")).source;
      if (s?.pdb_id && !seen.has(s.pdb_id)) seen.set(s.pdb_id, s);
    }
  }
  return [...seen.values()].sort((a, b) => a.pdb_id.localeCompare(b.pdb_id));
}

/**
 * Every chain the pipeline compared with a prediction (docs/predicted-vs-measured/*.json, written by
 * atlas_pipeline.predicted), with the reading of the whole set. Nothing is fetched here: the numbers
 * were computed and committed, so a page of this site never contacts AlphaFold DB.
 */
function predictions() {
  const dir = join(APP, "../docs/predicted-vs-measured");
  const rows = [];
  if (existsSync(dir)) {
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".json")) continue;
      const result = JSON.parse(readFileSync(join(dir, name), "utf8"));
      for (const c of result.chains) {
        rows.push({
          entry: result.entry, variant: result.variant, accession: c.accession,
          rmsd: c.rmsd, plddt: c.plddt_mean, aligned: c.residues_aligned, measured: c.residues_measured,
        });
      }
    }
  }
  rows.sort((a, b) => b.rmsd - a.rmsd || a.entry.localeCompare(b.entry));
  const sorted = rows.map((r) => r.rmsd).sort((a, b) => a - b);
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const middle = (xs) =>
    xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2;
  const sure = rows.filter((r) => r.plddt >= 95).map((r) => r.rmsd);
  const unsure = rows.filter((r) => r.plddt < 95).map((r) => r.rmsd);
  const stats = rows.length
    ? {
        chains: rows.length,
        variants: new Set(rows.map((r) => `${r.entry}/${r.variant}`)).size,
        median: middle(sorted), best: sorted[0], worst: sorted[sorted.length - 1],
        underHalf: sorted.filter((v) => v < 0.5).length,
        sureN: sure.length, sureMean: mean(sure),
        unsureN: unsure.length, unsureMean: mean(unsure),
      }
    : null;
  return { rows, stats };
}

/** A number in the reader's conventions; ångströms carry the unit, French a narrow space. */
function figure(lang, value, digits, unit) {
  const n = new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  return unit ? `${n}${lang.startsWith("fr") ? "\u{202f}" : "\u{00a0}"}${unit}` : n;
}

/** The comparison, chain by chain: what it is, how far the prediction sat, how sure it was. */
function predictedTable(rows, w, lang, index) {
  const titles = new Map(index.entries.map((e) => [e.id, e.title]));
  const head = [w.table.entry, w.table.protein, w.table.distance, w.table.confidence]
    .map((h) => `<th scope="col">${esc(h)}</th>`).join("");
  const body = rows.map((r) => {
    const title = titles.get(r.entry) ?? r.entry;
    return `<tr><td>${esc(title)}</td><td><a href="https://alphafold.ebi.ac.uk/entry/${esc(r.accession)}" rel="noopener noreferrer">${esc(r.accession)}</a></td>` +
      `<td class="n">${esc(figure(lang, r.rmsd, 2, "Å"))}</td><td class="n">${esc(figure(lang, r.plddt, 1))}</td></tr>`;
  }).join("\n");
  return `<h2>${esc(w.table.title)}</h2>\n<table class="rows"><caption>${esc(w.table.caption)}</caption>\n<thead><tr>${head}</tr></thead>\n<tbody>\n${body}\n</tbody></table>`;
}

/** The coding records the gene reader spells out (public/packs/<entry>/<variant>/seq.json), one line each. */
function genes() {
  const seen = new Map();
  const root = join(APP, "public/packs");
  for (const entry of readdirSync(root)) {
    for (const variant of readdirSync(join(root, entry))) {
      const file = join(root, entry, variant, "seq.json");
      if (!existsSync(file)) continue;
      const g = JSON.parse(readFileSync(file, "utf8")).gene;
      if (!seen.has(g.source.accession)) seen.set(g.source.accession, g);
    }
  }
  return [...seen.values()].sort((a, b) => a.source.accession.localeCompare(b.source.accession));
}

/* ───────────── licenses.txt ───────────── */

const LICENCE_FILE = /^(licen[cs]e|copying|notice)(\.(md|txt|markdown))?$/i;
const MIT = (holder) => `MIT License\n\nCopyright (c) ${holder}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

const STANDARD = {
  MIT,
  "Apache-2.0": (holder) => `Copyright ${holder}\n\nLicensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License. You may obtain a copy of the License at\n\n    http://www.apache.org/licenses/LICENSE-2.0\n\nUnless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.`,
  "BSD-3-Clause": (holder) => `BSD 3-Clause License\n\nCopyright (c) ${holder}\n\nRedistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:\n\n1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.\n\n2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.\n\n3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.\n\nTHIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`,
  ISC: (holder) => `ISC License\n\nCopyright (c) ${holder}\n\nPermission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`,
};

/**
 * Every runtime package in package-lock.json (dev tools and optional binaries left out) with its licence file. Over-
 * inclusive on purpose: a package tree-shaken away costs a few lines, a missing one breaks a licence.
 */
function packages() {
  const lock = JSON.parse(read("package-lock.json"));
  const out = [];
  for (const [dir, meta] of Object.entries(lock.packages)) {
    if (!dir || meta.dev || meta.optional || meta.devOptional) continue;
    const at = join(APP, dir);
    if (!existsSync(join(at, "package.json"))) continue; // not installed on this platform
    const pkg = JSON.parse(readFileSync(join(at, "package.json"), "utf8"));
    const spdx = (typeof pkg.license === "string" ? pkg.license : pkg.license?.type) ?? meta.license ?? "see package";
    const files = readdirSync(at).filter((f) => LICENCE_FILE.test(f)).sort();
    let text = files.map((f) => readFileSync(join(at, f), "utf8").trim()).join("\n\n");
    if (!text) {
      // A package that ships no licence file gets the standard text of each licence its SPDX expression names.
      const a = pkg.author;
      const holder = (typeof a === "string" ? a.replace(/\s*[<(].*$/, "") : a?.name) || `the ${pkg.name} authors`;
      const ids = spdx.replace(/[()]/g, "").split(/\s+(?:AND|OR)\s+/);
      if (ids.every((id) => STANDARD[id])) text = ids.map((id) => STANDARD[id](holder)).join("\n\n");
    }
    if (!text) throw new Error(`${pkg.name}: no licence file and no standard text for "${spdx}"`);
    out.push({ name: pkg.name, version: pkg.version, spdx, text });
  }
  // The same package at the same version can sit in several places in node_modules.
  const unique = new Map(out.map((p) => [`${p.name}@${p.version}`, p]));
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

function licensesTxt(pkgs, structs, seqs = genes()) {
  const rule = "=".repeat(78);
  const section = (title, body) => `${rule}\n${title}\n${rule}\n\n${body.trim()}\n`;
  const xr = read("public/xr-profiles/LICENSE");
  const pdb = structs
    .map((s) => `${s.pdb_id}  ${s.title}${s.doi ? `  doi:${s.doi}` : ""}${s.year ? ` (${s.year})` : ""}`)
    .join("\n");
  return [
    "Zoomarium: third-party notices\n\nThe atlas is built from open science data and open-source software. This file carries the credits,\ncopyright notices and licence texts they ask for: data first, then every runtime software package.\nThe same credits, in every language, are at https://zoomarium.com/licenses.\n",
    section(
      `DATA · Protein Data Bank · ${structs.length} structures · CC0 1.0`,
      `Atomic coordinates from the Protein Data Bank (wwPDB, https://www.wwpdb.org), fetched from RCSB PDB\n(https://www.rcsb.org). PDB data is free of all copyright restrictions (CC0 1.0 Universal,\nhttps://creativecommons.org/publicdomain/zero/1.0/; https://www.rcsb.org/pages/usage-policy).\nEach entry page names its structure and the paper that described it as source 1.\n\n${pdb}`,
    ),
    section(
      `DATA · INSDC nucleotide records · ${seqs.length} coding ${seqs.length === 1 ? "sequence" : "sequences"} · no use restrictions`,
      `Coding sequences from records of the International Nucleotide Sequence Database Collaboration (INSDC,\nhttps://www.insdc.org), fetched from the European Nucleotide Archive (https://www.ebi.ac.uk/ena). INSDC\nrecords carry no use restrictions or licensing requirements; credit is given by citing the record\n(https://www.insdc.org/policy/). The gene reader names the record it spells out and links to it.\n\n${seqs
        .map((g) => `${g.source.accession}  ${g.symbol}, ${g.organism[0].toUpperCase()}${g.organism.slice(1).replaceAll("_", " ")}${g.source.parent ? `  (from ${g.source.parent})` : ""}  ${g.source.url}`)
        .join("\n")}`,
    ),
    section("DATA · /xr-profiles/ · @webxr-input-profiles/assets · MIT", xr),
    section(`SOFTWARE · ${pkgs.length} packages`, pkgs.map((p) => `${p.name} ${p.version} · ${p.spdx}`).join("\n")),
    ...pkgs.map((p) => section(`${p.name} ${p.version} · ${p.spdx}`, p.text)),
  ].join("\n");
}

/* ───────────── The pages ───────────── */

const MARK = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7" stroke="currentColor" stroke-width="1.6"/><circle cx="10" cy="10" r="2.6" fill="#a0412d"/><path d="M15.2 15.2 21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;

/** The stylesheet: the app's paper, ink and typefaces (fonts: their built file names, or none in dev). */
function style(fonts) {
  const face = (family, weight, url) =>
    url ? `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:swap;src:url(${url}) format("woff2")}` : "";
  return [
    face("EB Garamond", 500, fonts["eb-garamond-500"]),
    face("EB Garamond", 600, fonts["eb-garamond-600"]),
    face("Inter", 400, fonts["inter-400"]),
    face("Inter", 600, fonts["inter-600"]),
    `:root{--paper:#f3ebdd;--ink:#2b2118;--ink-2:#5a4a3a;--rule:#d8c9b0;--sanguine:#a0412d;color-scheme:light}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:400 17px/1.6 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--sanguine);text-underline-offset:2px}
a:hover{color:var(--ink)}
a:focus-visible{outline:2px solid var(--sanguine);outline-offset:2px;border-radius:2px}
.top,.page,.foot{max-width:44rem;margin:0 auto;padding-inline:20px}
.top{display:flex;flex-wrap:wrap;align-items:center;gap:10px 20px;padding-block:18px;border-bottom:1px solid var(--rule)}
.mark{display:inline-flex;align-items:center;gap:8px;color:var(--ink);text-decoration:none;margin-inline-end:auto}
.mark b{font:600 22px/1 "EB Garamond",Garamond,"Times New Roman",serif;letter-spacing:.01em}
.mark small{font-size:13px;color:var(--ink-2)}
.langs{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:14px}
.langs a{color:var(--ink-2);text-decoration:none}
.langs a:hover{color:var(--sanguine)}
.langs a[aria-current]{color:var(--ink);font-weight:600}
.page{padding-block:28px 40px}
h1{font:600 clamp(32px,6vw,44px)/1.1 "EB Garamond",Garamond,"Times New Roman",serif;margin:8px 0 14px}
h2{font:600 24px/1.25 "EB Garamond",Garamond,"Times New Roman",serif;margin:34px 0 8px}
.intro{font-size:19px;color:var(--ink-2);margin:0 0 8px}
p{margin:0 0 12px}
code{font:500 .88em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:rgba(43,33,24,.07);padding:1px 5px;border-radius:4px;overflow-wrap:anywhere}
address{font-style:normal}
.muted{color:var(--ink-2);font-size:15px}
.foot{display:flex;flex-wrap:wrap;gap:8px 20px;padding-block:18px 40px;border-top:1px solid var(--rule);font-size:14px}
.foot nav{display:flex;flex-wrap:wrap;gap:6px 18px}
.foot a{color:var(--ink-2)}
.foot a[aria-current]{color:var(--ink);text-decoration:none;font-weight:600}
.foot .back{margin-inline-start:auto}
.open{display:inline-block;margin:6px 0 4px;padding:9px 18px;border:1px solid var(--sanguine);border-radius:999px;text-decoration:none;font-weight:600}
.open:hover{background:var(--sanguine);color:var(--paper)}
h3{font:600 19px/1.3 "EB Garamond",Garamond,"Times New Roman",serif;margin:24px 0 6px}
.entries{list-style:none;margin:0;padding:0;columns:2 15rem;column-gap:28px;font-size:16px}
.entries li{break-inside:avoid;padding:3px 0}
.entries .no{display:inline-block;min-width:4.6em;font-size:14px;color:var(--ink-2);font-variant-numeric:tabular-nums}
.rows{width:100%;border-collapse:collapse;font-size:15px;margin:6px 0 18px}
.rows caption{text-align:start;color:var(--ink-2);font-size:14px;padding-bottom:8px}
.rows th,.rows td{text-align:start;padding:6px 12px 6px 0;border-bottom:1px solid var(--rule);vertical-align:baseline}
.rows th{font-weight:600;color:var(--ink-2);font-size:14px}
.rows td.n{font-variant-numeric:tabular-nums;white-space:nowrap}`,
  ].join("\n");
}

function shell({ lang, source, locales, page, title, description, body, cat, fonts }) {
  // The 404 page answers for any address: it names no address of its own, and its languages lead to the atlas.
  const missing = page === NOT_FOUND;
  const path = pagePath(lang, page, source);
  const noindex = missing || NOINDEX.has(page);
  const alternates = missing
    ? ""
    : [
        `<link rel="canonical" href="${SITE}${path}">`,
        ...locales.map((l) => `<link rel="alternate" hreflang="${l.id}" href="${SITE}${pagePath(l.id, page, source)}">`),
        `<link rel="alternate" hreflang="x-default" href="${SITE}${pagePath(source, page, source)}">`,
      ].join("\n") + "\n";
  const ogLocale = lang.replace("-", "_");
  const langs = locales
    .map((l) => `<a href="${missing ? appPath(l.id, null, source) : pagePath(l.id, page, source)}" hreflang="${l.id}" lang="${l.id}"${l.id === lang ? ' aria-current="page"' : ""}>${esc(l.name)}</a>`)
    .join("");
  const foot = FOOT_PAGES.map(
    (p) => `<a href="${pagePath(lang, p, source)}"${p === page ? ' aria-current="page"' : ""}>${esc(cat[CATALOG_KEY[p]])}</a>`,
  ).join("");
  const home = appPath(lang, null, source);
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(`${title} · ${cat["app.name"]}`)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex">\n' : ""}${alternates}<meta name="theme-color" content="#f3ebdd">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(cat["app.name"])}">
<meta property="og:locale" content="${ogLocale}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${missing ? "" : `<meta property="og:url" content="${SITE}${path}">\n`}<meta property="og:image" content="${SITE}/og.png">
<meta name="twitter:card" content="summary_large_image">
<style>
${style(fonts)}
</style>
</head>
<body>
<header class="top">
<a class="mark" href="${home}">${MARK}<b>${esc(cat["app.name"])}</b><small>${esc(cat["home.tagline"])}</small></a>
<nav class="langs" aria-label="${esc(WORDS[lang].language)}">${langs}</nav>
</header>
<main class="page">
${body}
</main>
<footer class="foot">
<nav aria-label="${esc(cat["legal.nav"])}">${foot}</nav>
<a class="back" href="${home}">${esc(WORDS[lang].back)}</a>
</footer>
</body>
</html>
`;
}

function proseBody(w, lang, source, vars, extra = "") {
  return [
    `<h1>${esc(w.title)}</h1>`,
    `<p class="intro">${inline(w.intro, lang, source, vars)}</p>`,
    ...w.sections.map((s) => `<h2>${esc(s.h)}</h2>\n${s.p.map((p) => `<p>${inline(p, lang, source, vars)}</p>`).join("\n")}`),
    extra,
  ].join("\n");
}

/** Every ready entry by unit, in reading order, each a link to its page. */
function contents(cat, index, lang, source) {
  const list = (heading, entries) => {
    const items = entries.map((e) => {
      const no = cat["entry.number"].replace("{number}", String(e.number).padStart(3, "0"));
      return `<li><a href="${esc(appPath(lang, e.id, source))}"><span class="no">${esc(no)}</span>${esc(e.title)}</a></li>`;
    });
    return `<h3>${esc(heading)}</h3>\n<ul class="entries">\n${items.join("\n")}\n</ul>`;
  };
  const byId = new Map(index.entries.map((e) => [e.id, e]));
  const chapters = new Map(index.chapters.map((c) => [c.id, c]));
  const units = index.units
    .map((u, i) => {
      const ready = u.chapters
        .flatMap((c) => chapters.get(c)?.entries ?? [])
        .map((id) => byId.get(id))
        .filter((e) => e?.status === "available");
      return ready.length ? list(`${cat["contents.unit"].replace("{number}", i + 1)} · ${u.title}`, ready) : "";
    })
    .filter(Boolean);
  const placed = new Set(index.chapters.flatMap((c) => c.entries));
  const rest = index.entries.filter((e) => e.status === "available" && !placed.has(e.id)).sort((a, b) => a.number - b.number);
  if (rest.length) units.push(list(cat["contents.more"], rest));
  return units;
}

/** The 404 page: what happened, the way into the atlas, and every ready entry by unit, in reading order. */
function notFoundBody(w, cat, index, lang, source) {
  const units = contents(cat, index, lang, source);
  return [
    `<h1>${esc(w.title)}</h1>`,
    `<p class="intro">${esc(w.intro)}</p>`,
    `<p><a class="open" href="${appPath(lang, null, source)}">${esc(w.home)}</a></p>`,
    `<h2>${esc(cat["contents.title"])}</h2>`,
    ...units,
  ].join("\n");
}

function impressumBody(w) {
  const who = `<address>${esc(IMPRESSUM.name)}<br>${esc(IMPRESSUM.street)}<br>${esc(`${IMPRESSUM.postcode} ${IMPRESSUM.city}`)}<br>${esc(IMPRESSUM.country)}</address>`;
  return [
    `<h1>${esc(w.title)}</h1>`,
    `<p class="intro">${esc(w.intro)}</p>`,
    `<h2>${esc(w.provider)}</h2>`,
    who,
    `<h2>${esc(w.contact)}</h2>`,
    `<p>E-Mail: <a href="mailto:${esc(OPERATOR.email)}">${esc(OPERATOR.email)}</a></p>`,
    `<h2>${esc(w.responsible)}</h2>`,
    who,
    w.binding ? `<p class="muted">${esc(w.binding)}</p>` : "",
  ].join("\n");
}

/* ───────────── The app's pages ───────────── */

/** Page text with live words: `{part-id}` is the part's name, `{part-id|words}` the words given (src/codex/LiveText.tsx). */
const plain = (text, parts) =>
  text.replace(/\{([a-z0-9-]+)(?:\|([^}]*))?\}/g, (_, id, words) => words ?? parts.find((p) => p.id === id)?.name ?? id);

const clip = (text, max) => {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max >> 1)).replace(/[\s,;:.·–-]+$/, "")}…`;
};

const sourceKey = (s) => s.doi?.toLowerCase() ?? (s.pmid ? `pmid:${s.pmid}` : (s.url ?? s.citation));
const sourceLink = (s) => (s.doi ? `https://doi.org/${s.doi}` : s.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${s.pmid}/` : s.url);

/**
 * An entry's sources as the page numbers them (src/codex/sources.ts): the structure first, then each paper once, in
 * the order the page cites them (the why block, the wonder line, the measurements), then any other fact's.
 */
function entrySources(entry, cat) {
  const out = [];
  const seen = new Set();
  const pack = entry.variants.find((v) => v.id === entry.default_variant) ?? entry.variants[0];
  const meta = pack && existsSync(join(APP, "public", pack.pack, "meta.json")) ? JSON.parse(read(`public/${pack.pack}meta.json`)).source : null;
  if (meta?.pdb_id) {
    const words = [cat["sources.pdb"].replace("{id}", meta.pdb_id), meta.citation_title ?? meta.title, meta.journal, meta.year].filter(Boolean);
    out.push({ text: words.join(" · "), href: meta.url });
  }
  const cited = [
    ...(entry.why ? [entry.why.lead.facts, ...entry.why.points.map((p) => p.facts)].flat() : []),
    ...(entry.wonder ? [entry.wonder.fact] : []),
    ...entry.stats.map((s) => s.fact).filter(Boolean),
  ];
  for (const id of [...cited, ...Object.keys(entry.facts)]) {
    const f = entry.facts[id];
    if (!f) continue;
    for (const s of f.source ? [f.source] : Object.values(f.by_organism ?? {}).map((o) => o.source)) {
      if (!s || seen.has(sourceKey(s))) continue;
      seen.add(sourceKey(s));
      out.push({ text: s.citation, href: sourceLink(s), doi: s.doi });
    }
  }
  return out;
}

/** An entry's page as plain HTML: what it is for, the lesson's steps, its parts, where to go next, its sources. */
function entryBody(entry, row, cat, lang, source) {
  const say = (text) => esc(plain(text, entry.parts));
  const no = cat["entry.number"].replace("{number}", String(entry.number).padStart(3, "0"));
  const types = entry.types.map((t) => t.label).join(" · ");
  const ready = [entry.gene?.page, ...entry.related].filter((r) => r?.status === "available" && r.id !== entry.id);
  const sources = entrySources(entry, cat);
  const section = (heading, html) => (html ? `<h2>${esc(heading)}</h2>\n${html}` : "");
  return [
    `<p class="pre-no">${esc([no, types].filter(Boolean).join(" · "))}</p>`,
    `<h1>${esc(entry.title)}</h1>`,
    `<p class="pre-sub">${esc(entry.subtitle)}</p>`,
    row.thumbnail ? `<img class="pre-ink" src="/${esc(row.thumbnail)}" alt="" width="280" height="220">` : "",
    entry.hook ? section(cat["lesson.hook"], `<p>${say(entry.hook.question)}</p>${entry.hook.text ? `\n<p>${say(entry.hook.text)}</p>` : ""}`) : "",
    entry.why
      ? section(cat["why.label"], `<p>${say(entry.why.lead.text)}</p>\n<ul>\n${entry.why.points.map((p) => `<li>${say(p.text)}</li>`).join("\n")}\n</ul>`)
      : "",
    entry.wonder ? `<p>${say(entry.wonder.text)}</p>` : "",
    entry.habitat ? `<p><b>${esc(cat["entry.habitat"])}:</b> ${esc(entry.habitat)}</p>` : "",
    ...entry.tour.map((stop) => `<h2>${say(stop.title)}</h2>\n<p>${say(stop.text)}</p>`),
    section(
      cat["parts.label"],
      entry.parts.length ? `<ul>\n${entry.parts.map((p) => `<li><b>${esc(p.name)}</b>${p.note ? `: ${esc(p.note)}` : ""}</li>`).join("\n")}\n</ul>` : "",
    ),
    entry.recap?.length ? section(cat["recap.title"], `<ul>\n${entry.recap.map((r) => `<li>${say(r)}</li>`).join("\n")}\n</ul>`) : "",
    section(
      cat["sources.related"],
      ready.length ? `<ul>\n${ready.map((r) => `<li><a href="${esc(appPath(lang, r.id, source))}">${esc(r.title)}</a></li>`).join("\n")}\n</ul>` : "",
    ),
    section(
      cat["sources.list"],
      `<ol>\n${sources.map((s) => `<li>${esc(s.text)}${s.href ? ` <a href="${esc(s.href)}" rel="noopener noreferrer">${esc(s.doi ?? new URL(s.href).host)}</a>` : ""}</li>`).join("\n")}\n</ol>`,
    ),
    `<p><a href="${appPath(lang, null, source)}">${esc(cat["contents.title"])}</a></p>`,
  ].filter(Boolean).join("\n");
}

/** What a search engine may say about an entry: a lesson, free, in this language, what it aligns to and cites. */
function entryData(entry, row, index, lang, url, image, description, cat) {
  const alignments = Object.entries(row.curriculum ?? {}).flatMap(([framework, groups]) => {
    const cur = index.curricula.find((c) => c.id === framework);
    return groups.map((g) => ({
      "@type": "AlignmentObject",
      alignmentType: "educationalSubject",
      educationalFramework: cur?.name ?? framework,
      targetName: cur?.groups.find((x) => x.id === g)?.title ?? g,
    }));
  });
  return {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: entry.title,
    description,
    url,
    image,
    inLanguage: lang,
    isAccessibleForFree: true,
    learningResourceType: "lesson",
    ...(entry.minutes ? { timeRequired: `PT${entry.minutes}M` } : {}),
    ...(alignments.length ? { educationalAlignment: alignments } : {}),
    citation: entrySources(entry, cat).map((s) => s.href).filter(Boolean),
    publisher: { "@type": "Organization", name: cat["app.name"], url: `${SITE}/` },
  };
}

const PRE_STYLE = `.pre{max-width:44rem;margin:0 auto;padding:28px 20px 56px;font:400 17px/1.6 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.pre h1{font:600 clamp(32px,6vw,44px)/1.1 "EB Garamond",Garamond,"Times New Roman",serif;margin:4px 0 10px}
.pre h2{font:600 23px/1.25 "EB Garamond",Garamond,"Times New Roman",serif;margin:30px 0 8px}
.pre h3{font:600 19px/1.3 "EB Garamond",Garamond,"Times New Roman",serif;margin:22px 0 6px}
.pre p{margin:0 0 12px}
.pre a{color:#a0412d;text-underline-offset:2px}
.pre-no,.pre-langs{font-size:14px;color:#5b4c3d}
.pre-sub{font-size:19px;color:#5b4c3d}
.pre-ink{display:block;width:min(280px,70%);height:auto;margin:18px 0}
.pre li{margin-bottom:6px}
.pre ol{padding-inline-start:1.4em;font-size:15px;overflow-wrap:anywhere}
.pre .entries{list-style:none;margin:0;padding:0;columns:2 15rem;column-gap:28px;font-size:16px}
.pre .entries li{break-inside:avoid;margin:0;padding:3px 0}
.pre .entries .no{display:inline-block;min-width:4.6em;font-size:14px;color:#5b4c3d;font-variant-numeric:tabular-nums}
.pre-langs a{margin-inline-end:12px}`;

const between = (html, name, fill) => {
  const open = `<!--${name}-->`;
  const close = `<!--/${name}-->`;
  const a = html.indexOf(open);
  const b = html.indexOf(close);
  if (a < 0 || b < a) throw new Error(`index.html has lost its ${open} … ${close} marks (site/site.mjs fills them)`);
  return html.slice(0, a) + fill + html.slice(b + close.length);
};

/**
 * The app's own pages, as { fileName: html }: `template` is the built index.html, and each page is that file with
 * its head rewritten and its words under the opening screen (inside #root, so the app replaces them when it starts;
 * without script the opening screen steps aside and the words are the page).
 */
export function appPages(template) {
  const locales = siteLocales();
  const source = locales[0].id;
  const cats = catalogs(locales);
  const files = {};
  const indexOf = (lang) => JSON.parse(read(`public/codex/${lang}/index.json`));
  const ready = indexOf(source).entries.filter((e) => e.status === "available").map((e) => e.id);
  for (const id of ready) {
    if (RESERVED.has(id) || locales.some((l) => l.id === id)) throw new Error(`entry "${id}" cannot have the address /${id}: it is taken`);
  }

  const page = ({ lang, entry, title, description, image, imageAlt, body, data }) => {
    const cat = cats[lang];
    const path = appPath(lang, entry, source);
    const share = clip(description, 200);
    const head = [
      `<title>${esc(title)}</title>`,
      `<meta name="description" content="${esc(description)}" />`,
      `<meta name="theme-color" content="#f3ebdd" />`,
      `<link rel="icon" href="/favicon.svg" type="image/svg+xml" />`,
      `<link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192" />`,
      `<link rel="apple-touch-icon" href="/apple-touch-icon.png" />`,
      `<link rel="manifest" href="/manifest.webmanifest" />`,
      `<link rel="canonical" href="${SITE}${path}" />`,
      ...locales.map((l) => `<link rel="alternate" hreflang="${l.id}" href="${SITE}${appPath(l.id, entry, source)}" />`),
      `<link rel="alternate" hreflang="x-default" href="${SITE}${appPath(source, entry, source)}" />`,
      `<meta property="og:type" content="${entry ? "article" : "website"}" />`,
      `<meta property="og:site_name" content="${esc(cat["app.name"])}" />`,
      `<meta property="og:locale" content="${lang.replace("-", "_")}" />`,
      `<meta property="og:title" content="${esc(title)}" />`,
      `<meta property="og:description" content="${esc(share)}" />`,
      `<meta property="og:url" content="${SITE}${path}" />`,
      `<meta property="og:image" content="${SITE}${image}" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
      `<meta property="og:image:alt" content="${esc(imageAlt)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${esc(title)}" />`,
      `<meta name="twitter:description" content="${esc(share)}" />`,
      `<meta name="twitter:image" content="${SITE}${image}" />`,
      data ? `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>` : "",
      `<style>${PRE_STYLE}</style>`,
      // Without script the opening screen keeps its top bar and gives the room to the words below it (`html` in
      // front, to outweigh the opening screen's own rules, which come later in the head).
      `<noscript><style>html .boot{height:auto}html .boot-stage{padding:20px 24px 0}html .boot-mark{display:none}</style></noscript>`,
    ].filter(Boolean).join("\n    ");
    const langs = locales
      .map((l) => `<a href="${appPath(l.id, entry, source)}" hreflang="${l.id}" lang="${l.id}"${l.id === lang ? ' aria-current="page"' : ""}>${esc(l.name)}</a>`)
      .join("");
    const legal = PAGES.map((p) => `<a href="${pagePath(lang, p, source)}">${esc(cat[CATALOG_KEY[p]])}</a>`).join("");
    const article = `<article class="pre">\n${body}\n<p class="pre-langs">${langs}</p>\n<p class="pre-langs">${legal}</p>\n</article>`;
    let html = template.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`);
    if (html === template && lang !== source) throw new Error("index.html has no <html lang> to rewrite");
    html = between(html, "page-head", head);
    html = between(html, "boot-note", `<noscript><p class="boot-note">${esc(WORDS[lang].textOnly)}</p></noscript>`);
    if (!html.includes("<!--page-body-->")) throw new Error("index.html has lost its <!--page-body--> mark");
    return html.replace("<!--page-body-->", article);
  };

  for (const { id: lang } of locales) {
    const cat = cats[lang];
    if (!WORDS[lang]?.textOnly) throw new Error(`site/words.mjs has no textOnly line for ${lang}`);
    const index = indexOf(lang);
    files[appFile(lang, null, source)] = page({
      lang, entry: null, title: cat["home.title"], description: `${cat["home.headline"]} ${cat["home.lede"]}`,
      image: "/og.png", imageAlt: cat["home.title"],
      body: [
        `<p class="pre-no">${esc(cat["home.eyebrow"])}</p>`,
        `<h1>${esc(cat["home.headline"])}</h1>`,
        `<p class="pre-sub">${esc(cat["home.lede"])}</p>`,
        `<h2>${esc(cat["contents.title"])}</h2>`,
        ...contents(cat, index, lang, source),
      ].join("\n"),
    });
    for (const id of ready) {
      const entry = JSON.parse(read(`public/codex/${lang}/${id}.json`));
      const row = index.entries.find((e) => e.id === id);
      const description = clip([entry.subtitle.replace(/[.。]$/, ""), entry.why?.lead.text].filter(Boolean).join(". "), 220);
      const image = existsSync(join(APP, "public/og", `${id}.png`)) ? `/og/${id}.png` : "/og.png";
      const url = `${SITE}${appPath(lang, id, source)}`;
      files[appFile(lang, id, source)] = page({
        lang, entry: id, title: cat["app.title"].replace("{title}", entry.title), description,
        image, imageAlt: entry.title,
        body: entryBody(entry, row, cat, lang, source),
        data: entryData(entry, row, index, lang, url, `${SITE}${image}`, description, cat),
      });
    }
  }
  return files;
}

/**
 * Everything the site adds to the build, as { fileName: contents }. `fonts` maps "inter-400" and the like to the
 * built font files (the app's own copies, so the pages load nothing new).
 */
export function buildSite({ fonts = {} } = {}) {
  const locales = siteLocales();
  const source = locales[0].id;
  const cats = catalogs(locales);
  const structs = structures();
  const pkgs = packages();
  const { rows: predictedRows, stats: predictedStats } = predictions();
  if (!predictedStats) {
    throw new Error("no prediction results in docs/predicted-vs-measured: run python -m atlas_pipeline.predicted --all --report");
  }
  const vars = { structures: structs.length, packages: pkgs.length };
  const files = {};

  for (const { id: lang } of locales) {
    const w = WORDS[lang];
    if (!w) throw new Error(`site/words.mjs has no words for ${lang}: translate the legal pages before offering the language`);
    const cat = cats[lang];
    const common = { lang, source, locales, cat, fonts };
    const file = (page) => `${pagePath(lang, page, source).slice(1)}.html`;
    files[file("privacy")] = shell({ ...common, page: "privacy", title: w.privacy.title, description: w.privacy.description, body: proseBody(w.privacy, lang, source, vars) });
    const trademarks = `<h2>${esc(w.licenses.trademarks)}</h2>\n<p>${esc(cat["contents.trademarks"])}</p>`;
    files[file("licenses")] = shell({ ...common, page: "licenses", title: w.licenses.title, description: w.licenses.description, body: proseBody(w.licenses, lang, source, vars, trademarks) });
    const p = predictedStats;
    const predictedVars = {
      ...vars,
      chains: figure(lang, p.chains, 0), variants: figure(lang, p.variants, 0),
      median: figure(lang, p.median, 2, "Å"), best: figure(lang, p.best, 2, "Å"), worst: figure(lang, p.worst, 2, "Å"),
      underHalf: figure(lang, p.underHalf, 0),
      sureN: figure(lang, p.sureN, 0), sureMean: figure(lang, p.sureMean, 2, "Å"),
      unsureN: figure(lang, p.unsureN, 0), unsureMean: figure(lang, p.unsureMean, 2, "Å"),
    };
    files[file("predicted")] = shell({
      ...common, page: "predicted", title: w.predicted.title, description: w.predicted.description,
      body: proseBody(w.predicted, lang, source, predictedVars,
                      predictedTable(predictedRows, w.predicted, lang, JSON.parse(read(`public/codex/${lang}/index.json`)))),
    });
    files[file("impressum")] = shell({
      ...common, page: "impressum", title: w.impressum.title,
      description: `${w.impressum.title}: ${w.impressum.intro} ${cat["app.name"]}, zoomarium.com.`,
      body: impressumBody(w.impressum),
    });
    files[file(NOT_FOUND)] = shell({
      ...common, page: NOT_FOUND, title: w.notFound.title, description: w.notFound.description,
      body: notFoundBody(w.notFound, cat, JSON.parse(read(`public/codex/${lang}/index.json`)), lang, source),
    });
  }

  // The sitemap: the app's pages (home and every ready entry) and the indexable static pages, each with its
  // alternates in every language. Entry ids come from each language's compiled index.
  const ready = (lang) =>
    JSON.parse(read(`public/codex/${lang}/index.json`)).entries.filter((e) => e.status === "available").map((e) => e.id);
  const entries = ready(source);
  for (const { id } of locales) {
    const there = new Set(ready(id));
    for (const e of entries) if (!there.has(e)) throw new Error(`entry ${e} is ready in ${source} but not compiled for ${id}`);
  }
  const loc = (p) => esc(`${SITE}${p}`);
  const url = (pathFor) =>
    locales
      .map(
        (l) => `<url><loc>${loc(pathFor(l.id))}</loc>${[...locales.map((a) => [a.id, pathFor(a.id)]), ["x-default", pathFor(source)]]
          .map(([h, p]) => `<xhtml:link rel="alternate" hreflang="${h}" href="${loc(p)}"/>`)
          .join("")}</url>`,
      )
      .join("\n");
  const groups = [
    url((l) => appPath(l, null, source)),
    ...entries.map((e) => url((l) => appPath(l, e, source))),
    ...PAGES.filter((p) => !NOINDEX.has(p)).map((p) => url((l) => pagePath(l, p, source))),
  ];
  files["sitemap.xml"] = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${groups.join("\n")}
</urlset>
`;
  files["robots.txt"] = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`;
  files["licenses.txt"] = licensesTxt(pkgs, structs);
  return files;
}

/* ───────────── Vite ───────────── */

const FONT_FILES = {
  "eb-garamond-500": "eb-garamond-latin-500-normal",
  "eb-garamond-600": "eb-garamond-latin-600-normal",
  "inter-400": "inter-latin-400-normal",
  "inter-600": "inter-latin-600-normal",
};

/**
 * Whether `vite preview` would find a file for this path in dist/ (as Cloudflare's assets do, with
 * html_handling's default: /privacy is privacy.html, /es/ is es/index.html).
 */
function servedFrom(dist, path) {
  const at = join(dist, path);
  if (!at.startsWith(dist)) return true; // not ours to answer
  if (path.endsWith("/")) return existsSync(join(at, "index.html"));
  return existsSync(at) || existsSync(`${at}.html`) || existsSync(join(at, "index.html"));
}

/** Builds the site's files into dist/, serves the pages from memory in dev, and the 404 page in preview. */
export function sitePlugin() {
  return {
    name: "zoomarium-site",
    // An address with no file gets the nearest 404.html up its path, with status 404, as Cloudflare does
    // (wrangler.jsonc: not_found_handling "404-page"). Without this, preview would answer with the app.
    configurePreviewServer(server) {
      const dist = resolve(server.config.root, server.config.build.outDir);
      server.middlewares.use((req, res, next) => {
        let path;
        try {
          path = decodeURIComponent((req.url ?? "/").split("?")[0]);
        } catch {
          return next();
        }
        if (path === "/" || servedFrom(dist, path)) return next();
        const parts = path.split("/").filter(Boolean);
        const dirs = path.endsWith("/") ? parts : parts.slice(0, -1);
        for (let n = dirs.length; n >= 0; n--) {
          const page = join(dist, ...dirs.slice(0, n), "404.html");
          if (!existsSync(page)) continue;
          for (const [k, v] of Object.entries(server.config.preview.headers ?? {})) res.setHeader(k, v);
          res.statusCode = 404;
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          return res.end(readFileSync(page));
        }
        next();
      });
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        if (!/^\/([\w-]+\/)?(privacy|licenses|impressum)$|^\/(sitemap\.xml|robots\.txt|licenses\.txt)$/.test(path)) return next();
        const fonts = Object.fromEntries(
          Object.entries(FONT_FILES).map(([k, f]) => [k, `/node_modules/@fontsource/${f.replace(/-latin-.*/, "")}/files/${f}.woff2`]),
        );
        const body = buildSite({ fonts })[/\.(xml|txt)$/.test(path) ? path.slice(1) : `${path.slice(1)}.html`];
        if (body === undefined) return next();
        const type = path.endsWith(".xml") ? "application/xml" : path.endsWith(".txt") ? "text/plain" : "text/html";
        res.setHeader("Content-Type", `${type}; charset=utf-8`);
        res.end(body);
      });
    },
    // The app's pages need the built index.html (its hashed script and stylesheet), which exists only now.
    writeBundle(options) {
      const dist = options.dir ?? resolve("dist");
      const pages = appPages(readFileSync(join(dist, "index.html"), "utf8"));
      for (const [fileName, html] of Object.entries(pages)) {
        if (fileName !== "index.html" && existsSync(join(dist, fileName))) throw new Error(`${fileName} is already a file of the site`);
        mkdirSync(dirname(join(dist, fileName)), { recursive: true });
        writeFileSync(join(dist, fileName), html);
      }
    },
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle);
      const fonts = {};
      for (const [k, f] of Object.entries(FONT_FILES)) {
        const name = built.find((b) => b.startsWith("assets/") && b.includes(f) && b.endsWith(".woff2"));
        if (name) fonts[k] = `/${name}`;
        else this.warn(`no built font file for ${f}: the static pages fall back to system fonts`);
      }
      for (const [fileName, source] of Object.entries(buildSite({ fonts }))) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };
}
