import { randomBytes } from "node:crypto";
import {
  lstat,
  mkdir,
  open,
  readFile,
  rename,
  rmdir,
  stat,
  unlink,
} from "node:fs/promises";
import { join, resolve } from "node:path";

/**
 * `designit to-design`: hands the proposal chosen in a round (`serve --out`)
 * to gentle-design as a design `<root>/design/<slug>/` with one artboard.
 *
 *   01-<id>.html            the chosen document.html, byte for byte
 *   design.json             {title, brief, feature?, artboards: [{file, title, tradeoff, width, height}]}
 *   designit-tokens.json    the proposal's tokens (kept for the starter-system proposal)
 *   designit-tokens.css     the same tokens as CSS custom properties
 *
 * Everything is read and checked before anything is written. The slug
 * directory is created exclusively (an existing one is refused, so a design is
 * never overwritten and two concurrent runs cannot interleave); each file is
 * written to a temporary file and renamed into place, `design.json` last.
 */

export const TO_DESIGN_USAGE =
  "designit to-design --from <round dir> --slug <slug> [--root <dir>] [--feature <path>] [--height <px>]";

/** Raised for bad arguments; the command line reports it with exit code 2. */
export class ToDesignUsageError extends Error {}
/** Raised for a bad round, slug or destination; the command line reports it with exit code 1. */
export class ToDesignError extends Error {}

export const ARTBOARD_WIDTH = 1440;
export const DEFAULT_ARTBOARD_HEIGHT = 900;
const MAX_HEIGHT = 10_000;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_SLUG_LENGTH = 64;
/** Same shape as the proposal ids the round layout accepts; anything else never becomes a path. */
const PROPOSAL_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

export interface ToDesignArguments {
  from: string;
  slug: string;
  root?: string;
  feature?: string;
  height: number;
}

export function parseToDesignArguments(args: string[]): ToDesignArguments {
  const options = new Map<string, string>();
  const known = ["--from", "--slug", "--root", "--feature", "--height"];
  for (let at = 0; at < args.length; at += 2) {
    const flag = args[at]!;
    const value = args[at + 1];
    if (!known.includes(flag) || options.has(flag))
      throw new ToDesignUsageError(TO_DESIGN_USAGE);
    // A missing or empty value, or the next option standing in for it, is a usage error.
    if (!value || value.startsWith("--"))
      throw new ToDesignUsageError(TO_DESIGN_USAGE);
    options.set(flag, value);
  }
  const from = options.get("--from");
  const slug = options.get("--slug");
  if (!from || !slug) throw new ToDesignUsageError(TO_DESIGN_USAGE);
  let height = DEFAULT_ARTBOARD_HEIGHT;
  const rawHeight = options.get("--height");
  if (rawHeight !== undefined) {
    if (!/^[1-9][0-9]*$/.test(rawHeight) || Number(rawHeight) > MAX_HEIGHT)
      throw new ToDesignUsageError(TO_DESIGN_USAGE);
    height = Number(rawHeight);
  }
  return {
    from,
    slug,
    root: options.get("--root"),
    feature: options.get("--feature"),
    height,
  };
}

