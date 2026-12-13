import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import manifest from "../../package.json";

const exec = promisify(execFile);

/** Runs a command to its end, whatever its exit code. */
async function finish(file: string, args: string[]) {
  try {
    const done = await exec(file, args, { timeout: 60_000 });
    return { code: 0, stdout: done.stdout, stderr: done.stderr };
  } catch (error) {
    const failed = error as { code?: number; stdout: string; stderr: string };
    return {
      code: failed.code ?? -1,
      stdout: failed.stdout,
      stderr: failed.stderr,
    };
  }
}

describe("the built command under the file name of a check script", () => {
  let scratch = "";
  beforeAll(async () => {
    scratch = await mkdtemp(join(await realpath(tmpdir()), "designit-entry-"));
    await symlink(resolve("node_modules"), join(scratch, "node_modules"));
    await writeFile(join(scratch, "package.json"), '{"type":"module"}');
    await mkdir(join(scratch, "out"));
  }, 60_000);
  afterAll(() => rm(scratch, { recursive: true, force: true }));

  it.each(["check-a11y.js", "check-a11y.mjs"])(
    "%s still prints only the version and exits 0",
    async (name) => {
      const outfile = join(scratch, "out", name);
      await exec(process.execPath, ["scripts/build-cli.mjs", outfile]);
      const result = await finish(process.execPath, [outfile, "--version"]);
      expect(result).toEqual({
        code: 0,
        stdout: `${manifest.version}\n`,
        stderr: "",
      });
    },
    60_000,
  );
});

describe("the standalone check entry points", () => {
  it("npm run check:a11y runs scripts/check-a11y-cli.ts, which reads its own arguments", async () => {
    expect(manifest.scripts["check:a11y"]).toBe(
      "tsx scripts/check-a11y-cli.ts",
    );
    const result = await finish("./node_modules/.bin/tsx", [
      "scripts/check-a11y-cli.ts",
      "--bogus",
    ]);
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(JSON.parse(result.stderr).error).toMatch(
      /^Usage: tsx scripts\/check-a11y-cli\.ts \[--assets <dir>\]/,
    );
  }, 60_000);

  it("scripts/check-a11y.ts, run directly as before, does not pass silently on bad arguments", async () => {
    const result = await finish("./node_modules/.bin/tsx", [
      "scripts/check-a11y.ts",
      "--bogus",
    ]);
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(JSON.parse(result.stderr).error).toMatch(
      /^Usage: tsx scripts\/check-a11y\.ts \[--assets <dir>\]/,
    );
  }, 60_000);

  it("scripts/check-a11y.ts, run directly as before, reads the bundle on stdin and honours --json", async () => {
    const child = spawn("./node_modules/.bin/tsx", [
      "scripts/check-a11y.ts",
      "--json",
    ]);
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.stdin.end(
      await readFile("design/generated/shared-workshop/bundle.json"),
    );
    const [code] = (await once(child, "close")) as [number];
    expect(code).toBe(2);
    expect(JSON.parse(stderr).error).toBe(
      "The bundle needs at least one free proposal to check.",
    );
  }, 60_000);
});
