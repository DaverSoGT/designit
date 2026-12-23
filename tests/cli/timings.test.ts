import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/designit";
import { surfaceBundle } from "../fixtures/adaptive-surface";

const exec = promisify(execFile);

function streams(input = "") {
  const out = { stdout: "", stderr: "" };
  return {
    out,
    io: {
      stdin: (async function* () {
        yield new TextEncoder().encode(input);
      })(),
      stdout: { write: (text: string) => void (out.stdout += text) },
      stderr: { write: (text: string) => void (out.stderr += text) },
    },
  };
}

async function cli(
  argv: string[],
  options: { input?: string; env?: NodeJS.ProcessEnv; cwd?: string } = {},
) {
  const { io, out } = streams(options.input);
  const result = await runCli(argv, io, {
    env: options.env ?? {},
    cwd: options.cwd,
    launcher: {
      launch: async () => {
        throw new Error("browserType.launch: Executable doesn't exist at /x");
      },
    } as never,
  });
  return { code: result.code, ...out };
}

const lines = async (file: string) =>
  (await readFile(file, "utf8")).split("\n").filter(Boolean);

let scratch = "";
let nth = 0;
const fresh = async () => {
  const dir = join(scratch, `case-${++nth}`);
  await mkdir(dir);
  return dir;
};
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "designit-timings-test-"));
});
afterAll(() => rm(scratch, { recursive: true, force: true }));

/** The example bundle with a plain free document on the first `count` proposals. */
const bundle = (count = 2) =>
  JSON.stringify(
    surfaceBundle({
      free: (index) =>
        index < count
          ? {
              document: `<!doctype html><html><body><p>${index}</p></body></html>`,
              assets: [],
            }
          : undefined,
    }),
  );