export interface ToDesignResult {
  slug: string;
  dir: string;
  artboard: string;
  designJson: string;
  tokens: { json: string; css: string };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

/** A regular file's bytes, or a clear error naming it. */
async function readRoundFile(round: string, ...names: string[]) {
  const label = names.join("/");
  const path = join(round, ...names);
  const entry = await lstat(path).catch(() => null);
  if (!entry || !entry.isFile())
    throw new ToDesignError(
      `The round has no ${label} (${entry ? "not a regular file" : "missing"}).`,
    );
  try {
    return await readFile(path);
  } catch {
    throw new ToDesignError(`The round's ${label} could not be read.`);
  }
}

async function readRoundJson(round: string, ...names: string[]) {
  const bytes = await readRoundFile(round, ...names);
  try {
    return JSON.parse(bytes.toString("utf8")) as unknown;
  } catch {
    throw new ToDesignError(
      `The round's ${names.join("/")} is not valid JSON.`,
    );
  }
}

/** Writes `bytes` to `path` through a temporary file in the same directory and a rename. */
async function writeAtomic(path: string, bytes: Uint8Array): Promise<void> {
  const temporary = `${path}.tmp-${process.pid}-${randomBytes(6).toString("hex")}`;
  const handle = await open(temporary, "wx");
  try {
    await handle.writeFile(bytes);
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

/**
 * Creates `<root>/design/<slug>/` and writes the design. `cwd` resolves a
 * relative `--root` and `--from`. Throws `ToDesignError` (nothing is left behind
 * that this run created, except what was already on disk) or a usage error.
 */
export async function toDesign(
  args: ToDesignArguments,
  cwd: string,
): Promise<ToDesignResult> {
  const { slug } = args;
  if (!SLUG.test(slug) || slug.length > MAX_SLUG_LENGTH)
    throw new ToDesignError(
      `The slug "${slug.slice(0, 80)}" is not kebab-case: lowercase letters and digits separated by single hyphens, at most ${MAX_SLUG_LENGTH} characters.`,
    );
  const round = resolve(cwd, args.from);
  const root = resolve(cwd, args.root ?? ".");

  // 1. Read and check the whole round before touching the destination.
  if (!(await stat(round).catch(() => null))?.isDirectory())
    throw new ToDesignError(`The round directory ${round} does not exist.`);
  const session = await readRoundJson(round, "session.json");
  const selectedId = isRecord(session) ? session.selectedId : undefined;
  if (selectedId === null || selectedId === undefined)
    throw new ToDesignError(
      "No proposal was chosen in this round (session.json has no selectedId): choose one in the preview first.",
    );
  if (typeof selectedId !== "string" || !PROPOSAL_ID.test(selectedId))
    throw new ToDesignError(
      "The proposal id in session.json is not a valid proposal id.",
    );
  const proposal = await readRoundJson(
    round,
    "chosen",
    selectedId,
    "proposal.json",
  );
  if (!isRecord(proposal) || proposal.id !== selectedId || !text(proposal.name))
    throw new ToDesignError(
      `chosen/${selectedId}/proposal.json is not the chosen proposal "${selectedId}".`,
    );
  const document = await readRoundFile(
    round,
    "chosen",
    selectedId,
    "document.html",
  );
  const tokensJson = await readRoundFile(
    round,
    "chosen",
    selectedId,
    "tokens.json",
  );
  const tokensCss = await readRoundFile(
    round,
    "chosen",
    selectedId,
    "tokens.css",
  );
  const bundle = await readRoundJson(round, "bundle.json");
  const context =
    isRecord(bundle) && isRecord(bundle.brief) && isRecord(bundle.brief.context)
      ? bundle.brief.context
      : undefined;
  if (!context)
    throw new ToDesignError("The round's bundle.json has no brief.");

  const goals = Array.isArray(context.successGoals)
    ? context.successGoals.filter(text).join(" ")
    : "";
  const brief = text(context.description)
    ? context.description
    : goals || (text(proposal.rationale) ? proposal.rationale : "");
  if (!brief)
    throw new ToDesignError(
      "The brief in bundle.json has no description or goals to use as the design brief.",
    );
  const tradeoff = text(proposal.tradeoff)
    ? proposal.tradeoff
    : text(proposal.rationale)
      ? proposal.rationale
      : undefined;
  if (!tradeoff)
    throw new ToDesignError(
      `chosen/${selectedId}/proposal.json has neither a tradeoff nor a rationale.`,
    );

  const file = `01-${selectedId}.html`;
  const design = {
    title: text(context.projectName) ? context.projectName : proposal.name,
    brief,
    ...(args.feature !== undefined && { feature: args.feature }),
    artboards: [
      {
        file,
        title: proposal.name,
        tradeoff,
        width: ARTBOARD_WIDTH,
        height: args.height,
      },
    ],
  };

  // 2. Create the destination exclusively, then write into it.
  if (!(await stat(root).catch(() => null))?.isDirectory())
    throw new ToDesignError(`The root ${root} is not an existing directory.`);
  const designs = join(root, "design");
  try {
    await mkdir(designs);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST")
      throw new ToDesignError(
        `Could not create ${designs} (${(error as NodeJS.ErrnoException).code ?? "failed"}).`,
      );
    if (!(await stat(designs).catch(() => null))?.isDirectory())
      throw new ToDesignError(`${designs} exists and is not a directory.`);
  }
  const dir = join(designs, slug);
  try {
    await mkdir(dir);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    throw new ToDesignError(
      code === "EEXIST"
        ? `The design "${slug}" already exists (${dir}); choose another slug. Nothing was changed.`
        : `Could not create ${dir} (${code ?? "failed"}).`,
    );
  }
  const written: string[] = [];
  const put = async (name: string, bytes: Uint8Array) => {
    const path = join(dir, name);
    await writeAtomic(path, bytes);
    written.push(path);
    return path;
  };
  try {
    const artboard = await put(file, document);
    const json = await put("designit-tokens.json", tokensJson);
    const css = await put("designit-tokens.css", tokensCss);
    const designJson = await put(
      "design.json",
      Buffer.from(`${JSON.stringify(design, null, 2)}\n`, "utf8"),
    );
    return { slug, dir, artboard, designJson, tokens: { json, css } };
  } catch (error) {
    // Undo only what this run created in the directory it created.
    for (const path of written) await unlink(path).catch(() => undefined);
    await rmdir(dir).catch(() => undefined);
    throw new ToDesignError(
      `Could not write the design (${(error as NodeJS.ErrnoException).code ?? "write failed"}).`,
    );
  }
}
