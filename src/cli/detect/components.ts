import type {
  ComponentKind,
  ProjectComponent,
} from "../../core/project-profile";
import { COMPONENT_KINDS } from "../../core/project-profile";
import {
  CODE_EXTENSIONS,
  COMPONENT_DIRECTORIES,
  HTML_EXTENSIONS,
  compare,
  isSourceFile,
  stem,
  words,
  type FileEntry,
} from "./common";
import { blocksNamed } from "./literal";
import type { Manifest } from "./manifest";
import type { Project } from "./scan";
import { viewSource } from "./source";

/**
 * The component inventory: components the project defines (by file name inside
 * component folders, with the variants they declare) and components it imports
 * from a UI library (MUI, Chakra, Ant Design, Headless UI, Radix, Mantine,
 * Vuetify, Ionic...), by the stable kinds of `COMPONENT_KINDS`.
 */

/** Tag prefix a UI library uses in templates, and the library it belongs to. */
const TAG_LIBRARIES: [string, string][] = [
  ["vuetify", "v-"],
  ["@ionic/core", "ion-"],
  ["@ionic/react", "ion-"],
  ["@ionic/vue", "ion-"],
  ["@ionic/angular", "ion-"],
  ["element-plus", "el-"],
  ["ant-design-vue", "a-"],
  ["@angular/material", "mat-"],
  ["quasar", "q-"],
  ["primevue", "p-"],
];
/** UI libraries whose named imports are components. */
const IMPORT_LIBRARIES = new Set([
  "@mui/material",
  "@mui/joy",
  "@chakra-ui/react",
  "antd",
  "@headlessui/react",
  "@headlessui/vue",
  "@mantine/core",
  "react-bootstrap",
  "@nextui-org/react",
  "@heroui/react",
  "primereact",
  "@ionic/react",
  "@ionic/vue",
]);

/** Files whose markup is the file text (minus scripts, styles and comments). */
const TEMPLATE_EXTENSIONS = new Set([".vue", ".svelte", ".astro"]);

/**
 * The end (exclusive) of the `{…}` expression opened at `start`, read with the
 * source lexer so braces inside strings, templates and regular expressions do
 * not count; -1 when it does not close within 2000 characters.
 */
export function braceEnd(text: string, start: number): number {
  const { code } = viewSource(text.slice(start, start + 2000));
  let depth = 0;
  for (let at = 0; at < code.length; at += 1) {
    if (code[at] === "{") depth += 1;
    else if (code[at] === "}" && (depth -= 1) === 0) return start + at + 1;
  }
  return -1;
}

/**
 * Template text where tag names can no longer be spoofed by data: attribute
 * values, `{{ … }}` interpolations (Vue only) and `{ … }` expressions (Svelte
 * only) are blanked (same length, newlines kept), so only real tags remain.
 * Anything that does not close is left as it is: a tag is never hidden by it.
 */
export function blankValues(text: string, ext: string): string {
  const vue = ext === ".vue";
  const svelte = ext === ".svelte";
  let preEnd = 0; // inside a `v-pre` element `{{` is literal text
  const out = text.split("");
  const blank = (from: number, to: number) => {
    for (let at = from; at < to; at += 1)
      if (out[at] !== "\n" && out[at] !== "\r") out[at] = " ";
  };
  let at = 0;
  while (at < text.length) {
    if (vue && at >= preEnd && text.startsWith("{{", at)) {
      const close = text.indexOf("}}", at + 2);
      // It closes only when no tag opens (outside a string) before the `}}`.
      const ok =
        close > 0 &&
        close - at < 2000 &&
        !viewSource(text.slice(at + 2, close)).code.includes("<");
      if (ok) blank(at, close + 2);
      at = ok ? close + 2 : at + 2;
    } else if (svelte && text[at] === "{") {
      const end = braceEnd(text, at);
      if (end > 0) blank(at, end);
      at = end > 0 ? end : at + 1;
    } else if (text[at] === "<" && /[A-Za-z]/.test(text[at + 1] ?? "")) {
      const tagStart = at;
      at += 1;
      while (at < text.length && text[at] !== ">") {
        const char = text[at]!;
        const close =
          char === '"' || char === "'" ? text.indexOf(char, at + 1) : -1;
        const end = svelte && char === "{" ? braceEnd(text, at) : -1;
        if (close > 0) blank(at + 1, close);
        else if (end > 0) blank(at, end);
        at = Math.max(close + 1, end, at + 1);
      }
      if (vue && /\sv-pre(?=[\s/>=])/.test(text.slice(tagStart, at))) {
        const name = /^<([\w-]+)/.exec(text.slice(tagStart))![1]!;
        const closing = text.indexOf(`</${name}`, at);
        preEnd = closing < 0 ? text.length : closing;
      }
    } else at += 1;
  }
  return out.join("");
}

