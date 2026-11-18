import type { AdaptiveSpec } from "../core/adaptive";
import { contrastRatio } from "../core/pipeline";

export type AdaptiveAppearanceIssue = {
  pair: "text/background" | "accent/background";
  ratio: number;
};

/** Check token pairs without mutating them; this is not an accessibility audit. */
export function adaptiveAppearanceIssues(
  tokens: AdaptiveSpec["composition"]["tokens"],
): AdaptiveAppearanceIssue[] {
  const pairs = [
    {
      pair: "text/background" as const,
      ratio: contrastRatio(tokens.text, tokens.background),
    },
    {
      pair: "accent/background" as const,
      ratio: contrastRatio(tokens.accent, tokens.background),
    },
  ];
  return pairs.filter(({ ratio }) => ratio < 4.5);
}
