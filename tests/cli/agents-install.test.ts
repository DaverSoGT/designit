import { execFile, spawn } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/designit";

/**
 * `designit agents install` writes the package's five agents and the designit
 * skill into a project or into the user's global Pi configuration. Every test
 * uses temp directories: a temp HOME (`home` in-process, `HOME` for the built
 * bundle) and temp project directories. Nothing here touches the real home.
 */

const root = process.cwd();
const AGENTS = [
  "design-concepts-fallback.md",
  "design-concepts.md",
  "design-implementer-fallback.md",
  "design-implementer.md",
  "design-verifier.md",
];
const SKILL = "SKILL.md";

/** The package bytes the installer must copy. */
const source = (...path: string[]) => readFile(join(root, ...path));

let scratch: string;
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "designit-agents-test-"));
});
afterAll(async () => {
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

const fresh = async (name: string) => {
  const dir = await mkdtemp(join(scratch, `${name}-`));
  return dir;
};

interface Setup {
  home: string;
  project: string;
}
/** The environment of a spawned CLI: no variable can lead `os.homedir()` to the real profile, on Windows either. */
const homeEnv = (home: string): NodeJS.ProcessEnv => ({
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  HOMEDRIVE: undefined,
  HOMEPATH: undefined,
});

/** A temp HOME and a temp project directory. */
const setup = async (): Promise<Setup> => ({
  home: await fresh("home"),
  project: await fresh("project"),
});

interface Ran {
  code: number;
  stdout: string;
  stderr: string;
  /** The prompts the command asked, in order. */
  questions: string[];
  json: () => Record<string, string[] | string>;
}

/** Runs the command line in-process with temp HOME and cwd. */
async function cli(
  args: string[],
  where: Setup,
  agents: {
    interactive?: boolean;
    answers?: (string | undefined)[];
    packageRoot?: string;
    beforePublish?: (path: string) => Promise<void>;
  } = {},
): Promise<Ran> {
  let stdout = "";
  let stderr = "";
  const questions: string[] = [];
  const answers = [...(agents.answers ?? [])];
  const { code } = await runCli(
    args,
    {
      stdin: (async function* () {})(),
      stdout: { write: (text) => (stdout += text) },
      stderr: { write: (text) => (stderr += text) },
    },
    {
      cwd: where.project,
      agents: {
        home: where.home,
        interactive: agents.interactive ?? false,
        packageRoot: agents.packageRoot,
        beforePublish: agents.beforePublish,
        ask: async (question: string) => {
          questions.push(question);
          return answers.shift();
        },
      },
    },
  );
  return {
    code,
    stdout,
    stderr,
    questions,
    json: () => JSON.parse(stdout.trim().split("\n").at(-1)!),
  };
}

const errorOf = (result: Ran) =>
  (JSON.parse(result.stderr.trim().split("\n").at(-1)!) as { error: string })
    .error;

/** Where the six files go in a project and in a home. */
const projectTargets = (project: string) => [
  ...AGENTS.map((file) => join(project, ".pi", "agents", file)),
  join(project, ".agents", "skills", "designit", SKILL),
];
const globalTargets = (home: string) => [
  ...AGENTS.map((file) => join(home, ".pi", "agent", "agents", file)),
  join(home, ".agents", "skills", "designit", SKILL),
];

/** Every file under `dir` (relative paths, sorted); empty when it does not exist. */
async function tree(dir: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(join(dir, prefix), {
    withFileTypes: true,
  }).catch(() => []);
  const found: string[] = [];
  for (const entry of entries) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory()) found.push(...(await tree(dir, path)));
    else found.push(path);
  }
  return found.sort();
}

/** The package bytes for each target, in target order. */
async function packageBytes() {
  return [
    ...(await Promise.all(AGENTS.map((file) => source("agents", file)))),
    await source("skills", "designit", SKILL),
  ];
}

const expectPackageBytes = async (targets: string[]) => {
  const expected = await packageBytes();
  for (const [n, target] of targets.entries())
    expect((await readFile(target)).equals(expected[n]!), target).toBe(true);
};

