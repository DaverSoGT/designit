import { describe, expect, it } from "vitest";
import {
  COMPONENT_KINDS,
  ProjectProfileSchema,
  SURFACE_KINDS,
  type ProjectProfile,
} from "../../src/core/project-profile";
import * as core from "../../src/core";

const profile = (): ProjectProfile => ({
  schemaVersion: "1.0",
  root: "/work/app",
  surface: {
    kind: "spa",
    confidence: "medium",
    alternatives: [
      {
        kind: "app-navigation",
        evidence: [{ path: "src/Tabs.tsx", reason: "a tab bar" }],
      },
    ],
    evidence: [{ path: "package.json", reason: "depends on react-router-dom" }],
  },
  framework: {
    name: "react",
    libraries: [
      { name: "react-router-dom", role: "router", path: "package.json" },
    ],
    evidence: [{ path: "package.json", reason: "depends on react" }],
  },
  screens: [{ name: "home", route: "/", path: "src/App.tsx" }],
  tokens: {
    colors: [{ name: "--brand", value: "#112233", path: "src/app.css" }],
    fonts: [],
    spacing: [],
  },
  components: [
    {
      kind: "button",
      name: "Button",
      source: "project",
      path: "src/components/Button.tsx",
      variants: ["primary"],
      evidence: [{ path: "src/components/Button.tsx", reason: "file name" }],
    },
  ],
  limits: {
    filesRead: 3,
    bytesRead: 120,
    maxFiles: 400,
    maxFileBytes: 262144,
    truncated: false,
    notes: [],
  },
});

describe("ProjectProfileSchema", () => {
  it("accepts a complete profile and is exported by the core index", () => {
    expect(ProjectProfileSchema.parse(profile())).toEqual(profile());
    expect(core.ProjectProfileSchema).toBe(ProjectProfileSchema);
  });

  it("names the surface kinds and the component kinds of the spec as stable ids", () => {
    expect([...SURFACE_KINDS]).toEqual([
      "landing",
      "spa",
      "dashboard",
      "app-navigation",
      "mobile",
      "unknown",
    ]);
    expect([...COMPONENT_KINDS]).toEqual([
      "button",
      "text-input",
      "select",
      "toggle",
      "dialog",
      "icon",
      "scroll-panel",
      "navigation",
      "table-list",
      "card",
      "alert-toast",
      "badge-tag",
    ]);
  });

  it.each([
    [
      "a surface kind that does not exist",
      (p: any) => (p.surface.kind = "web"),
    ],
    [
      "a component kind that does not exist",
      (p: any) => (p.components[0].kind = "slider"),
    ],
    [
      "a component without evidence",
      (p: any) => (p.components[0].evidence = []),
    ],
    ["an unknown field", (p: any) => (p.extra = true)],
    ["another schema version", (p: any) => (p.schemaVersion = "2.0")],
    ["a missing limits block", (p: any) => delete p.limits],
    [
      "a surface kind unknown among the alternatives",
      (p: any) => (p.surface.alternatives[0].kind = "unknown"),
    ],
  ])("rejects %s", (_name, mutate) => {
    const bad = structuredClone(profile());
    mutate(bad);
    expect(ProjectProfileSchema.safeParse(bad).success).toBe(false);
  });
});
