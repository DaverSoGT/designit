import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/designit";
import { GUIDE_TOPICS } from "../../src/cli/guide";
import guidance from "../../src/core/adaptive-guidance.json" with { type: "json" };

const root = process.cwd();

/** Runs the command line in-process and collects what it wrote. */
async function cli(args: string[]) {
  let stdout = "";
  let stderr = "";
  const { code } = await runCli(args, {
    stdin: (async function* () {})(),
    stdout: { write: (text) => (stdout += text) },
    stderr: { write: (text) => (stderr += text) },
  });
  return { code, stdout, stderr };
}

const NAMES = ["authoring", "checks", "contract", "session", "rules"];

/** A known heading or phrase that each topic must carry from its source. */
const KNOWN: Record<string, string[]> = {
  authoring: [
    "## Authoring free-mode proposals",
    "**Ask the main goal.**",
    "### Image sources",
    "## Authoring assets",
    "**Write atomically.**",
    "### Existing projects",
    "confirmedByHuman",
    "six focused",
    "three exploratory",
  ],
  checks: [
    "## Checking rendered distinctiveness",
    "## Checking layout quality",
    "`font-size` (hard)",
    "## Checking accessibility",
    "`keyboard-trap`",
    "Solo lo roto",
  ],
  contract: [
    "## Free-mode proposals (optional)",
    "**Concept (optional).**",
    "at most 64 KiB",
    "## Existing projects (optional `project` context)",
    "## Contract and rendering obligations",
  ],
  session: [
    "## Saving the round (`--out <dir>`)",
    "`chosen/<proposal-id>/tokens.css`",
    "## Handing the chosen proposal to gentle-design",
    "keep the agent token private",
  ],
  rules: [
    "adaptive-manual-1",
    "Read the full manual when available.",
    "**task-priority**",
    "Place the current task and useful action ahead of decoration.",
  ],
};

