import {
  DesignSpecSchema,
  ProjectBriefSchema,
  type DesignSpec,
  type ProjectBrief,
} from "./contracts";

export const employeeBrief: ProjectBrief = ProjectBriefSchema.parse({
  schemaVersion: "1.0",
  id: "employee-admin",
  problem:
    "Administrators need to find and maintain employee records without losing context.",
  goal: "Manage employees accurately and efficiently.",
  users: ["People operations", "Team managers"],
  tasks: [
    "Review workforce metrics",
    "Search and filter employees",
    "Inspect status",
    "Add an employee",
  ],
  entities: ["Employee", "Team", "Employment status"],
  views: ["Dashboard", "Employee directory", "Employee form"],
  constraints: [
    "Fictional data only",
    "Keyboard accessible",
    "Works on mobile",
  ],
  uxGoals: ["Fast retrieval", "Clear status", "Low error rate"],
  language: "en",
  context: "Local employee administration demo",
});
export const employeeData = {
  employees: [
    {
      id: "emp-1",
      name: "Avery Stone",
      email: "avery@example.test",
      team: "Operations",
      status: "Active",
    },
    {
      id: "emp-2",
      name: "Morgan Vale",
      email: "morgan@example.test",
      team: "Design",
      status: "On leave",
    },
    {
      id: "emp-3",
      name: "Riley Chen",
      email: "riley@example.test",
      team: "Engineering",
      status: "Active",
    },
  ],
} as const;

