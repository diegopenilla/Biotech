/**
 * The site's only server code: the page counter. Cloudflare serves every file in dist/ itself and calls this only for
 * /hit (run_worker_first in wrangler.jsonc).
 *
 * Each page the app shows sends one POST /hit (src/state/count.ts). This adds 1 to that day's count for that page and
 * source in the D1 database zoomarium-counts (table hits, worker/migrations/) and answers 204. It reads no IP address
 * and keeps nothing else: the privacy notice (site/words.mjs, "What we count") says exactly this. npm run counts
 * reads the totals.
 */
import { dayOf, readHit } from "./hit.js";

const COUNT = "INSERT INTO hits (day, path, src, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT (day, path, src) DO UPDATE SET n = n + 1";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== "/hit") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    const size = Number(request.headers.get("content-length") ?? 0);
    const hit = size > 512 ? null : readHit({
      host: url.hostname,
      ua: request.headers.get("user-agent") ?? "",
      site: request.headers.get("sec-fetch-site"),
      body: await request.text(),
    });
    // A failed write loses one count; the visitor never waits for it or sees it.
    if (hit) ctx.waitUntil(env.COUNTS.prepare(COUNT).bind(dayOf(new Date()), hit.path, hit.src).run().catch(() => undefined));
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  },
};
