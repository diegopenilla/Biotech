import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import { parse } from "yaml";
import { SITE, sitePlugin } from "./site/site.mjs";

/** The `/*` block of public/_headers (Cloudflare Pages' format), so `vite preview` serves what production does. */
function siteHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  let inSite = false;
  for (const line of readFileSync(new URL("public/_headers", import.meta.url), "utf8").split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      inSite = line.trim() === "/*";
      continue;
    }
    const at = line.indexOf(":");
    if (inSite && at > 0) headers[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return headers;
}

/** The page counter's address answers as in production (204) under npm run dev and vite preview, and counts nothing. */
function counterStub(): Plugin {
  const stub = (req: { url?: string }, res: { statusCode: number; end(): void }, next: () => void) => {
    if (req.url?.split("?")[0] !== "/hit") return next();
    res.statusCode = 204;
    res.end();
  };
  return {
    name: "counter-stub",
    configureServer: (server) => void server.middlewares.use(stub),
    configurePreviewServer: (server) => void server.middlewares.use(stub),
  };
}

/** Languages the pipeline compiles (content/i18n/locales.yaml): the source first, never the hidden ones. */
function compiledLocales() {
  const file = parse(readFileSync(new URL("../content/i18n/locales.yaml", import.meta.url), "utf8"));
  const all: { id: string; dir: string; visibility: string }[] = file.locales;
  const source = all.find((l) => l.id === file.source)!;
  return [source, ...all.filter((l) => l !== source)]
    .filter((l) => l.visibility !== "hidden")
    .map(({ id, dir, visibility }) => ({ id, dir, visibility }));
}

export default defineConfig({
  // sitePlugin: the privacy, licence and Impressum pages, sitemap.xml, robots.txt and licenses.txt (site/site.mjs).
  // counterStub: /hit, which worker/index.js answers in production.
  plugins: [react(), sitePlugin(), counterStub()],
  define: {
    // The deploy's commit (GitHub Actions, or Cloudflare's own builds), else the build time.
    __BUILD_ID__: JSON.stringify(
      (process.env.GITHUB_SHA ?? process.env.WORKERS_CI_COMMIT_SHA ?? process.env.CF_PAGES_COMMIT_SHA)?.slice(0, 12) ??
        Date.now().toString(36),
    ),
    // The production address, for the canonical link the app sets on each page.
    __SITE__: JSON.stringify(SITE),
    __LOCALES__: JSON.stringify(compiledLocales()),
  },
  // The XR emulator (iwer devui/sem) and drei's stats-gl pin older three versions; force one copy.
  resolve: { dedupe: ["three"] },
  server: {
    fs: { allow: [".."] },
    // Not Vite's default 5173, which other local apps often hold. If this port is busy,
    // Vite moves to the next free one; PORT=xxxx npm run dev picks one explicitly.
    port: Number(process.env.PORT) || 5280,
  },
  preview: { headers: siteHeaders() },
  build: { chunkSizeWarningLimit: 2000 },
});
