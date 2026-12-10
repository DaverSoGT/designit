/**
 * A light view of a source file, so a signal counts only when it is real code:
 * a name that appears inside a comment, a string or a template literal is not
 * a call or a JSX element, and a library is "used" by a file only when that
 * file imports it.
 *
 * `code` is the text with comments, the content of string and template
 * literals and regular expression literals blanked out (same length, newlines
 * kept, quote characters kept), so a pattern found in `code` at an index can
 * be read from the original text at the same index. `imports` are the module
 * specifiers of `import ... from "x"`, `import "x"`, `import("x")` and
 * `require("x")` found in code (Dart's `import 'package:x'` too).
 *
 * It is a lexer, not a parser: single- and double-quoted strings end at the end
 * of their line, so a stray apostrophe in JSX text can only spoil its own line.
 */

export interface SourceView {
  code: string;
  imports: string[];
}

const IMPORT_BEFORE = /(?:\bfrom|\bimport|\brequire\s*\(|\bimport\s*\()\s*$/;
/** A `/` after one of these starts a regular expression, not a division. */
const REGEX_AFTER = new Set([..."(,=:[!&|?{;+*%~^"]);

export function viewSource(text: string): SourceView {
  const out = text.split(""); // UTF-16 code units, like every index below
  const imports: string[] = [];
  const blank = (from: number, to: number) => {
    for (let at = from; at < to; at += 1)
      if (out[at] !== "\n" && out[at] !== "\r") out[at] = " ";
  };
  /** The end (exclusive) of a template literal whose opening backtick is at `start - 1`. */
  const template = (start: number): number => {
    let at = start;
    while (at < text.length) {
      const char = text[at]!;
      if (char === "\\") at += 2;
      else if (char === "`") return at + 1;
      else if (char === "$" && text[at + 1] === "{") {
        let depth = 1;
        at += 2;
        while (at < text.length && depth > 0) {
          const inner = text[at]!;
          if (inner === "{") depth += 1;
          else if (inner === "}") depth -= 1;
          else if (inner === "`") {
            at = template(at + 1);
            continue;
          } else if (inner === '"' || inner === "'") {
            at += 1;
            while (at < text.length && text[at] !== inner && text[at] !== "\n")
              at += text[at] === "\\" ? 2 : 1;
          }
          at += 1;
        }
      } else at += 1;
    }
    return text.length;
  };

  let previous = ""; // the last significant character of code
  let at = 0;
  while (at < text.length) {
    const char = text[at]!;
    const next = text[at + 1];
    if (char === "/" && next === "/") {
      let end = text.indexOf("\n", at);
      if (end < 0) end = text.length;
      blank(at, end);
      at = end;
    } else if (char === "/" && next === "*") {
      const close = text.indexOf("*/", at + 2);
      const end = close < 0 ? text.length : close + 2;
      blank(at, end);
      at = end;
    } else if (char === '"' || char === "'") {
      let end = at + 1;
      while (end < text.length && text[end] !== char && text[end] !== "\n")
        end += text[end] === "\\" ? 2 : 1;
      const closed = text[end] === char;
      if (
        closed &&
        IMPORT_BEFORE.test(out.slice(Math.max(0, at - 40), at).join(""))
      )
        imports.push(text.slice(at + 1, end));
      blank(at + 1, Math.min(end, text.length));
      at = closed ? end + 1 : end;
      previous = char;
    } else if (char === "`") {
      const end = template(at + 1);
      blank(at + 1, Math.max(at + 1, end - 1));
      at = end;
      previous = "`";
    } else if (
      char === "/" &&
      (previous === "" || REGEX_AFTER.has(previous)) &&
      next !== undefined
    ) {
      let end = at + 1;
      let inClass = false;
      while (end < text.length && text[end] !== "\n") {
        const inner = text[end]!;
        if (inner === "\\") end += 1;
        else if (inner === "[") inClass = true;
        else if (inner === "]") inClass = false;
        else if (inner === "/" && !inClass) break;
        end += 1;
      }
      if (text[end] === "/") {
        blank(at + 1, end);
        at = end + 1;
      } else at += 1;
      previous = "/";
    } else {
      if (!/\s/.test(char)) previous = char;
      at += 1;
    }
  }
  return { code: out.join(""), imports };
}