describe("designit agents install --project <dir>", () => {
  it("writes exactly the six files with the package bytes and prints the summary", async () => {
    const where = await setup();
    const result = await cli(
      ["agents", "install", "--project", where.project],
      where,
    );
    expect(result.code).toBe(0);
    expect(result.json()).toEqual({
      scope: "project",
      written: projectTargets(where.project),
      unchanged: [],
      overwritten: [],
    });
    expect(await tree(where.project)).toEqual(
      projectTargets(where.project)
        .map((path) => path.slice(where.project.length + 1))
        .sort(),
    );
    await expectPackageBytes(projectTargets(where.project));
    expect(await tree(where.home)).toEqual([]);
  });

  it("resolves a relative directory against the working directory", async () => {
    const where = await setup();
    await mkdir(join(where.project, "app"));
    const result = await cli(["agents", "install", "--project", "app"], where);
    expect(result.code).toBe(0);
    await expectPackageBytes(projectTargets(join(where.project, "app")));
  });

  it("reports unchanged when run again and leaves the files alone", async () => {
    const where = await setup();
    const args = ["agents", "install", "--project", where.project];
    expect((await cli(args, where)).code).toBe(0);
    const again = await cli(args, where);
    expect(again.code).toBe(0);
    expect(again.json()).toEqual({
      scope: "project",
      written: [],
      unchanged: projectTargets(where.project),
      overwritten: [],
    });
    expect(again.stderr).toContain("unchanged");
  });

  it("writes only the missing files when some are already identical", async () => {
    const where = await setup();
    const targets = projectTargets(where.project);
    await mkdir(join(where.project, ".pi", "agents"), { recursive: true });
    await writeFile(targets[0]!, (await packageBytes())[0]!);
    const result = await cli(
      ["agents", "install", "--project", where.project],
      where,
    );
    expect(result.code).toBe(0);
    expect(result.json()).toMatchObject({
      written: targets.slice(1),
      unchanged: [targets[0]],
      overwritten: [],
    });
  });

  it("leaves every other file in those directories alone and no temp file behind", async () => {
    const where = await setup();
    await mkdir(join(where.project, ".pi", "agents"), { recursive: true });
    await mkdir(join(where.project, ".agents", "skills", "other"), {
      recursive: true,
    });
    await writeFile(join(where.project, ".pi", "agents", "mine.md"), "mine\n");
    await writeFile(
      join(where.project, ".agents", "skills", "other", "SKILL.md"),
      "other\n",
    );
    const result = await cli(
      ["agents", "install", "--project", where.project],
      where,
    );
    expect(result.code).toBe(0);
    expect(await tree(where.project)).toEqual(
      [
        ...projectTargets(where.project).map((path) =>
          path.slice(where.project.length + 1),
        ),
        join(".pi", "agents", "mine.md"),
        join(".agents", "skills", "other", "SKILL.md"),
      ].sort(),
    );
    expect(
      await readFile(join(where.project, ".pi", "agents", "mine.md"), "utf8"),
    ).toBe("mine\n");
  });

  it("exits 1 when the directory does not exist and creates nothing", async () => {
    const where = await setup();
    const missing = join(where.project, "nope");
    const result = await cli(
      ["agents", "install", "--project", missing],
      where,
    );
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toContain(missing);
    expect(await tree(where.project)).toEqual([]);
    await expect(readdir(missing)).rejects.toThrow();
  });

  it("exits 1 when the path is a file", async () => {
    const where = await setup();
    const file = join(where.project, "a-file");
    await writeFile(file, "x");
    const result = await cli(["agents", "install", "--project", file], where);
    expect(result.code).toBe(1);
    expect(errorOf(result)).toContain(file);
  });
});

describe("designit agents install --global", () => {
  it("writes exactly the six files under the home directory with the package bytes", async () => {
    const where = await setup();
    const result = await cli(["agents", "install", "--global"], where);
    expect(result.code).toBe(0);
    expect(result.json()).toEqual({
      scope: "global",
      written: globalTargets(where.home),
      unchanged: [],
      overwritten: [],
    });
    expect(await tree(where.home)).toEqual(
      globalTargets(where.home)
        .map((path) => path.slice(where.home.length + 1))
        .sort(),
    );
    await expectPackageBytes(globalTargets(where.home));
    expect(await tree(where.project)).toEqual([]);
  });

  it("reports unchanged when run again", async () => {
    const where = await setup();
    await cli(["agents", "install", "--global"], where);
    const again = await cli(["agents", "install", "--global"], where);
    expect(again.code).toBe(0);
    expect(again.json()).toMatchObject({
      scope: "global",
      written: [],
      unchanged: globalTargets(where.home),
    });
  });
});

