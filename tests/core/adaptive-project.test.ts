import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  AdaptiveContextSchema,
  buildAdaptiveBrief,
  validateAdaptiveBundle,
} from "../../src/core/adaptive";
import { createConversationRequest } from "../../src/core/adaptive-workflow";
import guidance from "../../src/core/adaptive-guidance.json" with { type: "json" };

const context = {
  id: "archive",
  projectName: "Reading archive",
  description: "Explore writing",
  clientRequests: ["Show authors"],
  projectNeeds: ["Find essays"],
  audience: ["Readers"],
  tasks: ["Read"],
  entities: ["Essay"],
  views: ["Catalog"],
  constraints: ["Keyboard"],
  successGoals: ["Find relevant writing"],
  providedContent: [] as {
    text: string;
    provenance: "provided" | "illustrative";
  }[],
};

const project = {
  kind: "spa",
  confirmedByHuman: true,
  screens: [
    { name: "Home", route: "/" },
    { name: "Settings", route: "/settings", path: "src/Settings.tsx" },
    { name: "About" },
  ],
  tokens: {
    colors: [{ name: "--brand", value: "#0a5", path: "src/theme.css" }],
    fonts: [{ name: "--font-body", value: "Inter, sans-serif" }],
    spacing: [{ name: "--space-2", value: "8px" }],
  },
  components: [
    { kind: "button", name: "Button", variants: ["primary", "size:sm"] },
    { kind: "navigation", name: "Sidebar" },
  ],
  notes: ["The sidebar must stay"],
};
const withProject = (extra: Record<string, unknown> = {}) => ({
  ...context,
  project: { ...project, ...extra },
});
const accepts = (input: unknown) =>
  AdaptiveContextSchema.safeParse(input).success;

describe("the project field of the adaptive context", () => {
  it("accepts a valid confirmed project, and every kind of surface but unknown", () => {
    expect(accepts(withProject())).toBe(true);
    for (const kind of [
      "landing",
      "spa",
      "dashboard",
      "app-navigation",
      "mobile",
    ])
      expect(accepts(withProject({ kind })), kind).toBe(true);
    expect(accepts(withProject({ notes: undefined }))).toBe(true);
    expect(
      accepts(
        withProject({
          screens: [],
          tokens: { colors: [], fonts: [], spacing: [] },
          components: [],
        }),
      ),
    ).toBe(true);
  });

  it("stays optional: a context without project parses exactly as before", () => {
    const parsed = AdaptiveContextSchema.parse(context);
    expect(parsed).toEqual(context);
    expect("project" in parsed).toBe(false);
  });

  it("rejects an unknown or unconfirmed kind of surface", () => {
    expect(accepts(withProject({ kind: "game" }))).toBe(false);
    expect(accepts(withProject({ kind: "unknown" }))).toBe(false);
    const { kind: _kind, ...noKind } = project;
    expect(accepts({ ...context, project: noKind })).toBe(false);
  });

  it("cannot be set without the human confirmation", () => {
    const { confirmedByHuman: _drop, ...unconfirmed } = project;
    expect(accepts({ ...context, project: unconfirmed })).toBe(false);
    expect(accepts(withProject({ confirmedByHuman: false }))).toBe(false);
    expect(accepts(withProject({ confirmedByHuman: "true" }))).toBe(false);
    expect(accepts(withProject({ confirmedByHuman: undefined }))).toBe(false);
  });

  it("rejects unknown keys, bad components and oversized lists", () => {
    expect(accepts(withProject({ extra: 1 }))).toBe(false);
    expect(
      accepts(withProject({ components: [{ kind: "carousel", name: "X" }] })),
    ).toBe(false);
    expect(
      accepts(
        withProject({ components: [{ kind: "button", name: "B", extra: 1 }] }),
      ),
    ).toBe(false);
    const many = (count: number, make: (n: number) => unknown) =>
      Array.from({ length: count }, (_, n) => make(n));
    const screen = (n: number) => ({ name: `Screen ${n}` });
    const token = (n: number) => ({ name: `--t${n}`, value: "1px" });
    const component = (n: number) => ({ kind: "card", name: `Card ${n}` });
    expect(accepts(withProject({ screens: many(50, screen) }))).toBe(true);
    expect(accepts(withProject({ screens: many(51, screen) }))).toBe(false);
    for (const key of ["colors", "fonts", "spacing"]) {
      const tokens = {
        colors: [],
        fonts: [],
        spacing: [],
        [key]: many(40, token),
      };
      expect(accepts(withProject({ tokens })), key).toBe(true);
      expect(
        accepts(withProject({ tokens: { ...tokens, [key]: many(41, token) } })),
        key,
      ).toBe(false);
    }
    expect(accepts(withProject({ components: many(100, component) }))).toBe(
      true,
    );
    expect(accepts(withProject({ components: many(101, component) }))).toBe(
      false,
    );
    expect(accepts(withProject({ notes: many(31, () => "note") }))).toBe(false);
    expect(accepts(withProject({ notes: ["x".repeat(501)] }))).toBe(false);
    expect(
      accepts(
        withProject({
          components: [
            { kind: "button", name: "B", variants: many(13, () => "v") },
          ],
        }),
      ),
    ).toBe(false);
  });

  it("builds a brief that carries the project, with no new question to ask", () => {
    const { brief, issues } = buildAdaptiveBrief(withProject());
    expect(issues).toEqual([]);
    expect(brief.schemaVersion).toBe("2.0");
    expect(brief.context.project).toEqual(project);
    expect(buildAdaptiveBrief(context).issues).toEqual([]);
  });
});