/**
 * The text in which a tag counts as markup that is code: a template (.vue,
 * .svelte, .astro, .html) without its `<script>` and `<style>` blocks and
 * HTML comments, or JSX/TSX code with comments and strings blanked. Other
 * files (Dart...) have no tag markup.
 */
function markupOf(file: FileEntry, text: string): string {
  if (TEMPLATE_EXTENSIONS.has(file.ext) || HTML_EXTENSIONS.has(file.ext))
    return blankValues(
      text
        .replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
        .replace(/<(script|style)(?=[\s>/])[\s\S]*?(?:<\/\1\s*>|$)/gi, " "),
      file.ext,
    );
  return file.ext === ".dart" ? "" : viewSource(text).code;
}

const KIND_WORDS: Record<ComponentKind, string[]> = {
  button: ["button", "buttons", "btn", "fab"],
  "text-input": [
    "input",
    "inputs",
    "textfield",
    "textarea",
    "textbox",
    "field",
    "searchbox",
    "searchinput",
  ],
  select: [
    "select",
    "multiselect",
    "dropdown",
    "combobox",
    "autocomplete",
    "listbox",
    "picker",
  ],
  toggle: ["checkbox", "radio", "radiogroup", "switch", "toggle"],
  dialog: ["dialog", "modal", "popup", "sheet", "lightbox", "alertdialog"],
  icon: ["icon", "icons", "svgicon", "glyph"],
  "scroll-panel": [
    "scroll",
    "scrollarea",
    "scrollview",
    "scrollbar",
    "scrollpanel",
    "panel",
    "pane",
    "accordion",
    "collapsible",
  ],
  navigation: [
    "nav",
    "navbar",
    "navigation",
    "sidebar",
    "sidenav",
    "sidemenu",
    "tabs",
    "tab",
    "tabbar",
    "menu",
    "menubar",
    "breadcrumb",
    "breadcrumbs",
    "bottomnav",
    "drawer",
    "stepper",
    "pagination",
    "header",
    "topbar",
    "appbar",
    "toolbar",
  ],
  "table-list": [
    "table",
    "datatable",
    "datagrid",
    "list",
    "listview",
    "listitem",
    "tree",
    "treeview",
  ],
  card: ["card", "cards", "tile"],
  "alert-toast": [
    "alert",
    "toast",
    "toaster",
    "snackbar",
    "notification",
    "banner",
    "callout",
    "notice",
  ],
  "badge-tag": ["badge", "tag", "tags", "chip", "chips", "pill"],
};
/** Words that only name a component when they are the whole name ("Header", not "ModalHeader"). */
const SOLE_WORDS = new Set(["header", "toolbar", "topbar", "appbar", "banner"]);
const WORD_KIND = new Map<string, ComponentKind>();
for (const kind of COMPONENT_KINDS)
  for (const word of KIND_WORDS[kind]) WORD_KIND.set(word, kind);
/** Compound names ("IconButton", "datatable") end with one of these. */
const COMPOUND_SUFFIXES = [...WORD_KIND.keys()]
  .filter((word) => word.length >= 5 && !SOLE_WORDS.has(word))
  .sort((a, b) => b.length - a.length);

export function classifyComponent(name: string): ComponentKind | undefined {
  const parts = words(name);
  for (let at = parts.length - 1; at >= 0; at -= 1) {
    const word = parts[at]!;
    if (SOLE_WORDS.has(word) && parts.length > 1) continue;
    const kind = WORD_KIND.get(word);
    if (kind) return kind;
  }
  const joined = parts.join("");
  const suffix = COMPOUND_SUFFIXES.find((word) => joined.endsWith(word));
  return suffix ? WORD_KIND.get(suffix) : undefined;
}

const pascal = (stem: string) =>
  /[A-Z]/.test(stem) && !/[-_ ]/.test(stem)
    ? stem
    : words(stem)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join("");

/** Name of the component a file defines: its stem, or its folder for `index`. */
function componentName(file: FileEntry): string {
  let base = stem(file.name).replace(/\.(component|vue)$/i, "");
  if (/^index$/i.test(base))
    base = file.segments[file.segments.length - 2] ?? base;
  return pascal(base);
}

export interface InventoryOptions {
  /** List two project files with the same kind and name both (detect lists one). */
  perFile?: boolean;
  /** Components kept (default 300). */
  limit?: number;
  /** Called for a component the limit left out. */
  onDropped?: () => void;
}

