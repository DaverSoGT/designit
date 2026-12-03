import { describe, expect, it } from "vitest";
import { DesignSpecSchema, ProjectBriefSchema } from "../../src/core/contracts";
import { demoSpecs, employeeBrief } from "../../src/core/fixtures";
import { freeArtifact } from "../fixtures/adaptive-cases";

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

describe("adaptive free-mode artifact", () => {
  const withFree = (free: unknown, index = 0) => {
    const data = bundle();
    (data.proposals[index] as Record<string, unknown>).free = free;
    return data;
  };
  const errors = async (free: unknown) => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    const result = validateAdaptiveBundle(withFree(free));
    return result.success
      ? []
      : result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  };
  it("accepts one free proposal beside structured ones and keeps the structured spec", async () => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    const result = validateAdaptiveBundle(withFree(freeArtifact()));
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.proposals[0]!.free?.assets).toHaveLength(2);
    expect(result.data.proposals[0]!.sections).toHaveLength(1);
    expect(result.data.proposals[1]!.free).toBeUndefined();
  });
  it("accepts a free proposal without assets", async () => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    const free = {
      document: "<!DOCTYPE html><html><body>Type only</body></html>",
      assets: [],
    };
    expect(validateAdaptiveBundle(withFree(free)).success).toBe(true);
  });
  it("lists referenced asset ids with one stable syntax", async () => {
    const { adaptiveFreeAssetReferences } =
      await import("../../src/core/adaptive");
    expect(
      adaptiveFreeAssetReferences(
        "url(asset:a-1) <img src='asset:b'> asset:a-1, asset:b.png",
      ),
    ).toEqual(["a-1", "b", "a-1", "b"]);
  });
  it("rejects any alt key on a decorative image but accepts none", async () => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    const base = freeArtifact();
    const decorative = (alt?: string) => ({
      ...base,
      assets: [
        {
          ...base.assets[0]!,
          ...(alt === undefined ? {} : { alt }),
        },
        base.assets[1],
      ],
    });
    expect(validateAdaptiveBundle(withFree(decorative())).success).toBe(true);
    for (const alt of ["", "  "]) {
      const found = await errors(decorative(alt));
      expect(found.join(" | "), JSON.stringify(alt)).toMatch(
        /free\.assets\.0\.alt: Decorative images must not have alt text/,
      );
    }
  });
  it("parses the example documented in docs/adaptive-engine.md", async () => {
    const { readFileSync } = await import("node:fs");
    const { AdaptiveFreeSchema } = await import("../../src/core/adaptive");
    const doc = readFileSync("docs/adaptive-engine.md", "utf8");
    const match = doc.match(/```json\n"free": (\{[\s\S]*?\n\})\n```/);
    expect(match).not.toBeNull();
    expect(AdaptiveFreeSchema.safeParse(JSON.parse(match![1]!)).success).toBe(
      true,
    );
  });
  it("still requires the structured spec for a free proposal", async () => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    const data = withFree(freeArtifact());
    delete (data.proposals[0] as Record<string, unknown>).rationale;
    expect(validateAdaptiveBundle(data).success).toBe(false);
  });
  it("accepts only the preludes the HTML parser skips before the doctype", async () => {
    const { AdaptiveFreeSchema } = await import("../../src/core/adaptive");
    const base = freeArtifact();
    for (const prefix of ["", "\ufeff", " \t\n\f\r", "\ufeff \n\t"])
      expect(
        AdaptiveFreeSchema.safeParse({
          ...base,
          document: prefix + base.document,
        }).success,
        JSON.stringify(prefix),
      ).toBe(true);
  });
  it("rejects each broken rule with a precise error", async () => {
    const base = freeArtifact();
    const cases: [string, unknown, RegExp][] = [
      [
        "unknown media type",
        {
          ...base,
          assets: [
            { ...base.assets[0]!, mediaType: "text/html" },
            base.assets[1],
          ],
        },
        /free\.assets\.0\.mediaType/,
      ],
      [
        "missing alt on an image",
        {
          ...base,
          assets: [base.assets[0], { ...base.assets[1]!, alt: undefined }],
        },
        /free\.assets\.1\.alt: Images need alt text/,
      ],
      [
        "blank alt on an image",
        {
          ...base,
          assets: [base.assets[0], { ...base.assets[1]!, alt: "  " }],
        },
        /free\.assets\.1\.alt: Images need alt text/,
      ],
      [
        "decorative image with alt text",
        {
          ...base,
          assets: [{ ...base.assets[0]!, alt: "Texture" }, base.assets[1]],
        },
        /free\.assets\.0\.alt: Decorative images must not have alt text/,
      ],
      [
        "alt on a font",
        {
          document:
            "<!doctype html><style>@font-face{src:url(asset:f)}</style>",
          assets: [
            {
              id: "f",
              mediaType: "font/woff2",
              provenance: "provided",
              alt: "Font",
              bytes: 100,
            },
          ],
        },
        /free\.assets\.0\.alt: Fonts must not have alt text/,
      ],
      [
        "undeclared asset reference",
        {
          ...base,
          document: base.document + "<img src='asset:ghost' alt='x'>",
        },
        /free\.document: Document references undeclared asset "ghost"/,
      ],
      [
        "declared asset never referenced",
        {
          ...base,
          assets: [
            ...base.assets,
            {
              id: "unused",
              mediaType: "image/jpeg",
              provenance: "provided",
              alt: "Unused",
              bytes: 10,
            },
          ],
        },
        /free\.assets\.2\.id: Asset "unused" is declared but never referenced/,
      ],
      ...[
        ["NBSP", "\u00a0"],
        ["line separator", "\u2028"],
        ["vertical tab", "\v"],
        ["ideographic space", "\u3000"],
        ["space then BOM", " \ufeff"],
        ["two BOMs", "\ufeff\ufeff"],
        ["BOM, NBSP", "\ufeff\u00a0"],
      ].map(
        ([name, prefix]) =>
          [
            `prelude the HTML parser does not skip (${name})`,
            { ...base, document: prefix + base.document },
            /free\.document: Document must start with <!doctype html>/,
          ] as [string, unknown, RegExp],
      ),
      [
        "oversize document",
        { ...base, document: base.document + "é".repeat(40000) },
        /free\.document/,
      ],
      [
        "not a full html document",
        { ...base, document: "<p>asset:grain asset:hero-photo</p>" },
        /free\.document: Document must start with <!doctype html>/,
      ],
      [
        "too many assets",
        {
          document:
            "<!doctype html>" +
            Array.from({ length: 13 }, (_, n) => `asset:a${n} `).join(""),
          assets: Array.from({ length: 13 }, (_, n) => ({
            id: `a${n}`,
            mediaType: "image/svg+xml",
            provenance: "generated-code",
            decorative: true,
            bytes: 10,
          })),
        },
        /free\.assets/,
      ],
      [
        "duplicate asset ids",
        {
          ...base,
          assets: [base.assets[0], { ...base.assets[1]!, id: "grain" }],
        },
        /free\.assets\.1\.id: Asset ids must be unique/,
      ],
      [
        "model asset not marked illustrative",
        {
          ...base,
          assets: [
            base.assets[0],
            { ...base.assets[1]!, illustrative: undefined },
          ],
        },
        /free\.assets\.1\.illustrative: Model-generated assets must be marked illustrative/,
      ],
      [
        "model asset explicitly not illustrative",
        {
          ...base,
          assets: [base.assets[0], { ...base.assets[1]!, illustrative: false }],
        },
        /Model-generated assets must be marked illustrative/,
      ],
      [
        "illustrative flag on a non-model asset",
        {
          ...base,
          assets: [{ ...base.assets[0]!, illustrative: true }, base.assets[1]],
        },
        /free\.assets\.0\.illustrative: Only model-generated assets may be marked illustrative/,
      ],
      [
        "generated-code raster",
        {
          ...base,
          assets: [
            { ...base.assets[0]!, mediaType: "image/png" },
            base.assets[1],
          ],
        },
        /free\.assets\.0\.mediaType: Code-generated assets must be SVG/,
      ],
      [
        "model-generated svg",
        {
          ...base,
          assets: [
            base.assets[0],
            { ...base.assets[1]!, mediaType: "image/svg+xml" },
          ],
        },
        /free\.assets\.1\.mediaType: Model-generated assets must be raster images/,
      ],
      [
        "unknown provenance",
        {
          ...base,
          assets: [{ ...base.assets[0]!, provenance: "stock" }, base.assets[1]],
        },
        /free\.assets\.0\.provenance/,
      ],
      [
        "oversize asset",
        {
          ...base,
          assets: [
            base.assets[0],
            { ...base.assets[1]!, bytes: 2 * 1024 * 1024 + 1 },
          ],
        },
        /free\.assets\.1\.bytes/,
      ],
      [
        "zero-byte or fractional asset",
        {
          ...base,
          assets: [{ ...base.assets[0]!, bytes: 0 }, base.assets[1]],
        },
        /free\.assets\.0\.bytes/,
      ],
      [
        "assets over the total budget",
        {
          document:
            "<!doctype html>" +
            Array.from({ length: 5 }, (_, n) => `asset:a${n} `).join(""),
          assets: Array.from({ length: 5 }, (_, n) => ({
            id: `a${n}`,
            mediaType: "image/png",
            provenance: "provided",
            alt: "Photo",
            bytes: 2 * 1024 * 1024,
          })),
        },
        /free\.assets: Assets exceed the 8 MiB total limit/,
      ],
      ["unknown key on free", { ...base, url: "https://example.com" }, /free/],
      [
        "unknown key on asset",
        {
          ...base,
          assets: [
            { ...base.assets[0]!, src: "https://x.test/a.svg" },
            base.assets[1],
          ],
        },
        /free\.assets\.0/,
      ],
      [
        "embedded bytes on asset",
        {
          ...base,
          assets: [{ ...base.assets[0]!, data: "AAAA" }, base.assets[1]],
        },
        /free\.assets\.0/,
      ],
    ];
    for (const [name, free, expected] of cases) {
      const found = await errors(free);
      expect(found.join(" | "), name).toMatch(expected);
    }
  });
  it("still rejects html and url keys on the proposal itself", async () => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    for (const key of ["html", "url", "document"]) {
      const data = withFree(freeArtifact());
      (data.proposals[0] as Record<string, unknown>)[key] = "x";
      expect(validateAdaptiveBundle(data).success, key).toBe(false);
    }
  });
  it("describes the free artifact in the request JSON Schema", async () => {
    const { AdaptiveBundleSchema } = await import("../../src/core/adaptive");
    const { z } = await import("zod");
    const schema = JSON.stringify(z.toJSONSchema(AdaptiveBundleSchema));
    expect(schema).toContain("generated-model");
    expect(schema).toContain("image/svg+xml");
  });
});

