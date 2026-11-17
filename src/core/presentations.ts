import {
  DesignSpecSchema,
  type DesignSpec,
  type Presentation,
  type ProjectBrief,
} from "./contracts";
import { demoSpecs } from "./fixtures";

type Preset = {
  presentation: Presentation;
  name: string;
  rationale: string;
  composition: string;
  navigation: DesignSpec["navigation"]["type"];
  hierarchy: DesignSpec["layoutFingerprint"]["hierarchy"];
  visualLanguage: DesignSpec["layoutFingerprint"]["visualLanguage"];
  colorFamily: DesignSpec["layoutFingerprint"]["colorFamily"];
  density: DesignSpec["density"];
  family: DesignSpec["typography"]["family"];
  colors: DesignSpec["tokens"];
};

// Curated local directions, not a claim that seeded configuration invents designs.
const presets: Record<string, Preset> = {
  operations: {
    presentation: "operations-console",
    name: "Night Shift",
    rationale:
      "Frequent operators scan a continuous dense roster and inspect a person without leaving their workspace.",
    composition:
      "Dark operations console, narrow navigation rail, compact counts and row-level selection.",
    navigation: "rail",
    hierarchy: "table",
    visualLanguage: "technical",
    colorFamily: "teal",
    density: "compact",
    family: "system",
    colors: {
      background: "#10181c",
      surface: "#19272b",
      text: "#e4eeeb",
      mutedText: "#a8bdb9",
      accent: "#a4f2de",
      accentText: "#102321",
      border: "#536a6a",
    },
  },
  overview: {
    presentation: "editorial-report",
    name: "The People Edit",
    rationale:
      "A narrative introduction and deliberate typography explain the collective before inviting individual reading.",
    composition:
      "Warm paper, serif display hierarchy, large record-derived figures and a numbered editorial roster.",
    navigation: "top",
    hierarchy: "metrics",
    visualLanguage: "editorial",
    colorFamily: "amber",
    density: "spacious",
    family: "serif",
    colors: {
      background: "#f3eddf",
      surface: "#faf6ed",
      text: "#29291f",
      mutedText: "#555447",
      accent: "#a33325",
      accentText: "#fff8eb",
      border: "#8b8878",
    },
  },
  search: {
    presentation: "people-directory",
    name: "People Atlas",
    rationale:
      "Recognizable names, roles and team groups make discovering a colleague more human than scanning a table.",
    composition:
      "People-led team groups with initials portraits, generous profile grids and contextual contact details.",
    navigation: "tabs",
    hierarchy: "search",
    visualLanguage: "human",
    colorFamily: "violet",
    density: "spacious",
    family: "system",
    colors: {
      background: "#fffdf8",
      surface: "#efede6",
      text: "#292c42",
      mutedText: "#626171",
      accent: "#56358e",
      accentText: "#ffffff",
      border: "#b9b4c2",
    },
  },
  tasks: {
    presentation: "status-board",
    name: "Status Flow",
    rationale:
      "Actual employment-state lanes reveal the current distribution and make contextual status changes direct.",
    composition:
      "Active, On leave and Onboarding lanes with record-derived counts and explicit keyboard-activatable moves.",
    navigation: "hybrid",
    hierarchy: "workflow",
    visualLanguage: "soft",
    colorFamily: "green",
    density: "balanced",
    family: "system",
    colors: {
      background: "#e6e9e5",
      surface: "#f9faf6",
      text: "#17241e",
      mutedText: "#41574a",
      accent: "#294d38",
      accentText: "#ffffff",
      border: "#9cac9f",
    },
  },
  workflow: {
    presentation: "workforce-analytics",
    name: "Workforce Signal",
    rationale:
      "Whole-team distribution charts lead directly to the people behind a selected team, state or joined-year cohort.",
    composition:
      "Analytical overview with department bars, employment-state composition and joined-year cohort controls above a filtered roster.",
    navigation: "sidebar",
    hierarchy: "metrics",
    visualLanguage: "minimal",
    colorFamily: "violet",
    density: "balanced",
    family: "system",
    colors: {
      background: "#f2f3f9",
      surface: "#ffffff",
      text: "#242749",
      mutedText: "#616482",
      accent: "#5840a6",
      accentText: "#ffffff",
      border: "#aaaec7",
    },
  },
  inspector: {
    presentation: "master-detail",
    name: "Record Room",
    rationale:
      "A persistent person list anchors real record inspection and editing; mobile switches context with a clear return action.",
    composition:
      "Selectable master list and persistent detail pane with real employment-state editing, not a generic add form as an inspector.",
    navigation: "contextual",
    hierarchy: "detail",
    visualLanguage: "technical",
    colorFamily: "blue",
    density: "balanced",
    family: "system",
    colors: {
      background: "#e8edf1",
      surface: "#ffffff",
      text: "#25354a",
      mutedText: "#526979",
      accent: "#225c7c",
      accentText: "#ffffff",
      border: "#9eadba",
    },
  },
};

/** New Studio presets. Existing public demoSpecs and legacy specs remain unchanged. */
export function presentationSpecs(
  brief: ProjectBrief,
  seed: string,
): DesignSpec[] {
  return demoSpecs(brief, seed).map((legacy) => {
    const preset = presets[legacy.id]!;
    return DesignSpecSchema.parse({
      ...legacy,
      presentation: preset.presentation,
      direction: {
        ...legacy.direction,
        name: preset.name,
        rationale: preset.rationale,
        composition: preset.composition,
        differentiators: [
          preset.presentation,
          preset.hierarchy,
          preset.density,
        ],
        tags: [preset.visualLanguage, preset.navigation],
      },
      layoutFingerprint: {
        structure: preset.presentation,
        navigation: preset.navigation,
        hierarchy: preset.hierarchy,
        density: preset.density,
        visualLanguage: preset.visualLanguage,
        colorFamily: preset.colorFamily,
      },
      tokens: preset.colors,
      typography: {
        family: preset.family,
        headingScale: preset.density === "compact" ? "compact" : "expressive",
        headingWeight: preset.family === "serif" ? 600 : 700,
        bodySize: 16,
      },
      density: preset.density,
      spacing: {
        unit: 4,
        gap:
          preset.density === "compact"
            ? 12
            : preset.density === "spacious"
              ? 24
              : 16,
      },
      radius: {
        control: preset.presentation === "people-directory" ? 8 : 0,
        surface: preset.presentation === "people-directory" ? 12 : 0,
      },
      elevation: "none",
      navigation: {
        ...legacy.navigation,
        type: preset.navigation,
        items: ["Overview", "People", "Add employee"],
      },
    });
  });
}
