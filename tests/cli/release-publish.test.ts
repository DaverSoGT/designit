import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * Behavioral test of the publish job's shell. The `run:` block of the step
 * "Create the GitHub Release" is extracted from .github/workflows/release.yml
 * and executed with `bash -e` (GitHub's default shell for `run`) against a
 * fake `gh` on PATH. The fake answers `gh api` lookups from a scenario file
 * and logs every call as one JSON line.
 */

const root = process.cwd();
const workflowPath = join(root, ".github", "workflows", "release.yml");
const STEP_NAME = "Create the GitHub Release";

const bashAvailable =
  process.platform !== "win32" &&
  spawnSync("bash", ["--version"], { stdio: "ignore" }).status === 0;

/**
 * Text extraction (`yaml` is not a dependency): within job `publish`, find
 * the step named STEP_NAME and return its `run: |` block, dedented. A block
 * scalar ends at the first non-blank line indented no deeper than `run:`.
 */
function extractPublishScript(workflow: string): string {
  const lines = workflow.split("\n");
  const at = (i: number): string => lines[i] ?? "";
  const job = lines.findIndex((l) => /^ {2}publish:\s*$/.test(l));
  if (job < 0) throw new Error("job `publish` not found in release.yml");
  const step = lines.findIndex(
    (l, i) => i > job && l.trim() === `- name: ${STEP_NAME}`,
  );
  if (step < 0) throw new Error(`step "${STEP_NAME}" not found in publish`);
  const stepIndent = at(step).indexOf("- ");
  const run = lines.findIndex(
    (l, i) => i > step && /^\s*run:\s*\|\s*$/.test(l),
  );
  if (run < 0) throw new Error(`step "${STEP_NAME}" has no \`run: |\` block`);
  // The run key must still belong to this step, not a later one.
  for (let i = step + 1; i < run; i++) {
    if (/^\s*- /.test(at(i)) && at(i).indexOf("- ") <= stepIndent)
      throw new Error(`step "${STEP_NAME}" has no \`run: |\` block`);
  }
  const runIndent = at(run).search(/\S/);
  const body: string[] = [];
  for (let i = run + 1; i < lines.length; i++) {
    const line = at(i);
    if (line.trim() !== "" && line.search(/\S/) <= runIndent) break;
    body.push(line);
  }
  const blockIndent = Math.min(
    ...body.filter((l) => l.trim() !== "").map((l) => l.search(/\S/)),
  );
  return body.map((l) => l.slice(blockIndent)).join("\n") + "\n";
}

const workflowText = readFileSync(workflowPath, "utf8");
const PUBLISH_SCRIPT = extractPublishScript(workflowText);

// ---------------------------------------------------------------------------
// Fake gh
// ---------------------------------------------------------------------------

/**
 * `gh api <path> --jq <expr>`: the response for <path> is the already-filtered
 * output the real command would print (`<type> <sha>`). Responses for a path
 * are consumed in order and the last one repeats. `fail: true` makes the call
 * exit 1 (a missing tag is a 404, which `gh api` reports as exit 1).
 * Every other command (`gh release ...`) succeeds silently.
 */
const FAKE_GH = `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_GH_LOG, JSON.stringify(args) + "\\n");
if (args[0] !== "api") process.exit(0);
const scenario = JSON.parse(fs.readFileSync(process.env.FAKE_GH_SCENARIO, "utf8"));
const statePath = process.env.FAKE_GH_SCENARIO + ".state";
const state = fs.existsSync(statePath)
  ? JSON.parse(fs.readFileSync(statePath, "utf8"))
  : {};
const queue = scenario.api[args[1]];
if (!queue) {
  console.error("fake gh: unexpected api path " + args[1]);
  process.exit(2);
}
const n = state[args[1]] ?? 0;
state[args[1]] = n + 1;
fs.writeFileSync(statePath, JSON.stringify(state));
const response = queue[Math.min(n, queue.length - 1)];
if (response.fail) {
  console.error("gh: Not Found (HTTP 404)");
  process.exit(1);
}
console.log(response.out);
`;

interface ApiResponse {
  out?: string;
  fail?: boolean;
}
type Scenario = Record<string, ApiResponse[]>;

interface Result {
  status: number | null;
  stderr: string;
  calls: string[][];
}

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

const REPO = "acme/designit";
const TAG = "v1.2.3";
const VERSION = "1.2.3";
const TARBALL = `designit-${VERSION}.tgz`;
const BUILT = "1".repeat(40);
const OTHER = "2".repeat(40);
const TAG_OBJECT = "3".repeat(40);
const REF_PATH = `repos/${REPO}/git/ref/tags/${TAG}`;
const TAG_OBJECT_PATH = `repos/${REPO}/git/tags/${TAG_OBJECT}`;
const JQ = '.object.type + " " + .object.sha';

interface RunOptions {
  api: Scenario;
  tarball?: string;
  /** Files placed in release/ (default: the right tarball). */
  files?: string[];
  script?: string;
}

function runPublish(options: RunOptions): Result {
  const dir = mkdtempSync(join(tmpdir(), "designit-publish-"));
  tempDirs.push(dir);
  const bin = join(dir, "bin");
  const work = join(dir, "work");
  mkdirSync(bin);
  mkdirSync(join(work, "release"), { recursive: true });
  const gh = join(bin, "gh");
  writeFileSync(gh, FAKE_GH);
  chmodSync(gh, 0o755);
  for (const file of options.files ?? [TARBALL])
    writeFileSync(join(work, "release", file), "tarball");
  const log = join(dir, "calls.log");
  const scenario = join(dir, "scenario.json");
  writeFileSync(log, "");
  writeFileSync(scenario, JSON.stringify({ api: options.api }));
  const scriptFile = join(dir, "publish.sh");
  writeFileSync(scriptFile, options.script ?? PUBLISH_SCRIPT);

  const result = spawnSync("bash", ["-e", scriptFile], {
    cwd: work,
    encoding: "utf8",
    env: {
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      HOME: dir,
      GH_TOKEN: "test-token",
      GITHUB_REPOSITORY: REPO,
      TAG,
      BUILT_SHA: BUILT,
      TARBALL: options.tarball ?? TARBALL,
      FAKE_GH_LOG: log,
      FAKE_GH_SCENARIO: scenario,
    },
  });
  const calls = readFileSync(log, "utf8")
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as string[]);
  return { status: result.status, stderr: result.stderr, calls };
}