describe("overwrite rules", () => {
  /** A project where one agent was edited by hand. Returns its path. */
  async function modified(
    where: Setup,
    extra: (target: string) => Promise<void> = async () => {},
  ) {
    const target = projectTargets(where.project)[3]!;
    await mkdir(join(target, ".."), { recursive: true });
    await writeFile(target, "my own edits\n");
    await extra(target);
    return target;
  }

  it("refuses the whole run before writing anything, listing the conflicts", async () => {
    const where = await setup();
    const target = await modified(where);
    const before = await tree(where.project);
    const result = await cli(
      ["agents", "install", "--project", where.project],
      where,
    );
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toContain(target);
    expect(errorOf(result)).toContain("--force");
    expect(await tree(where.project)).toEqual(before);
    expect(await readFile(target, "utf8")).toBe("my own edits\n");
  });

  it("lists every conflicting file, also with identical and missing ones around", async () => {
    const where = await setup();
    const targets = projectTargets(where.project);
    await modified(where);
    await writeFile(targets[0]!, "also edited\n");
    await writeFile(targets[1]!, (await packageBytes())[1]!);
    const result = await cli(
      ["agents", "install", "--project", where.project],
      where,
    );
    expect(result.code).toBe(1);
    expect(errorOf(result)).toContain(targets[0]!);
    expect(errorOf(result)).toContain(targets[3]!);
    expect(errorOf(result)).not.toContain(targets[1]!);
    expect(await tree(where.project)).toHaveLength(3);
  });

  it("overwrites with --force and reports overwritten, written and unchanged", async () => {
    const where = await setup();
    const targets = projectTargets(where.project);
    const target = await modified(where);
    await writeFile(targets[0]!, (await packageBytes())[0]!);
    const result = await cli(
      ["agents", "install", "--project", where.project, "--force"],
      where,
    );
    expect(result.code).toBe(0);
    const summary = result.json();
    expect(summary.overwritten).toEqual([target]);
    expect(summary.unchanged).toEqual([targets[0]]);
    expect(summary.written).toEqual(
      targets.filter((path) => path !== target && path !== targets[0]),
    );
    await expectPackageBytes(targets);
    expect(await tree(where.project)).toHaveLength(6);
  });

  it("applies the same rules globally", async () => {
    const where = await setup();
    const target = globalTargets(where.home)[0]!;
    await mkdir(join(target, ".."), { recursive: true });
    await writeFile(target, "edited\n");
    const refused = await cli(["agents", "install", "--global"], where);
    expect(refused.code).toBe(1);
    expect(await tree(where.home)).toHaveLength(1);
    const forced = await cli(
      ["agents", "install", "--global", "--force"],
      where,
    );
    expect(forced.code).toBe(0);
    expect(forced.json().overwritten).toEqual([target]);
    await expectPackageBytes(globalTargets(where.home));
  });

  it("refuses a target that is not a regular file, even with --force", async () => {
    const where = await setup();
    const targets = projectTargets(where.project);
    await mkdir(targets[0]!, { recursive: true });
    for (const args of [
      ["agents", "install", "--project", where.project],
      ["agents", "install", "--project", where.project, "--force"],
    ]) {
      const result = await cli(args, where);
      expect(result.code).toBe(1);
      expect(errorOf(result)).toContain(targets[0]!);
    }
    expect(await tree(where.project)).toEqual([]);
  });

  it("does not follow a symlink at the target, even with --force", async () => {
    const where = await setup();
    const targets = projectTargets(where.project);
    const outside = join(where.project, "outside.md");
    await writeFile(outside, "outside\n");
    await mkdir(join(targets[0]!, ".."), { recursive: true });
    await symlink(outside, targets[0]!);
    const result = await cli(
      ["agents", "install", "--project", where.project, "--force"],
      where,
    );
    expect(result.code).toBe(1);
    expect(await readFile(outside, "utf8")).toBe("outside\n");
  });
});

