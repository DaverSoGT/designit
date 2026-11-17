import { describe, expect, it } from "vitest";
import {
  demoSpecs,
  employeeBrief,
  employeeData,
  DesignSpecSchema,
  generateDesigns,
  generateDemo,
  contrastRatio,
  exportDesignArtifacts,
} from "../../src/core";
import { presentationSpecs } from "../../src/core/presentations";

const families = [
  "operations-console",
  "editorial-report",
  "people-directory",
  "status-board",
  "workforce-analytics",
  "master-detail",
].sort();

describe("curated controlled presentation presets", () => {
  it("uses all six new presentations in the offline default", async () => {
    const result = await generateDemo(employeeBrief, "presentation-seed");
    expect(result.specs.map((spec) => spec.presentation).sort()).toEqual(
      families,
    );
    expect(result.diversity.ok).toBe(true);
  });
  it("produces six valid controlled families accepted by the unchanged diversity pipeline", async () => {
    const specs = presentationSpecs(employeeBrief, "presentation-seed");
    expect(specs).toEqual(
      presentationSpecs(employeeBrief, "presentation-seed"),
    );
    expect(specs).toHaveLength(6);
    expect(specs.map((spec) => spec.presentation).sort()).toEqual(families);
    for (const spec of specs) {
      expect(DesignSpecSchema.parse(spec)).toEqual(spec);
      expect(spec.layoutFingerprint.structure).toBe(spec.presentation);
    }
    const result = await generateDesigns(employeeBrief, {
      seed: "presentation-seed",
      provider: {
        async generate() {
          return specs;
        },
      },
    });
    expect(result.diversity.ok).toBe(true);
    expect(result.specs).toEqual(specs);
  });
  it("keeps the existing public legacy generator and data unchanged", () => {
    const legacy = demoSpecs(employeeBrief, "presentation-seed");
    expect(legacy).toHaveLength(6);
    expect(
      legacy.map((spec) => spec.layoutFingerprint.structure).sort(),
    ).toEqual(
      [
        "sidebar-workspace",
        "top-dashboard",
        "split-inspector",
        "task-rail",
        "search-canvas",
        "workflow-board",
      ].sort(),
    );
    for (const spec of legacy) expect(spec).not.toHaveProperty("presentation");
    expect(employeeData.employees).toHaveLength(3);
  });
  it("exports each preset faithfully with readable semantic color pairs", () => {
    for (const spec of presentationSpecs(employeeBrief, "presentation-seed")) {
      expect(
        contrastRatio(spec.tokens.text, spec.tokens.background),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(spec.tokens.accentText, spec.tokens.accent),
      ).toBeGreaterThanOrEqual(4.5);
      const artifacts = exportDesignArtifacts(spec, {
        revision: 1,
        selectedAt: "2026-11-16T00:00:00.000Z",
      });
      expect(JSON.parse(artifacts.specJson)).toEqual(spec);
      expect(artifacts.css).toContain(
        `--color-background: ${spec.tokens.background}`,
      );
      expect(JSON.parse(artifacts.tokensJson).color.accent.$value).toBe(
        spec.tokens.accent,
      );
    }
  });
});