describe("designit guide", () => {
  it("lists the topics with a one-line description each", async () => {
    const { code, stdout, stderr } = await cli(["guide"]);
    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(GUIDE_TOPICS.map((topic) => topic.name)).toEqual(NAMES);
    for (const topic of GUIDE_TOPICS) {
      const line = stdout
        .split("\n")
        .find((candidate) => candidate.trimStart().startsWith(topic.name));
      expect(line, topic.name).toBeDefined();
      expect(line).toContain(topic.summary);
      expect(topic.summary).not.toMatch(/\n/);
    }
    expect(stdout).toContain("designit guide <topic>");
  });

  for (const name of NAMES)
    it(`prints the ${name} topic as Markdown on stdout`, async () => {
      const { code, stdout, stderr } = await cli(["guide", name]);
      expect(code).toBe(0);
      expect(stderr).toBe("");
      expect(stdout.startsWith("# ")).toBe(true);
      expect(stdout.endsWith("\n")).toBe(true);
      for (const text of KNOWN[name]!) expect(stdout).toContain(text);
    });

  it("renders every instruction, principle and primitive of the guidance JSON", async () => {
    const { stdout } = await cli(["guide", "rules"]);
    for (const text of [
      ...guidance.instructions.filter((item) => !item.includes("docs/")),
      ...Object.values(guidance.principles),
      ...Object.values(guidance.supportedPrimitives)
        .filter((value) => typeof value === "string")
        .map(String),
    ])
      expect(stdout).toContain(text);
    for (const key of Object.keys(guidance.principles))
      expect(stdout).toContain(`**${key}**`);
  });

  it("shows the existing-project rules in rules and in contract", async () => {
    const rules = (await cli(["guide", "rules"])).stdout;
    expect(rules).toContain("## Existing projects");
    expect(rules).toContain(guidance.existingProject.applies);
    for (const text of guidance.existingProject.instructions)
      expect(rules).toContain(text);
    // They come after the principles and primitives, which keep their order.
    expect(rules.indexOf("## Existing projects")).toBeGreaterThan(
      rules.indexOf("## Supported primitives"),
    );
    const contract = (await cli(["guide", "contract"])).stdout;
    expect(contract).toContain("confirmedByHuman");
    expect(contract).toContain("guidance.existingProject");
    expect(contract).toContain(
      "the six focused ones keep the confirmed screens",
    );
  });

  it("shows the surface and view rules in rules, after the existing-project rules", async () => {
    const rules = (await cli(["guide", "rules"])).stdout;
    const surfaces = guidance.surfaces;
    expect(rules).toContain("## Surfaces and views");
    expect(rules).toContain(surfaces.applies);
    for (const text of [
      ...surfaces.instructions,
      surfaces.focusedRule,
      surfaces.existingProject,
      surfaces.componentSheet,
    ])
      expect(rules).toContain(text);
    for (const [name, entry] of Object.entries(surfaces.perSurface)) {
      expect(rules).toContain(`**${name}**`);
      expect(rules).toContain(entry.shape);
      expect(rules).toContain(entry.views);
    }
    expect(rules.indexOf("## Surfaces and views")).toBeGreaterThan(
      rules.indexOf("## Existing projects"),
    );
    // The earlier headings keep their order.
    const headings = rules.match(/^## .*$/gm);
    expect(headings).toEqual([
      "## Instructions",
      "## Principles",
      "## Supported primitives",
      "## Existing projects",
      "## Surfaces and views",
    ]);
  });

  it("tells callers to project detected entries onto the context fields", async () => {
    const contract = (await cli(["guide", "contract"])).stdout;
    expect(contract).toMatch(/project[^.]*onto the (listed|context) fields/);
    expect(contract).toContain("`source`");
    expect(contract).not.toMatch(/passed as they are/);
  });

  it("does not let the confirmed project be edited, even on request", async () => {
    const rules = (await cli(["guide", "rules"])).stdout;
    expect(rules).not.toMatch(/unless the person asks/i);
    expect(rules).toMatch(/[Nn]ever change the project's source/);
  });

  it("takes the headings of the topics from the docs, not from a copy", async () => {
    const walkthrough = await readFile(
      join(root, "docs/agent-visual-walkthrough.md"),
      "utf8",
    );
    expect(walkthrough).toContain("## Authoring free-mode proposals");
    const authoring = (await cli(["guide", "authoring"])).stdout;
    const steps = walkthrough
      .split("## Authoring free-mode proposals")[1]!
      .split("### Image sources")[0]!
      .trim();
    // The steps are the docs' own text, apart from links to files of the repository.
    expect(authoring).toContain(steps.split("\n")[0]!);
    expect(authoring).toContain("Diverge first.");
  });

  it("never points the agent at a file of the repository", async () => {
    for (const name of NAMES) {
      const { stdout } = await cli(["guide", name]);
      expect(stdout, name).not.toMatch(/docs\/[a-z-]+\.md/);
      expect(stdout, name).not.toMatch(/\]\([^)]*\.md/);
      expect(stdout, name).not.toContain("SKILL.md");
      expect(stdout, name).not.toContain("tests/");
    }
  });

  it("points at other topics instead of other documents", async () => {
    const { stdout } = await cli(["guide", "authoring"]);
    expect(stdout).toContain("designit guide contract");
    const contract = (await cli(["guide", "contract"])).stdout;
    expect(contract).toContain("designit guide session");
  });

  it("exits 2 and lists the valid topics for an unknown topic", async () => {
    const { code, stdout, stderr } = await cli(["guide", "colour"]);
    expect(code).toBe(2);
    expect(stdout).toBe("");
    const { error } = JSON.parse(stderr) as { error: string };
    expect(error).toContain("colour");
    for (const name of NAMES) expect(error).toContain(name);
  });

  it("exits 2 for more than one topic", async () => {
    const { code, stdout, stderr } = await cli(["guide", "rules", "session"]);
    expect(code).toBe(2);
    expect(stdout).toBe("");
    expect(JSON.parse(stderr).error).toContain("designit guide [topic]");
  });

  it("is documented in --help", async () => {
    const { stdout } = await cli(["--help"]);
    expect(stdout).toContain("designit guide [topic]");
    for (const name of NAMES) expect(stdout).toContain(name);
  });
});

describe("the built command", () => {
  let scratch: string;
  let bundle: string;
  beforeAll(async () => {
    scratch = await mkdtemp(join(tmpdir(), "designit-guide-test-"));
    const installed = join(scratch, "package");
    bundle = join(installed, "dist-cli/designit.js");
    await mkdir(join(installed, "dist-cli"), { recursive: true });
    // What an install has besides the bundle: its manifest and the run-time dependencies. No docs/, src/ or JSON.
    await writeFile(
      join(installed, "package.json"),
      JSON.stringify({ name: "designit", version: "0.0.0", type: "module" }),
    );
    await symlink(join(root, "node_modules"), join(installed, "node_modules"));
    // Its own output file, so this test never races with the other files that build dist-cli/.
    const built = await exec(
      join(root, "scripts/build-cli.mjs"),
      [bundle],
      root,
    );
    expect(built.code, built.stderr).toBe(0);
  }, 120_000);
  afterAll(async () => {
    if (scratch) await rm(scratch, { recursive: true, force: true });
  });

  it("prints a topic from an empty directory, with no file of the repository", async () => {
    const elsewhere = join(scratch, "elsewhere");
    await mkdir(elsewhere);
    expect(existsSync(join(elsewhere, "docs"))).toBe(false);
    const alone = bundle;
    for (const name of NAMES) {
      const direct = await exec(alone, ["guide", name], elsewhere);
      expect(direct.code, name).toBe(0);
      const inProcess = await cli(["guide", name]);
      expect(direct.stdout, name).toBe(inProcess.stdout);
    }
    const listing = await exec(alone, ["guide"], elsewhere);
    expect(listing.code).toBe(0);
    for (const name of NAMES) expect(listing.stdout).toContain(name);
    const unknown = await exec(alone, ["guide", "colour"], elsewhere);
    expect(unknown.code).toBe(2);
    expect(unknown.stderr).toContain("authoring");
    // One process per topic, one after another: more than the default 5 s on a busy machine.
  }, 30_000);
});

function exec(entry: string, args: string[], cwd: string) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((done) =>
    execFile(
      process.execPath,
      [entry, ...args],
      { cwd, encoding: "utf8" },
      (error, stdout, stderr) =>
        done({
          code: error ? ((error as { code?: number }).code ?? 1) : 0,
          stdout,
          stderr,
        }),
    ),
  );
}