export function analyzeComponents(
  project: Project,
  manifest: Manifest,
  { perFile, limit = 300, onDropped }: InventoryOptions = {},
): ProjectComponent[] {
  const { files, readFiles, texts } = project;
  const { dependencies } = manifest;
  const components: ProjectComponent[] = [];
  const seenComponents = new Set<string>();
  const addComponent = (component: ProjectComponent) => {
    const file =
      perFile && component.source === "project" ? component.path : "";
    const key = `${component.kind}|${component.name.toLowerCase()}|${component.library ?? ""}|${file}`;
    if (seenComponents.has(key)) return;
    if (components.length >= limit) return onDropped?.();
    seenComponents.add(key);
    components.push(component);
  };
  const variantsOf = (text: string): string[] => {
    const found: string[] = [];
    const add = (group: string, value: string) => {
      const name = group === "variant" ? value : `${group}:${value}`;
      if (!found.includes(name) && name.length <= 60) found.push(name);
    };
    for (const block of blocksNamed(text, "variants"))
      for (const [group, options_] of Object.entries(block))
        if (
          options_ &&
          typeof options_ === "object" &&
          !Array.isArray(options_)
        )
          for (const value of Object.keys(options_)) add(group, value);
    for (const match of text.matchAll(
      /\b(variant|kind|intent|tone|size|color|appearance|severity|status)\??\s*:\s*((?:["'][\w-]+["']\s*\|\s*)+["'][\w-]+["'])/g,
    ))
      for (const value of match[2]!.matchAll(/["']([\w-]+)["']/g))
        add(match[1]!, value[1]!);
    return found.slice(0, 12);
  };
  const iconDirectories = new Map<string, number>();
  for (const file of files) {
    const at = file.segments.findIndex((part) => /^icons?$/i.test(part));
    if (at >= 0 && at < file.segments.length - 1) {
      const directory = file.segments.slice(0, at + 1).join("/");
      iconDirectories.set(directory, (iconDirectories.get(directory) ?? 0) + 1);
      continue;
    }
    if (!isSourceFile(file)) continue;
    const directoryParts = file.segments.slice(0, -1);
    if (!directoryParts.some((part) => COMPONENT_DIRECTORIES.has(part)))
      continue;
    if (
      /^index$/i.test(stem(file.name)) &&
      COMPONENT_DIRECTORIES.has(directoryParts[directoryParts.length - 1]!)
    )
      continue;
    const name = componentName(file);
    const kind = classifyComponent(name);
    if (!kind) continue;
    const text = texts.get(file.rel);
    const variants = text ? variantsOf(text) : [];
    addComponent({
      kind,
      name,
      source: "project",
      path: file.rel,
      ...(variants.length ? { variants } : {}),
      evidence: [
        { path: file.rel, reason: `file name "${file.name}" matches ${kind}` },
      ],
    });
  }
  for (const [directory, count] of [...iconDirectories].sort((a, b) =>
    compare(a[0], b[0]),
  ))
    if (count >= 3)
      addComponent({
        kind: "icon",
        name: "Icons",
        source: "project",
        path: directory,
        evidence: [
          { path: directory, reason: `${count} files in an icons directory` },
        ],
      });
  const libraryNames = new Set([...dependencies.keys()]);
  for (const file of readFiles) {
    if (!CODE_EXTENSIONS.has(file.ext) && !HTML_EXTENSIONS.has(file.ext))
      continue;
    const text = texts.get(file.rel)!;
    // An import counts only as code: the `import` keyword must survive the
    // blanking of comments and strings.
    const { code } = viewSource(text);
    for (const match of text.matchAll(
      /import\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?(?:\{([^}]*)\}|\*\s+as\s+[\w$]+|[\w$]+)\s+from\s*["']([^"']+)["']/g,
    )) {
      if (!code.startsWith("import", match.index)) continue;
      const library = match[2]!;
      const radix = /^@radix-ui\/react-(.+)$/.exec(library);
      if (radix) {
        const kind = classifyComponent(radix[1]!);
        if (kind)
          addComponent({
            kind,
            name: pascal(radix[1]!),
            source: "library",
            library,
            path: file.rel,
            evidence: [{ path: file.rel, reason: `imported from ${library}` }],
          });
      } else if (IMPORT_LIBRARIES.has(library) && match[1]) {
        for (const item of match[1].split(",")) {
          const name = item
            .trim()
            .split(/\s+as\s+/)[0]!
            .replace(/^type\s+/, "");
          const kind = /^[A-Za-z][\w$]*$/.test(name)
            ? classifyComponent(name)
            : undefined;
          if (kind)
            addComponent({
              kind,
              name,
              source: "library",
              library,
              path: file.rel,
              evidence: [
                { path: file.rel, reason: `imported from ${library}` },
              ],
            });
        }
      }
    }
    const markup = TAG_LIBRARIES.some(([library]) => libraryNames.has(library))
      ? markupOf(file, text)
      : "";
    for (const [library, prefix] of TAG_LIBRARIES) {
      if (!libraryNames.has(library)) continue;
      for (const match of markup.matchAll(
        new RegExp(`<(${prefix}[a-z][\\w-]*)`, "g"),
      )) {
        const tag = match[1]!;
        const kind = classifyComponent(tag.slice(prefix.length));
        if (kind)
          addComponent({
            kind,
            name: tag,
            source: "library",
            library,
            path: file.rel,
            evidence: [
              { path: file.rel, reason: `uses <${tag}> from ${library}` },
            ],
          });
      }
    }
  }
  return components;
}
