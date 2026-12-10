import { validateAdaptiveBundle, type AdaptiveSpec } from "../core/adaptive";
import { adaptiveAppearanceIssues } from "./adaptive-rendering";

/**
 * The largest bundle (and context) accepted as input, in MiB. Nine proposals
 * with a document at the 128 KiB cap of a multi-view surface take 1.125 MiB raw
 * and about 2.25 MiB when JSON escapes every character as a two-byte sequence;
 * the manifests (assets travel as declarations, never as bytes), the structured
 * specs and the brief stay under 1 MiB. So 4 MiB fits nine cap-sized documents
 * of ordinary HTML with margin and stays bounded. It is not a bound for every
 * serialization: a Unicode escape takes six bytes for one character, and such a
 * bundle is refused by the size check.
 */
export const MAX_BUNDLE_MIB = 4;
export const MAX_BUNDLE_BYTES = MAX_BUNDLE_MIB * 1024 * 1024;

/** Compare geometry and hierarchy, independent of names, identifiers and palette. */
export function compositionProfile(spec: AdaptiveSpec): string {
  const byId = new Map(spec.sections.map((section) => [section.id, section]));
  const positions = new Map(spec.order.map((id, index) => [id, index]));
  const { layout, columns, ratio, strategy } = spec.composition;
  return JSON.stringify({
    layout,
    columns,
    ratio,
    strategy,
    sections: spec.order.map((id) => {
      const section = byId.get(id)!;
      return [
        section.kind,
        section.span,
        section.alignment,
        section.emphasis,
        id === spec.primaryFocus,
      ];
    }),
    narrowOrder: spec.responsive.narrowOrder.map((id) => positions.get(id)),
  });
}

/** Parse and validate the complete artifact before a caller changes state. */
export function importAdaptiveBundle(input: string) {
  if (new TextEncoder().encode(input).byteLength > MAX_BUNDLE_BYTES)
    throw new Error(
      `Bundle exceeds the ${MAX_BUNDLE_MIB} MiB UTF-8 size limit.`,
    );
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch {
    throw new Error("Bundle is not valid JSON.");
  }
  const result = validateAdaptiveBundle(value);
  if (!result.success)
    throw new Error(
      `Invalid bundle: ${result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`,
    );
  const profiles = new Set<string>();
  for (const spec of result.data.proposals) {
    if (adaptiveAppearanceIssues(spec.composition.tokens).length)
      throw new Error(`Insufficient palette contrast in ${spec.name}.`);
    const profile = compositionProfile(spec);
    if (profiles.has(profile))
      throw new Error(`Duplicate composition in ${spec.name}.`);
    profiles.add(profile);
  }
  return result.data;
}

export function generatedBundlePath(slug: string): string | null {
  return /^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)
    ? `/design/generated/${slug}/bundle.json`
    : null;
}
