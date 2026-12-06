import { AdaptiveSpecSchema, type AdaptiveSpec } from "./adaptive";
import { cssRoot, dtcgToken } from "./export";

/**
 * Font stacks of the three `composition.typography` values, exactly as the
 * adaptive preview renders them (`.adaptive-type-*` in src/studio/adaptive.css;
 * a test keeps the two in step).
 */
export const ADAPTIVE_FONT_FAMILIES: Record<
  AdaptiveSpec["composition"]["typography"],
  string
> = {
  system: "system-ui, sans-serif",
  serif: "Georgia, serif",
  mono: "ui-monospace, monospace",
};

/**
 * Pixels of the preview's `--space` for each `composition.density`
 * (`.adaptive-preview`, `.adaptive-compact`, `.adaptive-spacious` in
 * src/studio/adaptive.css): the gap between and around its blocks.
 */
export const ADAPTIVE_SPACING: Record<
  AdaptiveSpec["composition"]["density"],
  number
> = { compact: 12, balanced: 24, spacious: 40 };

export interface AdaptiveTokens {
  /** DTCG-style JSON: `color`, `typography` and `spacing` groups. */
  tokensJson: string;
  /** The same tokens as CSS custom properties in a `:root` block. */
  css: string;
}

/**
 * Pure export of the tokens of an adaptive (schema 2.0) proposal, the
 * counterpart of `exportDesignArtifacts` for the legacy `DesignSpec`. Its
 * tokens are the three colours (`background`, `text`, `accent`), the font
 * family and the density's spacing; the spec has nothing else to export (no
 * surface, border or radius). The JSON and the CSS come from one list, so they
 * cannot disagree, and the names for shared tokens (`--color-*`,
 * `--spacing-gap`) are the ones the legacy export uses. Throws when the input
 * is not a valid adaptive spec.
 */
export function exportAdaptiveTokens(input: unknown): AdaptiveTokens {
  const { composition } = AdaptiveSpecSchema.parse(input);
  const family = ADAPTIVE_FONT_FAMILIES[composition.typography];
  const gap = `${ADAPTIVE_SPACING[composition.density]}px`;
  const colors = {
    background: composition.tokens.background,
    text: composition.tokens.text,
    accent: composition.tokens.accent,
  };
  const dtcg = {
    color: Object.fromEntries(
      Object.entries(colors).map(([key, value]) => [
        key,
        dtcgToken("color", value),
      ]),
    ),
    typography: { family: dtcgToken("fontFamily", family) },
    spacing: { gap: dtcgToken("dimension", gap) },
  };
  const css = cssRoot([
    ...Object.entries(colors).map(
      ([key, value]) => [`--color-${key}`, value] as const,
    ),
    ["--font-family", family],
    ["--spacing-gap", gap],
  ]);
  return { tokensJson: JSON.stringify(dtcg, null, 2), css };
}
