import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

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

export default defineConfig({
  plugins: [react()],
  define: {
    __BUILD_ID__: JSON.stringify(process.env.CF_PAGES_COMMIT_SHA?.slice(0, 12) ?? Date.now().toString(36)),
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
