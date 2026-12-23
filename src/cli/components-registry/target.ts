import { createHash, randomBytes } from "node:crypto";
import { constants, type Stats } from "node:fs";
import {
  link,
  lstat,
  mkdir,
  open,
  readlink,
  realpath,
  rename,
  rmdir,
  stat,
  symlink,
  unlink,
  type FileHandle,
} from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import {
  ComponentRegistrySchema,
  type ComponentRegistry,
} from "../../core/component-registry";

/**
 * The one file `designit components` writes, `<root>/design/components.json`.
 * It is written only when `design/` and the file are real (no symlinks, so the
 * path cannot resolve outside the root), the root and `design/` are still the
 * folders that were checked, and an existing file is an untouched output of the
 * command (full schema and content digest; formatting does not count). Nothing is ever
 * renamed over it: an existing file is moved aside and checked there, and the
 * new one gets the name with `link()`, which never replaces an entry.
 */

export const REGISTRY_PATH = "design/components.json";
const NAME = "components.json";
const MAX_EXISTING_BYTES = 16 * 1024 * 1024;
/** What `link()` fails with on a filesystem without hard links. */
const NO_HARD_LINKS = new Set(["ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EPERM"]);

/** Raised for a destination that must not be written; reported with exit code 1. */
export class ComponentsError extends Error {}

const code = (error: unknown) =>
  (error as NodeJS.ErrnoException | undefined)?.code ?? "error";

async function entryOf(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (code(error) === "ENOENT") return undefined;
    throw new ComponentsError(`Could not inspect ${path} (${code(error)}).`);
  }
}

export const contentDigest = (content: object) =>
  createHash("sha256").update(JSON.stringify(content)).digest("hex");

export const sameEntry = (a: Stats | undefined, b: Stats) =>
  a?.dev === b.dev && a.ino === b.ino;

/**
 * Whether the opened handle (`info`) is the entry at `path`, with `folder`
 * still the one that was checked and the real path below `home`.
 */
export async function isHeldEntry(
  folder: string,
  checked: Stats,
  home: string | undefined,
  path: string,
  info: Stats,
) {
  const real = await realpath(path);
  return (
    sameEntry(await lstat(folder), checked) &&
    real.startsWith(`${home}${sep}`) &&
    sameEntry(await lstat(real), info)
  );
}

const changed = (folder: string) =>
  new ComponentsError(
    `${folder} changed after it was checked; nothing was written.`,
  );

/** Opens without following a symlink or waiting on a pipe; check `info` before reading. */
export async function openUnfollowed(path: string) {
  const handle = await open(
    path,
    constants.O_RDONLY |
      (constants.O_NOFOLLOW ?? 0) |
      (constants.O_NONBLOCK ?? 0),
  );
  const info = await handle.stat().catch(async (error) => {
    await handle.close();
    throw error;
  });
  return { handle, info };
}

/** The text of the handle; undefined past `max` bytes, whatever fstat said. */
export async function readAtMost(handle: FileHandle, max: number) {
  const chunks: Buffer[] = [];
  let total = 0;
  while (total <= max) {
    const chunk = Buffer.alloc(Math.min(64 * 1024, max + 1 - total));
    const { bytesRead } = await handle.read(chunk, 0, chunk.length, total);
    if (!bytesRead) return Buffer.concat(chunks).toString("utf8");
    chunks.push(chunk.subarray(0, bytesRead));
    total += bytesRead;
  }
  return undefined;
}

/** The object members written in a JSON text: parsing hides a duplicated one. */
const members = (json: string) =>
  [...json.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"(\s*:)?/g)].filter(
    ([, colon]) => colon,
  ).length;

const isOurs = (text: string) => {
  try {
    const data: unknown = JSON.parse(text);
    if (!ComponentRegistrySchema.safeParse(data).success) return false;
    const { digest, ...content } = data as ComponentRegistry;
    return (
      digest === contentDigest(content) &&
      members(text) === members(JSON.stringify(data))
    );
  } catch {
    return false;
  }
};

/**
 * The output at `path`, or undefined when free; throws unless it is an untouched
 * one. `held` confirms what was opened before a byte of it is read.
 */
