import { describe, expect, it } from "vitest";
import {
  DesignSpecSchema,
  employeeBrief,
  employeeData,
  generateDemo,
  exportDesignArtifacts,
} from "../../src/core";

const presentations = [
  "operations-console",
  "editorial-report",
  "people-directory",
  "status-board",
  "workforce-analytics",
  "master-detail",
] as const;

describe("compatible presentation contract", () => {
  it("accepts and exports legacy v1.0 specs unchanged", async () => {
    const { specs } = await generateDemo(employeeBrief, "legacy");
    for (const spec of specs) {
      expect(DesignSpecSchema.parse(spec)).toEqual(spec);
      const exported = exportDesignArtifacts(spec, {
        revision: 1,
        selectedAt: "2026-11-16T00:00:00.000Z",
      });
      expect(JSON.parse(exported.specJson)).toEqual(spec);
      expect(JSON.parse(exported.specJson)).not.toHaveProperty("presentation");
    }
    expect(employeeData.employees).toHaveLength(3);
  });

  it.each(presentations)(
    "validates and exports bounded %s presentation",
    async (presentation) => {
      const { specs } = await generateDemo(employeeBrief, "legacy");
      const candidate = {
        ...specs[0]!,
        presentation,
        layoutFingerprint: {
          ...specs[0]!.layoutFingerprint,
          structure: presentation,
        },
      };
      const parsed = DesignSpecSchema.safeParse(candidate);
      expect(parsed.success).toBe(true);
      const exported = exportDesignArtifacts(
        DesignSpecSchema.parse(candidate),
        { revision: 1, selectedAt: "2026-11-16T00:00:00.000Z" },
      );
      expect(JSON.parse(exported.specJson)).toEqual(candidate);
      expect(JSON.parse(exported.tokensJson).color.background.$value).toBe(
        candidate.tokens.background,
      );
      expect(exported.css).toContain(
        `--color-accent: ${candidate.tokens.accent}`,
      );
    },
  );

  it("rejects unknown or inconsistent presentations without relaxing strict input", async () => {
    const { specs } = await generateDemo(employeeBrief, "legacy");
    const legacy = specs[0]!;
    expect(
      DesignSpecSchema.safeParse({
        ...legacy,
        presentation: "<script>execute()</script>",
      }).success,
    ).toBe(false);
    expect(
      DesignSpecSchema.safeParse({ ...legacy, presentation: "master-detail" })
        .success,
    ).toBe(false);
    expect(
      DesignSpecSchema.safeParse({
        ...legacy,
        layoutFingerprint: {
          ...legacy.layoutFingerprint,
          structure: "master-detail",
        },
      }).success,
    ).toBe(false);
    expect(
      DesignSpecSchema.safeParse({
        ...legacy,
        arbitraryCss: "url(https://invalid.test)",
      }).success,
    ).toBe(false);
  });
});
