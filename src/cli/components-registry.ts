import {
  COMPONENT_REGISTRY_MARKER,
  COMPONENT_REGISTRY_VERSION,
  ComponentRegistrySchema,
  type ComponentRegistry,
  type RegisteredComponent,
} from "../core/component-registry";
import { COMPONENT_KINDS } from "../core/project-profile";
import { readHandoffs } from "./components-registry/handoffs";
import { hasMarkup } from "./components-registry/markup";
import { findPatterns } from "./components-registry/patterns";
import {
  checkTarget,
  contentDigest,
  writeTarget,
} from "./components-registry/target";
import {
  HTML_EXTENSIONS,
  clip,
  compare,
  isSourceFile,
  type FileEntry,
  type FileName,
} from "./detect/common";
import { analyzeComponents } from "./detect/components";
import { analyzeManifest } from "./detect/manifest";
import {
  limitsOf,
  loadProject,
  type DetectOptions,
  type Project,
} from "./detect/scan";

/**
 * `designit components [--root <dir>]`: reads a project with detect's safe scan
 * and writes `<root>/design/components.json`, the registry of its components
 * (every component detect finds, one entry per project file) and of the raw
 * markup that is not a component yet. It writes that file and nothing else.
 *
 *   components-registry/markup    the tags of a file that are really markup
 *   components-registry/patterns  which tags count, grouped
 *   components-registry/handoffs  the implemented gentle-design artboard
 *   components-registry/target    what may be replaced, and the atomic write
 */

export const COMPONENTS_USAGE = "designit components [--root <dir>]";
export { ComponentsError } from "./components-registry/target";

/** Raised for bad arguments; the command line reports it with exit code 2. */
export class ComponentsUsageError extends Error {}

export function parseComponentsArguments(args: string[]): { root?: string } {
  const [flag, value, ...extra] = args;
  if (flag === undefined) return {};
  if (flag !== "--root" || !value || value.startsWith("--") || extra.length)
    throw new ComponentsUsageError(COMPONENTS_USAGE);
  return { root: value };
}

const MAX_COMPONENTS = 1000;
const LISTED_UNREAD = 10;
const LISTED_SKIPPED = 5;
const TEST_DIRECTORIES = new Set([
  "test",
  "tests",
  "__tests__",
  "spec",
  "e2e",
  "cypress",
]);

const EXAMPLE_PAGE = /\.(test|spec|stories|story)\.html?$/i;

const inTests = (segments: string[]) =>
  segments.some((part) => TEST_DIRECTORIES.has(part.toLowerCase()));

/** A file whose markup is part of the product (not a test or a story). */
const isProductMarkup = (file: FileName) =>
  hasMarkup(file) &&
  (HTML_EXTENSIONS.has(file.ext)
    ? !EXAMPLE_PAGE.test(file.name)
    : isSourceFile(file)) &&
  !inTests(file.segments);

function namedComponents(project: Project, onDropped: () => void) {
  return analyzeComponents(project, analyzeManifest(project), {
    perFile: true,
    limit: MAX_COMPONENTS,
    onDropped,
  })
    .map(({ kind, name, source, library, path, variants }) => ({
      kind,
      name: clip(name, 100),
      source,
      ...(library !== undefined ? { library } : {}),
      path,
      ...(variants ? { variants } : {}),
    }))
    .sort(
      (a, b) =>
        COMPONENT_KINDS.indexOf(a.kind) - COMPONENT_KINDS.indexOf(b.kind) ||
        compare(a.name, b.name) ||
        compare(a.path, b.path) ||
        compare(a.library ?? "", b.library ?? ""),
    );
}

/** What the scan never opens or enters because of its name: a person has to add it. */
function skippedNote(
  { skippedByName, skippedFolders }: Project,
  designFolders: string[],
): string[] {
  const files = skippedByName.filter(isProductMarkup).map((file) => file.rel);
  // The scan names a folder of design/ too when it reads design/.
  const folders = [...new Set([...skippedFolders, ...designFolders])]
    .filter((rel) => !inTests(rel.split("/")))
    .map((rel) => `${rel}/`);
  const paths = [...files, ...folders].sort(compare);
  if (!paths.length) return [];
  const counted = [
    [files.length, "source file"],
    [folders.length, "folder"],
  ] as const;
  const what = counted
    .filter(([count]) => count)
    .map(([count, noun]) => `${count} ${noun}${count === 1 ? "" : "s"}`)
    .join(" and ");
  const [were, its] =
    paths.length === 1 ? ["was", "its name"] : ["were", "their names"];
  const inside = folders.length
    ? " (everything inside a folder was not read)"
    : "";
  return [
    clip(
      `name-skipped: ${what} ${were} not read because of ${its}${inside}; components.json is regenerated, so list ${paths.length === 1 ? "its" : "their"} components by hand in design/system.md: ${paths.slice(0, LISTED_SKIPPED).join(", ")}`,
      4200,
    ),
  ];
}

