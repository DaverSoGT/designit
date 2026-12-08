/**
 * A forgiving reader of JavaScript object literals (Tailwind and theme
 * configs, `cva` variants): strings, numbers, arrays and objects are read,
 * every other expression becomes `null`. Nothing is evaluated.
 */

export type Literal =
  string | number | Literal[] | { [key: string]: Literal } | null;

/** A forgiving reader of JavaScript object literals (config files); expressions it cannot read become `null`. */
export function parseLiteral(source: string, from: number): [Literal, number] {
  let at = from;
  const skip = () => {
    for (;;) {
      while (at < source.length && /\s/.test(source[at]!)) at += 1;
      if (source.startsWith("//", at)) {
        while (at < source.length && source[at] !== "\n") at += 1;
      } else if (source.startsWith("/*", at)) {
        const end = source.indexOf("*/", at + 2);
        at = end < 0 ? source.length : end + 2;
      } else return;
    }
  };
  const string = (): string => {
    const quote = source[at]!;
    at += 1;
    let value = "";
    while (at < source.length && source[at] !== quote) {
      if (source[at] === "\\") at += 1;
      value += source[at] ?? "";
      at += 1;
    }
    at += 1;
    return value;
  };
  const expression = (): null => {
    let depth = 0;
    let previous = "";
    while (at < source.length) {
      const char = source[at]!;
      if (char === "/" && /[/*]/.test(source[at + 1] ?? "")) {
        skip();
        continue;
      }
      if (char === "/" && (!previous || "(,=:[!&|?{;".includes(previous))) {
        // a regular expression literal: its delimiters are not syntax
        for (at += 1; at < source.length && source[at] !== "/"; at += 1)
          if (source[at] === "\\" || source[at] === "\n") at += 1;
        at += 1;
        previous = "/";
        continue;
      }
      if (char === '"' || char === "'" || char === "`") {
        string();
        previous = char;
        continue;
      }
      if (!/\s/.test(char)) previous = char;
      if ("([{".includes(char)) depth += 1;
      else if (")]}".includes(char)) {
        if (depth === 0) break;
        depth -= 1;
      } else if (char === "," && depth === 0) break;
      at += 1;
    }
    return null;
  };
  const value = (): Literal => {
    skip();
    const char = source[at];
    if (char === "{") {
      at += 1;
      const object: { [key: string]: Literal } = {};
      for (let last = -1; ;) {
        if (at === last) return object; // no progress: give up on this object
        last = at;
        skip();
        while (source[at] === ",") {
          at += 1;
          skip();
        }
        if (at >= source.length || source[at] === "}") {
          at += 1;
          return object;
        }
        if (source.startsWith("...", at)) {
          expression();
          continue;
        }
        let key: string;
        if (source[at] === '"' || source[at] === "'") key = string();
        else {
          const match = /^[\w$-]+/.exec(source.slice(at, at + 100));
          if (!match) {
            expression();
            continue;
          }
          key = match[0];
          at += key.length;
        }
        skip();
        if (source[at] !== ":") continue;
        at += 1;
        object[key] = value();
      }
    }
    if (char === "[") {
      at += 1;
      const list: Literal[] = [];
      for (let last = -1; ;) {
        if (at === last) return list; // no progress: give up on this list
        last = at;
        skip();
        while (source[at] === ",") {
          at += 1;
          skip();
        }
        if (at >= source.length || source[at] === "]") {
          at += 1;
          return list;
        }
        list.push(value());
      }
    }
    if (char === '"' || char === "'" || char === "`") {
      const text = string();
      skip();
      // "a" + b and other expressions: not a plain string.
      if (source[at] !== "," && source[at] !== "}" && source[at] !== "]") {
        expression();
        return null;
      }
      return text;
    }
    const number = /^-?\d+(\.\d+)?/.exec(source.slice(at, at + 30));
    if (number) {
      const after = source[at + number[0].length];
      if (after === undefined || /[\s,}\]]/.test(after)) {
        at += number[0].length;
        return Number(number[0]);
      }
    }
    return expression();
  };
  const result = value();
  return [result, at];
}

/** Every `key: { ... }` block in `source`, parsed. */
export function blocksNamed(
  source: string,
  key: string,
): Record<string, Literal>[] {
  const found: Record<string, Literal>[] = [];
  const pattern = new RegExp(`\\b${key}\\s*:\\s*(?=\\{)`, "g");
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    const [parsed] = parseLiteral(source, match.index + match[0].length);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      found.push(parsed);
  }
  return found;
}

export function flatten(
  literal: Literal,
  prefix: string[] = [],
  depth = 0,
): [string, string][] {
  if (typeof literal === "string") return [[prefix.join("-"), literal]];
  if (typeof literal === "number") return [[prefix.join("-"), String(literal)]];
  if (!literal || Array.isArray(literal) || depth > 4) return [];
  const pairs: [string, string][] = [];
  for (const [key, child] of Object.entries(literal))
    pairs.push(
      ...flatten(
        child,
        key === "DEFAULT" ? prefix : [...prefix, key],
        depth + 1,
      ),
    );
  return pairs.filter(([name]) => name !== "");
}
