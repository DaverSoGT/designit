import { describe, expect, it } from "vitest";
import {
  employeeBrief,
  exportDesignArtifacts,
  generateDemo,
} from "../../src/core/index";

/** Output of `exportDesignArtifacts` for the first demo spec, recorded before the token helpers were shared with the adaptive export. */
const COLORS = {
  background: "#e6e9e5",
  surface: "#f9faf6",
  text: "#17241e",
  "muted-text": "#41574a",
  accent: "#294d38",
  "accent-text": "#ffffff",
  border: "#9cac9f",
};
const dimension = (value: string) => ({ $type: "dimension", $value: value });

describe("exportDesignArtifacts (legacy DesignSpec)", () => {
  it("keeps its exact tokens.json, tokens.css and manifest", async () => {
    const { specs } = await generateDemo(employeeBrief, "seed");
    const exported = exportDesignArtifacts(specs[0]!, {
      revision: 1,
      selectedAt: "2025-01-01T00:00:00.000Z",
      metadata: { tool: "test" },
    });
    expect(exported.tokensJson).toBe(
      JSON.stringify(
        {
          color: Object.fromEntries(
            Object.entries(COLORS).map(([key, value]) => [
              key,
              { $type: "color", $value: value },
            ]),
          ),
          spacing: { unit: dimension("4px"), gap: dimension("16px") },
          radius: { control: dimension("0px"), surface: dimension("0px") },
        },
        null,
        2,
      ),
    );
    expect(exported.css).toBe(
      ":root {\n" +
        Object.entries(COLORS)
          .map(([key, value]) => `  --color-${key}: ${value};\n`)
          .join("") +
        "  --spacing-unit: 4px;\n  --spacing-gap: 16px;\n  --radius-control: 0px;\n  --radius-surface: 0px;\n}\n",
    );
    expect(exported.manifest.artifacts).toEqual([
      "design-spec.json",
      "tokens.json",
      "tokens.css",
      "manifest.json",
    ]);
    expect(exported.manifest.metadata).toEqual({ tool: "test" });
    expect(JSON.parse(exported.manifestJson)).toEqual(exported.manifest);
  });
});
