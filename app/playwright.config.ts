import { defineConfig } from "@playwright/test";

// E2E_PORT lets two checkouts (git worktrees) run the suite at the same time: the dev server
// uses E2E_PORT, the production preview E2E_PORT + 1. Servers are reused only on those ports.
const DEV = Number(process.env.E2E_PORT ?? 4173);
const PROD = DEV + 1;

// WebGL runs on SwiftShader (CPU) in CI/containers: slow but deterministic.
export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  expect: { timeout: 120_000 },
  fullyParallel: false,
  // On CI's software WebGL a test can miss a frame now and then; one retry, reported as flaky.
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${DEV}`,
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
    { name: "prod", testMatch: /privacy\.spec/, use: { baseURL: `http://localhost:${PROD}` } },
  ],
  webServer: [
    {
      command: `npx vite --port ${DEV} --strictPort`,
      url: `http://localhost:${DEV}`,
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: `npx vite build --logLevel warn && npx vite preview --port ${PROD} --strictPort`,
      url: `http://localhost:${PROD}`,
      reuseExistingServer: true,
      timeout: 240_000,
    },
  ],
});
