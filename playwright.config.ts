import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  // Agent visual sessions serve the prebuilt studio: build it fresh once.
  globalSetup: "./tests/e2e/global-setup.ts",
  workers: 1,
  timeout: 120_000,
  forbidOnly: true,
  retries: 0,
  outputDir: "reports/test-results",
  reporter: [["html", { outputFolder: "reports/playwright", open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:5173",
    browserName: "chromium",
    actionTimeout: 15_000,
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:5173",
    reuseExistingServer: process.env.PLAYWRIGHT_REUSE_SERVER === "1",
    timeout: 30000,
  },
});