describe("the conversation request for an existing project", () => {
  it("is the same as before when there is no project", () => {
    const request = createConversationRequest(context).request!;
    expect(Object.keys(request)).toEqual([
      "schemaVersion",
      "kind",
      "brief",
      "expected",
      "guidance",
      "bundleSchema",
    ]);
    expect("project" in request.brief.context).toBe(false);
    const {
      existingProject: _existing,
      surfaces: _surfaces,
      ...base
    } = guidance;
    expect(request.guidance).toEqual(base);
    expect(JSON.stringify(request)).not.toContain("confirmedByHuman");
    expect(JSON.stringify(request)).not.toMatch(/existing project/i);
    expect(request.expected).toEqual({ focused: 6, exploratory: 3 });
  });

  it("carries the project and states the 6/3 rule for existing projects", () => {
    const request = createConversationRequest(withProject()).request!;
    expect(request.brief.context.project).toEqual(project);
    expect(request.expected).toEqual({ focused: 6, exploratory: 3 });
    const text = JSON.stringify(request.guidance);
    // The rules that apply to every request are still there.
    expect(text).toContain("adaptive-manual-1");
    const rules = (request.guidance as Record<string, unknown>)
      .existingProject as { instructions: string[] };
    const all = rules.instructions.join("\n");
    // The six focused ones keep the confirmed screens and navigation, redesign them visually and start from the tokens.
    expect(all).toMatch(/six focused/i);
    expect(all).toMatch(/keep the confirmed screens and navigation/i);
    expect(all).toMatch(/visual/i);
    expect(all).toMatch(/respect or evolve/i);
    // The three exploratory ones may change structure and tokens.
    expect(all).toMatch(/three exploratory/i);
    expect(all).toMatch(/change (the )?structure/i);
    expect(all).toMatch(/tokens/i);
    // The project is a confirmed fact, not something to infer.
    expect(all).toMatch(/confirmed/i);
  });

  it("describes the project field in the bundle schema only when there is one", () => {
    const without = JSON.stringify(
      createConversationRequest(context).request!.bundleSchema,
    );
    const withIt = JSON.stringify(
      createConversationRequest(withProject()).request!.bundleSchema,
    );
    expect(without).not.toContain("confirmedByHuman");
    expect(withIt).toContain("confirmedByHuman");
    expect(withIt).toContain("app-navigation");
  });

  it("removes `project` at the exact path of the brief context, and only then", () => {
    const contextProperties = (request: {
      bundleSchema: { properties?: unknown };
    }) =>
      (
        request.bundleSchema.properties as {
          brief: { properties: { context: { properties: object } } };
        }
      ).brief.properties.context.properties;
    const without = contextProperties(
      createConversationRequest(context).request!,
    );
    expect(Object.keys(without)).not.toContain("project");
    expect(Object.keys(without)).toContain("projectName");
    expect(
      Object.keys(
        contextProperties(createConversationRequest(withProject()).request!),
      ),
    ).toContain("project");
  });

  it("never lets the workflow change the project's source, whoever asks", () => {
    const all = guidance.existingProject.instructions.join("\n");
    expect(all).not.toMatch(/unless the person asks/i);
    expect(all).toMatch(/[Nn]ever change the project's source/);
    expect(all).toMatch(/read only what[^.]*(input|copied)/i);
  });

  it("rejects a detected component as it is: its `source` is not a context field", () => {
    const detected = { kind: "button", name: "Button", source: "project" };
    expect(accepts(withProject({ components: [detected] }))).toBe(false);
    expect(
      accepts(
        withProject({ components: [{ kind: "button", name: "Button" }] }),
      ),
    ).toBe(true);
  });

  it("refuses a project that was not confirmed", () => {
    expect(() =>
      createConversationRequest(withProject({ confirmedByHuman: false })),
    ).toThrow();
  });
});

describe("bundle validation with a project", async () => {
  const bundle = JSON.parse(
    await readFile("design/generated/shared-workshop/bundle.json", "utf8"),
  );
  const withBundleProject = (value: unknown) => ({
    ...bundle,
    brief: {
      ...bundle.brief,
      context: { ...bundle.brief.context, project: value },
    },
  });

  it("validates a bundle without project as before", () => {
    expect(validateAdaptiveBundle(bundle).success).toBe(true);
  });
  it("validates a bundle whose brief carries a confirmed project", () => {
    const result = validateAdaptiveBundle(withBundleProject(project));
    expect(result.success).toBe(true);
    if (result.success)
      expect(result.data.brief.context.project).toEqual(project);
  });
  it("rejects a bundle whose project is not confirmed or has an unknown kind", () => {
    expect(
      validateAdaptiveBundle(
        withBundleProject({ ...project, confirmedByHuman: false }),
      ).success,
    ).toBe(false);
    expect(
      validateAdaptiveBundle(withBundleProject({ ...project, kind: "game" }))
        .success,
    ).toBe(false);
  });
});
