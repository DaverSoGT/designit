import {
  DesignSpecSchema,
  SelectionManifestSchema,
  type SelectionManifest,
} from "./contracts";

export interface SelectionOptions {
  revision: number;
  selectedAt: string;
  metadata?: Record<string, string>;
}
export interface DesignArtifacts {
  specJson: string;
  tokensJson: string;
  css: string;
  manifest: SelectionManifest;
  manifestJson: string;
}
/** One design token in the DTCG shape (`$type`, `$value`); shared by every token export. */
export const dtcgToken = (type: string, value: string | number) => ({
  $type: type,
  $value: value,
});
/** A `:root` block of CSS custom properties, one `[--name, value]` per line; shared by every token export. */
export const cssRoot = (properties: readonly (readonly [string, string])[]) =>
  `:root {\n${properties.map(([name, value]) => `  ${name}: ${value};`).join("\n")}\n}\n`;
/** Pure export: caller chooses file paths and persists/downloads the returned strings. */
export function exportDesignArtifacts(
  input: unknown,
  options: SelectionOptions,
): DesignArtifacts {
  const spec = DesignSpecSchema.parse(input);
  const manifest = SelectionManifestSchema.parse({
    schemaVersion: "1.0",
    specId: spec.id,
    briefId: spec.briefId,
    revision: options.revision,
    selectedAt: options.selectedAt,
    specVersion: spec.schemaVersion,
    metadata: options.metadata ?? {},
    artifacts: [
      "design-spec.json",
      "tokens.json",
      "tokens.css",
      "manifest.json",
    ],
  });
  const colors = {
    background: spec.tokens.background,
    surface: spec.tokens.surface,
    text: spec.tokens.text,
    "muted-text": spec.tokens.mutedText,
    accent: spec.tokens.accent,
    "accent-text": spec.tokens.accentText,
    border: spec.tokens.border,
  };
  const token = dtcgToken;
  const dtcg = {
    color: Object.fromEntries(
      Object.entries(colors).map(([key, value]) => [
        key,
        token("color", value),
      ]),
    ),
    spacing: {
      unit: token("dimension", `${spec.spacing.unit}px`),
      gap: token("dimension", `${spec.spacing.gap}px`),
    },
    radius: {
      control: token("dimension", `${spec.radius.control}px`),
      surface: token("dimension", `${spec.radius.surface}px`),
    },
  };
  const css = cssRoot([
    ...Object.entries(colors).map(
      ([key, value]) => [`--color-${key}`, value] as const,
    ),
    ["--spacing-unit", `${spec.spacing.unit}px`],
    ["--spacing-gap", `${spec.spacing.gap}px`],
    ["--radius-control", `${spec.radius.control}px`],
    ["--radius-surface", `${spec.radius.surface}px`],
  ]);
  return {
    specJson: JSON.stringify(spec, null, 2),
    tokensJson: JSON.stringify(dtcg, null, 2),
    css,
    manifest,
    manifestJson: JSON.stringify(manifest, null, 2),
  };
}
