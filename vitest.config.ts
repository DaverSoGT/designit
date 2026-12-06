import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["tests/{core,studio,server,cli}/**/*.{test,spec}.{ts,tsx}"] },
});
