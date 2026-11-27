import { z } from "zod";

// This module is a separate untrusted-input boundary; v1 contracts are unchanged.
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const text = z.string().trim().min(1).max(500);
const maybeText = z.string().trim().max(500);
const list = z.array(text).max(30);
const content = z
  .object({ text, provenance: z.enum(["provided", "illustrative"]) })
  .strict();

export const AdaptiveContextSchema = z
  .object({
    id,
    projectName: maybeText,
    description: maybeText,
    clientRequests: list,
    projectNeeds: list,
    audience: list,
    tasks: list,
    entities: list,
    views: list,
    constraints: list,
    successGoals: list,
    providedContent: z.array(content).max(30),
  })
  .strict();
export type AdaptiveContext = z.infer<typeof AdaptiveContextSchema>;

export const AdaptiveBriefSchema = z
  .object({
    schemaVersion: z.literal("2.0"),
    context: AdaptiveContextSchema,
  })
  .strict();
export type AdaptiveBrief = z.infer<typeof AdaptiveBriefSchema>;

const questions = {
  projectName: "What is the project called?",
  description: "What is the project and its purpose?",
  clientRequests: "What has the client requested?",
  projectNeeds: "What does the project need?",
  audience: "Who will use it?",
  tasks: "What must users do?",
  entities: "What objects or information are involved?",
  views: "Which views are needed?",
  constraints: "What constraints apply?",
  successGoals: "What outcomes define success?",
} as const;
export type AdaptiveContextIssue = {
  field: keyof typeof questions;
  question: string;
};

/** Parse supplied context without inventing facts. Empty fields remain editable and are flagged. */
export function buildAdaptiveBrief(input: unknown): {
  brief: AdaptiveBrief;
  issues: AdaptiveContextIssue[];
} {
  const context = AdaptiveContextSchema.parse(input);
  const issues = (Object.keys(questions) as (keyof typeof questions)[])
    .filter((field) => context[field].length === 0)
    .map((field) => ({ field, question: questions[field] }));
  return { brief: { schemaVersion: "2.0", context }, issues };
}

