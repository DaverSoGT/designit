import type { Stats } from "node:fs";
import { lstat, readdir, realpath, stat } from "node:fs/promises";
import { join, sep } from "node:path";
import type { ImplementedDesign } from "../../core/component-registry";
import { compare } from "../detect/common";
import { isNamedWhenSkipped, isSecretDirectory } from "../detect/scan";
import { openUnfollowed, sameEntry } from "./target";

/**
 * The implemented artboards `<root>/design/<slug>/handoffs.json` records
 * (gentle-design writes the file: `{handoffs: {"<artboard>.html": {status}}}`).
 * It is untrusted input: only a regular file in a real folder is read, up to a
 * size cap, and anything that does not have the expected shape is named and
 * ignored. A folder the scan would skip for its name is never looked into.
 * `unchecked` says why the record may be incomplete: then nothing is implied.
 */

const MAX_HANDOFFS_BYTES = 256 * 1024;
const MAX_DESIGNS = 200;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const ARTBOARD = /^[^/\\\p{Cc}]{1,195}\.html$/u;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isMissing = (error: unknown) =>
  (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";

/** The implemented artboard names of one file's text; undefined when it cannot be trusted. */
function implementedOf(text: string): string[] | undefined {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(data) || !isRecord(data.handoffs)) return undefined;
  const entries = Object.entries(data.handoffs);
  const valid = ([, item]: [string, unknown]) =>
    isRecord(item) && typeof item.status === "string";
  if (!entries.every(valid)) return undefined;
  const artboards = entries
    .filter(([, item]) => (item as { status: string }).status === "implemented")
    .map(([name]) => name);
  return artboards.every((name) => ARTBOARD.test(name)) ? artboards : undefined;
}

/** What one folder records: its artboards, or why they are not known. */
async function recordIn(
  design: string,
  folder: string,
): Promise<string[] | "ignored" | "unread"> {
  const path = join(folder, "handoffs.json");
  let listed: Stats | undefined;
  try {
    listed = await lstat(folder);
    if (!listed.isDirectory()) return "unread";
    if (!(await lstat(path)).isFile()) return "ignored";
    const { handle, info } = await openUnfollowed(path);
    try {
      // Nothing is read unless the handle is that file, in that folder, in design/.
      const real = await realpath(path);
      // Ignoring case: a case-insensitive filesystem may spell design/ another way.
      if (
        !sameEntry(await lstat(folder), listed) ||
        !real.toLowerCase().startsWith(`${design}${sep}`.toLowerCase()) ||
        !sameEntry(await lstat(real), info)
      )
        return "unread";
      if (!info.isFile() || info.size > MAX_HANDOFFS_BYTES) return "ignored";
      return implementedOf(await handle.readFile("utf8")) ?? "ignored";
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (!isMissing(error) || !listed) return "unread";
    // "No record" only holds if the folder is still the same one.
    const now = await lstat(folder).catch(() => undefined);
    return sameEntry(now, listed) ? [] : "unread";
  }
}

export interface Handoffs {
  implemented: ImplementedDesign[];
  notes: string[];
  /** Folders not looked into because of their names, to list with the scan's. */
  skippedFolders: string[];
  /** Why not every design folder was checked; empty when all were. */
  unchecked: string[];
  /** True when a cap or a read error left something out. */
  truncated: boolean;
}

/** `design` must already be known not to be a symlink. */
export async function readHandoffs(design: string): Promise<Handoffs> {
  const implemented: ImplementedDesign[] = [];
  const notes: string[] = [];
  const skippedFolders: string[] = [];
  const unchecked = new Set<string>();
  let truncated = false;
  const cut = (why: string) => {
    truncated = true;
    unchecked.add(why);
  };
  const entries = await readdir(design, { withFileTypes: true }).catch(
    (error) => {
      if (!isMissing(error)) cut("design/ could not be listed");
      return [];
    },
  );
  const slugs: string[] = [];
  for (const entry of [...entries].sort((a, b) => compare(a.name, b.name))) {
    const { name } = entry;
    const linked = entry.isSymbolicLink();
    // Left by a run that was killed: named for a person, never deleted.
    if (name.startsWith(".components-")) notes.push(`leftover:design/${name}`);
    if (!linked && !entry.isDirectory()) continue;
    // The name decides first: a private-looking entry is not even looked up.
    if (isSecretDirectory(name)) {
      if (!linked && isNamedWhenSkipped(name))
        skippedFolders.push(`design/${name}`);
      // A hidden folder is not a design; any other may be one.
      if (!name.startsWith("."))
        unchecked.add("a design folder was not opened because of its name");
    } else if (linked) {
      const target = await stat(join(design, name)).catch((error) => {
        if (!isMissing(error)) cut("a symlink in design/ could not be read");
        return undefined;
      });
      if (target?.isDirectory()) unchecked.add("a design folder is a symlink");
    } else if (SLUG.test(name)) slugs.push(name);
    else
      unchecked.add("a folder in design/ has a name that is not a design slug");
  }
  if (slugs.length > MAX_DESIGNS) {
    notes.push("handoffs-ignored:too-many-designs");
    cut(`there are more than ${MAX_DESIGNS} design folders`);
  }
  for (const slug of slugs.slice(0, MAX_DESIGNS)) {
    const record = await recordIn(design, join(design, slug));
    const file = `design/${slug}/handoffs.json`;
    if (record === "ignored") {
      notes.push(`handoffs-ignored:${file}`);
      unchecked.add("a handoffs.json was ignored");
    } else if (record === "unread") {
      notes.push(`handoffs-unread:${file}`);
      cut("a handoffs.json could not be read");
    } else for (const artboard of record) implemented.push({ slug, artboard });
  }
  return {
    implemented,
    notes,
    skippedFolders,
    unchecked: [...unchecked],
    truncated,
  };
}
