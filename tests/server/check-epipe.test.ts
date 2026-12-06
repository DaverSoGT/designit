import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { describe, expect, it } from "vitest";
import { isBrowserMissing } from "../../src/cli/chromium";

/**
 * A reader that closes stdout before a passing check prints its report must
 * not change the check's own exit code (0) or print a stack trace.
 */
/**
 * The checks need Chromium, which is downloaded separately. Without it these
 * cases are skipped, not failed: run `designit install-browser` (or
 * `npx playwright-core install chromium`) to enable them.
 */
const browserInstalled = await chromium.launch().then(
  (browser) => browser.close().then(() => true),
  (error: unknown) => !isBrowserMissing(error),
);

async function bundle(dir: string, names: string[]) {
  const candidate = JSON.parse(
    await readFile("design/generated/shared-workshop/bundle.json", "utf8"),
  );
  for (const [index, name] of names.entries())
    candidate.proposals[index].free = {
      document: await readFile(`tests/fixtures/${dir}/${name}.html`, "utf8"),
      assets: [],
    };
  return JSON.stringify(candidate);
}

async function runWithClosedStdout(script: string, input: string) {
  const child = spawn(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", script, "--json"],
    { stdio: "pipe" },
  );
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.stdout.destroy();
  child.stdin.on("error", () => undefined);
  child.stdin.end(input);
  const [code] = (await once(child, "close")) as [number | null];
  return { code, stderr };
}

describe.each([
  ["scripts/check-distinct.ts", "distinct-bundle", ["poster-a", "grid"]],
  ["scripts/check-layout.ts", "layout-bundle", ["clean"]],
])("%s with stdout closed early", (script, dir, names) => {
  it.skipIf(!browserInstalled)(
    "keeps the check's own exit code and prints no stack trace",
    async () => {
      const { code, stderr } = await runWithClosedStdout(
        script,
        await bundle(dir, names),
      );
      expect(stderr).not.toMatch(/EPIPE|\n\s+at /);
      expect(code).toBe(0);
    },
    60_000,
  );
});
