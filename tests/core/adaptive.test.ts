import { describe, expect, it } from "vitest";
import { DesignSpecSchema, ProjectBriefSchema } from "../../src/core/contracts";
import { demoSpecs, employeeBrief } from "../../src/core/fixtures";

const context = {
  id: "workshop",
  projectName: "Shared workshop",
  description: "Reserve shared tools",
  clientRequests: ["Show availability"],
  projectNeeds: ["Avoid double booking"],
  audience: ["Members"],
  tasks: ["Reserve a tool"],
  entities: ["Tool"],
  views: ["Availability"],
  constraints: ["Keyboard access"],
  successGoals: ["Clear availability"],
  providedContent: [{ text: "Example lathe", provenance: "illustrative" }],
};
const other = {
  ...context,
  id: "archive",
  projectName: "Editorial archive",
  description: "Explore essays",
  clientRequests: ["Show authors"],
  projectNeeds: ["Find articles"],
  audience: ["Readers"],
  tasks: ["Read essays"],
  entities: ["Article"],
  views: ["Index"],
};
const section = {
  id: "intro",
  kind: "narrative",
  title: "Welcome",
  body: "Explore",
  span: 1,
  alignment: "start",
  emphasis: "primary",
};
const proposal = (n: number, briefId = "workshop") => ({
  schemaVersion: "2.0",
  id: `proposal-${n}`,
  briefId,
  track: n < 6 ? "focused" : "exploratory",
  name: "Direction",
  rationale: "Support the task",
  ...(n >= 6 ? { tradeoff: "More visual variation may slow scanning" } : {}),
  sections: [section],
  order: ["intro"],
  primaryFocus: "intro",
  composition: {
    layout: "stack",
    columns: 1,
    ratio: "equal",
    strategy: "aligned",
    density: "balanced",
    typography: "system",
    tokens: { background: "#ffffff", text: "#111111", accent: "#0000aa" },
  },
  responsive: { breakpoint: 700, narrowOrder: ["intro"] },
  decisions: [
    {
      sectionId: "intro",
      ruleId: "task-priority",
      rationale: "Introduce the job",
    },
  ],
});
const bundle = () => ({
  schemaVersion: "2.0",
  brief: { schemaVersion: "2.0", context },
  proposals: Array.from({ length: 9 }, (_, n) => proposal(n)),
});

describe("adaptive collection presentations", () => {
  it("accepts bounded aligned comparison data and rejects malformed tables", async () => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    const make = (presentation: unknown) => {
      const data = bundle();
      for (const proposal of data.proposals) {
        proposal.sections = [
          {
            id: "intro",
            title: "Welcome",
            span: 1,
            alignment: "start",
            emphasis: "primary",
            kind: "collection",
            items: [
              { title: "A", summary: "First" },
              { title: "B", summary: "Second" },
            ],
            presentation,
          } as unknown as typeof section,
        ];
      }
      return data;
    };
    const comparison = {
      type: "comparison",
      columns: ["Material"],
      rows: [
        { title: "A", values: ["Wood"] },
        { title: "B", values: ["Metal"] },
      ],
    };
    expect(validateAdaptiveBundle(make(comparison)).success).toBe(true);
    expect(validateAdaptiveBundle(make({ type: "reading-list" })).success).toBe(
      true,
    );
    for (const invalid of [
      { ...comparison, columns: ["Material", "material"] },
      { ...comparison, columns: [" "] },
      { ...comparison, columns: ["a", "b", "c", "d", "e", "f"] },
      { ...comparison, rows: [comparison.rows[0]] },
      { ...comparison, rows: [comparison.rows[1], comparison.rows[0]] },
      { ...comparison, rows: [{ title: "A", values: [] }, comparison.rows[1]] },
      { ...comparison, rows: "wrong" },
      { type: "reading-list", html: "<b>bad</b>" },
    ])
      expect(validateAdaptiveBundle(make(invalid)).success).toBe(false);
  });
});

