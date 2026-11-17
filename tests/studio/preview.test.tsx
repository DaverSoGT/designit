import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  generateDesigns,
  demoSpecs,
  type ProjectBrief,
  employeeBrief,
  exportDesignArtifacts,
  DesignSpecSchema,
} from "../../src/core";
import { DesignPreview } from "../../src/studio/DesignPreview";

function generateLegacy(brief: ProjectBrief, seed: string) {
  return generateDesigns(brief, {
    seed,
    provider: {
      async generate() {
        return demoSpecs(brief, seed);
      },
    },
  });
}

describe("legacy controlled employee previews", () => {
  it("renders all six structural families with the complete interactive toolkit", async () => {
    const result = await generateLegacy(employeeBrief, "demo");
    expect(result.specs).toHaveLength(6);
    const markup = result.specs.map((spec) =>
      renderToStaticMarkup(<DesignPreview spec={spec} />),
    );
    for (const [index, html] of markup.entries()) {
      expect(html).toContain(
        `data-family="${result.specs[index]!.layoutFingerprint.structure}"`,
      );
      for (const label of [
        "Search employees",
        "Team",
        "Status",
        "Add employee",
        "Avery Stone",
      ])
        expect(html).toContain(label);
    }
    expect(
      new Set(markup.map((html) => html.match(/data-layout="([^"]+)"/)?.[1]))
        .size,
    ).toBe(6);
    const taskHtml =
      markup[
        result.specs.findIndex(
          (spec) => spec.layoutFingerprint.structure === "task-rail",
        )
      ]!;
    const overviewHtml =
      markup[
        result.specs.findIndex(
          (spec) => spec.layoutFingerprint.structure === "top-dashboard",
        )
      ]!;
    expect(taskHtml.indexOf("Add employee")).toBeLessThan(
      taskHtml.indexOf("Search employees"),
    );
    expect(overviewHtml.indexOf("WORKFORCE SNAPSHOT")).toBeLessThan(
      overviewHtml.indexOf("Search employees"),
    );
    expect(result.diversity.ok).toBe(true);
    const artifacts = exportDesignArtifacts(result.specs[0], {
      revision: 1,
      selectedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(DesignSpecSchema.parse(JSON.parse(artifacts.specJson)).id).toBe(
      result.specs[0]!.id,
    );
    expect(artifacts.css).toContain("--color-accent:");
  });

  it("exposes an accessible employee table and distinct metrics region", async () => {
    const result = await generateLegacy(employeeBrief, "demo");
    const html = renderToStaticMarkup(
      <DesignPreview spec={result.specs[0]!} />,
    );
    expect(html).toContain('role="table"');
    expect(html).toContain('role="columnheader"');
    expect(html).toContain('class="dp-metric-list"');
  });

  it("uses peer section headings without skipping a level in any family", async () => {
    const result = await generateLegacy(employeeBrief, "demo");
    for (const spec of result.specs) {
      const html = renderToStaticMarkup(<DesignPreview spec={spec} />);
      const levels = [...html.matchAll(/<h([1-6])(?:\s[^>]*)?>/g)].map(
        (match) => Number(match[1]),
      );
      expect(levels, spec.direction.name).toEqual([2, 2, 2]);
      expect(html).toContain('<h2 class="dp-section-title">Employees</h2>');
      expect(html).toContain('<h2 class="dp-section-title">Add employee</h2>');
    }
  });

  it("renders untrusted text as text, never executable HTML", async () => {
    const result = await generateLegacy(employeeBrief, "demo");
    const spec = DesignSpecSchema.parse({
      ...result.specs[0],
      navigation: {
        ...result.specs[0]!.navigation,
        items: ["<script>alert(1)</script>"],
      },
    });
    const html = renderToStaticMarkup(<DesignPreview spec={spec} />);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
