import { z } from "zod";

// All external data is bounded and parsed before it enters the engine.
const text = z.string().trim().min(1).max(500);
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const list = z.array(text).min(1).max(30);
const hex = z.string().regex(/^#[\da-fA-F]{6}$/);
export const ProjectBriefSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    id,
    problem: text,
    goal: text,
    users: list,
    tasks: list,
    entities: list,
    views: list,
    constraints: list,
    uxGoals: list,
    language: text,
    context: text,
  })
  .strict();
export type ProjectBrief = z.infer<typeof ProjectBriefSchema>;
export const UXAnalysisSchema = z
  .object({
    briefId: id,
    priorityFlows: list,
    informationHierarchy: list,
    accessibilityNeeds: list,
    usabilityRisks: list,
    assumptions: list,
  })
  .strict();
export type UXAnalysis = z.infer<typeof UXAnalysisSchema>;
export const DesignDirectionSchema = z
  .object({
    id,
    name: text,
    rationale: text,
    composition: text,
    differentiators: list,
    tags: list,
  })
  .strict();
export type DesignDirection = z.infer<typeof DesignDirectionSchema>;
// An allowlisted renderer identity, never executable model-provided markup.
export const PresentationSchema = z.enum([
  "operations-console",
  "editorial-report",
  "people-directory",
  "status-board",
  "workforce-analytics",
  "master-detail",
]);
export type Presentation = z.infer<typeof PresentationSchema>;
export const LayoutFingerprintSchema = z
  .object({
    structure: z.enum([
      "sidebar-workspace",
      "top-dashboard",
      "split-inspector",
      "task-rail",
      "search-canvas",
      "workflow-board",
      ...PresentationSchema.options,
    ]),
    navigation: z.enum([
      "sidebar",
      "top",
      "contextual",
      "hybrid",
      "rail",
      "tabs",
    ]),
    hierarchy: z.enum([
      "metrics",
      "table",
      "tasks",
      "search",
      "workflow",
      "detail",
    ]),
    density: z.enum(["compact", "balanced", "spacious"]),
    visualLanguage: z.enum([
      "corporate",
      "editorial",
      "minimal",
      "technical",
      "human",
      "soft",
    ]),
    colorFamily: z.enum(["blue", "green", "violet", "amber", "slate", "teal"]),
  })
  .strict();
export type LayoutFingerprint = z.infer<typeof LayoutFingerprintSchema>;
export const DesignSpecSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    presentation: PresentationSchema.optional(),
    id,
    briefId: id,
    direction: DesignDirectionSchema,
    layoutFingerprint: LayoutFingerprintSchema,
    tokens: z
      .object({
        background: hex,
        surface: hex,
        text: hex,
        mutedText: hex,
        accent: hex,
        accentText: hex,
        border: hex,
      })
      .strict(),
    typography: z
      .object({
        family: z.enum(["system", "serif", "mono"]),
        headingScale: z.enum(["compact", "moderate", "expressive"]),
        headingWeight: z.union([
          z.literal(600),
          z.literal(700),
          z.literal(800),
        ]),
        bodySize: z.number().int().min(14).max(20),
      })
      .strict(),
    density: z.enum(["compact", "balanced", "spacious"]),
    spacing: z
      .object({
        unit: z.number().int().min(2).max(12),
        gap: z.number().int().min(4).max(48),
      })
      .strict(),
    radius: z
      .object({
        control: z.number().int().min(0).max(32),
        surface: z.number().int().min(0).max(48),
      })
      .strict(),
    elevation: z.enum(["none", "subtle", "raised"]),
    navigation: z
      .object({
        type: LayoutFingerprintSchema.shape.navigation,
        items: list,
        mobile: z.enum(["drawer", "bottom", "select"]),
      })
      .strict(),
    hierarchy: z
      .array(z.enum(["navigation", "metrics", "search", "employees", "form"]))
      .length(5)
      .refine(
        (items) => new Set(items).size === 5,
        "Each region must occur once",
      ),
    regions: z
      .array(
        z
          .object({
            id: z.enum([
              "navigation",
              "metrics",
              "search",
              "employees",
              "form",
            ]),
            placement: z.enum(["header", "sidebar", "main", "aside", "footer"]),
            width: z.enum(["full", "wide", "narrow"]),
          })
          .strict(),
      )
      .length(5)
      .refine(
        (items) => new Set(items.map((item) => item.id)).size === 5,
        "Each region must occur once",
      ),
    responsive: z
      .object({
        mobileOrder: z
          .array(
            z.enum(["navigation", "metrics", "search", "employees", "form"]),
          )
          .length(5)
          .refine((items) => new Set(items).size === 5),
        table: z.enum(["cards", "scroll"]),
        breakpoint: z.number().int().min(480).max(1024),
      })
      .strict(),
    components: z
      .array(
        z.enum([
          "navigation",
          "metrics",
          "search",
          "filters",
          "employee-table",
          "status",
          "employee-form",
        ]),
      )
      .length(7)
      .refine((items) => new Set(items).size === 7),
    states: z
      .array(z.enum(["empty", "loading", "error", "success"]))
      .length(4)
      .refine((items) => new Set(items).size === 4),
  })
  .strict()
  .superRefine((value, ctx) => {
    const isPresentationStructure = PresentationSchema.safeParse(
      value.layoutFingerprint.structure,
    ).success;
    if (
      (value.presentation &&
        value.presentation !== value.layoutFingerprint.structure) ||
      (!value.presentation && isPresentationStructure)
    )
      ctx.addIssue({
        code: "custom",
        message: "Presentation must match its controlled structural family",
        path: ["presentation"],
      });
    if (
      value.density !== value.layoutFingerprint.density ||
      value.navigation.type !== value.layoutFingerprint.navigation
    )
      ctx.addIssue({
        code: "custom",
        message: "Fingerprint must match density and navigation",
      });
  });
export type DesignSpec = z.infer<typeof DesignSpecSchema>;
export const EvaluationReportSchema = z
  .object({
    specId: id,
    schemaErrors: z.array(text).max(30),
    renderIssues: z.array(text).max(30),
    accessibility: z.array(text).max(30),
    structuralSimilarity: z.array(text).max(30),
    visualVariety: text,
    scores: z
      .array(
        z
          .object({
            name: text,
            value: z.number().min(0).max(1),
            explanation: text,
          })
          .strict(),
      )
      .max(30),
    observations: z.array(text).max(30),
  })
  .strict();
export type EvaluationReport = z.infer<typeof EvaluationReportSchema>;
export const SelectionManifestSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    specId: id,
    briefId: id,
    revision: z.number().int().positive(),
    selectedAt: z.iso.datetime(),
    specVersion: z.literal("1.0"),
    metadata: z.record(z.string().max(80), z.string().max(500)),
    artifacts: z
      .array(
        z.enum([
          "design-spec.json",
          "tokens.json",
          "tokens.css",
          "manifest.json",
        ]),
      )
      .length(4),
  })
  .strict();
export type SelectionManifest = z.infer<typeof SelectionManifestSchema>;
