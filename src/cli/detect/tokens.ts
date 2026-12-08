import type { ProjectProfile } from "../../core/project-profile";
import { HTML_EXTENSIONS, STYLE_EXTENSIONS, isThemeSource } from "./common";
import { blocksNamed, flatten } from "./literal";
import type { Project } from "./scan";

/**
 * Design tokens: CSS custom properties (including Tailwind v4 `@theme`), Sass
 * and Less variables, `font-family` declarations and Google Fonts links,
 * `tailwind.config.*` (`colors`, `fontFamily`, `spacing`), theme files and
 * design-token sources (DTCG-style JSON).
 */

const COLOR_VALUE =
  /^(#[\da-f]{3,8}|(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix)\(.*\))$/i;
const BARE_HSL =
  /^\d{1,3}(\.\d+)?(deg)?\s+\d{1,3}(\.\d+)?%\s+\d{1,3}(\.\d+)?%(\s*\/\s*[\d.%]+)?$/;
const BARE_RGB = /^\d{1,3}\s+\d{1,3}\s+\d{1,3}$/;
const COLOR_NAME =
  /color|colour|(^|[-_])(bg|background|foreground|primary|secondary|accent|surface|border|ring|muted|destructive|brand|ink|text)([-_]|$)/i;
const LENGTH = /^-?[\d.]+(px|rem|em|%|vw|vh|ch|pt)?$|^calc\(/i;

function classifyToken(
  name: string,
  value: string,
): "colors" | "fonts" | "spacing" | undefined {
  if (COLOR_VALUE.test(value) || BARE_HSL.test(value)) return "colors";
  if (COLOR_NAME.test(name) && (BARE_RGB.test(value) || /^var\(/.test(value)))
    return "colors";
  if (
    /font|family|typeface/i.test(name) &&
    !/size|weight|style|height|spacing|stretch|variant/i.test(name) &&
    /[a-z]/i.test(value) &&
    !/^[\d.]/.test(value)
  )
    return "fonts";
  if (
    /(^|[-_])(space|spacing|gap|gutter|padding|margin)([-_\d]|$)/i.test(name) &&
    LENGTH.test(value)
  )
    return "spacing";
  return undefined;
}

/** A percent escape cut in the middle (a truncated file) must not abort the profile. */
const decode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");

export function analyzeTokens(project: Project): ProjectProfile["tokens"] {
  const { readFiles, texts } = project;
  const tokens: ProjectProfile["tokens"] = {
    colors: [],
    fonts: [],
    spacing: [],
  };
  const seenTokens = new Set<string>();
  const addToken = (
    group: "colors" | "fonts" | "spacing",
    name: string,
    rawValue: string,
    path: string,
  ) => {
    const value = rawValue
      .replace(/\s*!important\s*$/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!name || !value || value.length > 200 || name.length > 100) return;
    const key = `${group}|${name}|${value}|${path}`;
    if (seenTokens.has(key) || tokens[group].length >= 100) return;
    seenTokens.add(key);
    tokens[group].push({ name, value, path });
  };
  const addClassified = (name: string, value: string, path: string) => {
    const group = classifyToken(name, value.trim());
    if (group) addToken(group, name, value, path);
  };
  for (const file of readFiles) {
    const text = texts.get(file.rel)!;
    const lower = file.name.toLowerCase();
    if (STYLE_EXTENSIONS.has(file.ext) || HTML_EXTENSIONS.has(file.ext)) {
      const css = stripComments(text);
      for (const match of css.matchAll(
        /(--[\w-]+)\s*:\s*([^;{}]+?)\s*(?=;|\})/g,
      ))
        addClassified(match[1]!, match[2]!, file.rel);
      if (file.ext === ".scss" || file.ext === ".sass")
        for (const match of css.matchAll(
          /^\s*\$([\w-]+)\s*:\s*([^;]+?)\s*(?:!default\s*)?;/gm,
        ))
          addClassified(`$${match[1]}`, match[2]!, file.rel);
      if (file.ext === ".less")
        for (const match of css.matchAll(/^\s*@([\w-]+)\s*:\s*([^;]+);/gm))
          addClassified(`@${match[1]}`, match[2]!, file.rel);
      let families = 0;
      for (const match of css.matchAll(
        /(?<![\w-])font-family\s*:\s*([^;{}]+)/g,
      )) {
        const value = match[1]!.trim();
        if (!/var\(|inherit|initial/.test(value) && families < 10) {
          families += 1;
          addToken("fonts", "font-family", value, file.rel);
        }
      }
      for (const match of text.matchAll(
        /fonts\.googleapis\.com\/css2?\?([^"')\s]+)/g,
      ))
        for (const family of match[1]!
          .split("&")
          .filter((part) => part.startsWith("family=")))
          addToken(
            "fonts",
            "google-font",
            decode(family.slice(7).split(":")[0]!.replace(/\+/g, " ")),
            file.rel,
          );
    }
    if (/^tailwind\.config\./.test(lower) || isThemeSource(file)) {
      if (file.ext === ".json") {
        try {
          const walk = (node: unknown, trail: string[], depth: number) => {
            if (!node || typeof node !== "object" || depth > 6) return;
            const record = node as Record<string, unknown>;
            const leaf = record["$value"] ?? record["value"];
            if (typeof leaf === "string" || typeof leaf === "number") {
              const type = String(record["$type"] ?? record["type"] ?? "");
              const value = String(leaf);
              const name = trail.join(".");
              if (type === "color" || COLOR_VALUE.test(value))
                addToken("colors", name, value, file.rel);
              else if (/font/i.test(type))
                addToken("fonts", name, value, file.rel);
              else if (/dimension|spacing/i.test(type))
                addToken("spacing", name, value, file.rel);
              return;
            }
            for (const [key, child] of Object.entries(record))
              walk(child, [...trail, key], depth + 1);
          };
          walk(JSON.parse(text), [], 0);
        } catch {
          /* not JSON */
        }
      } else {
        for (const block of blocksNamed(text, "colors"))
          for (const [name, value] of flatten(block))
            addToken("colors", name, value, file.rel);
        for (const block of blocksNamed(text, "fontFamily"))
          for (const [name, value] of Object.entries(block)) {
            const list = Array.isArray(value)
              ? value
                  .filter((item): item is string => typeof item === "string")
                  .join(", ")
              : typeof value === "string"
                ? value
                : "";
            if (list) addToken("fonts", name, list, file.rel);
          }
        for (const block of blocksNamed(text, "spacing"))
          for (const [name, value] of flatten(block))
            addToken("spacing", name, value, file.rel);
        for (const match of text.matchAll(
          /([A-Za-z_$][\w$]*|["'][\w-]+["'])\s*[:=]\s*["'](#[\da-fA-F]{3,8}|(?:rgb|hsl)a?\([^)"']*\))["']/g,
        ))
          addToken(
            "colors",
            match[1]!.replace(/["']/g, ""),
            match[2]!,
            file.rel,
          );
        for (const match of text.matchAll(
          /\bfontFamily\s*:\s*["']([^"']+)["']/g,
        ))
          addToken("fonts", "fontFamily", match[1]!, file.rel);
      }
    }
  }
  return tokens;
}
