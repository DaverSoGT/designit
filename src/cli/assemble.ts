import { randomBytes } from "node:crypto";
import {
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  stat,
  unlink,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { AdaptiveFreeSchema } from "../core/adaptive";
import {
  importAdaptiveBundle,
  MAX_BUNDLE_BYTES,
  MAX_BUNDLE_MIB,
} from "../studio/adaptive-import";

/**
 * `designit assemble --round <dir> [--out <file>]`: builds the round's bundle
 * from the files the implementers leave, so no agent writes an assembly script.
 *
 *   <dir>/work/structured.json           the brief and the nine structured proposals (no `free`)
 *   <dir>/proposals/<id>/free.json       the proposal's `free` without `document`
 *   <dir>/proposals/<id>/document.html   the proposal's `free.document`
 *
 * For each proposal of structured.json, in its own order, `free` is the content
 * of free.json (keys in the contract's order) plus `document`. The bundle is
 * written indented with 2 spaces and a final newline (a file an agent reads
 * must not be one long line) with nothing that varies, so the same files give
 * the same bytes whether the inputs are compact or indented, to `--out`
 * (default `<dir>/work/bundle.json`; never `<dir>/bundle.json`, which
 * `serve --out` owns) through a temporary file and a rename. It is validated
 * with the bundle import the other commands use (its size limit included,
 * checked on the exact bytes to write, final newline too) before anything is
 * written; a bundle that does not validate leaves an earlier output untouched.
 * Every path stays inside the round: proposal ids are plain ids, and a file or
 * folder that resolves outside it (a symlink) is refused.
 */

export const ASSEMBLE_USAGE = "designit assemble --round <dir> [--out <file>]";

/** Where the structured bundle lives, relative to the round directory. */
export const STRUCTURED_PATH = ["work", "structured.json"];
/** Where the assembled bundle goes by default, relative to the round directory. */
export const DEFAULT_OUT_PATH = ["work", "bundle.json"];

/** Raised for bad arguments (exit 2); `reason` says what, when it is more than the usage line. */
export class AssembleUsageError extends Error {
  constructor(readonly reason?: string) {
    super(reason ?? ASSEMBLE_USAGE);
  }
}
/** Raised for a round that cannot be assembled (exit 1); the message names every file at fault. */
export class AssembleError extends Error {}

export interface AssembleArguments {
  round: string;
  out?: string;
}

export function parseAssembleArguments(args: string[]): AssembleArguments {
  const options = new Map<string, string>();
  for (let at = 0; at < args.length; at += 2) {
    const flag = args[at]!;
    const value = args[at + 1];
    if (!["--round", "--out"].includes(flag) || options.has(flag))
      throw new AssembleUsageError();
    // A missing or empty value, or the next option standing in for it, is a usage error.
    if (!value || value.startsWith("--")) throw new AssembleUsageError();
    options.set(flag, value);
  }
  const round = options.get("--round");
  if (!round) throw new AssembleUsageError();
  return { round, out: options.get("--out") };
}

export interface AssembleResult {
  /** The one-line summary the bundle validation prints. */
  summary: string;
  /** Things worth saying that do not fail the run. */
  warnings: string[];
  /** The file written. */
  out: string;
}

/** The one-line summary `designit validate` prints for a validated bundle. */
export function bundleSummary(bundle: {
  proposals: { free?: { concept?: unknown } }[];
}): string {
  const free = bundle.proposals.filter((spec) => spec.free);
  const concepts = free.filter((spec) => spec.free?.concept);
  const count = (n: number, noun: string) =>
    `${n} ${noun}${n === 1 ? "" : "s"}`;
  return `Valid bundle: ${count(bundle.proposals.length, "proposal")}, ${count(free.length, "free document")}, ${count(concepts.length, "concept")}.\n`;
}

/** Same shape as the proposal ids the contract accepts; anything else never becomes a path. */
const PROPOSAL_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** The order of the keys of `free` in the contract; any other key follows, so validation can name it. */
const FREE_KEYS = ["concept", "surface", "views", "document", "assets"];
const LISTED = 5;
const CAP_MESSAGE = `Bundle exceeds the ${MAX_BUNDLE_MIB} MiB UTF-8 size limit.`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const clip = (text: string, max = 80) =>
  text.length > max ? `${text.slice(0, max)}…` : text;
const inside = (root: string, path: string) => {
  const rel = relative(root, path);
  return (
    rel !== "" &&
    rel !== ".." &&
    !rel.startsWith(`..${sep}`) &&
    !isAbsolute(rel)
  );
};
const code = (error: unknown) =>
  (error as NodeJS.ErrnoException | undefined)?.code ?? "error";

type Read = { text: string; path: string } | { problem: string };

/** A regular file inside the round as text, or the problem with it, named by its path below the round. */
async function readInside(root: string, names: string[]): Promise<Read> {
  const label = names.join("/");
  let resolved: string;
  try {
    resolved = await realpath(join(root, ...names));
  } catch (error) {
    return {
      problem: ["ENOENT", "ENOTDIR"].includes(code(error))
        ? `${label} is missing`
        : `${label} could not be read (${code(error)})`,
    };
  }
  if (!inside(root, resolved))
    return { problem: `${label} resolves outside the round` };
  try {
    const info = await stat(resolved);
    if (!info.isFile()) return { problem: `${label} is not a regular file` };
    if (info.size > MAX_BUNDLE_BYTES)
      return { problem: `${label}: ${CAP_MESSAGE}` };
    const bytes = await readFile(resolved);
    // ignoreBOM keeps a leading BOM in the text, as the contract allows it before the doctype.
    return {
      path: resolved,
      text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        bytes,
      ),
    };
  } catch (error) {
    return {
      problem:
        error instanceof TypeError
          ? `${label} is not valid UTF-8`
          : `${label} could not be read (${code(error)})`,
    };
  }
}

