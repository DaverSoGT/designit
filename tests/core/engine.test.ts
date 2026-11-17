import { describe, expect, it } from "vitest";
import {
  ProjectBriefSchema,
  DesignSpecSchema,
  employeeBrief,
  demoSpecs,
  employeeData,
  generateDemo,
  validateAndDiversify,
  exportDesignArtifacts,
  contrastRatio,
  type DesignProvider,
} from "../../src/core/index";

describe("contracts and demo generation", () => {
  it("validates bounded briefs and rejects invalid specs", () => {
    expect(ProjectBriefSchema.safeParse(employeeBrief).success).toBe(true);
    expect(
      ProjectBriefSchema.safeParse({ ...employeeBrief, problem: "" }).success,
    ).toBe(false);
    expect(
      ProjectBriefSchema.safeParse({
        ...employeeBrief,
        tasks: Array(101).fill("x"),
      }).success,
    ).toBe(false);
    expect(DesignSpecSchema.safeParse({ id: "incomplete" }).success).toBe(
      false,
    );
    expect(employeeData.employees.length).toBeGreaterThan(0);
  });
  it("produces six valid, structurally distinct specs reproducibly", async () => {
    const a = await generateDemo(employeeBrief, "seed-1");
    const b = await generateDemo(employeeBrief, "seed-1");
    expect(a.specs).toEqual(b.specs);
    expect(a.specs).toHaveLength(6);
    expect(
      a.specs.every((spec) => DesignSpecSchema.safeParse(spec).success),
    ).toBe(true);
    expect(
      new Set(a.specs.map((spec) => spec.layoutFingerprint.structure)).size,
    ).toBeGreaterThanOrEqual(4);
    expect(a.diversity.accepted).toHaveLength(6);
    expect(a.evaluations).toHaveLength(6);
    expect(a.stages.map((stage) => stage.name)).toContain("diversify");
  });
  it("rejects palette-only duplicates and retries only once with constraints", async () => {
    const demo = await generateDemo(employeeBrief, "seed");
    const duplicate = demo.specs[0]!;
    let calls = 0;
    const provider: DesignProvider = {
      async generate(request) {
        calls++;
        if (calls === 2)
          expect(request.constraints.missingAxes.length).toBeGreaterThan(0);
        return Array.from({ length: 6 }, (_, i) => ({
          ...duplicate,
          id: `copy-${i}`,
          tokens: {
            ...duplicate.tokens,
            accent: i % 2 ? "#000000" : "#ffffff",
          },
        }));
      },
    };
    const result = await validateAndDiversify(employeeBrief, provider, "seed");
    expect(calls).toBe(2);
    expect(result.ok).toBe(false);
    expect(result.accepted).toHaveLength(1);
    expect(result.rejected.length).toBeGreaterThan(0);
    expect(result.comparisons[0]!.explanation).toContain("structure");
  });
  it("retries when six accepted candidates use fewer than four structural families", async () => {
    const demo = await generateDemo(employeeBrief, "seed");
    const originals = demo.specs;
    const legacy = demoSpecs(employeeBrief, "seed");
    let calls = 0;
    const provider: DesignProvider = {
      async generate() {
        calls++;
        if (calls === 2) return originals;
        return legacy.map((spec, i) => ({
          ...spec,
          layoutFingerprint: {
            ...spec.layoutFingerprint,
            structure: legacy[i % 3]!.layoutFingerprint.structure,
          },
        }));
      },
    };
    const result = await validateAndDiversify(employeeBrief, provider, "seed");
    expect(calls).toBe(2);
    expect(result.ok).toBe(true);
    expect(
      new Set(result.accepted.map((spec) => spec.layoutFingerprint.structure))
        .size,
    ).toBeGreaterThanOrEqual(4);
  });
  it("rejects malformed output and does not expose provider errors", async () => {
    let calls = 0;
    const provider: DesignProvider = {
      async generate() {
        calls++;
        if (calls === 1) return [{ id: "broken" }];
        throw new Error("secret");
      },
    };
    const result = await validateAndDiversify(employeeBrief, provider, "seed");
    expect(result.ok).toBe(false);
    expect(result.rejected[0]?.reason).toBe("Invalid design spec");
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(result.attempts).toBe(2);
  });
  it("exports DTCG-style tokens, safe CSS and a selection manifest", async () => {
    const { specs } = await generateDemo(employeeBrief, "seed");
    const artifacts = exportDesignArtifacts(specs[0]!, {
      revision: 1,
      selectedAt: "2025-01-01T00:00:00.000Z",
    });
    expect(JSON.parse(artifacts.specJson).id).toBe(specs[0]!.id);
    expect(JSON.parse(artifacts.tokensJson).color.background.$value).toMatch(
      /^#/,
    );
    expect(artifacts.css).toContain("--color-background:");
    expect(artifacts.manifest.specId).toBe(specs[0]!.id);
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21);
  });
});
