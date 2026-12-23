import {
  MAX_OCCURRENCES,
  type RegisteredPattern,
} from "../../core/component-registry";
import {
  COMPONENT_KINDS,
  type ComponentKind,
} from "../../core/project-profile";
import { clip, compare, type FileEntry } from "../detect/common";
import { bracePairs, markupTags, type Markup, type Tag } from "./markup";

/**
 * Raw markup of the component kinds written directly in a file. An element
 * counts by its tag, type or role; a class name counts only when its last word
 * names a card, alert, toast, badge or scroll area beyond doubt. One element
 * has one kind.
 */

const ROLE_KINDS: Record<string, ComponentKind> = {
  button: "button",
  combobox: "select",
  listbox: "select",
  switch: "toggle",
  checkbox: "toggle",
  radio: "toggle",
  dialog: "dialog",
  alertdialog: "dialog",
  navigation: "navigation",
  tablist: "navigation",
  menu: "navigation",
  menubar: "navigation",
  table: "table-list",
  grid: "table-list",
  alert: "alert-toast",
};
const TAG_KINDS: Record<string, ComponentKind> = {
  button: "button",
  textarea: "text-input",
  select: "select",
  dialog: "dialog",
  svg: "icon",
  nav: "navigation",
  table: "table-list",
};
const INPUT_KINDS: Record<string, ComponentKind> = {
  button: "button",
  submit: "button",
  reset: "button",
  image: "button",
  checkbox: "toggle",
  radio: "toggle",
};
/** Elements a class name may turn into a card, alert, badge or scroll panel. */
const CLASS_TAGS = new Set([
  "div",
  "section",
  "article",
  "aside",
  "span",
  "p",
  "li",
  "a",
  "small",
  "strong",
  "mark",
]);
const CLASS_KINDS: [ComponentKind, RegExp][] = [
  ["alert-toast", /(^|[-_])(alert|toast|snackbar|callout)$/i],
  ["badge-tag", /(^|[-_])(badge|chip|pill|tag)$/i],
  ["card", /(^|[-_])card$/i],
  [
    "scroll-panel",
    /(^|[-_])(scroller|scroll[-_]?(area|panel|container|box|pane))$/i,
  ],
];
/** An `<svg>` with a static side larger than this is a drawing, not an icon. */
const MAX_ICON_SIZE = 64;
const MAX_GROUPS = 500;
/** The most used groups of each kind that the cap never drops. */
const RESERVED_PER_KIND = 5;

