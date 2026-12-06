import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  exportAdaptiveTokens,
  ADAPTIVE_FONT_FAMILIES,
  ADAPTIVE_SPACING,
} from "../../src/core/adaptive-tokens";
import { exportDesignArtifacts } from "../../src/core/export";
import { importAdaptiveBundle } from "../../src/studio/adaptive-import";

const bundle = importAdaptiveBundle(
  await readFile("design/generated/shared-workshop/bundle.json", "utf8"),
);

/** `--name: value;` lines of a `:root` block, as a map. */
function variables(css: string) {
  const match = /^:root \{\n([\s\S]*)\n\}\n$/.exec(css);
  expect(match, css).not.toBeNull();
  const entries = match![1]!.split("\n").map((line) => {
    const parsed = /^ {2}(--[a-z-]+): ([^;]+);$/.exec(line);
    expect(parsed, line).not.toBeNull();
    return [parsed![1]!, parsed![2]!] as const;
  });
  return new Map(entries);
}

describe("exportAdaptiveTokens", () => {
  it("exports every token of every proposal of a bundle, as DTCG JSON", () => {
    for (const spec of bundle.proposals) {
      const { tokens, typography, density } = spec.composition;
      const json = JSON.parse(exportAdaptiveTokens(spec).tokensJson);
      expect(Object.keys(json).sort(), spec.id).toEqual([
        "color",
        "spacing",
        "typography",
      ]);
      expect(json.color).toEqual({
        background: { $type: "color", $value: tokens.background },
        text: { $type: "color", $value: tokens.text },
        accent: { $type: "color", $value: tokens.accent },
      });
      expect(json.typography).toEqual({
        family: {
          $type: "fontFamily",
          $value: ADAPTIVE_FONT_FAMILIES[typography],
        },
      });
      expect(json.spacing).toEqual({
        gap: { $type: "dimension", $value: `${ADAPTIVE_SPACING[density]}px` },
      });
    }
  });

  it("emits CSS custom properties that match the JSON token for token", () => {
    for (const spec of bundle.proposals) {
      const { tokensJson, css } = exportAdaptiveTokens(spec);
      const json = JSON.parse(tokensJson) as Record<
        string,
        Record<string, { $value: string }>
      >;
      const found = variables(css);
      // Same names as the legacy export for the shared tokens.
      const expected = new Map<string, string>([
        ["--color-background", json.color!.background!.$value],
        ["--color-text", json.color!.text!.$value],
        ["--color-accent", json.color!.accent!.$value],
        ["--font-family", json.typography!.family!.$value],
        ["--spacing-gap", json.spacing!.gap!.$value],
      ]);
      expect([...found].sort(), spec.id).toEqual([...expected].sort());
    }
  });

  it("covers all three typography families and densities, and tells them apart", () => {
    const outputs = new Set(
      bundle.proposals.map((spec) => exportAdaptiveTokens(spec).css),
    );
    expect(outputs.size).toBeGreaterThan(1);
    const base = structuredClone(bundle.proposals[0]!);
    for (const typography of ["system", "serif", "mono"] as const)
      for (const density of ["compact", "balanced", "spacious"] as const) {
        const spec = {
          ...base,
          composition: { ...base.composition, typography, density },
        };
        const css = variables(exportAdaptiveTokens(spec).css);
        expect(css.get("--font-family")).toBe(
          ADAPTIVE_FONT_FAMILIES[typography],
        );
        expect(css.get("--spacing-gap")).toBe(`${ADAPTIVE_SPACING[density]}px`);
      }
  });

  it("uses the values the adaptive preview renders with", async () => {
    const css = await readFile("src/studio/adaptive.css", "utf8");
    for (const [name, stack] of Object.entries(ADAPTIVE_FONT_FAMILIES))
      expect(css).toContain(
        `.adaptive-type-${name} {\n  font-family: ${stack};\n}`,
      );
    expect(css).toContain(".adaptive-preview {\n  --space: 24px;");
    for (const [name, px] of Object.entries(ADAPTIVE_SPACING))
      if (name !== "balanced")
        expect(css).toContain(`.adaptive-${name} {\n  --space: ${px}px;\n}`);
    expect(ADAPTIVE_SPACING.balanced).toBe(24);
  });

  it("is pure, validates its input and never emits what is not a token", () => {
    const spec = bundle.proposals[0]!;
    const before = JSON.stringify(spec);
    expect(exportAdaptiveTokens(spec)).toEqual(exportAdaptiveTokens(spec));
    expect(JSON.stringify(spec)).toBe(before);
    expect(() => exportAdaptiveTokens({ id: "nope" })).toThrow();
    expect(() => exportAdaptiveTokens(null)).toThrow();
    const broken = structuredClone(spec);
    broken.composition.tokens.accent = "red; } body { display: none";
    expect(() => exportAdaptiveTokens(broken)).toThrow();
  });

  it("rejects what the legacy export accepts, and the other way round", async () => {
    // The two exports serve two schemas; neither takes the other's spec.
    const legacy = { schemaVersion: "1.0", id: "x" };
    expect(() => exportAdaptiveTokens(legacy)).toThrow();
    expect(() =>
      exportDesignArtifacts(bundle.proposals[0], {
        revision: 1,
        selectedAt: "2025-01-01T00:00:00.000Z",
      }),
    ).toThrow();
  });
});
