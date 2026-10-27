import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // The XR emulator (iwer devui/sem) and drei's stats-gl pin older three versions; force one copy.
  resolve: { dedupe: ["three"] },
  // Content (palette, chapters, facts) lives in ../content and is imported as raw YAML.
  server: {
    fs: { allow: [".."] },
    // Not Vite's default 5173, which other local apps often hold. If this port is busy,
    // Vite moves to the next free one; PORT=xxxx npm run dev picks one explicitly.
    port: Number(process.env.PORT) || 5280,
  },
  build: { chunkSizeWarningLimit: 2000 },
});