const lookup = (path: string): string[] => ["api", path, "--jq", JQ];
const create = [
  "release",
  "create",
  TAG,
  `release/${TARBALL}`,
  "-R",
  REPO,
  "--verify-tag",
  "--draft",
  "--target",
  BUILT,
  "--title",
  `designit ${VERSION}`,
  "--generate-notes",
];
const edit = ["release", "edit", TAG, "-R", REPO, "--draft=false"];
const del = ["release", "delete", TAG, "-R", REPO, "--yes"];

const annotated: Scenario = {
  [REF_PATH]: [{ out: `tag ${TAG_OBJECT}` }],
  [TAG_OBJECT_PATH]: [{ out: `commit ${BUILT}` }],
};
const lightweight: Scenario = { [REF_PATH]: [{ out: `commit ${BUILT}` }] };
const moved: Scenario = {
  [REF_PATH]: [{ out: `commit ${BUILT}` }, { out: `commit ${OTHER}` }],
};

describe("extractPublishScript", () => {
  it("extracts the publish step's run block from the workflow", () => {
    expect(PUBLISH_SCRIPT).toContain("remote_tag_sha() {");
    expect(PUBLISH_SCRIPT).toContain("gh release edit");
    // Not the build job's steps, and dedented to column 0.
    expect(PUBLISH_SCRIPT).not.toContain("npm pack");
    expect(PUBLISH_SCRIPT.startsWith("# A repository ruleset")).toBe(true);
  });
});

