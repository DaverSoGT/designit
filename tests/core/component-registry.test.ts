import { describe, expect, it } from "vitest";
import { ComponentRegistrySchema } from "../../src/core";

const registry = {
  schema: "designit.components",
  schemaVersion: "1.0",
  components: [
    { kind: "button", name: "Button", source: "project", path: "a.tsx" },
  ],
  patterns: [
    {
      kind: "icon",
      signature: "svg.i",
      count: 1,
      occurrences: [{ path: "a.tsx", line: 1 }],
      component: false,
    },
  ],
  implemented: { slug: "plus", artboard: "01-a.html" },
  digest: "0".repeat(64),
  truncated: false,
  notes: [],
};

describe("ComponentRegistrySchema", () => {
  it("accepts a registry, with or without an implemented design", () => {
    expect(ComponentRegistrySchema.parse(registry)).toEqual(registry);
    const { implemented: _, ...without } = registry;
    expect(ComponentRegistrySchema.parse(without)).toEqual(without);
  });

  it.each<[string, object]>([
    ["another marker", { schema: "other" }],
    ["an unknown key", { generatedAt: "now" }],
    [
      "a pattern that claims to be a component",
      { patterns: [{ ...registry.patterns[0], component: true }] },
    ],
    [
      "more than ten occurrences",
      {
        patterns: [
          {
            ...registry.patterns[0],
            occurrences: Array(11).fill({ path: "a", line: 1 }),
          },
        ],
      },
    ],
    [
      "an unknown component key",
      { components: [{ ...registry.components[0], evidence: [] }] },
    ],
  ])("rejects %s", (_, change) => {
    expect(
      ComponentRegistrySchema.safeParse({ ...registry, ...change }).success,
    ).toBe(false);
  });
});