/** The files a project component is defined in: its file, or everything below its folder. */
function definitionTest(components: RegisteredComponent[]) {
  const paths = new Set(
    components
      .filter((item) => item.source === "project")
      .map((item) => item.path),
  );
  return (file: FileEntry) =>
    file.segments.some((_, at) =>
      paths.has(file.segments.slice(0, at + 1).join("/")),
    );
}

export interface ComponentsSummary {
  /** The file written. */
  file: string;
  components: Record<string, number>;
  patterns: Record<string, { groups: number; occurrences: number }>;
  implemented: ComponentRegistry["implemented"] | null;
  implementedNote?: string;
  truncated: boolean;
  notes?: string[];
}

function summaryOf(
  file: string,
  registry: ComponentRegistry,
  implementedNote: string | undefined,
): ComponentsSummary {
  const components: ComponentsSummary["components"] = {};
  for (const { kind } of registry.components)
    components[kind] = (components[kind] ?? 0) + 1;
  const patterns: ComponentsSummary["patterns"] = {};
  for (const { kind, count } of registry.patterns) {
    const entry = (patterns[kind] ??= { groups: 0, occurrences: 0 });
    entry.groups += 1;
    entry.occurrences += count;
  }
  return {
    file,
    components,
    patterns,
    implemented: registry.implemented ?? null,
    ...(implementedNote ? { implementedNote } : {}),
    truncated: registry.truncated,
    ...(registry.notes.length ? { notes: registry.notes } : {}),
  };
}

/**
 * Reads the project and writes its registry. Throws `DetectError` for a root
 * that cannot be read and `ComponentsError` for a destination that must not be
 * written; nothing is written then.
 */
export async function registerComponents(
  rootInput: string,
  options: DetectOptions = {},
): Promise<ComponentsSummary> {
  const project = await loadProject(rootInput, options);
  // A destination that will be refused is refused before the work.
  const { design } = await checkTarget(project.realRoot);

  let dropped = false;
  const components = namedComponents(project, () => (dropped = true));
  const isDefinition = definitionTest(components);
  const unread: string[] = [];
  const markup: { file: FileEntry; text: string }[] = [];
  for (const file of project.files) {
    if (!isProductMarkup(file) || isDefinition(file)) continue;
    const text = project.texts.get(file.rel);
    if (text === undefined) unread.push(file.rel);
    else markup.push({ file, text });
  }
  const found = findPatterns(markup);
  const handoffs = await readHandoffs(design);
  const [implemented, another] = handoffs.implemented;
  // One artboard is only "the" one when every design folder was checked.
  const unknown = handoffs.unchecked.length > 0;

  const limits = limitsOf(project);
  const notes = [
    // design/ is where this command writes: skipping it says nothing about the code.
    ...limits.notes.filter((note) => note !== "generated:design"),
    ...(dropped ? ["components"] : []),
    ...(found.dropped ? ["patterns"] : []),
    ...(unread.length ? [`unread-total:${unread.length}`] : []),
    ...unread.slice(0, LISTED_UNREAD).map((path) => `unread:${path}`),
    ...skippedNote(project, handoffs.skippedFolders),
    ...handoffs.notes,
  ];
  const content = ComponentRegistrySchema.omit({ digest: true }).parse({
    schema: COMPONENT_REGISTRY_MARKER,
    schemaVersion: COMPONENT_REGISTRY_VERSION,
    components,
    patterns: found.patterns,
    ...(implemented && !another && !unknown ? { implemented } : {}),
    truncated:
      limits.truncated ||
      dropped ||
      found.dropped ||
      handoffs.truncated ||
      unread.length > 0,
    notes: notes.slice(0, 100),
  });
  const registry = { ...content, digest: contentDigest(content) };
  const file = await writeTarget(
    project.realRoot,
    `${JSON.stringify(registry, null, 2)}\n`,
  );
  const why = another
    ? "omitted: more than one implemented artboard is recorded in design/*/handoffs.json"
    : unknown
      ? `omitted: unknown, because not every design folder was checked: ${handoffs.unchecked.join("; ")}`
      : implemented
        ? undefined
        : "omitted: no design/<slug>/handoffs.json records an implemented artboard";
  return summaryOf(file, registry, why);
}