async function checkFile(
  path: string,
  file: string,
  held?: (info: Stats) => Promise<boolean>,
) {
  const linked = `${file} is a symlink; nothing was written.`;
  const existing = await entryOf(path);
  if (!existing) return undefined;
  if (existing.isSymbolicLink()) throw new ComponentsError(linked);
  const unreadable = (error: unknown) =>
    new ComponentsError(
      code(error) === "ELOOP"
        ? linked
        : `Could not read ${file} (${code(error)}); nothing was written.`,
    );
  const { handle, info } = await openUnfollowed(path).catch((error) => {
    throw unreadable(error);
  });
  try {
    if (!info.isFile())
      throw new ComponentsError(
        `${file} is not a regular file; nothing was written.`,
      );
    if (held && !(await held(info).catch(() => false)))
      throw changed(dirname(path));
    const text = await readAtMost(handle, MAX_EXISTING_BYTES).catch((error) => {
      throw unreadable(error);
    });
    if (text === undefined || !isOurs(text))
      throw new ComponentsError(
        `${file} was not written by designit components, or was edited since; move it aside first. Nothing was written.`,
      );
    return { info, text };
  } finally {
    await handle.close();
  }
}

/** Throws unless the file may be written. `root` is a resolved path. */
export async function checkTarget(root: string) {
  const design = join(root, "design");
  const file = join(design, NAME);
  const folder = await entryOf(design);
  if (folder?.isSymbolicLink())
    throw new ComponentsError(`${design} is a symlink; nothing was written.`);
  if (folder && !folder.isDirectory())
    throw new ComponentsError(
      `${design} is not a folder; nothing was written.`,
    );
  if (folder) {
    const home = await realpath(design).catch(() => undefined);
    await checkFile(file, file, (info) =>
      isHeldEntry(design, folder, home, file, info),
    );
  }
  return { root, design, file, folder };
}

/** `folder` is the identity of `design/`, undefined when there was none. */
export type Target = Awaited<ReturnType<typeof checkTarget>>;

/** `link()` with the failures a person can act on said in words. */
async function hardLink(from: string, to: string, file: string) {
  try {
    await link(from, to);
  } catch (error) {
    if (code(error) === "EEXIST")
      throw new ComponentsError(
        `${file} appeared after it was checked; it was not replaced.`,
      );
    if (!NO_HARD_LINKS.has(code(error))) throw error;
    throw new ComponentsError(
      `${file} was not written: its filesystem does not support hard links (${code(error)}), which are needed to never overwrite a file.`,
    );
  }
}

/** Gives the name back to the entry moved aside, without overwriting anything. */
async function putBack(aside: string) {
  const moved = await lstat(aside);
  // `link()` follows a symlink on macOS, so a symlink is made again instead.
  if (moved.isSymbolicLink()) await symlink(await readlink(aside), NAME);
  // A folder cannot be linked; renaming it can only replace an empty one.
  else if (moved.isDirectory()) return rename(aside, NAME);
  else await link(aside, NAME);
  await unlink(aside);
}

/** The new file is never readable by more people than the one it replaces. */
async function keepAccess(handle: FileHandle, { uid, gid, mode }: Stats) {
  let kept = mode & 0o777;
  await handle.chown(uid, gid).catch(() =>
    // Only root can give a file away; keeping the group may still work.
    handle.chown(-1, gid).catch(() => {
      // Another group owns it: no group bits, and others get no more than the old group.
      kept &= 0o700 | ((kept >> 3) & 0o7);
    }),
  );
  await handle.chmod(kept);
}

