import { randomBytes } from "node:crypto";
import {
  link,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

/**
 * `designit agents install` and `designit agents list`: put the five agents
 * and the designit skill that ship in this package where Pi finds them.
 *
 *   project  <dir>/.pi/agents/<file>        <dir>/.agents/skills/designit/SKILL.md
 *   global   ~/.pi/agent/agents/<file>      ~/.agents/skills/designit/SKILL.md
 *
 * This is the one command that writes into the user's own configuration, so it
 * is conservative: it writes only those six files (never anything else in
 * those directories), refuses to replace a file that differs from the package
 * unless `--force`, and decides everything before the first write.
 */

export const AGENTS_INSTALL_USAGE =
  "designit agents install [--global | --project <dir>] [--force]";
export const AGENTS_LIST_USAGE = "designit agents list";

const QUESTION = "Where should designit install its agents and skill?";

/** Exit 1: the command ran and could not do its job (missing sources or directory, a conflict). */
class AgentsError extends Error {}
/** Exit 2: the command line is wrong. The message is the whole usage text. */
class AgentsUsageError extends Error {}

export interface AgentsOptions {
  /** Directory holding `agents/` and `skills/` (default: the package, found from this module, never from the working directory). */
  packageRoot?: string;
  /** The user's home directory for the global scope (default: `os.homedir()`). */
  home?: string;
  /** Whether stdin and stdout are a terminal, which decides if the place may be asked (default: both are a TTY). */
  interactive?: boolean;
  /** Asks one question and resolves to the line typed, or `undefined` when the input ended (default: reads stdin on a terminal). */
  ask?: (question: string) => Promise<string | undefined>;
  /** Test hook: runs after a file was checked and before it is published. */
  beforePublish?: (path: string) => Promise<void>;
}

export interface AgentsIo {
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
}

type Scope = "project" | "global";

interface Request {
  global: boolean;
  project?: string;
  force: boolean;
}

/**
 * The package directory, derived from this module and never from
 * `process.cwd()`. The bundled command (`dist-cli/designit.js`) is one level
 * below the package root; from source this module is in `src/cli/`, two below.
 */
export function defaultPackageRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return basename(here) === "cli"
    ? resolve(here, "../..")
    : resolve(here, "..");
}

// ---- Sources and targets ----------------------------------------------------

interface Source {
  /** File name in the destination. */
  file: string;
  kind: "agent" | "skill";
  bytes: Buffer;
}

interface Target extends Source {
  path: string;
}

