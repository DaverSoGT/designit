import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { once } from "node:events";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/designit";
import { MAX_BUNDLE_BYTES } from "../../src/studio/adaptive-import";
import {
  multiViews,
  projectOf,
  surfaceBundle,
  surfaceFree,
} from "../fixtures/adaptive-surface";

const root = process.cwd();
const built = join(root, "dist-cli/designit.js");
const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
  name: string;
  version: string;
  private: boolean;
  license: string;
  bin: Record<string, string>;
  files: string[];
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};
const sample = await readFile(
  "design/generated/shared-workshop/bundle.json",
  "utf8",
);

let scratch: string;
/** A copy of the installed layout: `<pkg>/dist-cli/designit.js`, `<pkg>/dist/` (a private studio build) and the dependencies. */
let installed: string;
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "designit-cli-test-"));
  await execNode([join(root, "scripts/build-cli.mjs")]);
  installed = join(scratch, "installed");
  await mkdir(join(installed, "dist-cli"), { recursive: true });
  await copyFile(built, join(installed, "dist-cli/designit.js"));
  await writeFile(
    join(installed, "package.json"),
    JSON.stringify({ name: "designit", version: "0.0.0", type: "module" }),
  );
  await symlink(join(root, "node_modules"), join(installed, "node_modules"));
  // A private studio build: no other test file rebuilds (and briefly empties) it.
  await execNode([
    join(root, "node_modules/vite/bin/vite.js"),
    "build",
    "--outDir",
    join(installed, "dist"),
    "--emptyOutDir",
  ]);
}, 180_000);
afterAll(async () => {
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

function execNode(args: string[]): Promise<void> {
  return new Promise((done, fail) =>
    execFile(
      process.execPath,
      args,
      { cwd: root, encoding: "utf8" },
      (error, stdout, stderr) =>
        error
          ? fail(new Error(`${error.message}\n${stdout}\n${stderr}`))
          : done(),
    ),
  );
}

interface Result {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs the built CLI as a child process with `input` on stdin. */
function designit(
  args: string[],
  input: string | Uint8Array = "",
  options: { entry?: string; cwd?: string; env?: NodeJS.ProcessEnv } = {},
) {
  const child = spawn(process.execPath, [options.entry ?? built, ...args], {
    cwd: options.cwd ?? scratch,
    env: { ...process.env, ...options.env },
    stdio: "pipe",
  });
  // The command may stop reading (an oversize input) before it is all written.
  child.stdin.on("error", () => undefined);
  child.stdin.end(input);
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (data: Buffer) => (stdout += data.toString()));
  child.stderr.on("data", (data: Buffer) => (stderr += data.toString()));
  const exit = new Promise<Result>((done) =>
    child.on("close", (code) => done({ code, stdout, stderr })),
  );
  const line = new Promise<string>((done) =>
    child.stdout.on("data", () => {
      if (stdout.includes("\n")) done(stdout.split("\n")[0]!);
    }),
  );
  return { child, exit, line };
}

const run = (args: string[], input?: string, env?: NodeJS.ProcessEnv) =>
  designit(args, input, { env }).exit;

const concept = (n: number) => ({
  name: `Concept ${n}`,
  metaphor: `Metaphor ${n}`,
  palette: `palette ${n}`,
  typePairing: `type ${n}`,
  composition: `composition ${n}`,
  imagery: `imagery ${n}`,
  interaction: `interaction ${n}`,
});
/** The sample bundle with `free` documents (and concepts when asked) on the first `count` proposals. */
function freeBundle(count: number, withConcepts: boolean) {
  const data = JSON.parse(sample);
  data.proposals.slice(0, count).forEach((p: { free?: unknown }, n: number) => {
    p.free = {
      ...(withConcepts && { concept: concept(n) }),
      document: `<!doctype html><html><body><p>${n}</p></body></html>`,
      assets: [],
    };
  });
  return JSON.stringify(data);
}
const errorOf = (result: Result) =>
  (JSON.parse(result.stderr) as { error: string }).error;

describe("the built bundle", () => {
  it("is an executable ESM file with a node shebang that keeps playwright-core external", async () => {
    const text = await readFile(built, "utf8");
    expect(text.startsWith("#!/usr/bin/env node\n")).toBe(true);
    expect(text).toMatch(/from ["']playwright-core["']/);
    expect(text).not.toMatch(/from ["']zod["']/);
    // The accessibility engine is embedded (src/cli/axe-source.ts), not a dependency.
    expect(text).not.toMatch(/from ["']axe-core/);
    expect(text).not.toMatch(/from ["']vite["']/);
    if (process.platform !== "win32")
      expect((await stat(built)).mode & 0o111).not.toBe(0);
  });
});

describe("designit --help and --version", () => {
  it("lists every subcommand and exits 0", async () => {
    for (const flag of ["--help", "-h"]) {
      const result = await run([flag]);
      expect(result.code).toBe(0);
      expect(result.stderr).toBe("");
      for (const text of [
        "designit request",
        "designit serve [--assets <dir>] [--out <dir>]",
        "designit check distinct [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json]",
        "designit check layout [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json]",
        "designit check a11y [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json]",
        "designit to-design --from <round dir> --slug <slug>",
        "[--root <dir>] [--feature <path>] [--height <px>]",
        "designit components [--root <dir>]",
        "designit validate",
        "designit guide [topic]",
        "designit agents install [--global | --project <dir>] [--force]",
        "designit agents list",
        "designit install-browser",
        "--version",
      ])
        expect(result.stdout).toContain(text);
      expect(result.stdout).not.toContain("tsx");
    }
  });

  it("says to-design's artboard size by surface and the one change it makes", async () => {
    const result = await run(["--help"]);
    const text = result.stdout.replace(/\s+/g, " ");
    expect(text).toContain("390 x 844 for mobile, 1440 x 900 otherwise");
    expect(text).toContain("--height overrides the height");
    expect(text).toContain(
      "script-src also allows http://127.0.0.1:* and http://localhost:*",
    );
    expect(text).toContain(
      "{slug, dir, artboard, designJson, tokens, comments?}",
    );
  });

  it("keeps the layout guidance word for word, with its unsettled qualification", async () => {
    const result = await run(["--help"]);
    expect(result.stdout)
      .toContain(`  designit check layout [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json]
      Bundle on stdin. Renders the free documents and checks text size,
      overlap and empty areas in every view a document declares (switched by
      the hash #/<route>) at both frame widths, and also in a 390 x 844 phone
      frame when free.surface is mobile; findings name the view and route,
      --json lists the views. A view that is still changing after the wait
      that follows a hash switch (the initial view is not waited for in that
      way) gets an unsettled warning. --proposal <id> measures only that
      proposal's document.
`);
    expect(result.stdout.replace(/\s+/g, " ")).toContain(
      "in every declared view at the same frame widths",
    );
  });

  it("states the per-view time allowance of each check: 12 s in layout, 25 s in a11y", async () => {
    const result = await run(["--help"]);
    const text = result.stdout.replace(/\s+/g, " ");
    expect(text).toContain(
      "default 60 s, plus 12 s per view after the first in layout and 25 s in a11y",
    );
    expect(text).not.toContain(
      "12 s per view after the first in layout and a11y",
    );
  });

  it("prints the package version", async () => {
    for (const flag of ["--version", "-v"]) {
      const result = await run([flag]);
      expect(result.code).toBe(0);
      expect(result.stdout).toBe(`${manifest.version}\n`);
    }
  });
});

describe("designit usage errors", () => {
  const cases: [string, string[]][] = [
    ["no command", []],
    ["an unknown command", ["frobnicate"]],
    ["check without a target", ["check"]],
    ["an unknown check", ["check", "colour"]],
    ["an unknown check option", ["check", "distinct", "--bogus"]],
    ["--assets without a directory", ["check", "layout", "--assets"]],
    [
      "check layout --proposal without an id",
      ["check", "layout", "--proposal"],
    ],
    ["check a11y --assets without a directory", ["check", "a11y", "--assets"]],
    [
      "check a11y --proposal twice",
      ["check", "a11y", "--proposal", "a", "--proposal", "b"],
    ],
    [
      "check distinct --timeout-ms without a value",
      ["check", "distinct", "--timeout-ms"],
    ],
    [
      "check layout --proposal twice",
      ["check", "layout", "--proposal", "a", "--proposal", "b"],
    ],
    ["a stray argument to validate", ["validate", "extra"]],
    ["--assets on request", ["request", "--assets", "x"]],
    ["a stray argument to install-browser", ["install-browser", "now"]],
    ["serve --assets without a directory", ["serve", "--assets"]],
    ["serve with a stray argument", ["serve", "now"]],
    ["serve --out without a directory", ["serve", "--out"]],
    ["serve --out twice", ["serve", "--out", "a", "--out", "b"]],
    [
      "serve --out taking an option as its value",
      ["serve", "--out", "--assets"],
    ],
    ["to-design without options", ["to-design"]],
    ["to-design without --slug", ["to-design", "--from", "r"]],
    ["to-design with an unknown option", ["to-design", "--bogus", "x"]],
    [
      "to-design with a bad --height",
      ["to-design", "--from", "r", "--slug", "x", "--height", "tall"],
    ],
    ["guide with an unknown topic", ["guide", "colour"]],
    ["guide with two topics", ["guide", "rules", "session"]],
    ["agents without a subcommand", ["agents"]],
    ["an unknown agents subcommand", ["agents", "remove"]],
    [
      "agents install with no place chosen and no terminal",
      ["agents", "install"],
    ],
    [
      "agents install with --global and --project",
      ["agents", "install", "--global", "--project", "x"],
    ],
    [
      "agents install --project without a directory",
      ["agents", "install", "--project"],
    ],
    ["agents list with a stray argument", ["agents", "list", "now"]],
    ["--out on request", ["request", "--out", "x"]],
    ["--out on validate", ["validate", "--out", "x"]],
    ["--version with an argument", ["--version", "--json"]],
    ["-v with an argument", ["-v", "x"]],
    ["--help with an argument", ["--help", "check"]],
    ["-h with an argument", ["-h", "--version"]],
  ];
  it.each(cases)(
    "exits 2 with a designit usage message for %s",
    async (_, args) => {
      const result = await run(args, sample);
      expect(result.code).toBe(2);
      expect(result.stdout).toBe("");
      expect(errorOf(result)).toMatch(/^Usage: designit /);
      expect(errorOf(result)).not.toContain("tsx");
    },
  );
});

describe("designit to-design (the built command)", () => {
  it("writes the design under the working directory from a saved round and exits 0", async () => {
    const cwd = await mkdtemp(join(scratch, "to-design-"));
    const id = (JSON.parse(sample) as { proposals: { id: string }[] })
      .proposals[0]!.id;
    const chosen = join(cwd, "round", "chosen", id);
    await mkdir(chosen, { recursive: true });
    await writeFile(join(cwd, "round", "bundle.json"), sample);
    await writeFile(
      join(cwd, "round", "session.json"),
      JSON.stringify({ startedAt: "x", version: 1, selectedId: id }),
    );
    const proposal = (
      JSON.parse(sample) as { proposals: { id: string }[] }
    ).proposals.find((p) => p.id === id);
    await writeFile(join(chosen, "proposal.json"), JSON.stringify(proposal));
    const html = "<!doctype html><title>x</title>\r\n";
    await writeFile(join(chosen, "document.html"), html);
    await writeFile(join(chosen, "tokens.json"), "{}\n");
    await writeFile(join(chosen, "tokens.css"), ":root {}\n");

    const result = await designit(
      ["to-design", "--from", "round", "--slug", "picked", "--height", "1000"],
      "",
      { cwd },
    ).exit;
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    const out = JSON.parse(result.stdout) as { dir: string; artboard: string };
    const dir = await realpath(join(cwd, "design", "picked"));
    expect(await realpath(out.dir)).toBe(dir);
    expect(await readFile(join(dir, `01-${id}.html`), "utf8")).toBe(html);
    const design = JSON.parse(await readFile(join(dir, "design.json"), "utf8"));
    expect(design.artboards[0]).toMatchObject({
      file: `01-${id}.html`,
      width: 1440,
      height: 1000,
    });

    const again = await designit(
      ["to-design", "--from", "round", "--slug", "picked"],
      "",
      { cwd },
    ).exit;
    expect(again.code).toBe(1);
    expect(again.stdout).toBe("");
    expect(errorOf(again)).toMatch(/already exists/);
  });
});

describe("the session script run through a symlink", () => {
  const context = () => JSON.stringify(JSON.parse(sample).brief.context);
  /** tsx runs the script by the spelling given: through a file link, or a path crossing a directory link. */
  async function viaLink(kind: "file" | "dir", input: string) {
    const dir = await mkdtemp(join(scratch, "link-"));
    const script = join(root, "scripts/agent-visual-session.ts");
    const target =
      kind === "file" ? join(dir, "session-link.ts") : join(dir, "scripts");
    await symlink(kind === "file" ? script : join(root, "scripts"), target);
    const path =
      kind === "file" ? target : join(target, "agent-visual-session.ts");
    const child = spawn(
      join(root, "node_modules/.bin/tsx"),
      [path, "request"],
      {
        cwd: scratch,
        stdio: "pipe",
      },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (data: Buffer) => (stdout += data.toString()));
    child.stderr.on("data", (data: Buffer) => (stderr += data.toString()));
    child.stdin.end(input);
    const [code] = (await once(child, "close")) as [number | null];
    return { code, stdout, stderr };
  }

  it.skipIf(process.platform === "win32").each(["file", "dir"] as const)(
    "a %s link still runs the command",
    async (kind) => {
      const ok = await viaLink(kind, context());
      expect(ok.code).toBe(0);
      expect(JSON.parse(ok.stdout).request.kind).toBe(
        "adaptive-conversation-request",
      );
      const bad = await viaLink(kind, "{");
      expect(bad.code).toBe(1);
      expect(JSON.parse(bad.stderr).error).toBe("Input is not valid JSON.");
    },
    30_000,
  );
});

describe("designit validate", () => {
  it("summarises a valid bundle in one line and exits 0", async () => {
    const plain = await run(["validate"], sample);
    expect(plain).toEqual({
      code: 0,
      stdout: "Valid bundle: 9 proposals, 0 free documents, 0 concepts.\n",
      stderr: "",
    });
    const rich = await run(["validate"], freeBundle(9, true));
    expect(rich.code).toBe(0);
    expect(rich.stdout).toBe(
      "Valid bundle: 9 proposals, 9 free documents, 9 concepts.\n",
    );
    const some = await run(["validate"], freeBundle(3, false));
    expect(some.stdout).toBe(
      "Valid bundle: 9 proposals, 3 free documents, 0 concepts.\n",
    );
  });

  it("exits 1 with the issue for an invalid bundle", async () => {
    const empty = await run(["validate"], "");
    expect(empty.code).toBe(1);
    expect(empty.stdout).toBe("");
    expect(errorOf(empty)).toBe("Bundle is not valid JSON.");
    const schema = await run(["validate"], "{}");
    expect(schema.code).toBe(1);
    expect(errorOf(schema)).toMatch(/^Invalid bundle: /);
    // Some free proposals declare a concept and some do not.
    const partial = JSON.parse(freeBundle(9, true));
    delete partial.proposals[1].free.concept;
    const mixed = await run(["validate"], JSON.stringify(partial));
    expect(mixed.code).toBe(1);
    expect(errorOf(mixed)).toMatch(/proposals\.1\.free\.concept/);
    expect(mixed.stdout).toBe("");
  });

  it("accepts a multi-view bundle of a surface and counts its free documents", async () => {
    const bundle = surfaceBundle({
      surface: "dashboard",
      free: () => surfaceFree("dashboard", multiViews, 90 * 1024),
    });
    const result = await run(["validate"], JSON.stringify(bundle));
    expect(result).toEqual({
      code: 0,
      stdout: "Valid bundle: 9 proposals, 9 free documents, 0 concepts.\n",
      stderr: "",
    });
  });

  it("accepts nine proposals at the 128 KiB document cap, even when JSON escapes every character", async () => {
    for (const filler of ["x", '"']) {
      const bundle = surfaceBundle({
        surface: "spa",
        free: () => surfaceFree("spa", multiViews, 128 * 1024, filler),
      });
      const result = await run(["validate"], JSON.stringify(bundle));
      expect(result.stderr, filler).toBe("");
      expect(result.code, filler).toBe(0);
      expect(result.stdout).toBe(
        "Valid bundle: 9 proposals, 9 free documents, 0 concepts.\n",
      );
    }
  });

  it("rejects an input one byte over the bundle cap with a message that names it", async () => {
    const over = await run(["validate"], " ".repeat(MAX_BUNDLE_BYTES + 1));
    expect(over.code).toBe(1);
    expect(over.stdout).toBe("");
    expect(errorOf(over)).toBe("Input exceeds the 4 MiB size limit.");
    for (const args of [
      ["check", "layout"],
      ["check", "distinct"],
      ["serve"],
    ]) {
      const other = await run(args, " ".repeat(MAX_BUNDLE_BYTES + 1));
      expect(other.code, args.join(" ")).not.toBe(0);
      expect(other.stdout, args.join(" ")).toBe("");
      expect(errorOf(other), args.join(" ")).toBe(
        "Input exceeds the 4 MiB size limit.",
      );
    }
    const at = await run(["validate"], " ".repeat(MAX_BUNDLE_BYTES));
    expect(errorOf(at)).toBe("Bundle is not valid JSON.");
  });

  it("reports a surface that is not the project kind as an issue, never a stack trace", async () => {
    const bundle = surfaceBundle();
    bundle.brief.context.surface = "spa";
    bundle.brief.context.project = projectOf("landing");
    const result = await run(["validate"], JSON.stringify(bundle));
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toMatch(
      /^Invalid bundle: .*brief\.context\.surface: The surface must equal the project kind \("landing"\) when a project is present/,
    );
    expect(result.stderr.trim().split("\n")).toHaveLength(1);
  });

  it("rejects a single-view dashboard and an oversize document with exit 1 and the issue", async () => {
    const single = surfaceBundle({
      surface: "dashboard",
      free: () => surfaceFree("dashboard", multiViews.slice(0, 1)),
    });
    const one = await run(["validate"], JSON.stringify(single));
    expect(one.code).toBe(1);
    expect(one.stdout).toBe("");
    expect(errorOf(one)).toMatch(
      /proposals\.0\.free\.views: A dashboard document needs at least two views/,
    );
    const big = surfaceBundle({
      surface: "dashboard",
      free: () => surfaceFree("dashboard", multiViews, 128 * 1024 + 1),
    });
    const over = await run(["validate"], JSON.stringify(big));
    expect(over.code).toBe(1);
    expect(errorOf(over)).toMatch(
      /Document exceeds the 128 KiB UTF-8 limit for dashboard/,
    );
    const landing = surfaceBundle({
      surface: "landing",
      free: (n) =>
        n === 0 ? surfaceFree("landing", undefined, 64 * 1024 + 1) : undefined,
    });
    expect(errorOf(await run(["validate"], JSON.stringify(landing)))).toMatch(
      /Document exceeds the 64 KiB UTF-8 limit for landing/,
    );
  });

  it("does not echo the input when it is not UTF-8", async () => {
    const result = await designit(["validate"], Buffer.from([0xff, 0xfe, 0xfd]))
      .exit;
    expect(result.code).toBe(1);
    expect(errorOf(result)).toBe("Input is not valid UTF-8.");
  });
});

describe("designit request", () => {
  it("asks for the missing questions, then prepares the request", async () => {
    const context = JSON.parse(sample).brief.context;
    const questions = await run(
      ["request"],
      JSON.stringify({ ...context, audience: [] }),
    );
    expect(questions.code).toBe(0);
    const parsed = JSON.parse(questions.stdout);
    expect(
      parsed.issues.map((issue: { field: string }) => issue.field),
    ).toContain("audience");
    expect(parsed.request).toBeNull();
    const ready = await run(["request"], JSON.stringify(context));
    expect(ready.code).toBe(0);
    expect(JSON.parse(ready.stdout).request.kind).toBe(
      "adaptive-conversation-request",
    );
  });

  it("carries a confirmed project into the request, with the 6/3 rule", async () => {
    const context = JSON.parse(sample).brief.context;
    const project = {
      kind: "dashboard",
      confirmedByHuman: true,
      screens: [{ name: "Overview", route: "/" }],
      tokens: {
        colors: [{ name: "--brand", value: "#0a5" }],
        fonts: [],
        spacing: [],
      },
      components: [{ kind: "table-list", name: "DataTable" }],
    };
    const ready = await run(
      ["request"],
      JSON.stringify({ ...context, project }),
    );
    expect(ready.code).toBe(0);
    expect(ready.stderr).toBe("");
    const { request } = JSON.parse(ready.stdout);
    expect(request.brief.context.project).toEqual(project);
    expect(request.expected).toEqual({ focused: 6, exploratory: 3 });
    expect(request.guidance.existingProject.instructions.join(" ")).toContain(
      "six focused",
    );
    const plain = JSON.parse(
      (await run(["request"], JSON.stringify(context))).stdout,
    );
    expect(plain.request.guidance.existingProject).toBeUndefined();
    expect(plain.request.brief.context.project).toBeUndefined();
  });

  it("prints the same request as before without a surface or a project", async () => {
    const context = JSON.parse(sample).brief.context;
    const plain = await run(["request"], JSON.stringify(context));
    expect(plain.code).toBe(0);
    expect(plain.stderr).toBe("");
    expect(plain.stdout).toBe(
      await readFile("tests/fixtures/adaptive-request-no-surface.json", "utf8"),
    );
  });

  it("carries a surface into the request with its shape and the view contract", async () => {
    const context = JSON.parse(sample).brief.context;
    const ready = await run(
      ["request"],
      JSON.stringify({ ...context, surface: "mobile" }),
    );
    expect(ready.code).toBe(0);
    expect(ready.stderr).toBe("");
    const { request } = JSON.parse(ready.stdout);
    expect(request.brief.context.surface).toBe("mobile");
    expect(request.guidance.surface.shape).toMatch(/bottom tab bar/);
    expect(request.guidance.surface.instructions.join(" ")).toContain(
      "#/<route>",
    );
    const mismatch = await run(
      ["request"],
      JSON.stringify({
        ...context,
        surface: "landing",
        project: projectOf("spa"),
      }),
    );
    expect(mismatch.code).toBe(1);
    expect(mismatch.stdout).toBe("");
    expect(errorOf(mismatch)).toBe("Input is not a valid adaptive context.");
  });

  it("rejects a project that was not confirmed with the fixed message", async () => {
    const context = JSON.parse(sample).brief.context;
    const result = await run(
      ["request"],
      JSON.stringify({
        ...context,
        project: { kind: "spa", confirmedByHuman: false, screens: [] },
      }),
    );
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toBe("Input is not a valid adaptive context.");
  });

  it("reports fixed messages for invalid input and exits 1", async () => {
    const result = await run(["request"], '{"secret": ');
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toBe("Input is not valid JSON.");
    expect(result.stderr).not.toContain("secret");
  });
});

describe("designit with stdout closed early", () => {
  /** The reader closes its end of stdout before the command prints. */
  async function closedStdout(args: string[], input: string) {
    const child = spawn(process.execPath, [built, ...args], {
      cwd: scratch,
      stdio: "pipe",
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.stdout.destroy();
    child.stdin.on("error", () => undefined);
    child.stdin.end(input);
    const [code] = (await once(child, "close")) as [number | null];
    return { code, stderr };
  }

  it.each([
    ["validate", ["validate"], sample],
    ["request", ["request"], JSON.stringify(JSON.parse(sample).brief.context)],
    ["--help", ["--help"], ""],
    ["--version", ["--version"], ""],
  ])(
    "%s keeps its exit code and prints no stack trace",
    async (_, args, input) => {
      const { code, stderr } = await closedStdout(args, input);
      expect(stderr).not.toMatch(/EPIPE|\n\s+at /);
      expect(code).toBe(0);
    },
  );

  it.skipIf(!existsSync(chromium.executablePath()))(
    "check distinct keeps its exit code too",
    async () => {
      const data = JSON.parse(sample);
      for (const [index, name] of ["poster-a", "grid"].entries())
        data.proposals[index].free = {
          document: await readFile(
            `tests/fixtures/distinct-bundle/${name}.html`,
            "utf8",
          ),
          assets: [],
        };
      const { code, stderr } = await closedStdout(
        ["check", "distinct", "--json"],
        JSON.stringify(data),
      );
      expect(stderr).not.toMatch(/EPIPE|\n\s+at /);
      expect(code).toBe(0);
    },
    60_000,
  );
});

describe("designit check", () => {
  const checks = [
    ["distinct", 2],
    ["layout", 1],
    ["a11y", 1],
  ] as const;

  it.each(checks)(
    "check %s names `designit install-browser` when Chromium is missing and installs nothing",
    async (name, free) => {
      const empty = join(scratch, `no-browsers-${name}`);
      await mkdir(empty);
      const result = await run(
        ["check", name, "--json"],
        freeBundle(free, false),
        { PLAYWRIGHT_BROWSERS_PATH: empty },
      );
      expect(result.code).toBe(2);
      expect(result.stdout).toBe("");
      expect(errorOf(result)).toMatch(/^Chromium is not installed/);
      expect(errorOf(result)).toContain(
        "Install it with: designit install-browser",
      );
      expect(await readdir(empty)).toEqual([]);
    },
    60_000,
  );

  it.each(checks)(
    "check %s reports an unusable bundle as exit 2 JSON",
    async (name) => {
      const result = await run(["check", name], "not json");
      expect(result.code).toBe(2);
      expect(result.stdout).toBe("");
      expect(errorOf(result)).toBe("Bundle is not valid JSON.");
    },
  );

  it.each(checks)(
    "check %s exits 2 naming an unknown --proposal before it needs a browser",
    async (name, free) => {
      const empty = join(scratch, `no-browsers-proposal-${name}`);
      await mkdir(empty);
      const result = await run(
        ["check", name, "--proposal", "no-such-proposal", "--json"],
        freeBundle(free, false),
        { PLAYWRIGHT_BROWSERS_PATH: empty },
      );
      const ids = (
        JSON.parse(sample) as { proposals: { id: string }[] }
      ).proposals.map((proposal) => proposal.id);
      expect(result.code).toBe(2);
      expect(result.stdout).toBe("");
      expect(errorOf(result)).toBe(
        `Unknown proposal "no-such-proposal". The bundle has: ${ids.join(", ")}.`,
      );
    },
    60_000,
  );

  it.each(checks)(
    "check %s exits 2 with the allowed range for a --timeout-ms out of bounds",
    async (name, free) => {
      const result = await run(
        ["check", name, "--timeout-ms", "5"],
        freeBundle(free, false),
      );
      expect(result.code).toBe(2);
      expect(result.stdout).toBe("");
      expect(errorOf(result)).toBe(
        `--timeout-ms must be a whole number of milliseconds from 1000 to 300000. Usage: designit check ${name} [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json] < bundle.json`,
      );
    },
  );

  const hasChromium = existsSync(chromium.executablePath());
  const fixture = async (dir: string, names: string[]) => {
    const data = JSON.parse(sample);
    for (const [index, name] of names.entries())
      data.proposals[index].free = {
        document: await readFile(`tests/fixtures/${dir}/${name}.html`, "utf8"),
        assets: [],
      };
    return JSON.stringify(data);
  };

  it.skipIf(!hasChromium)(
    "runs both checks with a real browser through the bundle",
    async () => {
      const distinct = await run(
        ["check", "distinct", "--json"],
        await fixture("distinct-bundle", ["poster-a", "grid"]),
      );
      expect(distinct.code).toBe(0);
      expect(JSON.parse(distinct.stdout).ok).toBe(true);
      const layout = await run(
        ["check", "layout", "--json"],
        await fixture("layout-bundle", ["clean"]),
      );
      expect(layout.code).toBe(0);
      expect(JSON.parse(layout.stdout).ok).toBe(true);
    },
    120_000,
  );

  it.skipIf(!hasChromium)(
    "check layout measures the second view, filters with --proposal and reports a blocked page as a timeout, through the bundle",
    async () => {
      const second = await readFile(
        "tests/fixtures/layout-bundle/views-second-fails.html",
        "utf8",
      );
      const hang = await readFile(
        "tests/fixtures/layout-bundle/views-hang.html",
        "utf8",
      );
      const views = [
        { id: "home", name: "Home", route: "/" },
        { id: "settings", name: "Settings", route: "/settings" },
      ];
      const data = JSON.parse(sample);
      data.proposals[0].free = {
        surface: "spa",
        views,
        document: second,
        assets: [],
      };
      data.proposals[1].free = {
        surface: "spa",
        views,
        document: hang,
        assets: [],
      };
      const id = (n: number) => data.proposals[n].id as string;
      const input = JSON.stringify(data);

      const first = await run(
        ["check", "layout", "--proposal", id(0), "--json"],
        input,
      );
      expect(first.code).toBe(1);
      const report = JSON.parse(first.stdout);
      expect(report.documents.map((d: { id: string }) => d.id)).toEqual([
        id(0),
      ]);
      expect(
        report.documents[0].views.flatMap(
          (v: { errors: unknown[] }) => v.errors,
        ),
      ).toContainEqual(
        expect.objectContaining({
          rule: "font-size",
          viewId: "settings",
          route: "/settings",
        }),
      );

      const started = Date.now();
      const slow = await run(
        [
          "check",
          "layout",
          "--proposal",
          id(1),
          "--timeout-ms",
          "2000",
          "--json",
        ],
        input,
      );
      expect(slow.code).toBe(1);
      expect(JSON.parse(slow.stdout).documents[0].errors[0].rule).toBe(
        "timeout",
      );
      expect(Date.now() - started).toBeLessThan(30_000);
    },
    120_000,
  );
});

describe("runCli with injected dependencies", () => {
  function io(input = "") {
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
  const missing = {
    launch: async () => {
      throw new Error(
        "browserType.launch: Executable doesn't exist at /x/chrome\n║ npx playwright install ║",
      );
    },
  };

  it.each(["distinct", "layout"])(
    "check %s passes designit's install command to the missing-browser error",
    async (name) => {
      const { io: streams, out } = io(freeBundle(2, false));
      const result = await runCli(["check", name], streams, {
        launcher: missing as never,
      });
      expect(result.code).toBe(2);
      expect(JSON.parse(out.stderr).error).toBe(
        "Chromium is not installed (expected at /x/chrome). Install it with: designit install-browser",
      );
      expect(out.stdout).toBe("");
    },
  );

  it("both checks ask for a forced exit (a stuck page may stay behind); other commands do not", async () => {
    const forced = async (args: string[]) =>
      (
        await runCli(args, io(freeBundle(2, false)).io, {
          launcher: missing as never,
        })
      ).forceExit;
    expect(await forced(["check", "layout"])).toBe(true);
    expect(await forced(["check", "distinct"])).toBe(true);
    expect(await forced(["validate"])).toBeFalsy();
  });

  it("install-browser runs the installer and nothing else", async () => {
    const calls: string[] = [];
    const ok = io();
    const done = await runCli(["install-browser"], ok.io, {
      install: async () => void calls.push("install"),
    });
    expect(done.code).toBe(0);
    expect(calls).toEqual(["install"]);
    expect(ok.out.stdout).toMatch(/Chromium/);
    const failed = io();
    const bad = await runCli(["install-browser"], failed.io, {
      install: async () => {
        throw new Error("Could not install Chromium: offline");
      },
    });
    expect(bad.code).toBe(1);
    expect(JSON.parse(failed.out.stderr).error).toBe(
      "Could not install Chromium: offline",
    );
  });

  it("never installs for checks, validate, request or serve usage errors", async () => {
    let installs = 0;
    const install = async () => void (installs += 1);
    for (const args of [
      ["check", "distinct"],
      ["validate"],
      ["request"],
      ["serve", "x"],
    ])
      await runCli(args, io("{}").io, { install, launcher: missing as never });
    expect(installs).toBe(0);
  });
});

describe("designit serve", () => {
  const origins = (line: string) =>
    JSON.parse(line) as {
      previewUrl: string;
      agentEndpoint: string;
      agentToken: string;
    };

  it("serves the studio and its assets from the installed package and stops on SIGTERM", async () => {
    // cwd is a directory without any studio: dist/ is found relative to the bundle.
    const cwd = await mkdtemp(join(scratch, "cwd-"));
    const served = designit(["serve"], sample, {
      entry: join(installed, "dist-cli/designit.js"),
      cwd,
    });
    const output = origins(await served.line);
    expect(Object.keys(output).sort()).toEqual([
      "agentEndpoint",
      "agentToken",
      "previewUrl",
    ]);
    expect(output.previewUrl).toMatch(
      /^http:\/\/127\.0\.0\.1:\d+\/\?agentVisual=1#/,
    );
    const page = await fetch(output.previewUrl);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toMatch(/^text\/html/);
    expect(page.headers.get("cache-control")).toBe("no-store");
    const html = await page.text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(
      (m) => m[1]!,
    );
    expect(assets.length).toBeGreaterThan(0);
    const origin = new URL(output.previewUrl).origin;
    for (const asset of assets) {
      const response = await fetch(origin + asset);
      expect(response.status, asset).toBe(200);
      expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
    }
    const status = await fetch(`${output.agentEndpoint}/status`, {
      headers: { authorization: `Bearer ${output.agentToken}` },
    });
    expect(status.status).toBe(200);
    expect((await fetch(`${output.agentEndpoint}/status`)).status).toBe(401);
    // The token never appears in the preview link.
    expect(output.previewUrl).not.toContain(output.agentToken);
    served.child.kill("SIGTERM");
    const exit = await served.exit;
    // Windows terminates the child instead of delivering a graceful SIGTERM.
    if (process.platform !== "win32") {
      expect(exit.code).toBe(0);
      expect(exit.stderr).toBe("");
    }
    await expect(fetch(output.previewUrl)).rejects.toThrow();
  }, 30_000);

  it.skipIf(process.platform === "win32")(
    "stops on SIGINT too",
    async () => {
      const served = designit(["serve"], sample, {
        entry: join(installed, "dist-cli/designit.js"),
      });
      await served.line;
      served.child.kill("SIGINT");
      expect((await served.exit).code).toBe(0);
    },
    30_000,
  );

  it("looks for the studio build relative to the package, never the working directory", async () => {
    const bare = join(scratch, "no-studio");
    await mkdir(join(bare, "dist-cli"), { recursive: true });
    await copyFile(built, join(bare, "dist-cli/designit.js"));
    await writeFile(
      join(bare, "package.json"),
      JSON.stringify({ type: "module" }),
    );
    await symlink(join(root, "node_modules"), join(bare, "node_modules"));
    // The launch directory has a studio build; the package does not.
    const cwd = join(scratch, "has-studio");
    await mkdir(cwd);
    await symlink(join(installed, "dist"), join(cwd, "dist"));
    const result = await designit(["serve"], sample, {
      entry: join(bare, "dist-cli/designit.js"),
      cwd,
    }).exit;
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toContain(
      `Studio build not found in ${resolve(await realpath(bare), "dist")}`,
    );
  }, 30_000);

  it("saves the round under --out, resolved against the working directory, without any token", async () => {
    const cwd = await mkdtemp(join(scratch, "out-cwd-"));
    const served = designit(["serve", "--out", "round"], sample, {
      entry: join(installed, "dist-cli/designit.js"),
      cwd,
    });
    const output = origins(await served.line);
    const out = join(cwd, "round");
    const files = async () =>
      (await readdir(out, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) =>
          join(entry.parentPath, entry.name).slice(out.length + 1),
        )
        .sort();
    expect(await files()).toEqual(["bundle.json", "session.json"]);
    const url = new URL(output.previewUrl);
    const browserToken = url.hash.slice(1);
    const bundle = JSON.parse(await readFile(join(out, "bundle.json"), "utf8"));
    expect(bundle).toEqual(JSON.parse(sample));
    const id = bundle.proposals[0].id as string;
    const chosen = await fetch(`${url.origin}/__agent_visual/choose`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${browserToken}`,
        origin: url.origin,
        "content-type": "application/json",
      },
      body: JSON.stringify({ id, version: 0 }),
    });
    expect(chosen.status).toBe(200);
    expect(await files()).toEqual([
      "bundle.json",
      `chosen/${id}/proposal.json`,
      `chosen/${id}/tokens.css`,
      `chosen/${id}/tokens.json`,
      "session.json",
    ]);
    for (const name of await files()) {
      const text = await readFile(join(out, name), "utf8");
      expect(text, name).not.toContain(browserToken);
      expect(text, name).not.toContain(output.agentToken);
    }
    served.child.kill("SIGTERM");
    const exit = await served.exit;
    if (process.platform !== "win32") {
      expect(exit.code).toBe(0);
      expect(exit.stderr).toBe("");
    }
  }, 30_000);

  it("writes nothing without --out", async () => {
    const cwd = await mkdtemp(join(scratch, "no-out-cwd-"));
    const served = designit(["serve"], sample, {
      entry: join(installed, "dist-cli/designit.js"),
      cwd,
    });
    const url = new URL(origins(await served.line).previewUrl);
    await fetch(`${url.origin}/__agent_visual/choose`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${url.hash.slice(1)}`,
        origin: url.origin,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        id: JSON.parse(sample).proposals[0].id,
        version: 0,
      }),
    });
    served.child.kill("SIGTERM");
    await served.exit;
    expect(await readdir(cwd)).toEqual([]);
  }, 30_000);

  it("refuses an --out that is a file or lies inside the studio build, with no startup line", async () => {
    const file = join(scratch, "out-is-a-file");
    await writeFile(file, "keep");
    for (const target of [file, join(installed, "dist", "round")]) {
      const result = await designit(["serve", "--out", target], sample, {
        entry: join(installed, "dist-cli/designit.js"),
      }).exit;
      expect(result.code, target).toBe(1);
      expect(result.stdout, target).toBe("");
      expect(errorOf(result), target).toMatch(/output directory|outside/i);
    }
    expect(await readFile(file, "utf8")).toBe("keep");
    expect(existsSync(join(installed, "dist", "round"))).toBe(false);
  }, 30_000);

  it("rejects an invalid bundle before serving", async () => {
    const result = await designit(["serve"], "{}", {
      entry: join(installed, "dist-cli/designit.js"),
    }).exit;
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toMatch(/^Invalid bundle: /);
  });
});

describe("package manifest", () => {
  it("declares an installable, private, MIT command", () => {
    expect(manifest.name).toBe("designit");
    expect(manifest.private).toBe(true);
    expect(manifest.license).toBe("MIT");
    expect(manifest.bin).toEqual({ designit: "dist-cli/designit.js" });
    expect(manifest.files).toEqual(
      expect.arrayContaining(["dist/", "dist-cli/", "LICENSE", "README.md"]),
    );
    expect(manifest.scripts["build:cli"]).toBeTruthy();
    expect(manifest.scripts["prepare"]).toBe("node scripts/prepare.mjs");
    expect(existsSync(join(root, "scripts", "prepare.mjs"))).toBe(true);
    expect(manifest.scripts["designit"]).toContain("dist-cli/designit.js");
  });

  it("needs only playwright-core at run time", () => {
    expect(Object.keys(manifest.dependencies)).toContain("playwright-core");
    expect(manifest.devDependencies).not.toHaveProperty("playwright-core");
    // Bundled into dist-cli/designit.js: not needed once installed.
    for (const bundled of ["zod", "react", "react-dom"])
      expect(manifest.dependencies).not.toHaveProperty(bundled);
  });
});

describe("the LICENSE", () => {
  it("is MIT with the owner's copyright line", async () => {
    const text = await readFile("LICENSE", "utf8");
    expect(text).toContain("MIT License");
    expect(text).toContain("Copyright (c) 2026 DaverSoGT");
  });
});