describe("adaptive foundation", () => {
  it("asks about missing context instead of inventing employee data", async () => {
    const { buildAdaptiveBrief } = await import("../../src/core/adaptive");
    const result = buildAdaptiveBrief({ ...context, audience: [], tasks: [] });
    expect(result.issues.map((i) => i.field)).toEqual(
      expect.arrayContaining(["audience", "tasks"]),
    );
    expect(JSON.stringify(result)).not.toContain("employee");
  });
  it("retains distinct project requests and needs, including illustrative provenance", async () => {
    const { buildAdaptiveBrief } = await import("../../src/core/adaptive");
    for (const input of [context, other]) {
      const result = buildAdaptiveBrief(input);
      expect(result.issues).toEqual([]);
      expect(result.brief.context).toEqual(input);
    }
  });
  it("rejects unknown and unsafe fields in untrusted contracts", async () => {
    const { validateAdaptiveBundle, buildAdaptiveBrief } =
      await import("../../src/core/adaptive");
    expect(() =>
      buildAdaptiveBrief({ ...context, html: "<script>" }),
    ).toThrow();
    expect(
      validateAdaptiveBundle({ ...bundle(), html: "<script>" }).success,
    ).toBe(false);
    expect(
      validateAdaptiveBundle({
        ...bundle(),
        proposals: [
          { ...proposal(0), url: "https://example.com" },
          ...bundle().proposals.slice(1),
        ],
      }).success,
    ).toBe(false);
  });
  it("enforces unique section ids, exact orders and valid references", async () => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    for (const patch of [
      { order: [] },
      { primaryFocus: "missing" },
      { sections: [section, section] },
      { responsive: { breakpoint: 700, narrowOrder: ["missing"] } },
      {
        decisions: [
          {
            sectionId: "missing",
            ruleId: "task-priority",
            rationale: "Reason",
          },
        ],
      },
    ]) {
      expect(
        validateAdaptiveBundle({
          ...bundle(),
          proposals: [
            { ...proposal(0), ...patch },
            ...bundle().proposals.slice(1),
          ],
        }).success,
      ).toBe(false);
    }
  });
  it("requires nine unique proposals with six focused, three exploratory and the same brief", async () => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    expect(validateAdaptiveBundle(bundle()).success).toBe(true);
    for (const proposals of [
      bundle().proposals.slice(1),
      Array(9).fill(proposal(0)),
      [...bundle().proposals.slice(0, 8), proposal(5)],
      [...bundle().proposals.slice(0, 8), proposal(8, "other")],
    ]) {
      expect(validateAdaptiveBundle({ ...bundle(), proposals }).success).toBe(
        false,
      );
    }
  });
  it("requires exploratory tradeoffs and recognized manual decisions", async () => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    const exploratory = proposal(8);
    for (const patch of [
      { tradeoff: undefined },
      {
        decisions: [
          {
            sectionId: "intro",
            ruleId: "ignore-accessibility",
            rationale: "Risk",
          },
        ],
      },
    ]) {
      expect(
        validateAdaptiveBundle({
          ...bundle(),
          proposals: [
            ...bundle().proposals.slice(0, 8),
            { ...exploratory, ...patch },
          ],
        }).success,
      ).toBe(false);
    }
  });
  it("bounds local action references, field ids, spans, and explicit metric values", async () => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    const withSection = (s: object) => ({
      ...bundle(),
      proposals: [
        { ...proposal(0), sections: [s] },
        ...bundle().proposals.slice(1),
      ],
    });
    expect(
      validateAdaptiveBundle(
        withSection({
          ...section,
          action: { label: "Go", target: "https://bad.test" },
        }),
      ).success,
    ).toBe(false);
    expect(
      validateAdaptiveBundle(withSection({ ...section, span: 2 })).success,
    ).toBe(false);
    const metric = {
      id: "intro",
      kind: "metrics",
      title: "Count",
      span: 1,
      alignment: "start",
      emphasis: "primary",
      items: [{ label: "Value", value: "Example lathe", contentIndex: 0 }],
    };
    expect(validateAdaptiveBundle(withSection(metric)).success).toBe(true);
    expect(
      validateAdaptiveBundle(
        withSection({
          ...metric,
          items: [{ ...metric.items[0], value: "42" }],
        }),
      ).success,
    ).toBe(false);
    const field = { id: "name", label: "Name", type: "text", required: true };
    expect(
      validateAdaptiveBundle(
        withSection({
          id: "intro",
          kind: "form",
          title: "Form",
          span: 1,
          alignment: "start",
          emphasis: "primary",
          fields: [field, field],
        }),
      ).success,
    ).toBe(false);
  });
  it("rejects bundles with unresolved critical context while retaining draft questions", async () => {
    const { buildAdaptiveBrief, validateAdaptiveBundle } =
      await import("../../src/core/adaptive");
    const draft = buildAdaptiveBrief({ ...context, audience: [], tasks: [] });
    expect(draft.issues.map((issue) => issue.field)).toEqual(
      expect.arrayContaining(["audience", "tasks"]),
    );
    expect(JSON.stringify(draft)).not.toContain("employee");
    const result = validateAdaptiveBundle({ ...bundle(), brief: draft.brief });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path.join("."))).toEqual(
        expect.arrayContaining([
          "brief.context.audience",
          "brief.context.tasks",
        ]),
      );
    }
  });
  it("accepts coherent layouts and rejects presentation fields that cannot apply", async () => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    const base = proposal(0).composition;
    const check = (composition: typeof base) =>
      validateAdaptiveBundle({
        ...bundle(),
        proposals: [
          { ...proposal(0), composition },
          ...bundle().proposals.slice(1),
        ],
      }).success;
    expect(check(base)).toBe(true);
    expect(
      check({ ...base, layout: "split", columns: 2, ratio: "leading" }),
    ).toBe(true);
    expect(
      check({ ...base, layout: "grid", columns: 3, strategy: "offset" }),
    ).toBe(true);
    for (const composition of [
      { ...base, columns: 2 },
      { ...base, ratio: "leading" },
      { ...base, strategy: "offset" },
      { ...base, layout: "split", columns: 1 },
      { ...base, layout: "split", columns: 2, strategy: "offset" },
      { ...base, layout: "grid", columns: 2, ratio: "leading" },
    ])
      expect(check(composition)).toBe(false);
  });
  it("keeps legacy examples valid with their original public schemas", () => {
    expect(ProjectBriefSchema.safeParse(employeeBrief).success).toBe(true);
    expect(
      demoSpecs(employeeBrief, "seed").every(
        (spec) => DesignSpecSchema.safeParse(spec).success,
      ),
    ).toBe(true);
  });
});