const notFound = (error: unknown) =>
  (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";

/** The agents a complete package carries. */
const AGENT_FILES = ["design-verifier"]
  .concat(
    ["design-concepts", "design-implementer"].flatMap((n) => [
      n,
      `${n}-fallback`,
    ]),
  )
  .map((name) => `${name}.md`);

/** The package's `agents/*.md` (sorted) and `skills/designit/SKILL.md`, in that order. */
async function loadSources(root: string): Promise<Source[]> {
  const agentsDir = join(root, "agents");
  const skillPath = join(root, "skills", "designit", "SKILL.md");
  const hint = "The designit package is incomplete; reinstall designit.";
  let names: string[];
  try {
    names = (await readdir(agentsDir, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
      .map((entry) => entry.name)
      .sort();
  } catch {
    throw new AgentsError(`The agents were not found in ${agentsDir}. ${hint}`);
  }
  if (!names.length)
    throw new AgentsError(`No agent files (*.md) in ${agentsDir}. ${hint}`);
  const sources: Source[] = [];
  for (const file of names)
    sources.push({
      file,
      kind: "agent",
      bytes: await readFile(join(agentsDir, file)),
    });
  try {
    sources.push({
      file: "SKILL.md",
      kind: "skill",
      bytes: await readFile(skillPath),
    });
  } catch {
    throw new AgentsError(`The skill was not found at ${skillPath}. ${hint}`);
  }
  const missing = AGENT_FILES.filter((file) => !names.includes(file));
  if (missing.length)
    throw new AgentsError(
      `The package lacks ${missing.join(", ")} in ${agentsDir}. ${hint}`,
    );
  return sources;
}

/** Where the files of `scope` go: `base` is the project directory or the home directory. */
function targetsFor(scope: Scope, base: string, sources: Source[]): Target[] {
  const agents =
    scope === "global"
      ? join(base, ".pi", "agent", "agents")
      : join(base, ".pi", "agents");
  const skill = join(base, ".agents", "skills", "designit");
  return sources.map((source) => ({
    ...source,
    path: join(source.kind === "agent" ? agents : skill, source.file),
  }));
}

/**
 * What is at a target: `missing`; `same` (a regular file with the package's
 * bytes); `different` (a regular file with other bytes); `blocked` (anything
 * that is not a regular file, a symlink included: it is never followed or
 * replaced).
 */
type State = "missing" | "same" | "different" | "blocked";

async function inspect(target: Target): Promise<State> {
  try {
    const info = await lstat(target.path);
    if (!info.isFile()) return "blocked";
    return (await readFile(target.path)).equals(target.bytes)
      ? "same"
      : "different";
  } catch (error) {
    if (notFound(error)) return "missing";
    if ((error as NodeJS.ErrnoException).code === "ENOTDIR") return "blocked";
    throw new AgentsError(
      `Cannot read ${target.path}: ${(error as Error).message}`,
    );
  }
}

/** The first directory under `base` on the way to `path` that is not a real directory inside `base` (a symlink, a file). */
async function escapes(
  base: string,
  path: string,
): Promise<string | undefined> {
  const root = await realpath(base);
  let dir = base;
  for (const part of relative(base, dirname(path)).split(sep)) {
    dir = join(dir, part);
    try {
      if (!(await lstat(dir)).isDirectory()) return dir;
      if (relative(root, await realpath(dir)).startsWith("..")) return dir;
    } catch (error) {
      return notFound(error) ? undefined : dir;
    }
  }
}

/** Writes a temp file, then publishes it: `link` fails with EEXIST instead of replacing a file that appeared since the check; only `replace` renames over. */
async function writeAtomic(
  path: string,
  bytes: Buffer,
  replace: boolean,
  beforePublish?: (path: string) => Promise<void>,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temp = join(
    dirname(path),
    `.${basename(path)}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`,
  );
  try {
    await writeFile(temp, bytes, { flag: "wx", mode: 0o644 });
    await beforePublish?.(path);
    await (replace ? rename(temp, path) : link(temp, path));
  } finally {
    await unlink(temp).catch(() => undefined);
  }
}

// ---- Command line -----------------------------------------------------------

function parseInstall(args: string[]): Request {
  const usage = (reason?: string) =>
    new AgentsUsageError(
      `Usage: ${AGENTS_INSTALL_USAGE}${reason ? `. ${reason}` : ""}`,
    );
  const request: Request = { global: false, force: false };
  for (let n = 0; n < args.length; n++) {
    const arg = args[n]!;
    if (arg === "--global") request.global = true;
    else if (arg === "--force") request.force = true;
    else if (arg === "--project") {
      const value = args[++n];
      if (
        value === undefined ||
        value === "" ||
        value.startsWith("-") ||
        request.project !== undefined
      )
        throw usage("--project takes one directory.");
      request.project = value;
    } else throw usage();
  }
  if (request.global && request.project !== undefined)
    throw usage("Use --global or --project <dir>, not both.");
  return request;
}

/** The prompt: both destinations with their full paths. */
function question(cwd: string, home: string, sources: Source[]): string {
  const show = (scope: Scope, base: string) =>
    [
      ...new Set(
        targetsFor(scope, base, sources).map((target) => dirname(target.path)),
      ),
    ]
      .map((dir) => `       ${dir}`)
      .join("\n");
  return [
    QUESTION,
    "  1) project (current directory)",
    show("project", cwd),
    "  2) global (your Pi configuration, for every project)",
    show("global", home),
    "Choose 1 or 2: ",
  ].join("\n");
}

/** One line at a time from the terminal; the prompt goes to stderr so stdout stays the JSON result. */
function terminal() {
  const lines = createInterface({
    input: process.stdin,
    output: process.stderr,
  });
  let ended = false;
  lines.once("close", () => (ended = true));
  return {
    ask: (text: string) =>
      new Promise<string | undefined>((done) => {
        if (ended) return done(undefined);
        const end = () => done(undefined);
        lines.once("close", end);
        lines.question(text, (answer) => {
          lines.off("close", end);
          done(answer);
        });
      }),
    close: () => lines.close(),
  };
}

/** Asks where to install: one retry after an invalid answer, then a usage error. */
async function choose(
  options: AgentsOptions,
  text: string,
): Promise<"1" | "2"> {
  const reader = options.ask ? undefined : terminal();
  const ask = options.ask ?? reader!.ask;
  try {
    let prompt = text;
    for (let attempt = 0; attempt < 2; attempt++) {
      const answer = (await ask(prompt))?.trim();
      if (answer === "1" || answer === "2") return answer;
      if (answer === undefined) break;
      prompt = "Please answer 1 or 2: ";
    }
  } finally {
    reader?.close();
  }
  throw new AgentsUsageError(
    `Usage: ${AGENTS_INSTALL_USAGE}. No place was chosen: answer 1 (project) or 2 (global), or pass --project <dir> or --global.`,
  );
}

async function projectDirectory(cwd: string, dir: string): Promise<string> {
  const full = resolve(cwd, dir);
  const info = await stat(full).catch(() => undefined);
  if (!info) throw new AgentsError(`Project directory not found: ${full}`);
  if (!info.isDirectory()) throw new AgentsError(`Not a directory: ${full}`);
  return full;
}

async function install(
  args: string[],
  io: AgentsIo,
  cwd: string,
  options: AgentsOptions,
): Promise<void> {
  const request = parseInstall(args);
  const chosen = request.global || request.project !== undefined;
  const interactive =
    options.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
  if (!chosen && !interactive)
    throw new AgentsUsageError(
      `Usage: ${AGENTS_INSTALL_USAGE}. Choose where to install: --project <dir> (${join("<dir>", ".pi", "agents")} and ${join("<dir>", ".agents", "skills", "designit")}) or --global (${join("~", ".pi", "agent", "agents")} and ${join("~", ".agents", "skills", "designit")}). There is no terminal to ask on.`,
    );

  const sources = await loadSources(
    options.packageRoot ?? defaultPackageRoot(),
  );
  const home = options.home ?? homedir();
  const scope: Scope =
    request.global ||
    (!chosen && (await choose(options, question(cwd, home, sources))) === "2")
      ? "global"
      : "project";
  const base =
    scope === "global"
      ? home
      : await projectDirectory(cwd, request.project ?? ".");
  const targets = targetsFor(scope, base, sources);

  // Decide everything before the first write.
  for (const target of targets) {
    const outside = await escapes(base, target.path);
    if (outside)
      throw new AgentsError(
        `Refusing to write through ${outside}: every directory under ${base} must be a real directory inside it, not a symlink or a file. Nothing was written.`,
      );
  }
  const states = await Promise.all(targets.map(inspect));
  const listed = (state: State) =>
    targets
      .filter((_, n) => states[n] === state)
      .map((target) => target.path)
      .join(", ");
  if (states.includes("blocked"))
    throw new AgentsError(
      `Cannot install over something that is not a regular file (never replaced, not even with --force): ${listed("blocked")}. Nothing was written.`,
    );
  if (states.includes("different") && !request.force)
    throw new AgentsError(
      `Refusing to overwrite files that differ from the package: ${listed("different")}. Nothing was written. Re-run with --force to overwrite them.`,
    );

  const summary = {
    scope,
    written: [] as string[],
    unchanged: [] as string[],
    overwritten: [] as string[],
  };
  for (const [n, target] of targets.entries()) {
    const state = states[n]!;
    if (state === "same") {
      summary.unchanged.push(target.path);
      io.stderr.write(`unchanged ${target.path}\n`);
      continue;
    }
    try {
      await writeAtomic(
        target.path,
        target.bytes,
        state === "different",
        options.beforePublish,
      );
    } catch (error) {
      const done = [...summary.written, ...summary.overwritten];
      const raced = (error as NodeJS.ErrnoException).code === "EEXIST";
      throw new AgentsError(
        `${raced ? `Refusing to replace ${target.path}: it appeared after the check` : `Could not write ${target.path}: ${(error as Error).message}`}.${done.length ? ` Already written: ${done.join(", ")}.` : ""}`,
      );
    }
    if (state === "different") {
      summary.overwritten.push(target.path);
      io.stderr.write(`overwrote ${target.path}\n`);
    } else {
      summary.written.push(target.path);
      io.stderr.write(`wrote ${target.path}\n`);
    }
  }
  io.stdout.write(`${JSON.stringify(summary)}\n`);
}

/** One JSON line per file, global first and then the current project: installed, modified or missing. */
async function list(
  args: string[],
  io: AgentsIo,
  cwd: string,
  options: AgentsOptions,
): Promise<void> {
  if (args.length) throw new AgentsUsageError(`Usage: ${AGENTS_LIST_USAGE}`);
  const sources = await loadSources(
    options.packageRoot ?? defaultPackageRoot(),
  );
  const places: [Scope, string][] = [
    ["global", options.home ?? homedir()],
    ["project", cwd],
  ];
  for (const [scope, base] of places)
    for (const target of targetsFor(scope, base, sources)) {
      const state = await inspect(target);
      const status =
        state === "same"
          ? "installed"
          : state === "missing"
            ? "missing"
            : "modified";
      io.stdout.write(
        `${JSON.stringify({ scope, file: target.file, path: target.path, status })}\n`,
      );
    }
}

/**
 * `designit agents <install|list> ...`. Returns the exit code: 0 done; 1 the
 * command could not do its job (sources or directory missing, files in the way);
 * 2 a usage error. Errors are written to stderr as `{"error": "..."}`.
 */
export async function runAgents(
  args: string[],
  io: AgentsIo,
  cwd: string,
  options: AgentsOptions = {},
): Promise<number> {
  const [subcommand, ...rest] = args;
  try {
    if (subcommand === "install") await install(rest, io, cwd, options);
    else if (subcommand === "list") await list(rest, io, cwd, options);
    else
      throw new AgentsUsageError(
        `Usage: ${AGENTS_INSTALL_USAGE} | ${AGENTS_LIST_USAGE}`,
      );
    return 0;
  } catch (error) {
    if (error instanceof AgentsUsageError || error instanceof AgentsError) {
      io.stderr.write(`${JSON.stringify({ error: error.message })}\n`);
      return error instanceof AgentsUsageError ? 2 : 1;
    }
    throw error;
  }
}