describe("adaptive free-mode art-direction concepts", () => {
  const concept = (n: number) => ({
    name: `Concept ${n}`,
    metaphor: `Metaphor ${n}`,
    palette: `palette ${n}`,
    typePairing: `type ${n}`,
    composition: `composition ${n}`,
    imagery: `imagery ${n}`,
    interaction: `interaction ${n}`,
  });
  // Every proposal free; `edit` may alter a concept before it is attached.
  const make = (
    edit: (n: number, c: Record<string, string>) => unknown = (_n, c) => c,
    only = 9,
  ) => {
    const data = bundle();
    data.proposals.forEach((p, i) => {
      if (i >= only) return;
      (p as Record<string, unknown>).free = {
        ...freeArtifact(),
        concept: edit(i, concept(i)),
      };
    });
    return data;
  };
  const messages = async (data: unknown) => {
    const { validateAdaptiveBundle } = await import("../../src/core/adaptive");
    const result = validateAdaptiveBundle(data);
    return result.success
      ? null
      : result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  };
  it("accepts nine distinct concepts and keeps concept-less free bundles valid", async () => {
    expect(await messages(make())).toBeNull();
    const plain = bundle();
    for (const p of plain.proposals)
      (p as Record<string, unknown>).free = freeArtifact();
    expect(await messages(plain)).toBeNull();
  });
  it("rejects a repeated name or metaphor", async () => {
    const sameName = await messages(
      make((i, c) => (i === 4 ? { ...c, name: " CONCEPT 1 " } : c)),
    );
    expect(sameName?.join("\n")).toMatch(
      /proposals\.4\.free\.concept\.name: .*proposals\.1/,
    );
    const sameMetaphor = await messages(
      make((i, c) => (i === 3 ? { ...c, metaphor: "metaphor  0" } : c)),
    );
    expect(sameMetaphor?.join("\n")).toMatch(
      /proposals\.3\.free\.concept\.metaphor: .*proposals\.0/,
    );
  });
  it("rejects two concepts that differ in fewer than three of five axes", async () => {
    const close = (i: number, c: Record<string, string>) =>
      i === 5
        ? {
            ...c,
            palette: "PALETTE 2",
            typePairing: "type 2",
            composition: "composition 2",
          }
        : c;
    expect((await messages(make(close)))?.join("\n")).toMatch(
      /proposals\.5\.free\.concept: Too similar to proposals\.2 \(2 of 5 axes differ; at least 3 required\)/,
    );
    const three = (i: number, c: Record<string, string>) =>
      i === 5 ? { ...c, palette: "palette 2", typePairing: "type 2" } : c;
    expect(await messages(make(three))).toBeNull();
  });
  it("requires every free proposal to declare a concept once any does", async () => {
    const data = make((_n, c) => c, 8);
    (data.proposals[8] as Record<string, unknown>).free = freeArtifact();
    expect((await messages(data))?.join("\n")).toMatch(
      /proposals\.8\.free\.concept: Every free proposal/,
    );
    const structuredOnly = make((_n, c) => c, 8);
    expect(await messages(structuredOnly)).toBeNull();
  });
  it("is strict, bounded and optional on the free object", async () => {
    const bad = await messages(
      make((i, c) => (i === 0 ? { ...c, extra: "x" } : c), 1),
    );
    expect(bad?.join("\n")).toMatch(/free\.concept/);
    const long = await messages(
      make((i, c) => (i === 0 ? { ...c, palette: "x".repeat(201) } : c), 1),
    );
    expect(long?.join("\n")).toMatch(/free\.concept\.palette/);
    const missing = await messages(
      make((i, c) => (i === 0 ? { ...c, palette: undefined } : c), 1),
    );
    expect(missing?.join("\n")).toMatch(/free\.concept\.palette/);
  });
  it("describes the concept in the request JSON Schema", async () => {
    const { AdaptiveBundleSchema } = await import("../../src/core/adaptive");
    const { z } = await import("zod");
    expect(JSON.stringify(z.toJSONSchema(AdaptiveBundleSchema))).toContain(
      "typePairing",
    );
  });
});
