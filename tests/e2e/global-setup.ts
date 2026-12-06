import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));

/**
 * Builds the studio (`vite build`, output in `dist/`). The agent visual session
 * serves only that build, so every run that starts a session builds it first
 * and never reuses a `dist/` from an earlier checkout or edit.
 */
export function buildStudio(): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        fileURLToPath(
          new URL("../../node_modules/vite/bin/vite.js", import.meta.url),
        ),
        "build",
      ],
      { cwd: root, stdio: "pipe" },
    );
    let output = "";
    child.stdout.on("data", (data: Buffer) => (output += data.toString()));
    child.stderr.on("data", (data: Buffer) => (output += data.toString()));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`vite build failed (exit ${code}):\n${output}`)),
    );
  });
}

/** Playwright `globalSetup`: one fresh studio build before any spec runs. */
export default async function globalSetup() {
  await buildStudio();
}
