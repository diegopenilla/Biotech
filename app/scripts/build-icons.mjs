// Renders the app icons and the share card into public/ (the PNGs are committed; run again when they should change):
//   icon-192.png, icon-512.png       install icons, from public/favicon.svg
//   icon-maskable-512.png             the mark inside the central 80% safe zone, on a full-bleed background
//   apple-touch-icon.png (180)        the maskable art: iOS rounds the corners itself
//   og.png (1200×630)                 the share card: the wordmark, the home page's headline, and every ready
//                                     specimen's ink drawing on shelves at one true scale, as the home page shows them
//   og/<entry>.png (1200×630)         a share card per ready entry: the wordmark, its number and its own drawing
//                                     (run again after adding an entry; until then its page shares og.png)
// Usage: node scripts/build-icons.mjs   (uses the Chromium that Playwright installs for the tests; nothing new to add)
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url));
const svg = read("public/favicon.svg").toString();
// The porthole is a disc on transparent; the maskable art fills the square with its glass colour and keeps the disc
// within the central 80% safe zone.
const maskable = svg
  .replace(/(<svg[^>]*>)/, '$1<rect width="32" height="32" fill="#1f3d44"/><g transform="translate(3.2 3.2) scale(0.8)">')
  .replace("</svg>", "</g></svg>");
if (maskable === svg) throw new Error("favicon.svg changed shape: update the maskable rewrite in build-icons.mjs");

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

async function render(file, html, w, h, transparent) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<!doctype html><html><body style="margin:0">${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  writeFileSync(new URL(`../public/${file}`, import.meta.url), await page.screenshot({ omitBackground: transparent }));
  console.log(`public/${file} ${w}×${h}`);
}
const sized = (s, px) => s.replace("<svg ", `<svg width="${px}" height="${px}" style="display:block" `);

await render("icon-192.png", sized(svg, 192), 192, 192, true);
await render("icon-512.png", sized(svg, 512), 512, 512, true);
await render("icon-maskable-512.png", sized(maskable, 512), 512, 512, false);
await render("apple-touch-icon.png", sized(maskable, 180), 180, 180, false);

/* ───────────── The share card ───────────── */

const font = (pkg, file) => `data:font/woff2;base64,${read(`node_modules/@fontsource/${pkg}/files/${file}.woff2`).toString("base64")}`;
const en = JSON.parse(read("src/i18n/catalogs/en.json"));
const index = JSON.parse(read("public/codex/en/index.json"));

// Every ready specimen in reading order (units, their chapters, their entries), one shelf per unit.
const byId = new Map(index.entries.map((e) => [e.id, e]));
const chapters = new Map(index.chapters.map((c) => [c.id, c.entries]));
const seen = new Set();
const shelves = index.units
  .map((u) =>
    u.chapters
      .flatMap((c) => chapters.get(c) ?? [])
      .map((id) => byId.get(id))
      .filter((e) => e?.status === "available" && e.thumbnail && !seen.has(e.id) && seen.add(e.id))
      .map((e) => {
        const ink = read(`public/${e.thumbnail}`).toString();
        const [, , w, h] = /viewBox="([^"]+)"/.exec(ink)[1].split(/[\s,]+/).map(Number);
        return { w, h, url: `data:image/svg+xml;base64,${Buffer.from(ink).toString("base64")}` };
      }),
  )
  .filter((s) => s.length);

// One scale for all (px per ångström), the largest at which the shelves fit the box, wrapping as they must.
const BOX = { w: 640, h: 540 };
const GAP = 14;
const layout = (scale) => {
  const rows = [];
  for (const shelf of shelves) {
    let row = { items: [], w: 0, h: 0 };
    rows.push(row);
    for (const s of shelf) {
      const w = s.w * scale;
      if (row.items.length && row.w + GAP + w > BOX.w) rows.push((row = { items: [], w: 0, h: 0 }));
      row.items.push({ ...s, pw: w, ph: s.h * scale });
      row.w += (row.items.length > 1 ? GAP : 0) + w;
      row.h = Math.max(row.h, s.h * scale);
    }
  }
  return { rows, h: rows.reduce((a, r) => a + r.h, 0) + GAP * (rows.length - 1) };
};
let lo = 0.01;
let hi = 10;
for (let i = 0; i < 40; i++) {
  const mid = (lo + hi) / 2;
  if (layout(mid).h <= BOX.h) lo = mid;
  else hi = mid;
}
const { rows } = layout(lo);
const shelfHtml = rows
  .map(
    (r) => `<div class="row" style="height:${r.h.toFixed(1)}px">${r.items
      .map((s) => `<img src="${s.url}" style="width:${s.pw.toFixed(1)}px;height:${s.ph.toFixed(1)}px">`)
      .join("")}</div>`,
  )
  .join("");

