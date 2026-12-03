import { describe, expect, it } from "vitest";
import { fixture, freeArtifact } from "../fixtures/adaptive-cases";
import workshop from "../../design/generated/shared-workshop/bundle.json";
import archive from "../../design/generated/reading-archive/bundle.json";
import {
  importAdaptiveBundle,
  compositionProfile,
  generatedBundlePath,
  MAX_BUNDLE_BYTES,
} from "../../src/studio/adaptive-import";

function validBundle() {
  const { brief, spec } = fixture();
  return {
    schemaVersion: "2.0",
    brief,
    proposals: Array.from({ length: 9 }, (_, i) => ({
      ...structuredClone(spec),
      id: `proposal-${i}`,
      track: (i < 6 ? "focused" : "exploratory") as "focused" | "exploratory",
      ...(i >= 6 ? { tradeoff: "May slow scanning" } : {}),
      primaryFocus: spec.sections[i % spec.sections.length]!.id,
      composition: { ...spec.composition, columns: i < 5 ? 3 : 4 },
    })),
  };
}

describe("untrusted bundle import", () => {
  it("accepts the two authored project artifacts", () => {
    for (const bundle of [workshop, archive]) {
      const accepted = importAdaptiveBundle(JSON.stringify(bundle));
      expect(
        accepted.proposals.filter((spec) => spec.track === "focused"),
      ).toHaveLength(6);
      expect(
        accepted.proposals.filter((spec) => spec.track === "exploratory"),
      ).toHaveLength(3);
    }
  });
  it("round-trips explicit item detail references and rejects invalid targets", () => {
    const bundle = validBundle();
    const collection = bundle.proposals[0]!.sections.find(
      (section) => section.kind === "collection",
    )!;
    if (collection.kind !== "collection") throw new Error("Missing collection");
    collection.items[0]!.detailTarget = "detail";
    const imported = importAdaptiveBundle(JSON.stringify(bundle));
    const importedCollection = imported.proposals[0]!.sections.find(
      (section) => section.kind === "collection",
    )!;
    expect(
      importedCollection.kind === "collection" &&
        importedCollection.items[0]!.detailTarget,
    ).toBe("detail");
    for (const target of ["missing", "intro", "https://example.com", ""]) {
      collection.items[0]!.detailTarget = target;
      expect(() => importAdaptiveBundle(JSON.stringify(bundle))).toThrow(
        /Invalid bundle/i,
      );
    }
  });
  it("round-trips collection presentation and rejects a misaligned import", () => {
    const bundle = validBundle();
    const comparison = fixture("archive", "comparison").spec.sections.find(
      (section) => section.kind === "collection",
    )!;
    for (const proposal of bundle.proposals) {
      const index = proposal.sections.findIndex(
        (section) => section.kind === "collection",
      );
      proposal.sections[index] = structuredClone(comparison);
    }
    const imported = importAdaptiveBundle(JSON.stringify(bundle));
    expect(importAdaptiveBundle(JSON.stringify(imported))).toEqual(imported);
    const collection = bundle.proposals[0]!.sections.find(
      (section) => section.kind === "collection",
    )!;
    if (
      collection.kind !== "collection" ||
      collection.presentation?.type !== "comparison"
    )
      throw new Error("Missing comparison");
    collection.presentation.rows[0]!.title = "Wrong";
    expect(() => importAdaptiveBundle(JSON.stringify(bundle))).toThrow(
      /Invalid bundle/i,
    );
  });
  it("accepts nine distinct profiles and rejects recolored duplicates", () => {
    const bundle = validBundle();
    expect(importAdaptiveBundle(JSON.stringify(bundle)).proposals).toHaveLength(
      9,
    );
    const copy = structuredClone(bundle.proposals[0]!);
    copy.id = bundle.proposals[1]!.id;
    copy.composition.tokens.accent = "#0000aa";
    bundle.proposals[1] = copy;
    expect(() => importAdaptiveBundle(JSON.stringify(bundle))).toThrow(
      /duplicate/i,
    );
  });
  it("normalizes identifiers while retaining geometry", () => {
    const spec = validBundle().proposals[0]!;
    const renamed = structuredClone(spec);
    renamed.sections.forEach((s, i) => {
      s.id = `renamed-${i}`;
    });
    renamed.order = spec.order.map(
      (id) => renamed.sections[spec.sections.findIndex((s) => s.id === id)]!.id,
    );
    renamed.responsive.narrowOrder = spec.responsive.narrowOrder.map(
      (id) => renamed.sections[spec.sections.findIndex((s) => s.id === id)]!.id,
    );
    renamed.primaryFocus =
      renamed.sections[
        spec.sections.findIndex((s) => s.id === spec.primaryFocus)
      ]!.id;
    expect(compositionProfile(renamed as typeof spec)).toEqual(
      compositionProfile(spec as typeof spec),
    );
  });
  it("rejects palette failures and UTF-8 oversized input", () => {
    const bundle = validBundle();
    bundle.proposals[8]!.composition.tokens.accent = "#ffffff";
    expect(() => importAdaptiveBundle(JSON.stringify(bundle))).toThrow(
      /contrast/i,
    );
    expect(() =>
      importAdaptiveBundle("é".repeat(MAX_BUNDLE_BYTES / 2 + 1)),
    ).toThrow(/size/i);
  });
  it("rejects malformed, incomplete, and incorrect track counts", () => {
    const bundle = validBundle();
    expect(() => importAdaptiveBundle("{")).toThrow(/JSON/);
    expect(() =>
      importAdaptiveBundle(
        JSON.stringify({ ...bundle, proposals: bundle.proposals.slice(0, 8) }),
      ),
    ).toThrow(/Invalid bundle/);
    bundle.proposals[8]!.track = "focused";
    expect(() => importAdaptiveBundle(JSON.stringify(bundle))).toThrow(
      /six focused/i,
    );
    bundle.proposals[8]!.track = "exploratory";
    bundle.brief.context.audience = [];
    expect(() => importAdaptiveBundle(JSON.stringify(bundle))).toThrow(
      /Who will use it/,
    );
  });
  it("derives paths from strict slugs only", () => {
    expect(generatedBundlePath("reading-archive")).toBe(
      "/design/generated/reading-archive/bundle.json",
    );
    for (const invalid of ["../secret", "https://example.org", "a/b", "A", ""])
      expect(generatedBundlePath(invalid)).toBeNull();
  });
  it("imports a free proposal, round-trips it and keeps structured proposals unchanged", () => {
    const bundle = validBundle();
    const structured = importAdaptiveBundle(JSON.stringify(bundle));
    (bundle.proposals[3] as Record<string, unknown>).free = freeArtifact();
    const imported = importAdaptiveBundle(JSON.stringify(bundle));
    expect(imported.proposals[3]!.free?.assets.map((a) => a.id)).toEqual([
      "grain",
      "hero-photo",
    ]);
    expect(imported.proposals.filter((spec) => spec.free)).toHaveLength(1);
    expect(imported.proposals[3]!.sections).toEqual(
      structured.proposals[3]!.sections,
    );
    expect(importAdaptiveBundle(JSON.stringify(imported))).toEqual(imported);
  });
  it("imports nothing when a free proposal breaks a rule", () => {
    const base = freeArtifact();
    const broken: Record<string, unknown>[] = [
      {
        ...base,
        assets: [
          { ...base.assets[0]!, mediaType: "text/html" },
          base.assets[1],
        ],
      },
      {
        ...base,
        assets: [base.assets[0], { ...base.assets[1]!, alt: undefined }],
      },
      { ...base, document: base.document + "<i>asset:ghost</i>" },
      { ...base, assets: [base.assets[0]] },
      { ...base, document: base.document + "x".repeat(70000) },
      {
        ...base,
        assets: [base.assets[0], { ...base.assets[1]!, illustrative: false }],
      },
    ];
    for (const free of broken) {
      const bundle = validBundle();
      (bundle.proposals[3] as Record<string, unknown>).free = free;
      expect(() => importAdaptiveBundle(JSON.stringify(bundle))).toThrow(
        /Invalid bundle: proposals\.3\.free\./,
      );
    }
  });
});