/** The static class names, sorted; a word glued to an expression (`tone-{x}`) is dropped. */
function classNames(tag: Tag): string[] {
  const value =
    tag.attributes.get("class") ?? tag.attributes.get("className") ?? "";
  let rest = "";
  let from = 0;
  for (const [start, end] of [...bracePairs(value)].sort(([a], [b]) => a - b)) {
    if (start < from) continue; // nested in the one just dropped
    rest += `${value.slice(from, start).replace(/\$$/, "")}\0`;
    from = end;
  }
  const words = (rest + value.slice(from))
    .split(/\s+/)
    .filter((word) => /^[^\0{}"'`]+$/.test(word));
  return [...new Set(words)].sort(compare);
}

/** What makes a list render data: it repeats over a collection. */
const DATA_MARKS: Record<string, RegExp> = {
  ".svelte": /\{#each\b/g,
  ".vue": /\sv-for\s*=/g,
};

/** Whether a list renders data. Ask about the lists of a file in order. */
function dataLists(file: FileEntry, { mask }: Markup) {
  const pattern = DATA_MARKS[file.ext] ?? /\.map\s*\(/g;
  const marks = [...mask.matchAll(pattern)].map((match) => match.index);
  let next = 0;
  return (tag: Tag) => {
    // Vue repeats on the tag itself, the others inside it.
    const from = file.ext === ".vue" ? tag.start : tag.end;
    while (next < marks.length && marks[next]! < from) next += 1;
    return next < marks.length && marks[next]! < tag.close;
  };
}

interface Found {
  kind: ComponentKind;
  signature: string;
  /** The whole signature: what groups are made of. */
  key: string;
}

const kindOf = (kinds: Record<string, ComponentKind>, key = "") =>
  Object.hasOwn(kinds, key) ? kinds[key] : undefined;

function classify(
  tag: Tag,
  inNavigation: boolean,
  data: () => boolean,
): Found | undefined {
  const { name, attributes } = tag;
  const role = attributes.get("role")?.toLowerCase();
  if (role === "presentation" || role === "none") return undefined;
  const classes = classNames(tag);
  const found = (kind: ComponentKind, attribute = ""): Found => {
    const full = `${name}${attribute}${classes.map((item) => `.${item}`).join("")}`;
    return { kind, signature: clip(full, 300), key: `${kind}|${full}` };
  };
  const roleKind = kindOf(ROLE_KINDS, role);
  if (name === "input") {
    const type = attributes.get("type")?.toLowerCase();
    if (type === "hidden") return undefined;
    const attribute = type ? `[type=${type}]` : "";
    const typed = kindOf(INPUT_KINDS, type);
    if (typed) return found(typed, attribute);
    return roleKind
      ? found(roleKind, `${attribute}[role=${role}]`)
      : found("text-input", attribute);
  }
  const tagKind = kindOf(TAG_KINDS, name);
  if (roleKind && roleKind !== tagKind)
    return found(roleKind, `[role=${role}]`);
  if (tagKind) return found(tagKind);
  if (attributes.get("aria-modal") === "true")
    return found("dialog", "[aria-modal=true]");
  if (name === "ul" || name === "ol")
    return !inNavigation && data() ? found("table-list") : undefined;
  if (!CLASS_TAGS.has(name)) return undefined;
  const match = CLASS_KINDS.find(([, pattern]) =>
    classes.some((item) => pattern.test(item)),
  );
  return match ? found(match[0]) : undefined;
}

const isDrawing = (tag: Tag) =>
  ["width", "height"].some(
    (side) => parseFloat(tag.attributes.get(side) ?? "") > MAX_ICON_SIZE,
  );

/** The line (from 1) of each index, given in ascending order. */
function lineCounter(text: string) {
  let line = 1;
  let next = text.indexOf("\n");
  return (index: number) => {
    while (next >= 0 && next < index) {
      line += 1;
      next = text.indexOf("\n", next + 1);
    }
    return line;
  };
}

/** Groups the patterns of the files, given in path order, by kind and signature. */
export function findPatterns(files: { file: FileEntry; text: string }[]): {
  patterns: RegisteredPattern[];
  /** Groups left out by the cap. */
  omitted: number;
} {
  const groups = new Map<string, RegisteredPattern>();
  for (const { file, text } of files) {
    const markup = markupTags(file, text);
    const lineOf = lineCounter(text);
    const rendersData = dataLists(file, markup);
    let navigationEnd = 0;
    let svgEnd = 0;
    for (const tag of markup.tags) {
      // Inside an `<svg>` there is only its drawing.
      if (tag.start < svgEnd) continue;
      // Outside HTML, `<Card>`, `<motion.div>` and `<svelte:element>` are not raw markup.
      if (!tag.html && /^[A-Z]|[.:]/.test(tag.name)) continue;
      if (tag.name === "svg") {
        // One that never closes hides nothing after it.
        if (tag.close < markup.mask.length) svgEnd = tag.close;
        if (isDrawing(tag)) continue;
      }
      const found = classify(tag, tag.start < navigationEnd, () =>
        rendersData(tag),
      );
      if (!found) continue;
      if (found.kind === "navigation")
        navigationEnd = Math.max(navigationEnd, tag.close);
      const { key, kind, signature } = found;
      let group = groups.get(key);
      if (!group) {
        group = {
          kind,
          signature,
          count: 0,
          occurrences: [],
          component: false,
        };
        groups.set(key, group);
      }
      group.count += 1;
      if (group.occurrences.length < MAX_OCCURRENCES)
        group.occurrences.push({ path: file.rel, line: lineOf(tag.start) });
    }
  }
  const display = (a: RegisteredPattern, b: RegisteredPattern) =>
    COMPONENT_KINDS.indexOf(a.kind) - COMPONENT_KINDS.indexOf(b.kind) ||
    b.count - a.count ||
    compare(a.signature, b.signature);
  // The cap keeps the reserved ones, then by count; kinds take turns among equal counts.
  const taken: Partial<Record<ComponentKind, number>> = {};
  const patterns = [...groups.values()]
    .sort(display)
    .map((group) => ({
      group,
      turn: (taken[group.kind] = (taken[group.kind] ?? 0) + 1),
    }))
    .sort(
      (a, b) =>
        Number(a.turn > RESERVED_PER_KIND) -
          Number(b.turn > RESERVED_PER_KIND) ||
        b.group.count - a.group.count ||
        a.turn - b.turn,
    )
    .slice(0, MAX_GROUPS)
    .map(({ group }) => group)
    .sort(display);
  return { patterns, omitted: groups.size - patterns.length };
}
