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

describe("ComponentRegistrySchema paths and counts", () => {
  const [component] = registry.components;
  const [pattern] = registry.patterns;
  const accepts = (change: object) =>
    ComponentRegistrySchema.safeParse({ ...registry, ...change }).success;
  const both = (path: string) => [
    accepts({ components: [{ ...component, path }] }),
    accepts({
      patterns: [{ ...pattern, occurrences: [{ path, line: 1 }] }],
    }),
  ];

  it.each(["/a.tsx", "C:/a.tsx", "src\\a.tsx", "..", "../a", "a/../b", "a/.."])(
    "rejects the component and occurrence path %s",
    (path) => {
      expect(both(path)).toEqual([false, false]);
    },
  );

  it.each(["a.tsx", "src/..a/b..c.tsx", "src/.../a.tsx"])(
    "accepts the component and occurrence path %s",
    (path) => {
      expect(both(path)).toEqual([true, true]);
    },
  );

  it("never lists more occurrences than the count", () => {
    const at = { path: "a.tsx", line: 1 };
    const listing = (count: number) =>
      accepts({ patterns: [{ ...pattern, count, occurrences: [at, at] }] });
    expect([listing(1), listing(2), listing(3)]).toEqual([false, true, true]);
  });
});