type Region = DesignSpec["hierarchy"][number];
type Plan = {
  id: string;
  name: string;
  rationale: string;
  composition: string;
  fingerprint: DesignSpec["layoutFingerprint"];
  order: Region[];
  placements: DesignSpec["regions"];
  mobile: DesignSpec["navigation"]["mobile"];
  family: DesignSpec["typography"]["family"];
  headingScale: DesignSpec["typography"]["headingScale"];
  background: string;
  accent: string;
};
const plans: Plan[] = [
  {
    id: "operations",
    name: "Operations console",
    rationale:
      "Frequent operators scan a dense directory without losing navigation.",
    composition:
      "Persistent sidebar with table-first workspace and compact metrics.",
    fingerprint: {
      structure: "sidebar-workspace",
      navigation: "sidebar",
      hierarchy: "table",
      density: "compact",
      visualLanguage: "corporate",
      colorFamily: "blue",
    },
    order: ["navigation", "employees", "search", "metrics", "form"],
    placements: [
      { id: "navigation", placement: "sidebar", width: "narrow" },
      { id: "employees", placement: "main", width: "wide" },
      { id: "search", placement: "main", width: "wide" },
      { id: "metrics", placement: "aside", width: "narrow" },
      { id: "form", placement: "aside", width: "narrow" },
    ],
    mobile: "drawer",
    family: "system",
    headingScale: "compact",
    background: "#f4f7fb",
    accent: "#174a87",
  },
  {
    id: "overview",
    name: "Workforce overview",
    rationale:
      "Managers understand workforce health before opening individual records.",
    composition: "Top navigation, metrics band and full-width directory.",
    fingerprint: {
      structure: "top-dashboard",
      navigation: "top",
      hierarchy: "metrics",
      density: "balanced",
      visualLanguage: "minimal",
      colorFamily: "green",
    },
    order: ["navigation", "metrics", "search", "employees", "form"],
    placements: [
      { id: "navigation", placement: "header", width: "full" },
      { id: "metrics", placement: "main", width: "full" },
      { id: "search", placement: "main", width: "full" },
      { id: "employees", placement: "main", width: "wide" },
      { id: "form", placement: "footer", width: "full" },
    ],
    mobile: "bottom",
    family: "system",
    headingScale: "moderate",
    background: "#f4faf6",
    accent: "#135d3e",
  },
  {
    id: "inspector",
    name: "People inspector",
    rationale: "Record reviewers compare a directory with contextual details.",
    composition: "Split list and inspector with contextual navigation.",
    fingerprint: {
      structure: "split-inspector",
      navigation: "contextual",
      hierarchy: "detail",
      density: "balanced",
      visualLanguage: "technical",
      colorFamily: "violet",
    },
    order: ["navigation", "search", "employees", "form", "metrics"],
    placements: [
      { id: "navigation", placement: "header", width: "full" },
      { id: "search", placement: "main", width: "wide" },
      { id: "employees", placement: "main", width: "wide" },
      { id: "form", placement: "aside", width: "narrow" },
      { id: "metrics", placement: "footer", width: "full" },
    ],
    mobile: "select",
    family: "mono",
    headingScale: "compact",
    background: "#f8f6fc",
    accent: "#563a86",
  },
  {
    id: "tasks",
    name: "Task-led desk",
    rationale:
      "Occasional administrators start from the action they need to complete.",
    composition:
      "Action rail and prominent form beside a supporting directory.",
    fingerprint: {
      structure: "task-rail",
      navigation: "rail",
      hierarchy: "tasks",
      density: "spacious",
      visualLanguage: "human",
      colorFamily: "amber",
    },
    order: ["navigation", "form", "search", "employees", "metrics"],
    placements: [
      { id: "navigation", placement: "sidebar", width: "narrow" },
      { id: "form", placement: "main", width: "wide" },
      { id: "search", placement: "aside", width: "narrow" },
      { id: "employees", placement: "aside", width: "narrow" },
      { id: "metrics", placement: "footer", width: "full" },
    ],
    mobile: "drawer",
    family: "system",
    headingScale: "expressive",
    background: "#fff9ef",
    accent: "#754000",
  },
  {
    id: "search",
    name: "Directory canvas",
    rationale:
      "Search-focused teams reach a person immediately with minimal distraction.",
    composition:
      "Prominent search canvas over a wide directory and secondary summary.",
    fingerprint: {
      structure: "search-canvas",
      navigation: "tabs",
      hierarchy: "search",
      density: "spacious",
      visualLanguage: "editorial",
      colorFamily: "slate",
    },
    order: ["navigation", "search", "employees", "metrics", "form"],
    placements: [
      { id: "navigation", placement: "header", width: "full" },
      { id: "search", placement: "main", width: "full" },
      { id: "employees", placement: "main", width: "full" },
      { id: "metrics", placement: "aside", width: "narrow" },
      { id: "form", placement: "footer", width: "full" },
    ],
    mobile: "select",
    family: "serif",
    headingScale: "expressive",
    background: "#f6f6f5",
    accent: "#374151",
  },
  {
    id: "workflow",
    name: "People workflow",
    rationale: "Teams follow administrative work from discovery to action.",
    composition:
      "Hybrid navigation and sequential work zones for search, records and form.",
    fingerprint: {
      structure: "workflow-board",
      navigation: "hybrid",
      hierarchy: "workflow",
      density: "balanced",
      visualLanguage: "soft",
      colorFamily: "teal",
    },
    order: ["navigation", "search", "employees", "form", "metrics"],
    placements: [
      { id: "navigation", placement: "sidebar", width: "narrow" },
      { id: "search", placement: "header", width: "full" },
      { id: "employees", placement: "main", width: "wide" },
      { id: "form", placement: "aside", width: "narrow" },
      { id: "metrics", placement: "header", width: "wide" },
    ],
    mobile: "bottom",
    family: "system",
    headingScale: "moderate",
    background: "#f1f9f8",
    accent: "#075e58",
  },
];
const components: DesignSpec["components"] = [
  "navigation",
  "metrics",
  "search",
  "filters",
  "employee-table",
  "status",
  "employee-form",
];
/** Seed rotates prebuilt structural alternatives; it does not claim creative generation. */
export function demoSpecs(brief: ProjectBrief, seed: string): DesignSpec[] {
  const offset = [...seed].reduce(
    (sum, character) => (sum + character.codePointAt(0)!) % plans.length,
    0,
  );
  return [...plans.slice(offset), ...plans.slice(0, offset)].map(
    (plan, index) =>
      DesignSpecSchema.parse({
        schemaVersion: "1.0",
        id: plan.id,
        briefId: brief.id,
        direction: {
          id: plan.id,
          name: plan.name,
          rationale: plan.rationale,
          composition: plan.composition,
          differentiators: [
            plan.fingerprint.structure,
            plan.fingerprint.hierarchy,
            plan.fingerprint.density,
          ],
          tags: [plan.fingerprint.visualLanguage, plan.fingerprint.navigation],
        },
        layoutFingerprint: plan.fingerprint,
        tokens: {
          background: plan.background,
          surface: "#ffffff",
          text: "#17202a",
          mutedText: "#465361",
          accent: plan.accent,
          accentText: "#ffffff",
          border: "#aab5c0",
        },
        typography: {
          family: plan.family,
          headingScale: plan.headingScale,
          headingWeight: index % 2 ? 700 : 800,
          bodySize: 16,
        },
        density: plan.fingerprint.density,
        spacing: {
          unit: 4,
          gap:
            plan.fingerprint.density === "compact"
              ? 12
              : plan.fingerprint.density === "spacious"
                ? 24
                : 16,
        },
        radius: { control: index * 2, surface: 4 + index * 2 },
        elevation: index % 2 ? "subtle" : "none",
        navigation: {
          type: plan.fingerprint.navigation,
          items: ["Overview", "Employees", "Teams"],
          mobile: plan.mobile,
        },
        hierarchy: plan.order,
        regions: plan.placements,
        responsive: {
          mobileOrder: plan.order,
          table: "cards",
          breakpoint: 768,
        },
        components,
        states: ["empty", "loading", "error", "success"],
      }),
  );
}