const card = `<style>
@font-face{font-family:G;font-weight:600;src:url(${font("eb-garamond", "eb-garamond-latin-600-normal")})}
@font-face{font-family:G;font-weight:500;src:url(${font("eb-garamond", "eb-garamond-latin-500-normal")})}
@font-face{font-family:I;font-weight:500;src:url(${font("inter", "inter-latin-500-normal")})}
.card{position:relative;width:1200px;height:630px;background:#f3ebdd;color:#2b2118;overflow:hidden}
.words{position:absolute;left:64px;top:64px;width:430px;display:flex;flex-direction:column;height:502px}
.mark{display:flex;align-items:center;gap:14px}
.mark b{font:600 64px/1 G}
.tag{font:500 20px/1.3 I;color:#5a4a3a;margin:14px 0 0}
.head{font:500 38px/1.18 G;margin:0}
.eyebrow{font:500 16px/1.3 I;letter-spacing:.08em;text-transform:uppercase;color:#a0412d;margin:auto 0 14px}
.url{font:500 18px/1 I;color:#5a4a3a;margin-top:28px}
.shelves{position:absolute;right:56px;top:45px;width:${BOX.w}px;height:${BOX.h}px;display:flex;flex-direction:column;justify-content:center;gap:${GAP}px}
.row{display:flex;align-items:flex-end;gap:${GAP}px;border-bottom:1.5px solid #d8c9b0}
.row img{display:block}
</style>
<div class="card">
<div class="words">
<div class="mark">${sized(svg, 64)}<b>${en["app.name"]}</b></div>
<p class="tag">${en["home.tagline"]}</p>
<p class="eyebrow">${en["home.eyebrow"]}</p>
<p class="head">${en["home.headline"]}</p>
<p class="url">zoomarium.com</p>
</div>
<div class="shelves">${shelfHtml}</div>
</div>`;
await render("og.png", card, 1200, 630, false);

/* ───────────── A share card per entry ───────────── */

// The entry's own drawing beside the wordmark and its number: no words to translate, so one card serves an entry's
// page in every language (the title and the description travel as text beside it: site/site.mjs appPages, which
// names /og/<entry>.png when it exists and the card above when it does not).
mkdirSync(new URL("../public/og/", import.meta.url), { recursive: true });
const ready = index.entries.filter((e) => e.status === "available" && e.thumbnail);
for (const f of readdirSync(new URL("../public/og/", import.meta.url))) {
  if (!ready.some((e) => `${e.id}.png` === f)) rmSync(new URL(`../public/og/${f}`, import.meta.url)); // no longer an entry
}
for (const e of ready) {
  const ink = read(`public/${e.thumbnail}`).toString();
  const [, , w, h] = /viewBox="([^"]+)"/.exec(ink)[1].split(/[\s,]+/).map(Number);
  const scale = Math.min(600 / w, 500 / h);
  const number = en["entry.number"].replace("{number}", String(e.number).padStart(3, "0"));
  await render(
    `og/${e.id}.png`,
    `${card.slice(0, card.indexOf('<div class="card">'))}<div class="card">
<div class="words">
<div class="mark">${sized(svg, 64)}<b>${en["app.name"]}</b></div>
<p class="tag">${en["home.tagline"]}</p>
<p class="eyebrow">${number}</p>
<p class="url">zoomarium.com</p>
</div>
<div class="shelves" style="align-items:center"><img src="data:image/svg+xml;base64,${Buffer.from(ink).toString("base64")}" style="width:${(w * scale).toFixed(1)}px;height:${(h * scale).toFixed(1)}px"></div>
</div>`,
    1200, 630, false,
  );
}
await browser.close();
