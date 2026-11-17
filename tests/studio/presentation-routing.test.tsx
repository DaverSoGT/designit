import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { demoSpecs, employeeBrief } from "../../src/core";
import { presentationSpecs } from "../../src/core/presentations";
import { DesignPreview } from "../../src/studio/DesignPreview";

const roots = {
  "operations-console": "pf-console",
  "editorial-report": "pf-editorial",
  "people-directory": "pf-directory",
  "status-board": "pf-board",
  "workforce-analytics": "pf-analytics",
  "master-detail": "pf-inspector",
} as const;

describe("controlled presentation routing", () => {
  for (const spec of presentationSpecs(employeeBrief, "presentation-routing")) {
    it(`routes ${spec.presentation} to its actual composition with shared people`, () => {
      const html = renderToStaticMarkup(<DesignPreview spec={spec} />);
      expect(html).toContain(`data-presentation="${spec.presentation}"`);
      expect(html).toContain(roots[spec.presentation!]);
      expect(html).toContain("Taylor Brooks");
      expect(html).toContain("Robin Hayes");
      expect(html).toContain("Search employees");
      expect(html).toContain("Add employee");
      expect(html).toContain("Onboarding");
      expect(html).toContain(`--pf-accent:${spec.tokens.accent}`);
    });
  }
  it("retains the legacy public renderer for specs without presentation", () => {
    const spec = demoSpecs(employeeBrief, "legacy-routing")[0]!;
    const html = renderToStaticMarkup(<DesignPreview spec={spec} />);
    expect(html).toContain('class="dp-layout"');
    expect(html).toContain('role="table"');
    expect(html).toContain("Avery Stone");
    expect(html).not.toContain("data-presentation");
    expect(html).not.toContain("Robin Hayes");
  });
});
