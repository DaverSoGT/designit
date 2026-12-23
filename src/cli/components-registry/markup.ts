import type { FileEntry, FileName } from "../detect/common";
import { maskMarkup, matchAt, selfCloses } from "./mask";

/**
 * The tags of a markup file that are really markup: they are found in the file
 * masked by `mask.ts` (same length), and attribute values are read from the
 * original text at the same positions.
 */

export interface Tag {
  name: string;
  /** Index of `<`. */
  start: number;
  /** Index after the `>` of the opening tag. */
  end: number;
  /** Index of the `</name` that closes it, or the end of the text. */
  close: number;
  selfClosing: boolean;
  /** From .html or .htm, where names ignore case. */
  html: boolean;
  /** Attribute name -> static value; undefined when it has none or it is an expression. */
  attributes: Map<string, string | undefined>;
}

export interface Markup {
  tags: Tag[];
  /** The text with everything that is not markup or code blanked. */
  mask: string;
}

const MARKUP_EXTENSIONS = new Set([
  ".svelte",
  ".vue",
  ".astro",
  ".html",
  ".htm",
  ".jsx",
  ".tsx",
]);
export const hasMarkup = (file: FileName) => MARKUP_EXTENSIONS.has(file.ext);

const NAME = /[^\s=/>{}"'<]+/y;
const UNQUOTED = /[^\s>]+/y;
/** A quoted string without interpolation, or a number. */
const LITERAL = /^(["'`])((?:(?!\1)[^\\$])*)\1$|^(\d+(?:\.\d+)?)$/;

/** The index after the `}` of each `{`, found in one pass over masked text. */
export function bracePairs(mask: string): Map<number, number> {
  const open: number[] = [];
  const pairs = new Map<number, number>();
  for (const match of mask.matchAll(/[{}]/g)) {
    if (match[0] === "{") open.push(match.index);
    else if (open.length) pairs.set(open.pop()!, match.index + 1);
  }
  return pairs;
}

/** The attributes and end of the tag whose name ends at `from`; undefined when it never closes. */
function readTag(
  mask: string,
  text: string,
  braces: Map<number, number>,
  from: number,
  html: boolean,
) {
  const attributes = new Map<string, string | undefined>();
  const set = (name: string, value?: string) =>
    attributes.set(html ? name.toLowerCase() : name, value);
  const skipSpace = (at: number) => {
    while (/\s/.test(mask[at] ?? "")) at += 1;
    return at;
  };
  let at = from;
  while (at < mask.length) {
    const char = mask[at]!;
    if (char === ">") {
      const selfClosing = selfCloses(mask, at, html);
      return { attributes, end: at + 1, selfClosing };
    }
    if (char === "<") return undefined;
    if (char === "{") {
      const end = braces.get(at);
      if (end === undefined) return undefined;
      at = end;
      continue;
    }
    const name = matchAt(NAME, mask, at)?.[0];
    if (!name) {
      at += 1;
      continue;
    }
    at += name.length;
    let next = skipSpace(at);
    if (mask[next] !== "=") {
      set(name);
      continue;
    }
    next = skipSpace(next + 1);
    const opening = mask[next];
    if (opening === '"' || opening === "'") {
      const close = mask.indexOf(opening, next + 1);
      if (close < 0) return undefined;
      set(name, text.slice(next + 1, close));
      at = close + 1;
    } else if (opening === "{") {
      const end = braces.get(next);
      if (end === undefined) return undefined;
      const literal = LITERAL.exec(text.slice(next + 1, end - 1).trim());
      set(name, literal?.[2] ?? literal?.[3]);
      at = end;
    } else {
      const value = matchAt(UNQUOTED, text, next)?.[0];
      set(name, value?.replace(/\/$/, ""));
      at = next + (value?.length ?? 0);
      if (value?.endsWith("/")) at -= 1;
    }
  }
  return undefined;
}

/** Sets where each element closes, matching the tags of a name in one pass. */
function closeTags(mask: string, tags: Tag[], html: boolean) {
  const byStart = new Map(tags.map((tag) => [tag.start, tag]));
  const open = new Map<string, (Tag | undefined)[]>();
  for (const match of mask.matchAll(/<(\/?)([A-Za-z][\w:.-]*)(?=[\s/>{])/g)) {
    const name = html ? match[2]!.toLowerCase() : match[2]!;
    let stack = open.get(name);
    if (!stack) open.set(name, (stack = []));
    if (match[1]) {
      const tag = stack.pop();
      if (tag) tag.close = match.index;
    } else {
      const tag = byStart.get(match.index);
      if (!tag?.selfClosing) stack.push(tag);
    }
  }
}

export function markupTags(file: FileEntry, text: string): Markup {
  const mask = maskMarkup(file.ext, text);
  const braces = bracePairs(mask);
  const html = file.ext === ".html" || file.ext === ".htm";
  const tags: Tag[] = [];
  for (const match of mask.matchAll(/<([A-Za-z][\w:.-]*)(?=[\s/>{])/g)) {
    const from = match.index + match[0].length;
    const read = readTag(mask, text, braces, from, html);
    if (!read) continue;
    // Only HTML ignores case: elsewhere `<Button>` is a component.
    const name = html ? match[1]!.toLowerCase() : match[1]!;
    const close = read.selfClosing ? read.end : mask.length;
    tags.push({ name, html, start: match.index, close, ...read });
  }
  closeTags(mask, tags, html);
  return { tags, mask };
}