/** Moves the previous output aside, checks what was really moved and publishes. */
async function replace(
  temporary: string,
  handle: FileHandle,
  design: string,
  file: string,
) {
  const aside = temporary.replace(/tmp$/, "previous");
  await rename(NAME, aside);
  let moved;
  try {
    moved = (await checkFile(aside, file))!;
    await keepAccess(handle, moved.info);
    await hardLink(temporary, NAME, file);
  } catch (error) {
    await putBack(aside).catch(() => {
      const why =
        error instanceof ComponentsError
          ? error.message
          : `Could not write ${file} (${code(error)}).`;
      throw new ComponentsError(
        `${why} The entry moved aside could not be put back without replacing another; it is kept as ${join(design, aside)}.`,
      );
    });
    throw error;
  }
  // An editor that still held the old file open may have written to it since.
  const now = await checkFile(aside, file).catch(() => undefined);
  if (now?.text !== moved.text)
    throw new ComponentsError(
      `${file} was written, but the previous one changed while it was replaced; that one is kept as ${join(design, aside)}.`,
    );
  await unlink(aside).catch(() => undefined);
}

let turn: Promise<unknown> = Promise.resolve();
let outside: string | undefined;

/** The caller's working directory, also while a write has changed it. */
export const callerDirectory = () => outside ?? process.cwd();

/** The working directory is one per process: one task changes it at a time. */
function oneAtATime(task: () => Promise<void>) {
  const run = turn.then(async () => {
    const home = (outside = process.cwd());
    try {
      await task();
    } finally {
      outside = undefined;
      process.chdir(home);
    }
  });
  turn = run.catch(() => undefined);
  return run;
}

/** Writes through a temporary file, by names relative to the verified design/. */
async function publish({ design, file }: Target, checked: Stats, text: string) {
  const temporary = `.components-${process.pid}-${randomBytes(6).toString("hex")}.tmp`;
  const probe = `${temporary}.link`;
  let handle: FileHandle | undefined;
  try {
    const held = await stat(".");
    if (!sameEntry(held, checked) || !sameEntry(await entryOf(design), checked))
      throw changed(design);
    const existing = await checkFile(NAME, file);
    // Private until it takes the mode of the file it replaces.
    handle = await open(temporary, "wx", existing ? 0o600 : 0o666);
    await handle.writeFile(text, "utf8");
    await handle.sync();
    const written = await handle.stat();
    if (!existing) await hardLink(temporary, NAME, file);
    else {
      // Find a filesystem without hard links before anything is moved.
      await hardLink(temporary, probe, file);
      await unlink(probe);
      await replace(temporary, handle, design, file);
    }
    // The names above are relative: the folder written in may no longer be design/.
    if (
      !sameEntry(await entryOf(design), held) ||
      !sameEntry(await entryOf(file), written)
    ) {
      const at = await realpath(".").catch(() => "a removed folder");
      throw new ComponentsError(
        `${file} does not lead to the file just written: it or ${design} was renamed or replaced meanwhile. The folder written in is now ${at}.`,
      );
    }
  } finally {
    await handle?.close().catch(() => undefined);
    await unlink(temporary).catch(() => undefined);
    await unlink(probe).catch(() => undefined);
  }
}

/**
 * Node has no openat: the checked root, then `design/`, are entered and used by
 * relative names, so a later swap of either cannot redirect the write.
 */
async function writeInside(target: Target, root: Stats, text: string) {
  const { design, folder } = target;
  process.chdir(target.root);
  if (!sameEntry(await stat("."), root)) throw changed(target.root);
  let created: Stats | undefined;
  if (!folder) {
    await mkdir("design").catch((error) => {
      throw code(error) === "EEXIST" ? changed(design) : error;
    });
    created = await lstat("design");
  }
  let entered = false;
  try {
    process.chdir("design");
    entered = true;
    await publish(target, (folder ?? created)!, text);
  } catch (error) {
    if (created) {
      if (entered) process.chdir("..");
      // rmdir() only removes an empty folder.
      if (sameEntry(await entryOf("design"), created))
        await rmdir("design").catch(() => undefined);
    }
    throw error;
  }
}

/**
 * Writes the file into the `design/` that `checkTarget()` found, or creates it.
 * `root` is the identity of the project folder the scan started in.
 */
export async function writeTarget(
  target: Target,
  root: Stats,
  text: string,
): Promise<string> {
  try {
    await oneAtATime(() => writeInside(target, root, text));
  } catch (error) {
    if (error instanceof ComponentsError) throw error;
    throw new ComponentsError(
      `Could not write ${target.file} (${code(error)}).`,
    );
  }
  return target.file;
}