describe("containment and races", () => {
  it.each([
    [".pi", "agents"],
    [".agents", "skills"],
  ])(
    "refuses a project whose %s/%s is a symlink out of it, touching nothing",
    async (parent, leaf) => {
      const where = await setup();
      const elsewhere = await fresh("global-config");
      await mkdir(join(where.project, parent));
      const link = join(where.project, parent, leaf);
      await symlink(elsewhere, link);
      const result = await cli(
        ["agents", "install", "--project", where.project, "--force"],
        where,
      );
      expect(result.code).toBe(1);
      expect(errorOf(result)).toContain(link);
      expect(await tree(elsewhere)).toEqual([]);
    },
  );

  it("does not replace a file that appears after the check, and reports it", async () => {
    const where = await setup();
    const targets = projectTargets(where.project);
    const result = await cli(
      ["agents", "install", "--project", where.project],
      where,
      {
        beforePublish: async (path) => {
          if (path === targets[2]) await writeFile(path, "late\n");
        },
      },
    );
    expect(result.code).toBe(1);
    expect(await readFile(targets[2]!, "utf8")).toBe("late\n");
    expect(errorOf(result)).toContain(targets[2]!);
    expect(errorOf(result)).toContain(`Already written: ${targets[0]}`);
    expect(await tree(where.project)).toHaveLength(3);
  });
});

describe("choosing where to install", () => {
  it("exits 2 with a usage message naming --project and --global without a terminal", async () => {
    const where = await setup();
    const result = await cli(["agents", "install"], where, {
      interactive: false,
    });
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toMatch(/^Usage: designit agents install/);
    expect(errorOf(result)).toContain("--project");
    expect(errorOf(result)).toContain("--global");
    expect(result.questions).toEqual([]);
    expect(await tree(where.project)).toEqual([]);
    expect(await tree(where.home)).toEqual([]);
  });

  it("exits 2 when --global and --project are given together", async () => {
    const where = await setup();
    for (const args of [
      ["agents", "install", "--global", "--project", where.project],
      ["agents", "install", "--project", where.project, "--global"],
    ]) {
      const result = await cli(args, where, {
        interactive: true,
        answers: ["1"],
      });
      expect(result.code).toBe(2);
      expect(errorOf(result)).toMatch(/^Usage: designit agents install/);
      expect(result.questions).toEqual([]);
    }
    expect(await tree(where.project)).toEqual([]);
    expect(await tree(where.home)).toEqual([]);
  });

  it.each([
    ["no subcommand", ["agents"]],
    ["an unknown subcommand", ["agents", "frobnicate"]],
    ["--project without a directory", ["agents", "install", "--project"]],
    [
      "--project taking an option as its value",
      ["agents", "install", "--project", "--force"],
    ],
    [
      "--project twice",
      ["agents", "install", "--project", "a", "--project", "b"],
    ],
    ["an unknown option", ["agents", "install", "--bogus"]],
    ["a stray argument", ["agents", "install", "--global", "extra"]],
    ["a stray argument to list", ["agents", "list", "extra"]],
    ["--force on list", ["agents", "list", "--force"]],
  ])("exits 2 with a usage message for %s", async (_, args) => {
    const where = await setup();
    const result = await cli(args, where, {
      interactive: true,
      answers: ["2"],
    });
    expect(result.code).toBe(2);
    expect(errorOf(result)).toMatch(/^Usage: designit agents/);
    expect(result.questions).toEqual([]);
    expect(await tree(where.project)).toEqual([]);
    expect(await tree(where.home)).toEqual([]);
  });

  describe("on a terminal", () => {
    it("asks where, showing both full paths, and installs in the project on 1", async () => {
      const where = await setup();
      const result = await cli(["agents", "install"], where, {
        interactive: true,
        answers: ["1"],
      });
      expect(result.code).toBe(0);
      expect(result.questions).toHaveLength(1);
      const question = result.questions[0]!;
      expect(question).toContain(
        "Where should designit install its agents and skill?",
      );
      expect(question).toMatch(/1\)? .*project/i);
      expect(question).toMatch(/2\)? .*global/i);
      expect(question).toContain(join(where.project, ".pi", "agents"));
      expect(question).toContain(
        join(where.project, ".agents", "skills", "designit"),
      );
      expect(question).toContain(join(where.home, ".pi", "agent", "agents"));
      expect(question).toContain(
        join(where.home, ".agents", "skills", "designit"),
      );
      expect(result.json().scope).toBe("project");
      await expectPackageBytes(projectTargets(where.project));
      expect(await tree(where.home)).toEqual([]);
    });

    it("installs globally on 2", async () => {
      const where = await setup();
      const result = await cli(["agents", "install"], where, {
        interactive: true,
        answers: [" 2 "],
      });
      expect(result.code).toBe(0);
      expect(result.json().scope).toBe("global");
      await expectPackageBytes(globalTargets(where.home));
      expect(await tree(where.project)).toEqual([]);
    });

    it("asks once more after an invalid answer", async () => {
      const where = await setup();
      const result = await cli(["agents", "install"], where, {
        interactive: true,
        answers: ["maybe", "2"],
      });
      expect(result.code).toBe(0);
      expect(result.questions).toHaveLength(2);
      expect(result.json().scope).toBe("global");
    });

    it("exits 2 after two invalid answers and writes nothing", async () => {
      const where = await setup();
      const result = await cli(["agents", "install"], where, {
        interactive: true,
        answers: ["", "3", "1"],
      });
      expect(result.code).toBe(2);
      expect(result.stdout).toBe("");
      expect(result.questions).toHaveLength(2);
      expect(errorOf(result)).toMatch(/^Usage: designit agents install/);
      expect(await tree(where.project)).toEqual([]);
      expect(await tree(where.home)).toEqual([]);
    });

    it("exits 2 when the input ends before an answer", async () => {
      const where = await setup();
      const result = await cli(["agents", "install"], where, {
        interactive: true,
        answers: [undefined],
      });
      expect(result.code).toBe(2);
      expect(result.questions).toHaveLength(1);
      expect(await tree(where.project)).toEqual([]);
    });

    it("does not ask when a flag is given", async () => {
      const where = await setup();
      const result = await cli(["agents", "install", "--global"], where, {
        interactive: true,
        answers: ["1"],
      });
      expect(result.code).toBe(0);
      expect(result.questions).toEqual([]);
      expect(result.json().scope).toBe("global");
    });

    it("applies the overwrite rules to the chosen place", async () => {
      const where = await setup();
      const target = projectTargets(where.project)[0]!;
      await mkdir(join(target, ".."), { recursive: true });
      await writeFile(target, "edited\n");
      const result = await cli(["agents", "install"], where, {
        interactive: true,
        answers: ["1"],
      });
      expect(result.code).toBe(1);
      expect(await readFile(target, "utf8")).toBe("edited\n");
    });
  });
});

