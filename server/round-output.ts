import { randomBytes } from "node:crypto";
import {
  lstat,
  mkdir,
  open,
  realpath,
  rename,
  stat,
  unlink,
} from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";

/**
 * Persists a session's round (`designit serve --out <dir>`) inside the user's
 * project. Layout:
 *
 *   bundle.json                     the bundle being served now
 *   session.json                    {startedAt, version, selectedId}; no tokens or URLs
 *   history/bundle-<n>.json         the bundle that was live up to session version n
 *   chosen/<proposal-id>/proposal.json   the chosen proposal, as served
 *   chosen/<proposal-id>/tokens.json     its design tokens (DTCG-style JSON)
 *   chosen/<proposal-id>/tokens.css      the same tokens as CSS custom properties
 *   chosen/<proposal-id>/document.html   its composed free document, as served to the frame
 *
 * Every file is written to a temporary file in its own directory and renamed
 * into place, so a reader sees the old or the new content, never a prefix.
 * Nothing here receives a token: callers pass bundles, proposals and documents
 * only. After startup no failure is thrown: each one is reported through
 * `report` as one JSON line `{"warning": "..."}` and the session carries on.
 */

/** True when `child` is `parent` itself or lies below it. */
const within = (parent: string, child: string) => {
  const rel = relative(parent, child);
  return (
    rel === "" ||
    (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
  );
};

/** Same shape as the ids the bundle schema accepts; anything else never becomes a path. */
const PROPOSAL_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

const refusal = (why: string) => new Error(`Output directory ${why}.`);

/**
 * The real path the output directory has (or will have), without creating
 * anything. An existing path must be a directory (a link given by the operator
 * is followed); a missing one is judged through its nearest existing ancestor.
 * Refused when it lies inside, or contains, a protected root (the studio build
 * and the package that holds it), so a round is never saved into what the
 * session serves nor into the install.
 */
export async function resolveOutDir(
  dir: string,
  protectedRoots: string[],
): Promise<string> {
  const absolute = resolve(dir);
  const isDirectory = async (path: string) =>
    (await stat(path).catch(() => null))?.isDirectory() === true;
  let real: string;
  if (await lstat(absolute).catch(() => null)) {
    const resolved = await realpath(absolute).catch(() => null);
    if (!resolved) throw refusal("cannot be resolved");
    if (!(await isDirectory(resolved)))
      throw refusal("exists but is not a directory");
    real = resolved;
  } else {
    let ancestor = absolute;
    const rest: string[] = [];
    for (;;) {
      const parent = dirname(ancestor);
      rest.unshift(basename(ancestor));
      if (parent === ancestor) throw refusal("cannot be created");
      ancestor = parent;
      if (await lstat(ancestor).catch(() => null)) break;
    }
    const base = await realpath(ancestor).catch(() => null);
    if (!base) throw refusal("cannot be resolved");
    if (!(await isDirectory(base)))
      throw refusal("has a parent that is not a directory");
    real = join(base, ...rest);
  }
  for (const root of protectedRoots) {
    const protectedReal = await realpath(root).catch(() => root);
    if (within(protectedReal, real) || within(real, protectedReal))
      throw new Error(
        "Output directory must be outside the studio package and its build output.",
      );
  }
  return real;
}

/** Writes `text` to `path` through a temporary file in the same directory and a rename. */
export async function writeAtomic(path: string, text: string): Promise<void> {
  const temporary = join(
    dirname(path),
    `.tmp-${process.pid}-${randomBytes(6).toString("hex")}`,
  );
  const handle = await open(temporary, "wx");
  try {
    await handle.writeFile(text);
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

/** A directory below `root`, created when missing; a link or a file in its place is an error (never followed). */
async function plainDirectory(root: string, ...names: string[]) {
  let current = root;
  for (const name of names) {
    current = join(current, name);
    const entry = await lstat(current).catch(() => null);
    if (!entry) await mkdir(current);
    else if (entry.isSymbolicLink() || !entry.isDirectory())
      throw new Error(`${name} is not a plain directory`);
  }
  return current;
}

/** What a warning says about a failure: the error code or a fixed text, never a path or a stack. */
const reason = (error: unknown) =>
  (error as NodeJS.ErrnoException)?.code ??
  (error instanceof Error ? error.message : "write failed");

export interface RoundOutputOptions {
  dir: string;
  /** Directories the round must stay out of (see `resolveOutDir`). */
  protectedRoots: string[];
  /** The bundle being served, as the text to save. */
  bundle: string;
  /** Receives one JSON line (with its newline) for every failed write after startup. */
  report: (line: string) => void;
}

export interface RoundOutput {
  /**
   * A replacement was accepted: `previousBundle` goes to
   * `history/bundle-<previousVersion>.json` and `bundle` becomes `bundle.json`.
   * Call it synchronously with the state change (writes are queued in call
   * order); it resolves when written and never rejects.
   */
  replaced(change: {
    previousBundle: string;
    previousVersion: number;
    bundle: string;
    version: number;
    selectedId: string;
  }): Promise<void>;
  /**
   * A proposal was chosen: its text goes to `chosen/<id>/proposal.json`, the
   * result of `tokens` to `tokens.json` and `tokens.css`, and, when `document`
   * is given, the composed document to `document.html`. `tokens` and `document`
   * run when the write is reached; one that throws is reported and its stale
   * files from an earlier choice are removed. Same call and resolution rules as
   * `replaced`.
   */
  chosen(choice: {
    id: string;
    proposal: string;
    tokens?: (() => { tokensJson: string; css: string }) | undefined;
    document?: (() => Promise<string>) | undefined;
    version: number;
  }): Promise<void>;
  /** Resolves when every queued write has settled. */
  idle(): Promise<void>;
}

/**
 * Creates the directory when missing and writes `bundle.json` and
 * `session.json`. Failures here refuse the start (nothing is being served yet);
 * later failures are only reported.
 */
export async function openRoundOutput(
  options: RoundOutputOptions,
): Promise<RoundOutput> {
  const root = await resolveOutDir(options.dir, options.protectedRoots);
  try {
    await mkdir(root, { recursive: true });
  } catch (error) {
    throw refusal(`could not be created (${reason(error)})`);
  }
  const startedAt = new Date().toISOString();
  const session = (version: number, selectedId: string | null) =>
    `${JSON.stringify({ startedAt, version, selectedId }, null, 2)}\n`;
  try {
    await writeAtomic(join(root, "bundle.json"), options.bundle);
    await writeAtomic(join(root, "session.json"), session(0, null));
  } catch (error) {
    throw refusal(`could not be written (${reason(error)})`);
  }

  const report = (label: string, error: unknown) => {
    try {
      options.report(
        `${JSON.stringify({ warning: `Could not save ${label}: ${reason(error)}` })}\n`,
      );
    } catch {
      // Reporting must not break the session either.
    }
  };
  /** Runs one write; a failure is reported and never escapes. */
  const attempt = async (label: string, write: () => Promise<void>) => {
    try {
      await write();
      return true;
    } catch (error) {
      report(label, error);
      return false;
    }
  };
  // One write at a time, in call order: bundle.json and session.json always
  // end as the last accepted change left them.
  let tail: Promise<void> = Promise.resolve();
  const enqueue = (task: () => Promise<void>) => {
    tail = tail.then(task).catch(() => undefined);
    return tail;
  };
  const saveSession = (version: number, selectedId: string) =>
    attempt("session.json", () =>
      writeAtomic(join(root, "session.json"), session(version, selectedId)),
    );

  return {
    replaced: ({
      previousBundle,
      previousVersion,
      bundle,
      version,
      selectedId,
    }) =>
      enqueue(async () => {
        const name = `history/bundle-${previousVersion}.json`;
        await attempt(name, async () =>
          writeAtomic(
            join(await plainDirectory(root, "history"), basename(name)),
            previousBundle,
          ),
        );
        await attempt("bundle.json", () =>
          writeAtomic(join(root, "bundle.json"), bundle),
        );
        await saveSession(version, selectedId);
      }),
    chosen: ({ id, proposal, tokens, document, version }) =>
      enqueue(async () => {
        if (!PROPOSAL_ID.test(id)) {
          report("chosen proposal", new Error("the proposal id is not a slug"));
        } else {
          const label = `chosen/${id}`;
          let directory: string | undefined;
          await attempt(`${label}/proposal.json`, async () => {
            directory = await plainDirectory(root, "chosen", id);
            await writeAtomic(join(directory, "proposal.json"), proposal);
          });
          if (directory) {
            const where = directory;
            // A file from an earlier choice of this id must not outlive a
            // proposal that has none now, or one that cannot be produced.
            const stale = (name: string) =>
              unlink(join(where, name)).catch(
                (error: NodeJS.ErrnoException) => {
                  if (error.code !== "ENOENT") throw error;
                },
              );
            let exported: { tokensJson: string; css: string } | undefined;
            await attempt(`${label}/tokens.json and tokens.css`, async () => {
              try {
                exported = tokens?.();
                if (!exported) {
                  await stale("tokens.json");
                  await stale("tokens.css");
                }
              } catch (error) {
                await stale("tokens.json");
                await stale("tokens.css");
                throw error;
              }
            });
            if (exported) {
              const { tokensJson, css } = exported;
              await attempt(`${label}/tokens.json`, () =>
                writeAtomic(join(where, "tokens.json"), tokensJson),
              );
              await attempt(`${label}/tokens.css`, () =>
                writeAtomic(join(where, "tokens.css"), css),
              );
            }
            if (!document)
              await attempt(`${label}/document.html`, () =>
                stale("document.html"),
              );
            else
              await attempt(`${label}/document.html`, async () => {
                let composed: string;
                try {
                  composed = await document();
                } catch (error) {
                  await stale("document.html");
                  throw error;
                }
                await writeAtomic(join(where, "document.html"), composed);
              });
          }
        }
        await saveSession(version, id);
      }),
    idle: () => tail,
  };
}