const parseJson = (text: string): { value: unknown } | { failed: true } => {
  try {
    return { value: JSON.parse(text) as unknown };
  } catch {
    return { failed: true };
  }
};

/**
 * The resolved path `--out` names, checked to be a file below the round that is
 * not one of the inputs or the bundle `serve --out` owns. A folder that is a
 * symlink to somewhere else is followed before the check, so it cannot lead out.
 */
async function outTarget(
  root: string,
  cwd: string,
  out: string | undefined,
): Promise<string> {
  const wanted =
    out === undefined ? join(root, ...DEFAULT_OUT_PATH) : resolve(cwd, out);
  let ancestor = wanted;
  const tail: string[] = [];
  for (;;) {
    try {
      ancestor = await realpath(ancestor);
      break;
    } catch (error) {
      const parent = dirname(ancestor);
      if (parent === ancestor || !["ENOENT", "ENOTDIR"].includes(code(error)))
        throw new AssembleUsageError(
          `--out ${clip(wanted, 200)} cannot be resolved.`,
        );
      tail.unshift(relative(parent, ancestor));
      ancestor = parent;
    }
  }
  const target = join(ancestor, ...tail);
  const refuse = (why: string) =>
    new AssembleUsageError(`--out ${clip(wanted, 200)} ${why}.`);
  if (!inside(root, target)) throw refuse("must be a file inside the round");
  if (target === join(root, "bundle.json"))
    throw refuse(
      "is the bundle `designit serve --out` owns; use a file in work/",
    );
  if (
    target === join(root, ...STRUCTURED_PATH) ||
    inside(join(root, "proposals"), target)
  )
    throw refuse("would overwrite an input of the assembly");
  if ((await stat(target).catch(() => null))?.isDirectory())
    throw refuse("is a directory");
  return target;
}

