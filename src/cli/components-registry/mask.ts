/**
 * A copy of a markup file, of the same length, in which only markup (and, in
 * JSX and Astro, code) is left: text, comments, strings, attribute values and
 * the contents of script, style, textarea and title are blanked, so none of
 * them can look like a tag. One pass over the file with a stack of where it is:
 * text, inside a tag, in code, or in a template literal. It is not a parser.
 */

type Frame =
  /** Template text (the first frame) or the children of a JSX element. */
  | { in: "text"; element: boolean }
  /** `jsx`: opened from code, so it follows JSX rules and has children. */
  | { in: "tag"; name: string; start: number; nameEnd: number; jsx: boolean }
  /** `from` is where the expression opened; -1 for a .jsx or .tsx file. */
  | { in: "code"; depth: number; from: number }
  | { in: "literal" };

const TAG_OPEN = /<([A-Za-z][\w:.-]*)?/y;
const TAG_CLOSE = /<\/(?:[A-Za-z][\w:.-]*)?\s*>?/y;
const WORD = /[A-Za-z_$][\w$]*/y;
/** After one of these, `<` opens a JSX element and `/` a regular expression. */
const BEFORE_VALUE = new Set([
  ..."(,=:[!&|?{};>",
  ...["return", "default", "yield", "await", "else", "do", "case"],
  "",
]);
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);
/** `<T,>` and `<T extends X>` are type parameters. */
const TYPE_PARAMETERS = /\s*,|\s+extends\s/y;
const MAX_TYPE_ARGUMENTS = 2000;
/** Scans repeated because an expression never closed, before none is read. */
const MAX_RETRIES = 3;

export const matchAt = (pattern: RegExp, text: string, at: number) => {
  pattern.lastIndex = at;
  return pattern.exec(text);
};

