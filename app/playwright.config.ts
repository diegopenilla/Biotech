import { defineConfig } from "@playwright/test";

// WebGL runs on SwiftShader (CPU) in CI/containers: slow but deterministic.
export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  expect: { timeout: 120_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4173",
    deviceScaleFactor: 1,
    // Pinned so a test machine's language never changes what the app shows.
    locale: "en-US",
    timezoneId: "UTC",
    launchOptions: {
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
    },
  },
  projects: [
    // Everything else runs on the dev server.
    { name: "dev", testIgnore: /privacy\.spec/ },
    // The privacy guarantee is checked on the production build, with the production headers.
    { name: "prod", testMatch: /privacy\.spec/, use: { baseURL: "http://localhost:4174" } },
  ],
  webServer: [
    {
      command: "npx vite --port 4173 --strictPort",
      url: "http://localhost:4173",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: "npx vite build --logLevel warn && npx vite preview --port 4174 --strictPort",
      url: "http://localhost:4174",
      reuseExistingServer: true,
      timeout: 240_000,
    },
  ],
});