/** Writes `text` to `path` through a temporary file in the same folder and a rename. */
async function writeAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = join(
    dirname(path),
    `.assemble-${process.pid}-${randomBytes(6).toString("hex")}.tmp`,
  );
  const handle = await open(temporary, "wx");
  try {
    await handle.writeFile(text, "utf8");
    await handle.sync();
  } catch (error) {
    await handle.close().catch(() => undefined);
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
  await handle.close();
  try {
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

/** The folders of `proposals/` that the structured bundle does not list, by name. */
async function unlisted(root: string, ids: Set<string>): Promise<string[]> {
  const entries = await readdir(join(root, "proposals"), {
    withFileTypes: true,
  }).catch(() => []);
  return entries
    .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
    .map((entry) => entry.name)
    .filter((name) => !ids.has(name))
    .sort();
}

/**
 * Builds, validates and writes the bundle of a round. `cwd` resolves a relative
 * `--round` and `--out`. Throws `AssembleUsageError` for a bad `--out` and
 * `AssembleError` for a round that cannot be assembled; nothing is written then.
 */
export async function assemble(
  args: AssembleArguments,
  cwd: string,
): Promise<AssembleResult> {
  const given = resolve(cwd, args.round);
  let root: string;
  try {
    root = await realpath(given);
    if (!(await stat(root)).isDirectory()) throw new Error("not a directory");
  } catch {
    throw new AssembleError(`The round directory ${given} does not exist.`);
  }
  const out = await outTarget(root, cwd, args.out);

  const problems: string[] = [];
  // The real paths of the inputs read, which `out` (also a real path) must not be.
  const inputs = new Set<string>();
  const readInput = async (names: string[]) => {
    const read = await readInside(root, names);
    if ("path" in read) inputs.add(read.path);
    return read;
  };
  const structuredLabel = STRUCTURED_PATH.join("/");
  const structuredFile = await readInput(STRUCTURED_PATH);
  if ("problem" in structuredFile)
    throw new AssembleError(`Cannot assemble: ${structuredFile.problem}.`);
  const parsed = parseJson(structuredFile.text);
  if ("failed" in parsed)
    throw new AssembleError(
      `Cannot assemble: ${structuredLabel} is not valid JSON.`,
    );
  const structured = parsed.value;
  if (!isRecord(structured) || !Array.isArray(structured.proposals))
    throw new AssembleError(
      `Cannot assemble: ${structuredLabel} is not a bundle with a proposals list.`,
    );
  const specs = structured.proposals as unknown[];
  const ids = new Set<string>();
  specs.forEach((spec, index) => {
    const id = isRecord(spec) ? spec.id : undefined;
    if (typeof id !== "string" || !PROPOSAL_ID.test(id))
      problems.push(
        `${structuredLabel}: proposals[${index}].id ${typeof id === "string" ? JSON.stringify(clip(id, 40)) : "is missing and"} is not a valid proposal id`,
      );
    else if (ids.has(id))
      problems.push(`${structuredLabel} lists the proposal "${id}" twice`);
    else ids.add(id);
  });
  if (problems.length)
    throw new AssembleError(`Cannot assemble: ${problems.join("; ")}.`);

  const free = new Map<string, Record<string, unknown>>();
  for (const id of ids) {
    const [freeFile, documentFile] = await Promise.all([
      readInput(["proposals", id, "free.json"]),
      readInput(["proposals", id, "document.html"]),
    ]);
    const freeLabel = `proposals/${id}/free.json`;
    let content: Record<string, unknown> | undefined;
    if ("problem" in freeFile) problems.push(freeFile.problem);
    else {
      const json = parseJson(freeFile.text);
      if ("failed" in json) problems.push(`${freeLabel} is not valid JSON`);
      else if (!isRecord(json.value))
        problems.push(`${freeLabel} is not a JSON object`);
      else if ("document" in json.value)
        problems.push(
          `${freeLabel} must not contain "document" (it comes from document.html)`,
        );
      else content = json.value;
    }
    let document: string | undefined;
    if ("problem" in documentFile) problems.push(documentFile.problem);
    else if (documentFile.text === "")
      problems.push(`proposals/${id}/document.html is empty`);
    else document = documentFile.text;
    if (content && document !== undefined) {
      const keys = [
        ...FREE_KEYS.filter((key) => key === "document" || key in content),
        ...Object.keys(content).filter((key) => !FREE_KEYS.includes(key)),
      ];
      free.set(
        id,
        Object.fromEntries(
          keys.map((key) => [
            key,
            key === "document" ? document : content[key],
          ]),
        ),
      );
    }
  }
  if (inputs.has(out))
    throw new AssembleUsageError(
      `--out ${clip(out, 200)} would overwrite an input of the assembly.`,
    );
  if (problems.length) {
    // The documents that are complete still get the check of the contract that
    // needs no other file, so one message names every bad file.
    for (const [id, entry] of free) {
      const checked = AdaptiveFreeSchema.safeParse(entry);
      if (!checked.success)
        for (const issue of checked.error.issues)
          if (issue.path[0] === "document")
            problems.push(`proposals/${id}/document.html: ${issue.message}`);
    }
    throw new AssembleError(`Cannot assemble: ${problems.join("; ")}.`);
  }

  // The exact text that is written: the cap is checked on these bytes, newline included.
  const text = `${JSON.stringify(
    {
      ...structured,
      proposals: specs.map((spec) => ({
        ...(spec as Record<string, unknown>),
        free: free.get((spec as { id: string }).id),
      })),
    },
    null,
    2,
  )}\n`;
  let summary: string;
  try {
    summary = bundleSummary(importAdaptiveBundle(text));
  } catch (error) {
    throw new AssembleError(
      error instanceof Error ? error.message : "Unknown error",
    );
  }
  try {
    await writeAtomic(out, text);
  } catch (error) {
    throw new AssembleError(
      `Could not write ${out} (${code(error)}); the bundle was not saved.`,
    );
  }

  const strays = await unlisted(root, ids);
  const warnings = strays.length
    ? [
        `${strays
          .slice(0, LISTED)
          .map((name) => `proposals/${clip(name)}`)
          .join(
            ", ",
          )}${strays.length > LISTED ? ` and ${strays.length - LISTED} more` : ""} ${strays.length === 1 ? "is" : "are"} not in ${structuredLabel} and ${strays.length === 1 ? "was" : "were"} ignored.`,
      ]
    : [];
  return { summary, warnings, out };
}