describe("package sources", () => {
  it("fails clearly, without writing, when the package has no agents or skill", async () => {
    const where = await setup();
    const broken = await fresh("package");
    const result = await cli(["agents", "install", "--global"], where, {
      packageRoot: broken,
    });
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(errorOf(result)).toContain(join(broken, "agents"));
    expect(await tree(where.home)).toEqual([]);
  });

  it("refuses a package with fewer than the five agents, without writing", async () => {
    const where = await setup();
    const partial = await fresh("package");
    await mkdir(join(partial, "agents"));
    await mkdir(join(partial, "skills", "designit"), { recursive: true });
    for (const file of AGENTS.slice(1))
      await copyFile(join(root, "agents", file), join(partial, "agents", file));
    await copyFile(
      join(root, "skills", "designit", SKILL),
      join(partial, "skills", "designit", SKILL),
    );
    const result = await cli(["agents", "install", "--global"], where, {
      packageRoot: partial,
    });
    expect(result.code).toBe(1);
    expect(errorOf(result)).toContain(AGENTS[0]!);
    expect(await tree(where.home)).toEqual([]);
  });

  it("fails clearly when only the skill is missing", async () => {
    const where = await setup();
    const broken = await fresh("package");
    await mkdir(join(broken, "agents"));
    await copyFile(
      join(root, "agents", AGENTS[0]!),
      join(broken, "agents", AGENTS[0]!),
    );
    const result = await cli(["agents", "install", "--global"], where, {
      packageRoot: broken,
    });
    expect(result.code).toBe(1);
    expect(errorOf(result)).toContain(
      join(broken, "skills", "designit", SKILL),
    );
    expect(await tree(where.home)).toEqual([]);
  });

  it("ignores the working directory when it holds its own agents/ and skills/", async () => {
    const where = await setup();
    await mkdir(join(where.project, "agents"));
    await writeFile(join(where.project, "agents", "decoy.md"), "decoy\n");
    const result = await cli(["agents", "install", "--global"], where);
    expect(result.code).toBe(0);
    expect(await tree(where.home)).toHaveLength(6);
    expect(
      (await tree(where.home)).some((path) => path.includes("decoy")),
    ).toBe(false);
  });
});