describe("designit timings recording", () => {
  it("writes nothing when the variable is unset or empty, and the output is the same", async () => {
    const dir = await fresh();
    const base = await cli(["validate"], { input: bundle() });
    const empty = await cli(["validate"], {
      input: bundle(),
      env: { DESIGNIT_TIMINGS: "" },
      cwd: dir,
    });
    const unset = await cli(["validate"], {
      input: bundle(),
      env: {},
      cwd: dir,
    });
    expect(empty).toEqual(base);
    expect(unset).toEqual(base);
    expect(await readdir(dir)).toEqual([]);
  });

  it("appends one line per command with the documented fields", async () => {
    const dir = await fresh();
    const file = join(dir, "round", "timings.jsonl");
    const env = { DESIGNIT_TIMINGS: file };
    const before = Date.now();
    const valid = await cli(["validate"], { input: bundle(3), env });
    const invalid = await cli(["validate"], { input: "{", env });
    const guide = await cli(["guide", "checks"], { env });
    expect([valid.code, invalid.code, guide.code]).toEqual([0, 1, 0]);

    const records = (await lines(file)).map((line) => JSON.parse(line));
    expect(records).toHaveLength(3);
    for (const record of records) {
      expect(new Date(record.at).toISOString()).toBe(record.at);
      expect(Date.parse(record.at)).toBeGreaterThanOrEqual(before - 1);
      expect(Number.isInteger(record.ms) || record.ms >= 0).toBe(true);
      expect(record.ms).toBeGreaterThanOrEqual(0);
    }
    expect(records[0]).toMatchObject({
      command: "validate",
      args: [],
      exit: 0,
    });
    expect(records[0]).toMatchObject({ documents: 3, views: 3 });
    expect(records[0]).not.toHaveProperty("proposal");
    expect(records[1]).toMatchObject({ command: "validate", exit: 1 });
    expect(records[1]).not.toHaveProperty("documents");
    expect(records[2]).toMatchObject({
      command: "guide",
      args: ["checks"],
      exit: 0,
    });
  });

  it("counts documents and views of the bundle, and names the proposal and flags of a check without the input or paths", async () => {
    const dir = await fresh();
    const file = join(dir, "t.jsonl");
    const env = { DESIGNIT_TIMINGS: file };
    const data = JSON.parse(bundle(3));
    const marker = "SECRET-MARKER-DO-NOT-LOG";
    data.proposals[0].free = {
      views: [
        { id: "a", name: "A", route: "/" },
        { id: "b", name: "B", route: "/b" },
      ],
      document: `<!doctype html><html><body>${marker}</body></html>`,
      assets: [],
    };
    data.proposals[1].free = {
      document: "<!doctype html><html><body>x</body></html>",
      assets: [],
    };
    const input = JSON.stringify(data);
    const id = data.proposals[0].id;

    const all = await cli(["serve", "--assets", "/private/assets"], {
      input: "{",
      env,
    });
    expect(all.code).toBe(1);
    const check = await cli(
      ["check", "a11y", "--proposal", id, "--timeout-ms", "5000", "--json"],
      { input, env },
    );
    expect(check.code).toBe(2);
    const layout = await cli(["check", "layout", "--assets", "/private/a"], {
      input,
      env,
    });
    expect(layout.code).toBe(2);

    const text = await readFile(file, "utf8");
    expect(text).not.toContain(marker);
    expect(text).not.toContain("/private");
    const [serve, a11y, lay] = text
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    expect(serve).toMatchObject({ command: "serve", args: ["--assets"] });
    expect(a11y).toMatchObject({
      command: "check a11y",
      args: ["--proposal", id, "--timeout-ms", "5000", "--json"],
      exit: 2,
      proposal: id,
      documents: 1,
      views: 2,
    });
    expect(lay).toMatchObject({
      command: "check layout",
      args: ["--assets"],
      documents: 3,
      views: 4,
    });
    expect(lay).not.toHaveProperty("proposal");
  });

  it("records detect without its root path", async () => {
    const dir = await fresh();
    const file = join(dir, "t.jsonl");
    const root = await fresh();
    await writeFile(join(root, "index.html"), "<p>hi</p>");
    const result = await cli(["detect", "--root", root], {
      env: { DESIGNIT_TIMINGS: file },
    });
    expect(result.code).toBe(0);
    const [record] = (await lines(file)).map((line) => JSON.parse(line));
    expect(record).toMatchObject({ command: "detect", args: ["--root"] });
    expect(await readFile(file, "utf8")).not.toContain(root);
  });

  it("records components without its root path", async () => {
    const dir = await fresh();
    const file = join(dir, "t.jsonl");
    const root = await fresh();
    await writeFile(join(root, "index.html"), "<button></button>");
    const result = await cli(["components", "--root", root], {
      env: { DESIGNIT_TIMINGS: file },
    });
    expect(result.code).toBe(0);
    const [record] = (await lines(file)).map((line) => JSON.parse(line));
    expect(record).toMatchObject({ command: "components", args: ["--root"] });
    expect(await readFile(file, "utf8")).not.toContain(root);
  });

  it("never records an unknown guide topic, even when the command fails", async () => {
    const dir = await fresh();
    const file = join(dir, "t.jsonl");
    const result = await cli(["guide", join(dir, "private-brief")], {
      env: { DESIGNIT_TIMINGS: file },
    });
    expect(result.code).toBe(2);
    const [record, ...rest] = (await lines(file)).map((l) => JSON.parse(l));
    expect(rest).toEqual([]);
    expect(record).toMatchObject({ command: "guide", args: [], exit: 2 });
    expect(await readFile(file, "utf8")).not.toContain("private-brief");
  });

  it("keeps both runs when the last record has no trailing newline", async () => {
    const dir = await fresh();
    const file = join(dir, "t.jsonl");
    const env = { DESIGNIT_TIMINGS: file };
    await cli(["guide", "rules"], { env });
    await writeFile(file, (await readFile(file, "utf8")).trimEnd());
    await cli(["guide", "checks"], { env });
    const summary = await cli(["timings", "--file", file, "--json"]);
    expect(JSON.parse(summary.stdout)).toMatchObject({
      runs: 2,
      skippedLines: 0,
    });
  });

  it("does not record help, version or the timings summary", async () => {
    const dir = await fresh();
    const file = join(dir, "t.jsonl");
    await writeFile(file, "");
    const env = { DESIGNIT_TIMINGS: file };
    await cli(["--help"], { env });
    await cli(["--version"], { env });
    await cli(["timings"], { env });
    expect(await readFile(file, "utf8")).toBe("");
  });

  it.each([
    ["a directory", (dir: string) => dir],
    ["a path under a regular file", (dir: string) => join(dir, "f", "t.jsonl")],
  ])(
    "an unwritable path (%s) gives one warning and the command's own result",
    async (_name, pick) => {
      const dir = await fresh();
      await writeFile(join(dir, "f"), "x");
      const target = pick(dir);
      const base = await cli(["validate"], { input: bundle() });
      const withTimings = await cli(["validate"], {
        input: bundle(),
        env: { DESIGNIT_TIMINGS: target },
      });
      expect(withTimings.code).toBe(base.code);
      expect(withTimings.stdout).toBe(base.stdout);
      const warnings = withTimings.stderr.split("\n").filter(Boolean);
      expect(warnings).toHaveLength(1);
      expect(JSON.parse(warnings[0]!).warning).toMatch(/timings/i);
      expect(warnings[0]).toContain(target);

      // A failing command keeps its own exit code and error line too.
      const bad = await cli(["validate"], {
        input: "{",
        env: { DESIGNIT_TIMINGS: target },
      });
      expect(bad.code).toBe(1);
      const [error, warning, ...rest] = bad.stderr.split("\n").filter(Boolean);
      expect(rest).toEqual([]);
      expect(JSON.parse(error!).error).toBe("Bundle is not valid JSON.");
      expect(JSON.parse(warning!).warning).toMatch(/timings/i);
    },
  );
});

