/** Shared by every concern of `designit detect`: file entries, extension sets and name helpers. */

export const CODE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".vue",
  ".svelte",
  ".astro",
  ".dart",
]);
export const STYLE_EXTENSIONS = new Set([
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".styl",
  ".pcss",
]);
export const HTML_EXTENSIONS = new Set([".html", ".htm"]);
export const COMPONENT_DIRECTORIES = new Set([
  "components",
  "component",
  "ui",
  "widgets",
  "shared",
  "common",
  "primitives",
  "atoms",
  "molecules",
  "organisms",
  "design-system",
  "elements",
]);
export const SCREEN_DIRECTORIES = new Set(["screens", "views", "pages"]);

export interface FileEntry {
  /** Path relative to the root, with `/`. */
  rel: string;
  /** Path to open: the real path for a symlinked file, otherwise the path under the real root. */
  read: string;
  name: string;
  ext: string;
  segments: string[];
}

export const extensionOf = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot).toLowerCase();
};
export const clip = (text: string, max: number) =>
  text.length > max ? text.slice(0, max) : text;
export const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const isSourceFile = (file: FileEntry) =>
  CODE_EXTENSIONS.has(file.ext) &&
  !/\.(test|spec|stories|story)\.[a-z]+$/i.test(file.name) &&
  !/\.d\.ts$/i.test(file.name) &&
  !file.segments.some((part) => /^__\w+__$/.test(part));
export const isConfigFile = (file: FileEntry) =>
  /\.(config|conf)\.[a-z]+$/i.test(file.name) ||
  /^(vite|vitest|jest|webpack|rollup|eslint|babel|metro|postcss|tailwind|next|nuxt|svelte|astro)\.config/i.test(
    file.name,
  );

export const stem = (name: string) => {
  const parts = name.split(".");
  return parts.length > 1 ? parts.slice(0, -1).join(".") : name;
};

/** `TextField`, `text-field`, `text_field` and `btn` -> lowercase words. */
export function words(name: string): string[] {
  return name
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^A-Za-z\d]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

/** Directories whose `tokens.(json|js|ts|mjs|cjs)` is a design-token source. */
const TOKEN_DIRECTORIES = new Set([
  "tokens",
  "styles",
  "theme",
  "themes",
  "design-system",
]);
const TOKEN_STYLE_EXTENSIONS = new Set([
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".styl",
  ".pcss",
]);

/**
 * Whether a file is a design-token source, the only kind of file with
 * "token" in its name that detect opens: any style file, `*.tokens.json`,
 * `design-tokens.(json|js|ts|mjs|cjs|css|scss)`, or `tokens.(json|js|ts|mjs|cjs)`
 * inside a tokens/, styles/, theme/, themes/ or design-system/ directory.
 * `parents` are the names of the directories above the file.
 */
export function isDesignTokenFile(name: string, parents: string[]): boolean {
  const lower = name.toLowerCase();
  return (
    TOKEN_STYLE_EXTENSIONS.has(extensionOf(lower)) ||
    /\.tokens\.json$/.test(lower) ||
    /^design-tokens\.(json|js|ts|mjs|cjs|css|scss)$/.test(lower) ||
    (/^tokens\.(json|js|ts|mjs|cjs)$/.test(lower) &&
      parents.some((part) => TOKEN_DIRECTORIES.has(part.toLowerCase())))
  );
}

/** Code or JSON files that hold design tokens: theme, colors and palette files and design-token sources. */
export function isThemeSource(file: FileEntry): boolean {
  if (!CODE_EXTENSIONS.has(file.ext) && file.ext !== ".json") return false;
  const lower = file.name.toLowerCase();
  return (
    /^(theme|colors|palette)\b/.test(lower) ||
    /\.theme\./.test(lower) ||
    isDesignTokenFile(file.name, file.segments.slice(0, -1))
  );
}
