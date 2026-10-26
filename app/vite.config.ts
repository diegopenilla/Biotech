import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // The XR emulator (iwer devui/sem) and drei's stats-gl pin older three versions; force one copy.
  resolve: { dedupe: ["three"] },
  // Content (palette, chapters, facts) lives in ../content and is imported as raw YAML.
  server: { fs: { allow: [".."] } },
  build: { chunkSizeWarningLimit: 2000 },
});
