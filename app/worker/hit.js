/**
 * What one count is, read from a request to /hit (worker/index.js). Pure, so worker/hit.test.js can check it.
 *
 * The app sends {"p": "<the page's address>", "f": "<where the visit came from>"} once per page shown
 * (src/state/count.ts). A count is the day, that address and one word for its source; nothing about the visitor is
 * read or kept. Anything that is not a page address of the site, or that comes from somewhere else than the site's
 * own pages, a crawler or another host (a preview, workers.dev), counts nothing.
 */

/** The production host: previews and workers.dev answer, but count nothing. */
export const HOST = "zoomarium.com";

/** The home page and entries, in the source language or under a locale prefix: /, /hemoglobin, /es/, /pt-BR/hemoglobin. */
const PAGE = /^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?[a-z0-9-]{0,64}$/;
const SITE = /^[a-z0-9.-]{1,80}$/;
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|python|curl|wget|httpclient|java\//i;

/**
 * @param {{ host: string, ua: string, site: string | null, body: string }} req  the request's host, User-Agent and
 *   Sec-Fetch-Site headers and its body
 * @returns {{ path: string, src: string } | null}  what to count, or null for nothing
 */
export function readHit({ host, ua, site, body }) {
  if (host !== HOST) return null;
  if (site !== null && site !== "same-origin") return null; // only the site's own pages may count
  if (!ua || BOT.test(ua)) return null;
  if (body.length > 512) return null;
  let hit;
  try {
    hit = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof hit?.p !== "string" || !PAGE.test(hit.p)) return null;
  return { path: hit.p, src: sourceOf(hit.f) };
}

/**
 * The source as one word: "direct" (no referrer), "app" (a page turned inside the app), "site" (from another page of
 * the site, such as the privacy notice), or the referring site's host without www. (google.com).
 */
function sourceOf(f) {
  if (f === "app") return "app";
  if (typeof f !== "string" || f === "") return "direct";
  const host = f.toLowerCase().replace(/^www\./, "");
  if (host === HOST) return "site";
  return SITE.test(host) ? host : "other";
}

/** The UTC day a count belongs to: 2026-12-06. */
export const dayOf = (now) => now.toISOString().slice(0, 10);