const action = z.object({ label: text, target: id }).strict();
const common = {
  id,
  title: text,
  span: z.number().int().min(1).max(4),
  alignment: z.enum(["start", "center", "end"]),
  emphasis: z.enum(["primary", "secondary", "quiet"]),
  action: action.optional(),
};
const section = z.discriminatedUnion("kind", [
  z.object({ ...common, kind: z.literal("narrative"), body: text }).strict(),
  z
    .object({
      ...common,
      kind: z.literal("collection"),
      presentation: z
        .discriminatedUnion("type", [
          z.object({ type: z.literal("reading-list") }).strict(),
          z
            .object({
              type: z.literal("comparison"),
              columns: z.array(text).min(1).max(5),
              rows: z
                .array(
                  z
                    .object({
                      title: text,
                      values: z.array(text).min(1).max(5),
                    })
                    .strict(),
                )
                .min(2)
                .max(20),
            })
            .strict(),
        ])
        .optional(),
      items: z
        .array(
          z
            .object({ title: text, summary: text, detailTarget: id.optional() })
            .strict(),
        )
        .min(1)
        .max(20),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("detail"),
      fields: z
        .array(z.object({ label: text, value: text }).strict())
        .min(1)
        .max(20),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("form"),
      fields: z
        .array(
          z
            .object({
              id,
              label: text,
              type: z.enum(["text", "multiline", "number"]),
              required: z.boolean(),
            })
            .strict(),
        )
        .min(1)
        .max(20),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("metrics"),
      items: z
        .array(
          z
            .object({
              label: text,
              value: text,
              contentIndex: z.number().int().min(0).max(29),
            })
            .strict(),
        )
        .min(1)
        .max(10),
    })
    .strict(),
]);
export const AdaptiveManualRuleSchema = z.enum([
  "task-priority",
  "truthful-content",
  "hierarchy",
  "adaptive-order",
  "accessible-interaction",
]);
const hex = z.string().regex(/^#[\da-fA-F]{6}$/);
const unique = (values: string[]) => new Set(values).size === values.length;
const sameIds = (order: string[], ids: string[]) =>
  order.length === ids.length &&
  unique(order) &&
  order.every((value) => ids.includes(value));

export const AdaptiveSpecSchema = z
  .object({
    schemaVersion: z.literal("2.0"),
    id,
    briefId: id,
    track: z.enum(["focused", "exploratory"]),
    name: text,
    rationale: text,
    tradeoff: text.optional(),
    sections: z.array(section).min(1).max(12),
    order: z.array(id).min(1).max(12),
    primaryFocus: id,
    composition: z
      .object({
        layout: z.enum(["stack", "split", "grid"]),
        columns: z.number().int().min(1).max(4),
        ratio: z.enum(["equal", "leading", "trailing"]),
        strategy: z.enum(["aligned", "offset"]),
        density: z.enum(["compact", "balanced", "spacious"]),
        typography: z.enum(["system", "serif", "mono"]),
        tokens: z.object({ background: hex, text: hex, accent: hex }).strict(),
      })
      .strict(),
    responsive: z
      .object({
        breakpoint: z.number().int().min(480).max(1024),
        narrowOrder: z.array(id).min(1).max(12),
      })
      .strict(),
    decisions: z
      .array(
        z
          .object({
            sectionId: id,
            ruleId: AdaptiveManualRuleSchema,
            rationale: text,
          })
          .strict(),
      )
      .min(1)
      .max(30),
  })
  .strict()
  .superRefine((spec, ctx) => {
    const ids = spec.sections.map((item) => item.id);
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    if (!unique(ids)) issue("Section ids must be unique");
    if (!sameIds(spec.order, ids) || !sameIds(spec.responsive.narrowOrder, ids))
      issue("Orders must contain every section exactly once");
    if (!ids.includes(spec.primaryFocus))
      issue("Primary focus must target a section");
    if (spec.decisions.some((decision) => !ids.includes(decision.sectionId)))
      issue("Decision target must exist");
    if (
      spec.sections.some(
        (item) => item.action && !ids.includes(item.action.target),
      )
    )
      issue("Action target must exist");
    const { layout, columns, ratio, strategy } = spec.composition;
    if (
      layout === "stack" &&
      (columns !== 1 || ratio !== "equal" || strategy !== "aligned")
    )
      issue("Stack requires one column, equal ratio and aligned strategy");
    if (layout === "split" && (columns !== 2 || strategy !== "aligned"))
      issue("Split requires two columns and aligned strategy");
    if (layout === "grid" && ratio !== "equal")
      issue("Grid requires an equal ratio");
    if (spec.sections.some((item) => item.span > spec.composition.columns))
      issue("Span exceeds columns");
    if (
      spec.sections.some(
        (item) =>
          item.kind === "form" && !unique(item.fields.map((field) => field.id)),
      )
    )
      issue("Form field ids must be unique");
    for (const item of spec.sections) {
      if (
        item.kind === "collection" &&
        item.items.some(
          (entry) =>
            entry.detailTarget !== undefined &&
            !spec.sections.some(
              (target) =>
                target.id === entry.detailTarget && target.kind === "detail",
            ),
        )
      )
        issue("Item detail target must be a detail section in the same spec");
      if (
        item.kind !== "collection" ||
        item.presentation?.type !== "comparison"
      )
        continue;
      const { columns, rows } = item.presentation;
      if (!unique(columns.map((column) => column.toLocaleLowerCase())))
        issue("Comparison columns must be unique");
      if (
        item.items.length < 2 ||
        rows.length !== item.items.length ||
        rows.some(
          (row, index) =>
            row.title !== item.items[index]?.title ||
            row.values.length !== columns.length,
        )
      )
        issue("Comparison rows must align with items and columns");
      if (!unique(item.items.map((entry) => entry.title)))
        issue("Comparison item titles must be unique");
    }
    if (spec.track === "exploratory" && !spec.tradeoff)
      issue("Exploratory proposals require a tradeoff");
  });
export type AdaptiveSpec = z.infer<typeof AdaptiveSpecSchema>;

export const AdaptiveBundleSchema = z
  .object({
    schemaVersion: z.literal("2.0"),
    brief: AdaptiveBriefSchema,
    proposals: z.array(AdaptiveSpecSchema).length(9),
  })
  .strict()
  .superRefine((bundle, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    for (const missing of buildAdaptiveBrief(bundle.brief.context).issues) {
      ctx.addIssue({
        code: "custom",
        path: ["brief", "context", missing.field],
        message: missing.question,
      });
    }
    if (!unique(bundle.proposals.map((spec) => spec.id)))
      issue("Proposal ids must be unique");
    if (
      bundle.proposals.some((spec) => spec.briefId !== bundle.brief.context.id)
    )
      issue("Proposal brief ids must match");
    if (
      bundle.proposals.filter((spec) => spec.track === "focused").length !==
        6 ||
      bundle.proposals.filter((spec) => spec.track === "exploratory").length !==
        3
    )
      issue("Expected six focused and three exploratory proposals");
    for (const spec of bundle.proposals)
      for (const section of spec.sections) {
        if (section.kind === "metrics")
          for (const item of section.items) {
            const source =
              bundle.brief.context.providedContent[item.contentIndex];
            if (!source || source.text !== item.value)
              issue("Metric values must match explicit provided content");
          }
      }
  });
export type AdaptiveBundle = z.infer<typeof AdaptiveBundleSchema>;
/** Validate imported JSON completely before storing or rendering it. */
export function validateAdaptiveBundle(input: unknown) {
  return AdaptiveBundleSchema.safeParse(input);
}