describe("concurrent appends from the built command", () => {
  let built = "";
  beforeAll(async () => {
    built = join(scratch, "bin", "designit.js");
    await mkdir(join(scratch, "bin"));
    await writeFile(join(scratch, "bin", "package.json"), '{"type":"module"}');
    await symlink(
      resolve("node_modules"),
      join(scratch, "bin", "node_modules"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await exec(process.execPath, ["scripts/build-cli.mjs", built]);
  }, 120_000);

  it("parallel processes each add one complete line", async () => {
    const dir = await fresh();
    const file = join(dir, "t.jsonl");
    const runs = Array.from({ length: 24 }, (_, n) =>
      exec(process.execPath, [built, "guide", n % 2 ? "rules" : "checks"], {
        env: { ...process.env, DESIGNIT_TIMINGS: file },
      }),
    );
    await Promise.all(runs);
    const all = await lines(file);
    expect(all).toHaveLength(24);
    const records = all.map((line) => JSON.parse(line));
    expect(records.every((r) => r.command === "guide" && r.exit === 0)).toBe(
      true,
    );
    expect(records.filter((r) => r.args[0] === "rules")).toHaveLength(12);
  }, 120_000);
});

describe("designit timings (summary)", () => {
  const record = (
    command: string,
    ms: number,
    exit = 0,
    extra: Record<string, unknown> = {},
  ) => ({
    at: "2026-01-01T00:00:00.000Z",
    command,
    args: extra.proposal ? ["--proposal", extra.proposal] : [],
    ms,
    exit,
    ...extra,
  });
  const records = [
    record("check a11y", 20_000, 0, { proposal: "p1", documents: 1, views: 3 }),
    record("check a11y", 30_000, 1, { proposal: "p2", documents: 1, views: 2 }),
    record("check layout", 5_000),
    record("check layout", 1_500, 1, { proposal: "p3" }),
    record("validate", 120),
    record("validate", 80),
    record("guide", 40),
    record("request", 10),
  ];
  let file = "";
  beforeAll(async () => {
    file = join(await fresh(), "t.jsonl");
    await writeFile(
      file,
      [
        ...records.map((r) => JSON.stringify(r)),
        "not json",
        '{"at":"x"}',
        "",
      ].join("\n"),
    );
  });

  it("--json gives totals by command, the slowest five runs and the failures", async () => {
    const result = await cli(["timings", "--file", file, "--json"]);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toEqual({
      file: resolve(file),
      runs: 8,
      skippedLines: 2,
      totalMs: 56_750,
      spanMs: expect.any(Number),
      commands: [
        {
          command: "check a11y",
          count: 2,
          totalMs: 50_000,
          maxMs: 30_000,
          failures: 1,
        },
        {
          command: "check layout",
          count: 2,
          totalMs: 6_500,
          maxMs: 5_000,
          failures: 1,
        },
        {
          command: "validate",
          count: 2,
          totalMs: 200,
          maxMs: 120,
          failures: 0,
        },
        { command: "guide", count: 1, totalMs: 40, maxMs: 40, failures: 0 },
        { command: "request", count: 1, totalMs: 10, maxMs: 10, failures: 0 },
      ],
      slowest: [records[1], records[0], records[2], records[3], records[4]],
      failures: [records[1], records[3]],
    });
  });

  it("prints plain text by default", async () => {
    const result = await cli(["timings", "--file", file]);
    expect(result.code).toBe(0);
    const text = result.stdout;
    expect(text).toContain("8 runs");
    expect(text).toMatch(/check a11y\s+2 runs\s+total 50\.0 s/);
    expect(text).toMatch(/validate\s+2 runs\s+total 200 ms/);
    expect(text.indexOf("check a11y")).toBeLessThan(
      text.indexOf("check layout"),
    );
    expect(text).toContain("Slowest runs");
    expect(text).toMatch(/1\.\s+30\.0 s\s+check a11y --proposal p2/);
    expect(text).toContain("Failures");
    expect(text).toMatch(/check layout.*exit 1/);
    expect(text).toContain("2 lines skipped");
  });

  it("reads DESIGNIT_TIMINGS when --file is absent, and --file wins", async () => {
    const env = { DESIGNIT_TIMINGS: file };
    const viaEnv = await cli(["timings", "--json"], { env });
    expect(JSON.parse(viaEnv.stdout).runs).toBe(8);
    const empty = join(await fresh(), "e.jsonl");
    await writeFile(empty, "");
    const over = await cli(["timings", "--file", empty, "--json"], { env });
    expect(JSON.parse(over.stdout)).toMatchObject({ runs: 0, totalMs: 0 });
    const text = await cli(["timings", "--file", empty]);
    expect(text.code).toBe(0);
    expect(text.stdout).toContain("0 runs");
  });

  it("usage errors and unreadable files are exit 2 with the error on stderr", async () => {
    const none = await cli(["timings"]);
    expect(none.code).toBe(2);
    expect(JSON.parse(none.stderr).error).toContain("designit timings");
    expect(none.stdout).toBe("");
    for (const args of [
      ["timings", "extra"],
      ["timings", "--file"],
      ["timings", "--file", file, "--file", file],
      ["timings", "--bogus"],
    ]) {
      const result = await cli(args);
      expect(result.code).toBe(2);
      expect(JSON.parse(result.stderr).error).toContain("designit timings");
    }
    const missing = await cli(["timings", "--file", join(scratch, "nope")]);
    expect(missing.code).toBe(2);
    expect(JSON.parse(missing.stderr).error).toMatch(/nope/);
  });

  it("the help names the variable and the summary command", async () => {
    const help = await cli(["--help"]);
    expect(help.stdout).toContain("DESIGNIT_TIMINGS");
    expect(help.stdout).toContain("designit timings [--file <path>] [--json]");
  });
});