describe("designit agents list", () => {
  const parse = (stdout: string) =>
    stdout
      .trim()
      .split("\n")
      .map(
        (line) =>
          JSON.parse(line) as {
            scope: string;
            file: string;
            path: string;
            status: string;
          },
      );

  it("reports all twelve files missing in a fresh home and project", async () => {
    const where = await setup();
    const result = await cli(["agents", "list"], where);
    expect(result.code).toBe(0);
    const rows = parse(result.stdout);
    expect(rows).toHaveLength(12);
    expect(rows.every((row) => row.status === "missing")).toBe(true);
    expect(
      rows.filter((row) => row.scope === "global").map((row) => row.path),
    ).toEqual(globalTargets(where.home));
    expect(
      rows.filter((row) => row.scope === "project").map((row) => row.path),
    ).toEqual(projectTargets(where.project));
    expect(await tree(where.project)).toEqual([]);
    expect(await tree(where.home)).toEqual([]);
  });

  it("reports installed, modified and missing per scope", async () => {
    const where = await setup();
    await cli(["agents", "install", "--project", where.project], where);
    const global = globalTargets(where.home);
    await mkdir(join(global[0]!, ".."), { recursive: true });
    await writeFile(global[0]!, (await packageBytes())[0]!);
    await writeFile(global[1]!, "edited\n");
    await writeFile(projectTargets(where.project)[5]!, "edited skill\n");

    const result = await cli(["agents", "list"], where);
    expect(result.code).toBe(0);
    const rows = parse(result.stdout);
    const status = (scope: string) =>
      rows.filter((row) => row.scope === scope).map((row) => row.status);
    expect(status("global")).toEqual([
      "installed",
      "modified",
      "missing",
      "missing",
      "missing",
      "missing",
    ]);
    expect(status("project")).toEqual([
      "installed",
      "installed",
      "installed",
      "installed",
      "installed",
      "modified",
    ]);
    expect(rows[0]).toMatchObject({ scope: "global", file: AGENTS[0] });
    expect(rows.at(-1)).toMatchObject({ scope: "project", file: SKILL });
  });

  it("reports a directory in the place of a file as modified and writes nothing", async () => {
    const where = await setup();
    const target = projectTargets(where.project)[2]!;
    await mkdir(target, { recursive: true });
    const result = await cli(["agents", "list"], where);
    expect(result.code).toBe(0);
    expect(
      parse(result.stdout).find((row) => row.path === target)?.status,
    ).toBe("modified");
  });

  it("fails clearly when the package has no sources", async () => {
    const where = await setup();
    const broken = await fresh("package");
    const result = await cli(["agents", "list"], where, {
      packageRoot: broken,
    });
    expect(result.code).toBe(1);
    expect(errorOf(result)).toContain(join(broken, "agents"));
  });
});

