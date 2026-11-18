import { defineConfig } from "@playwright/test";
import base from "../../../playwright.config";

const build =
  process.env.ADAPTIVE_FIX_BUILD === "green" ? "green-final" : "red-build";
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "production-preview.spec.ts",
  reporter: [["line"]],
  expect: { timeout: 500 },
  outputDir: "./test-results",
  use: { ...base.use, baseURL: "http://127.0.0.1:5189" },
  webServer: {
    command: `./node_modules/.bin/vite preview --configLoader runner --outDir evaluations/adaptive-engine-fixes/production-preview-css/${build} --host 127.0.0.1 --port 5189 --strictPort`,
    cwd: process.cwd(),
    url: "http://127.0.0.1:5189/",
    reuseExistingServer: false,
    timeout: 12000,
  },
});
