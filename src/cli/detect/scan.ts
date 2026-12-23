import { constants } from "node:fs";
import { open, readdir, realpath, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import type { ProjectProfile } from "../../core/project-profile";
import {
  CODE_EXTENSIONS,
  COMPONENT_DIRECTORIES,
  HTML_EXTENSIONS,
  STYLE_EXTENSIONS,
  compare,
  extensionOf,
  isConfigFile,
  isDesignTokenFile,
  isSourceFile,
  isThemeSource,
  type FileEntry,
  type FileName,
} from "./common";

/**
 * The safe part of `designit detect`: the filesystem walk, what may be opened
 * and how much is read.
 *
 *  - It never opens environment or credential files (`.env*`, `*.pem`,
 *    `*.key`, `*.p12`, `id_rsa*`, `.npmrc`, `.netrc`, any name containing
 *    `secret`, `credential`, `passw`, `api-key`, `private-key` or
 *    `service-account`), nor any dotfile or dot-directory. A name containing
 *    `token` is blocked too, except design-token sources (see
 *    `isDesignTokenFile`).
 *  - It skips node_modules, .git and build output (SKIPPED_DIRECTORIES) and
 *    generated output (a `design/` holding gentle-design / to-design output,
 *    `reports/` at the root, `playwright-report/`, `test-results/`,
 *    `storybook-static/`); the generated ones are named in `limits.notes`.
 *    Test fixtures, mocks and snapshots (`__fixtures__`, `__mocks__`,
 *    `__snapshots__`, `fixtures`, `test-fixtures`) are skipped when they sit
 *    under a test directory (`test`, `tests`, `__tests__`, `spec`, `e2e`,
 *    `cypress`) and named as `skipped:<path>`.
 *  - A symlink is used only when it is a file whose real path is inside the
 *    root (and is not itself a blocked path); symlinked directories are never
 *    entered.
 *  - Only text source, config and style files are read, and the number of
 *    files, the bytes per file and the total bytes are capped; every cap that
 *    was hit is reported in `limits`.
 */

export interface DetectOptions {
  /** Files whose content may be read (default 400). */
  maxFiles?: number;
  /** Bytes read from one file (default 256 KiB); the rest is ignored. */
  maxFileBytes?: number;
  /** Directory entries visited before the scan stops (default 20 000). */
  maxEntries?: number;
  /** Bytes read in total (default 8 MiB). */
  maxTotalBytes?: number;
}

const DEFAULTS = {
  maxFiles: 400,
  maxFileBytes: 256 * 1024,
  maxEntries: 20_000,
  maxTotalBytes: 8 * 1024 * 1024,
};
const MAX_DEPTH = 8;

const SKIPPED_DIRECTORIES = new Set([
  "node_modules",
  "dist",
  "dist-cli",
  "build",
  "coverage",
  "out",
  "vendor",
  "target",
  "tmp",
  "pods",
  "__pycache__",
  "venv",
  "bower_components",
]);

/** Raised when the root cannot be read; the command line reports it with exit code 2. */
export class DetectError extends Error {}

const BLOCKED_WORDS =
  /secret|credential|passw|private[-_.]?key|api[-_]?key|service[-_]?account/;

function blockedAnywhere(lower: string): boolean {
  return (
    lower.startsWith(".") ||
    lower.endsWith(".env") ||
    /\.(pem|key|p12|pfx|jks|keystore|ppk|asc|gpg|tfvars|kubeconfig)$/.test(
      lower,
    ) ||
    /^id_(rsa|dsa|ecdsa|ed25519)/.test(lower) ||
    BLOCKED_WORDS.test(lower) ||
    lower === "npmrc" ||
    lower === "netrc"
  );
}

/**
 * Names of files that are never opened (nor listed): environment, key and
 * credential material, and anything with "token" in its name that is not a
 * design-token source. `parents` are the directories above the file.
 */
export function isSecretName(name: string, parents: string[] = []): boolean {
  const lower = name.toLowerCase();
  if (blockedAnywhere(lower)) return true;
  return lower.includes("token") && !isDesignTokenFile(name, parents);
}

/** Directories are never entered under the same rules, except `tokens/` and `design-tokens/`. */
export function isSecretDirectory(name: string): boolean {
  const lower = name.toLowerCase();
  if (blockedAnywhere(lower)) return true;
  return (
    lower.includes("token") && lower !== "tokens" && lower !== "design-tokens"
  );
}

/** Test directories, and the fixture/mock/snapshot directories skipped when they sit under one. */
const TEST_DIRECTORIES = new Set([
  "test",
  "tests",
  "__tests__",
  "spec",
  "e2e",
  "cypress",
]);
const FIXTURE_DIRECTORIES = new Set([
  "__fixtures__",
  "__mocks__",
  "__snapshots__",
  "fixtures",
  "test-fixtures",
]);

/** Test fixtures are not the product: a fixture directory below a test directory (not one elsewhere). */
const isTestFixtureDirectory = (name: string, parents: string[]) =>
  FIXTURE_DIRECTORIES.has(name.toLowerCase()) &&
  parents.some((part) => TEST_DIRECTORIES.has(part.toLowerCase()));

/** Blocked folders that hold private data, not app routes: never named anywhere. */
const PRIVATE_STORES = new Set(["secrets", "secret", "credentials"]);

/** Whether a folder skipped for its name may be named to the person. */
export const isNamedWhenSkipped = (name: string) =>
  !name.startsWith(".") && !PRIVATE_STORES.has(name.toLowerCase());

const GENERATED_DIRECTORIES = new Set([
  "playwright-report",
  "test-results",
  "storybook-static",
]);

/** The entries visited so far, shared by the walk and the generated-output probe. */
interface Budget {
  entries: number;
  max: number;
}

/** Charges `count` entries to the budget; false (and nothing charged) when it would exceed the cap. */
const charge = (budget: Budget, count: number) => {
  if (budget.entries + count > budget.max) return false;
  budget.entries += count;
  return true;
};

/**
 * Whether `directory` holds generated output that must not drive the verdict:
 * test and report artifacts, and a `design/` folder with gentle-design /
 * to-design output (a `system.md`, or `<slug>/design.json`). The `system.md`
 * marker is checked first. Looking for `<slug>/design.json` lists the children
 * and theirs, and every entry listed is charged to the entry budget; when it
 * runs out the answer is "inconclusive", not "no": the walk must not enter the
 * folder (it stops at the cap and says so).
 */
async function isGeneratedDirectory(
  directory: string,
  name: string,
  atRoot: boolean,
  budget: Budget,
): Promise<boolean | "inconclusive"> {
  const lower = name.toLowerCase();
  if (GENERATED_DIRECTORIES.has(lower) || (atRoot && lower === "reports"))
    return true;
  if (name !== "design") return false;
  try {
    const children = await readdir(directory, { withFileTypes: true });
    if (children.some((child) => child.isFile() && child.name === "system.md"))
      return true;
    if (!charge(budget, children.length)) return "inconclusive";
    for (const child of children) {
      if (!child.isDirectory() || isSecretDirectory(child.name)) continue;
      const inner = await readdir(`${directory}${sep}${child.name}`, {
        withFileTypes: true,
      }).catch(() => []);
      if (!charge(budget, inner.length)) return "inconclusive";
      if (inner.some((entry) => entry.isFile() && entry.name === "design.json"))
        return true;
    }
  } catch {
    /* unreadable: not treated as generated */
  }
  return false;
}

interface Scan {
  files: FileEntry[];
  /** Files left out because their names look private (dotfiles aside). */
  skippedByName: FileName[];
  /** Folders never entered for the same reason (dot-directories and private stores aside). */
  skippedFolders: string[];
  directories: Set<string>;
  notes: Set<string>;
}

/** Lists the project's files without reading any of them. */
async function scan(
  realRoot: string,
  maxEntries: number,
  notes: Set<string>,
): Promise<Scan> {
  const files: FileEntry[] = [];
  const directories = new Set<string>();
  const skippedByName: FileName[] = [];
  const skippedFolders: string[] = [];
  const budget: Budget = { entries: 0, max: maxEntries };

  const insideRoot = (real: string) =>
    real === realRoot || real.startsWith(realRoot + sep);

  const walk = async (dir: string, rel: string[]): Promise<void> => {
    let children;
    try {
      children = await readdir(dir, { withFileTypes: true });
    } catch {
      if (rel.length === 0)
        throw new DetectError(`The root ${dir} could not be read.`);
      return;
    }
    children.sort((a, b) => compare(a.name, b.name));
    for (const child of children) {
      if (budget.entries >= budget.max) {
        notes.add("entries");
        return;
      }
      budget.entries += 1;
      const name = child.name;
      const path = `${dir}${sep}${name}`;
      const segments = [...rel, name];
      if (child.isDirectory()) {
        if (isSecretDirectory(name)) {
          if (isNamedWhenSkipped(name)) skippedFolders.push(segments.join("/"));
          continue;
        }
      } else if (isSecretName(name, rel)) {
        if (!name.startsWith("."))
          skippedByName.push({
            rel: segments.join("/"),
            name,
            ext: extensionOf(name),
            segments,
          });
        continue;
      }
      if (child.isSymbolicLink()) {
        // Only a file whose real path stays inside the root, and is not itself blocked.
        let real: string;
        try {
          real = await realpath(path);
        } catch {
          continue;
        }
        if (!insideRoot(real)) {
          notes.add("symlink-outside-root");
          continue;
        }
        const target = real.slice(realRoot.length + 1).split(sep);
        const targetParents = target.slice(0, -1);
        if (
          targetParents.some(
            (part) =>
              isSecretDirectory(part) ||
              SKIPPED_DIRECTORIES.has(part.toLowerCase()),
          ) ||
          isSecretName(target[target.length - 1]!, targetParents)
        )
          continue;
        let excluded = false;
        for (let at = 0; at < targetParents.length && !excluded; at += 1)
          excluded =
            Boolean(
              await isGeneratedDirectory(
                [realRoot, ...targetParents.slice(0, at + 1)].join(sep),
                targetParents[at]!,
                at === 0,
                budget,
              ),
            ) ||
            isTestFixtureDirectory(
              targetParents[at]!,
              targetParents.slice(0, at),
            );
        if (excluded) continue;
        const info = await stat(real).catch(() => null);
        if (info?.isFile())
          files.push({
            rel: segments.join("/"),
            read: real,
            name,
            ext: extensionOf(name),
            segments,
          });
        continue;
      }
      if (child.isDirectory()) {
        if (SKIPPED_DIRECTORIES.has(name.toLowerCase())) continue;
        const generated = await isGeneratedDirectory(
          path,
          name,
          rel.length === 0,
          budget,
        );
        if (generated === "inconclusive") {
          budget.entries = budget.max;
          notes.add("entries");
          continue;
        }
        if (generated) {
          notes.add(`generated:${segments.join("/")}`);
          continue;
        }
        if (isTestFixtureDirectory(name, rel)) {
          notes.add(`skipped:${segments.join("/")}`);
          continue;
        }
        if (segments.length > MAX_DEPTH) {
          notes.add("depth");
          continue;
        }
        directories.add(segments.join("/"));
        await walk(path, segments);
      } else if (child.isFile()) {
        files.push({
          rel: segments.join("/"),
          read: path,
          name,
          ext: extensionOf(name),
          segments,
        });
      }
    }
  };
  await walk(realRoot, []);
  files.sort((a, b) => compare(a.rel, b.rel));
  skippedByName.sort((a, b) => compare(a.rel, b.rel));
  return { files, skippedByName, skippedFolders, directories, notes };
}

/** Reads bounded text from regular files, counting everything it reads. */
export class Reader {
  filesRead = 0;
  bytesRead = 0;
  private cache = new Map<string, string | null>();
  private cut = 0;
  constructor(
    readonly maxFiles: number,
    readonly maxFileBytes: number,
    private maxTotalBytes: number,
    private notes: Set<string>,
    private realRoot: string,
  ) {}

  async text(file: FileEntry): Promise<string | null> {
    if (this.cache.has(file.rel)) return this.cache.get(file.rel) ?? null;
    if (this.filesRead >= this.maxFiles) {
      this.notes.add("file-count");
      return null;
    }
    if (this.bytesRead >= this.maxTotalBytes) {
      this.notes.add("bytes");
      return null;
    }
    let result: string | null = null;
    try {
      const flags =
        constants.O_RDONLY |
        (constants.O_NOFOLLOW ?? 0) |
        (constants.O_NONBLOCK ?? 0);
      const handle = await open(file.read, flags);
      try {
        const info = await handle.stat();
        // Containment at open time: an ancestor swapped for a symlink after the
        // enumeration is followed by open(), so check what was really opened.
        const real = await realpath(file.read);
        const onDisk = await stat(real);
        const inside = real.startsWith(this.realRoot + sep);
        if (!inside || onDisk.dev !== info.dev || onDisk.ino !== info.ino) {
          this.notes.add("symlink-outside-root");
        } else if (info.isFile()) {
          const wanted = Math.min(
            info.size,
            this.maxFileBytes,
            this.maxTotalBytes - this.bytesRead,
          );
          const buffer = Buffer.alloc(wanted);
          let filled = 0;
          while (filled < wanted) {
            const { bytesRead } = await handle.read(
              buffer,
              filled,
              wanted - filled,
              filled,
            );
            if (bytesRead === 0) break;
            filled += bytesRead;
          }
          this.filesRead += 1;
          this.bytesRead += filled;
          if (info.size > filled) {
            this.cut += 1;
            if (this.cut <= 20) this.notes.add(`file:${file.rel}`);
            else this.notes.add("more-files-truncated");
          }
          const bytes = buffer.subarray(0, filled);
          result = bytes.includes(0) ? null : bytes.toString("utf8");
        }
      } finally {
        await handle.close();
      }
    } catch {
      result = null;
    }
    this.cache.set(file.rel, result);
    return result;
  }
}

/** Which files are worth reading, most informative first (undefined: never read). */
export function readPriority(file: FileEntry): number | undefined {
  const lower = file.name.toLowerCase();
  const depth = file.segments.length;
  if (
    (lower === "package.json" && depth <= 4) ||
    (depth === 1 &&
      (lower === "pubspec.yaml" ||
        lower === "app.json" ||
        lower === "components.json" ||
        lower === "ionic.config.json" ||
        /^capacitor\.config\./.test(lower)))
  )
    return 0;
  if (/^tailwind\.config\./.test(lower)) return 1;
  if (isThemeSource(file)) return 1;
  if (file.ext === ".json" || file.ext === ".yaml" || file.ext === ".yml")
    return undefined;
  if (
    CODE_EXTENSIONS.has(file.ext) &&
    isSourceFile(file) &&
    depth <= 4 &&
    /(router|routes|routing|navigation|navigator)|^(app|main|root)\.|^app\.routes|^app-routing/i.test(
      lower,
    )
  )
    return 2;
  if (STYLE_EXTENSIONS.has(file.ext) && !/\.min\./.test(lower)) return 3;
  if (HTML_EXTENSIONS.has(file.ext) && depth <= 4) return 4;
  if (!isSourceFile(file) || isConfigFile(file) || /\.min\./.test(lower))
    return undefined;
  if (file.segments.some((part) => COMPONENT_DIRECTORIES.has(part))) return 5;
  return 6;
}

/** Notes that mean a cap cut something (the others only name what was skipped on purpose). */
const isCutNote = (note: string) =>
  note === "file-count" ||
  note === "bytes" ||
  note === "entries" ||
  note === "depth" ||
  note === "more-files-truncated" ||
  note.startsWith("file:");

/** The project as the analyzers see it: its files, the text read from them and what was cut. */
export interface Project {
  realRoot: string;
  files: FileEntry[];
  skippedByName: FileName[];
  skippedFolders: string[];
  directories: Set<string>;
  byRel: Map<string, FileEntry>;
  /** Content read, by relative path. */
  texts: Map<string, string>;
  /** The files in `texts`, sorted by path. */
  readFiles: FileEntry[];
  notes: Set<string>;
  reader: Reader;
}

/** Resolves the root, lists the project without reading it, then reads the most informative files within the caps. */
export async function loadProject(
  rootInput: string,
  options: DetectOptions = {},
): Promise<Project> {
  const maxFiles = Math.max(1, options.maxFiles ?? DEFAULTS.maxFiles);
  const maxFileBytes = Math.max(
    1,
    options.maxFileBytes ?? DEFAULTS.maxFileBytes,
  );
  const maxEntries = options.maxEntries ?? DEFAULTS.maxEntries;
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULTS.maxTotalBytes;

  const requested = resolve(rootInput);
  let realRoot: string;
  try {
    realRoot = await realpath(requested);
    if (!(await stat(realRoot)).isDirectory())
      throw new DetectError(`The root ${requested} is not a directory.`);
  } catch (error) {
    if (error instanceof DetectError) throw error;
    throw new DetectError(
      `The root ${requested} does not exist or cannot be read.`,
    );
  }

  const notes = new Set<string>();
  const { files, skippedByName, skippedFolders, directories } = await scan(
    realRoot,
    maxEntries,
    notes,
  );
  const reader = new Reader(
    maxFiles,
    maxFileBytes,
    maxTotalBytes,
    notes,
    realRoot,
  );

  const plan = files
    .map((file) => ({ file, rank: readPriority(file) }))
    .filter(
      (item): item is { file: FileEntry; rank: number } =>
        item.rank !== undefined,
    )
    .sort((a, b) => a.rank - b.rank || compare(a.file.rel, b.file.rel));

  const texts = new Map<string, string>();
  for (const { file } of plan) {
    const text = await reader.text(file);
    if (text !== null) texts.set(file.rel, text);
    if (notes.has("file-count") || notes.has("bytes")) break;
  }
  const byRel = new Map(files.map((file) => [file.rel, file]));
  const readFiles = [...texts.keys()]
    .sort(compare)
    .map((rel) => byRel.get(rel)!);

  return {
    realRoot,
    files,
    skippedByName,
    skippedFolders,
    directories,
    byRel,
    texts,
    readFiles,
    notes,
    reader,
  };
}

/** The `limits` block of the profile. */
export function limitsOf(project: Project): ProjectProfile["limits"] {
  const { reader, notes } = project;
  return {
    filesRead: reader.filesRead,
    bytesRead: reader.bytesRead,
    maxFiles: reader.maxFiles,
    maxFileBytes: reader.maxFileBytes,
    truncated: [...notes].some(isCutNote),
    notes: [...notes].sort(compare).slice(0, 30),
  };
}