/** `/>` closes a tag, except where HTML reads the slash into an unquoted value. */
export function selfCloses(text: string, end: number, html: boolean) {
  if (text[end - 1] !== "/") return false;
  let from = end - 1;
  while (from > 0 && !/[\s"'<>]/.test(text[from - 1]!)) from -= 1;
  let before = from - 1;
  while (/\s/.test(text[before] ?? "")) before -= 1;
  return !(html && (text[before] === "=" || /.=/.test(text.slice(from, end))));
}

function scan(ext: string, text: string, literal: Set<number> | null) {
  const script = ext === ".jsx" || ext === ".tsx";
  const astro = ext === ".astro";
  const vue = ext === ".vue";
  const svelte = ext === ".svelte";
  const html = ext === ".html" || ext === ".htm";
  const out = text.split("");
  const blank = (from: number, to: number) => {
    for (let at = from; at < Math.min(to, out.length); at += 1)
      if (out[at] !== "\n" && out[at] !== "\r") out[at] = " ";
  };
  const skip = (from: number, end: string) => {
    const found = text.indexOf(end, from);
    return found < 0 ? text.length : found + end.length;
  };
  /** A quote that no longer appears is not searched for again. */
  const gone = new Set<string>();
  const closingQuote = (quote: string, from: number) => {
    if (gone.has(quote)) return -1;
    const found = text.indexOf(quote, from);
    if (found < 0) gone.add(quote);
    return found;
  };
  /** Where each name is last closed: JSX without a closing tag is not entered. */
  const lastClose = new Map<string, number>();
  if (script || astro)
    for (const match of text.matchAll(/<\/([A-Za-z][\w:.-]*)?/g))
      lastClose.set(match[1] ?? "", match.index);

  const stack: Frame[] = [
    script
      ? { in: "code", depth: 0, from: -1 }
      : { in: "text", element: false },
  ];
  /** A line with a `/` that closes nothing is not searched again. */
  let noRegexBefore = 0;
  /** The last significant token of code. */
  let previous = "";
  let preEnd = 0; // inside a Vue `v-pre` element `{{` is literal text
  let at = 0;
  if (astro) {
    at = /^﻿?\s*---[\s\S]*?\n---/.exec(text)?.[0].length ?? 0;
    blank(0, at);
  }

  /** Enters the expression that opens at `at`, if one does. */
  const expression = () => {
    const braces =
      vue && at >= preEnd && text.startsWith("{{", at)
        ? 2
        : text[at] === "{" && (svelte || astro || script)
          ? 1
          : 0;
    if (!braces || (!script && !astro && (!literal || literal.has(at))))
      return false;
    stack.push({ in: "code", depth: braces - 1, from: at });
    at += braces;
    previous = "{";
    // Svelte closes a block with `{/if}`: that `/` starts no regular expression.
    if (svelte && text[at] === "/" && /[a-z]/.test(text[at + 1] ?? "")) at += 1;
    return true;
  };

  /** The `>` of a tag: what follows is its children, its raw text or what held it. */
  const endTag = (tag: Extract<Frame, { in: "tag" }>) => {
    stack.pop();
    const selfClosing = selfCloses(text, at, html);
    at += 1;
    previous = ")";
    if (selfClosing) return;
    const name = html ? tag.name.toLowerCase() : tag.name;
    // `out` has quoted values blanked, so only an attribute name is found.
    const attributes = vue ? out.slice(tag.start, at).join("") : "";
    if (/\sv-pre(?<!=\s*v-pre)(?=[\s/>=])/.test(attributes)) {
      const closing = text.indexOf(`</${tag.name}`, at);
      preEnd = closing < 0 ? text.length : closing;
    }
    if (tag.jsx) {
      if ((lastClose.get(tag.name) ?? -1) >= at)
        stack.push({ in: "text", element: true });
    } else if (RAW_TEXT.has(name)) {
      const closing = new RegExp(
        `</${name}(?=[\\s/>])`,
        html || name === "script" || name === "style" ? "gi" : "g",
      );
      closing.lastIndex = at;
      const end = closing.exec(text)?.index ?? text.length;
      blank(at, end);
      at = end;
    }
  };

  /** Code: comments, strings and regular expressions are blanked. */
  const inCode = (frame: Extract<Frame, { in: "code" }>) => {
    const char = text[at]!;
    const next = text[at + 1];
    if (char === "/" && (next === "/" || next === "*")) {
      const end = skip(at + 2, next === "/" ? "\n" : "*/");
      blank(at, end);
      at = end;
    } else if (char === '"' || char === "'") {
      let end = at + 1;
      while (end < text.length && text[end] !== char && text[end] !== "\n")
        end += text[end] === "\\" ? 2 : 1;
      blank(at + 1, end);
      at = text[end] === char ? end + 1 : end;
      previous = char;
    } else if (char === "`") {
      stack.push({ in: "literal" });
      at += 1;
    } else if (
      char === "/" &&
      at >= noRegexBefore &&
      BEFORE_VALUE.has(previous)
    ) {
      let end = at + 1;
      let inClass = false;
      for (; end < text.length && text[end] !== "\n"; end += 1) {
        if (text[end] === "\\") end += 1;
        else if (text[end] === "[") inClass = true;
        else if (text[end] === "]") inClass = false;
        else if (text[end] === "/" && !inClass) break;
      }
      if (text[end] === "/") {
        blank(at + 1, end);
        at = end + 1;
      } else {
        noRegexBefore = end;
        at += 1;
      }
      previous = "/";
    } else if (char === "}" && frame.depth === 0 && frame.from >= 0) {
      // A Svelte or Vue expression holds no markup; `{#each` marks a data list.
      if (svelte || vue)
        blank(frame.from + (text.startsWith("{#each", frame.from) ? 6 : 1), at);
      stack.pop();
      at += 1;
    } else if (char === "<") {
      const tag = matchAt(TAG_OPEN, text, at)!;
      const name = tag[1] ?? "";
      const end = at + tag[0].length;
      const opens =
        (script || astro) &&
        BEFORE_VALUE.has(previous) &&
        (name ? !matchAt(TYPE_PARAMETERS, text, end) : text[end] === ">");
      previous = "<";
      if (!opens) {
        blank(at, at + 1);
        at += 1;
        return;
      }
      stack.push({ in: "tag", name, start: at, nameEnd: end, jsx: true });
      at = end;
    } else {
      const word = matchAt(WORD, text, at)?.[0];
      if (char === "{") frame.depth += 1;
      else if (char === "}") frame.depth -= 1;
      if (word) previous = word;
      else if (!/\s/.test(char)) previous = char;
      at += word?.length ?? 1;
    }
  };

  /** Not a tag after all: what follows is read by what held it. */
  const abandon = (tag: Extract<Frame, { in: "tag" }>) => {
    blank(tag.start, tag.start + 1);
    stack.pop();
  };

  /** The index after the `>` that balances the `<` at `from`, or -1. */
  const typeArgumentsEnd = (from: number) => {
    const stop = Math.min(text.length, from + MAX_TYPE_ARGUMENTS);
    let depth = 0;
    for (let end = from; end < stop; end += 1) {
      if (text[end] === "<") depth += 1;
      else if (text[end] === ">" && text[end - 1] !== "=") depth -= 1;
      if (depth === 0) return end + 1;
    }
    return -1;
  };

  const inTag = (tag: Extract<Frame, { in: "tag" }>) => {
    const char = text[at]!;
    const next = text[at + 1];
    if (char === ">") endTag(tag);
    else if (char === '"' || char === "'") {
      const close = closingQuote(char, at + 1);
      if (close >= 0) blank(at + 1, close);
      at = close < 0 ? at + 1 : close + 1;
    } else if (expression()) return;
    else if (tag.jsx && char === "/" && (next === "/" || next === "*")) {
      const end = skip(at + 2, next === "/" ? "\n" : "*/");
      blank(at, end);
      at = end;
    } else if (char === "<" && tag.jsx && at === tag.nameEnd) {
      // Type arguments: `<Select<string>`.
      const end = typeArgumentsEnd(at);
      if (end < 0) abandon(tag);
      else {
        blank(at, end);
        at = end;
      }
    } else if (
      char === "<" ||
      (tag.jsx && !/[\s\p{L}\p{N}_$.:=/-]/u.test(char))
    )
      abandon(tag);
    else at += 1;
  };

  const inText = (frame: Extract<Frame, { in: "text" }>) => {
    if (expression()) return;
    if (text.startsWith("<!--", at)) {
      const end = skip(at + 4, "-->");
      blank(at, end);
      at = end;
      return;
    }
    const closing = matchAt(TAG_CLOSE, text, at)?.[0];
    if (closing) {
      at += closing.length;
      if (!frame.element) return;
      stack.pop();
      previous = ")";
      return;
    }
    const tag = matchAt(TAG_OPEN, text, at);
    // `<>` is a JSX fragment; anywhere else it is text.
    if (tag && (tag[1] || (frame.element && text[at + 1] === ">"))) {
      const end = at + tag[0].length;
      stack.push({
        in: "tag",
        name: tag[1] ?? "",
        start: at,
        nameEnd: end,
        jsx: frame.element,
      });
      at = end;
      return;
    }
    blank(at, at + 1);
    at += 1;
  };

  while (at < text.length) {
    const frame = stack[stack.length - 1]!;
    if (frame.in === "code") inCode(frame);
    else if (frame.in === "tag") inTag(frame);
    else if (frame.in === "text") inText(frame);
    else if (text[at] === "`") {
      stack.pop();
      previous = "`";
      at += 1;
    } else if (text.startsWith("${", at)) {
      stack.push({ in: "code", depth: 0, from: at + 1 });
      previous = "{";
      at += 2;
    } else {
      const length = text[at] === "\\" ? 2 : 1;
      blank(at, at + length);
      at += length;
    }
  }
  const open =
    svelte || vue
      ? stack.find((frame) => frame.in === "code" && frame.from >= 0)
      : undefined;
  return {
    mask: out.join(""),
    unclosed: open?.in === "code" ? open.from : undefined,
  };
}

export function maskMarkup(ext: string, text: string): string {
  const literal = new Set<number>();
  for (let retry = 0; ; retry += 1) {
    // A brace that never closes is text, so that it can never hide a tag.
    const read = scan(ext, text, retry < MAX_RETRIES ? literal : null);
    if (read.unclosed === undefined) return read.mask;
    literal.add(read.unclosed);
  }
}