describe.skipIf(!bashAvailable)("release workflow publish step", () => {
  it("publishes an annotated tag: peels it to the built commit, drafts, then undrafts", () => {
    const r = runPublish({ api: annotated });
    expect(r.calls).toEqual([
      lookup(REF_PATH),
      lookup(TAG_OBJECT_PATH),
      create,
      lookup(REF_PATH),
      lookup(TAG_OBJECT_PATH),
      edit,
    ]);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
  });

  it("publishes a lightweight tag the same way", () => {
    const r = runPublish({ api: lightweight });
    expect(r.calls).toEqual([lookup(REF_PATH), create, lookup(REF_PATH), edit]);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
  });

  it("deletes only the draft (no tag cleanup, no edit) when the tag moved after creation", () => {
    const r = runPublish({ api: moved });
    expect(r.calls).toEqual([lookup(REF_PATH), create, lookup(REF_PATH), del]);
    expect(r.calls.flat()).not.toContain("--cleanup-tag");
    expect(r.stderr).toBe(
      `Tag ${TAG} moved while publishing (remote: ${OTHER}, built: ${BUILT}); draft deleted, nothing published.\n`,
    );
    expect(r.status).toBe(1);
  });

  it("refuses a missing tag before any gh release call", () => {
    const r = runPublish({ api: { [REF_PATH]: [{ fail: true }] } });
    expect(r.calls).toEqual([lookup(REF_PATH)]);
    expect(r.calls.filter((c) => c[0] === "release")).toEqual([]);
    expect(r.stderr).toBe(
      `Tag ${TAG} is missing or moved (remote: none, built: ${BUILT}); not publishing.\n`,
    );
    expect(r.status).toBe(1);
  });

  it("refuses a tarball whose name does not match the tag, with no gh calls at all", () => {
    const wrong = "designit-9.9.9.tgz";
    const r = runPublish({
      api: annotated,
      tarball: wrong,
      files: [wrong],
    });
    expect(r.calls).toEqual([]);
    expect(r.stderr).toBe(
      `Unexpected tarball '${wrong}' for tag ${TAG}; not publishing.\n`,
    );
    expect(r.status).toBe(1);
  });

  it("refuses a correctly named tarball that is absent from release/, with no gh calls at all", () => {
    const r = runPublish({ api: annotated, files: ["other.tgz"] });
    expect(r.calls).toEqual([]);
    expect(r.stderr).toBe(
      `Unexpected tarball '${TARBALL}' for tag ${TAG}; not publishing.\n`,
    );
    expect(r.status).toBe(1);
  });
});

/**
 * Guard that the harness is sensitive: the same assertions must fail when the
 * publish logic regresses. Each case feeds the runner a broken copy of the
 * real script (the workflow itself is untouched).
 */
describe.skipIf(!bashAvailable)("harness detects publish regressions", () => {
  const SECOND_LOOKUP =
    /(--generate-notes\n)REMOTE_SHA="\$\(remote_tag_sha\)"\n/;

  it("notices when --verify-tag is dropped from release create", () => {
    expect(PUBLISH_SCRIPT).toContain("--verify-tag");
    const broken = PUBLISH_SCRIPT.replace(/ *--verify-tag \\\n/, "");
    expect(broken).not.toBe(PUBLISH_SCRIPT);
    const r = runPublish({ api: lightweight, script: broken });
    expect(r.calls).not.toContainEqual(create);
    expect(r.calls).toContainEqual(create.filter((a) => a !== "--verify-tag"));
  });

  it("notices when the second tag lookup is removed (a moved tag gets published)", () => {
    expect(PUBLISH_SCRIPT).toMatch(SECOND_LOOKUP);
    const broken = PUBLISH_SCRIPT.replace(SECOND_LOOKUP, "$1");
    const r = runPublish({ api: moved, script: broken });
    expect(r.calls).toContainEqual(edit);
    expect(r.calls).not.toContainEqual(del);
    expect(r.status).toBe(0);
  });

  it("notices when --cleanup-tag is added to the delete", () => {
    const broken = PUBLISH_SCRIPT.replace("--yes", "--yes --cleanup-tag");
    const r = runPublish({ api: moved, script: broken });
    expect(r.calls.flat()).toContain("--cleanup-tag");
  });
});