describe("the built bundle", () => {
  let pkg: string;
  let bundle: string;
  beforeAll(async () => {
    // The installed layout: <pkg>/dist-cli/designit.js with agents/ and skills/
    // next to it. The sources are changed on purpose so the test can tell the
    // package's copy from the repository's.
    pkg = await fresh("pkg");
    bundle = join(pkg, "dist-cli", "designit.js");
    await new Promise<void>((done, fail) =>
      execFile(
        process.execPath,
        [join(root, "scripts/build-cli.mjs"), bundle],
        { cwd: root, encoding: "utf8" },
        (error, stdout, stderr) =>
          error
            ? fail(new Error(`${error.message}\n${stdout}\n${stderr}`))
            : done(),
      ),
    );
    await writeFile(
      join(pkg, "package.json"),
      JSON.stringify({ name: "designit", version: "0.0.0", type: "module" }),
    );
    await symlink(join(root, "node_modules"), join(pkg, "node_modules"));
    await mkdir(join(pkg, "agents"));
    await mkdir(join(pkg, "skills", "designit"), { recursive: true });
    for (const file of AGENTS)
      await writeFile(
        join(pkg, "agents", file),
        `${await readFile(join(root, "agents", file), "utf8")}\n<!-- bundle copy -->\n`,
      );
    await writeFile(
      join(pkg, "skills", "designit", SKILL),
      `${await readFile(join(root, "skills", "designit", SKILL), "utf8")}\n<!-- bundle copy -->\n`,
    );
  }, 60_000);

  function run(args: string[], options: { cwd: string; home: string }) {
    const child = spawn(process.execPath, [bundle, ...args], {
      cwd: options.cwd,
      env: homeEnv(options.home),
      stdio: "pipe",
    });
    child.stdin.end();
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (data: Buffer) => (stdout += data.toString()));
    child.stderr.on("data", (data: Buffer) => (stderr += data.toString()));
    return new Promise<{ code: number | null; stdout: string; stderr: string }>(
      (done) => child.on("close", (code) => done({ code, stdout, stderr })),
    );
  }

  it("installs the package's copies from a temp working directory, into the project", async () => {
    const where = await setup();
    const result = await run(["agents", "install", "--project", "."], {
      cwd: where.project,
      home: where.home,
    });
    expect(result.code, result.stderr).toBe(0);
    for (const target of projectTargets(where.project))
      expect(await readFile(target, "utf8")).toContain("<!-- bundle copy -->");
    expect(await tree(where.home)).toEqual([]);
  });

  it("installs globally into HOME", async () => {
    const where = await setup();
    const result = await run(["agents", "install", "--global"], {
      cwd: where.project,
      home: where.home,
    });
    expect(result.code, result.stderr).toBe(0);
    const summary = JSON.parse(result.stdout.trim()) as {
      scope: string;
      written: string[];
    };
    expect(summary.scope).toBe("global");
    expect(
      summary.written
        .map((path) => path.replace(/^.*?(\.pi|\.agents)/, "$1"))
        .sort(),
    ).toEqual(
      globalTargets("")
        .map((path) => path.replace(/^.*?(\.pi|\.agents)/, "$1"))
        .sort(),
    );
    for (const target of globalTargets(where.home))
      expect(await readFile(target, "utf8")).toContain("<!-- bundle copy -->");
    expect(await tree(where.project)).toEqual([]);
  });

  it("exits 2 without a terminal and without a flag, and lists with the same sources", async () => {
    const where = await setup();
    const none = await run(["agents", "install"], {
      cwd: where.project,
      home: where.home,
    });
    expect(none.code).toBe(2);
    expect(none.stdout).toBe("");
    expect(JSON.parse(none.stderr).error).toMatch(
      /^Usage: designit agents install/,
    );

    await run(["agents", "install", "--project", where.project], {
      cwd: where.project,
      home: where.home,
    });
    const listed = await run(["agents", "list"], {
      cwd: where.project,
      home: where.home,
    });
    expect(listed.code, listed.stderr).toBe(0);
    const rows = listed.stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { scope: string; status: string });
    expect(
      rows.filter((row) => row.scope === "project").map((row) => row.status),
    ).toEqual(Array(6).fill("installed"));
    expect(
      rows.filter((row) => row.scope === "global").map((row) => row.status),
    ).toEqual(Array(6).fill("missing"));
  });

  it("fails clearly when the package next to the bundle has no sources", async () => {
    const where = await setup();
    const bare = await fresh("bare");
    await mkdir(join(bare, "dist-cli"));
    await copyFile(bundle, join(bare, "dist-cli", "designit.js"));
    await symlink(join(root, "node_modules"), join(bare, "node_modules"));
    await writeFile(
      join(bare, "package.json"),
      JSON.stringify({ name: "designit", version: "0.0.0", type: "module" }),
    );
    // The working directory has the repository's own agents/: it must not be used.
    const child = spawn(
      process.execPath,
      [join(bare, "dist-cli", "designit.js"), "agents", "install", "--global"],
      { cwd: root, env: homeEnv(where.home), stdio: "pipe" },
    );
    child.stdin.end();
    let stderr = "";
    child.stderr.on("data", (data: Buffer) => (stderr += data.toString()));
    const code = await new Promise((done) => child.on("close", done));
    expect(code).toBe(1);
    expect(JSON.parse(stderr).error).toContain(join(bare, "agents"));
    expect(await tree(where.home)).toEqual([]);
  });
});
