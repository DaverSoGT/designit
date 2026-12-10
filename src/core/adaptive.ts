import { z } from "zod";
import {
  ConfirmedSurfaceKindSchema,
  ProjectContextSchema,
  type ConfirmedSurfaceKind,
} from "./project-profile";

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
    /** An existing project the person confirmed as the base of the round; absent for a new one. Optional so it is never a question to ask. */
    project: ProjectContextSchema.optional(),
    /** The surface of a new design (landing when absent); with a project it defaults to project.kind and must equal it. */
    surface: ConfirmedSurfaceKindSchema.optional(),
  })
  .strict()
  .superRefine((context, ctx) => {
    if (
      context.project &&
      context.surface &&
      context.surface !== context.project.kind
    )
      ctx.addIssue({
        code: "custom",
        path: ["surface"],
        message: `The surface must equal the project kind ("${context.project.kind}") when a project is present`,
      });
  });
export type AdaptiveContext = z.infer<typeof AdaptiveContextSchema>;

/** The surface a brief designs for: the declared one, else the project's kind; absent for a plain brief. */
export function adaptiveSurface(context: {
  surface?: ConfirmedSurfaceKind;
  project?: { kind: ConfirmedSurfaceKind };
}): ConfirmedSurfaceKind | undefined {
  return context.surface ?? context.project?.kind;
}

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

/** The questions of the fields that are empty; reads the lists, never parses or throws. */
function emptyContextFields(context: {
  [field in keyof typeof questions]?: { readonly length: number };
}): AdaptiveContextIssue[] {
  return (Object.keys(questions) as (keyof typeof questions)[])
    .filter((field) => context[field]?.length === 0)
    .map((field) => ({ field, question: questions[field] }));
}

/** Parse supplied context without inventing facts. Empty fields remain editable and are flagged. */
export function buildAdaptiveBrief(input: unknown): {
  brief: AdaptiveBrief;
  issues: AdaptiveContextIssue[];
} {
  const context = AdaptiveContextSchema.parse(input);
  return {
    brief: { schemaVersion: "2.0", context },
    issues: emptyContextFields(context),
  };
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

// Free mode: an optional, model-authored document for one proposal. It is data
// until a sandbox renders it; the structured spec stays the source of truth for
// copy, Review and the duplicate-composition check. Asset bytes never travel in
// the bundle (the import cap): the manifest declares them by id and a side
// channel supplies them later.
// The document cap depends on the surface it designs: a landing (and a free
// proposal that declares none) stays at 64 KiB; the surfaces made of several
// views (spa, dashboard, app-navigation, mobile) get 128 KiB.
export const FREE_DOCUMENT_MAX_BYTES = 64 * 1024;
export const FREE_MULTIVIEW_DOCUMENT_MAX_BYTES = 128 * 1024;
/** The UTF-8 byte limit of a free document for its declared surface. */
export function freeDocumentMaxBytes(surface?: ConfirmedSurfaceKind): number {
  return surface === undefined || surface === "landing"
    ? FREE_DOCUMENT_MAX_BYTES
    : FREE_MULTIVIEW_DOCUMENT_MAX_BYTES;
}
export const FREE_VIEW_MAX_COUNT = 12;
/** The view id of the component sheet, required when the brief's project has components. */
export const FREE_COMPONENTS_VIEW_ID = "components";
export const FREE_ASSET_MAX_COUNT = 12;
export const FREE_ASSET_MAX_BYTES = 2 * 1024 * 1024;
export const FREE_ASSETS_MAX_TOTAL_BYTES = 8 * 1024 * 1024;
export const FREE_ASSET_MEDIA_TYPES = [
  "image/svg+xml",
  "image/png",
  "image/jpeg",
  "image/webp",
  "font/woff2",
] as const;
export const FREE_ASSET_PROVENANCE = [
  "generated-code",
  "generated-model",
  "provided",
] as const;

/**
 * Placeholder syntax: the document references an asset as `asset:<id>` (for
 * example `src="asset:hero"` or `url(asset:grain)`). A reference is the literal
 * `asset:` followed by the longest run of [A-Za-z0-9_-] starting with a letter
 * or digit; anything after it (a dot, quote, parenthesis, space) is not part of
 * the id. Every consumer must tokenize with this same function.
 */
export function adaptiveFreeAssetReferences(document: string): string[] {
  return Array.from(
    document.matchAll(/asset:([A-Za-z0-9][A-Za-z0-9_-]*)/g),
    (match) => match[1]!,
  );
}

const utf8Bytes = (value: string) => new TextEncoder().encode(value).byteLength;
const freeAssetSchema = z
  .object({
    id,
    mediaType: z.enum(FREE_ASSET_MEDIA_TYPES),
    provenance: z.enum(FREE_ASSET_PROVENANCE),
    // Required text alternative for images; a decorative image sets
    // `decorative: true` and carries no alt text. Fonts take neither.
    alt: z.string().trim().max(500).optional(),
    decorative: z.boolean().optional(),
    // Only model-generated assets are marked illustrative (and must be).
    illustrative: z.boolean().optional(),
    // Declared size of the bytes supplied later; not the bytes themselves.
    bytes: z.number().int().min(1).max(FREE_ASSET_MAX_BYTES),
  })
  .strict()
  .superRefine((asset, ctx) => {
    const issue = (key: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [key], message });
    const image = asset.mediaType !== "font/woff2";
    if (!image) {
      if (asset.alt !== undefined) issue("alt", "Fonts must not have alt text");
      if (asset.decorative !== undefined)
        issue("decorative", "Fonts cannot be decorative images");
    } else if (asset.decorative === true) {
      if (asset.alt !== undefined)
        issue("alt", "Decorative images must not have alt text");
    } else if (!asset.alt) issue("alt", "Images need alt text or decorative");
    if (
      asset.provenance === "generated-code" &&
      asset.mediaType !== "image/svg+xml"
    )
      issue("mediaType", "Code-generated assets must be SVG");
    if (
      asset.provenance === "generated-model" &&
      (asset.mediaType === "image/svg+xml" || !image)
    )
      issue("mediaType", "Model-generated assets must be raster images");
    if (asset.provenance === "generated-model") {
      if (asset.illustrative !== true)
        issue(
          "illustrative",
          "Model-generated assets must be marked illustrative",
        );
    } else if (asset.illustrative !== undefined)
      issue(
        "illustrative",
        "Only model-generated assets may be marked illustrative",
      );
  });
// Optional art-direction concept of a free proposal, written before its content
// so nine proposals diverge instead of anchoring on one metaphor. A coarse
// lexical record of the intent, checked for repetition across the bundle; it is
// not evidence that the rendered designs actually differ.
const conceptField = z.string().trim().min(1).max(200);
export const AdaptiveFreeConceptSchema = z
  .object({
    name: conceptField,
    metaphor: conceptField,
    palette: conceptField,
    typePairing: conceptField,
    composition: conceptField,
    imagery: conceptField,
    interaction: conceptField,
  })
  .strict();
export const FREE_CONCEPT_AXES = [
  "palette",
  "typePairing",
  "composition",
  "imagery",
  "interaction",
] as const;
export const FREE_CONCEPT_MIN_DIFFERENT_AXES = 3;
// A view of a multi-view document. The document switches views by hash
// (`#/<route>`) and the first view is the initial one. The route is a path
// with no trailing slash, so `#<route>` can be searched for in the document.
const viewRoute = z
  .string()
  .max(100)
  .regex(/^\/([A-Za-z0-9._~-]+(\/[A-Za-z0-9._~-]+)*)?$/, {
    message:
      'A route starts with "/" and holds letters, digits, ".", "_", "~" and "-" in segments separated by "/"',
  });
const freeViewSchema = z.object({ id, name: text, route: viewRoute }).strict();
const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Whether the document contains `#<route>` as a whole route (not as a prefix of a longer one). */
function linksRoute(document: string, route: string) {
  // The root is `#/` only as the whole fragment: a quote, space, `)`, `>` or the end follows.
  const end =
    route === "/" ? `(?=["'\\s)>]|$)` : `(?![A-Za-z0-9._~-]|/[A-Za-z0-9._~-])`;
  return new RegExp(`#${escapeRegExp(route)}${end}`).test(document);
}

export const AdaptiveFreeSchema = z
  .object({
    concept: AdaptiveFreeConceptSchema.optional(),
    /** The surface the document designs; an existing project's focused proposals use project.kind. */
    surface: ConfirmedSurfaceKindSchema.optional(),
    views: z.array(freeViewSchema).max(FREE_VIEW_MAX_COUNT).optional(),
    document: z
      .string()
      .min(1)
      // The HTML parser skips one BOM (decoder) and then only TAB, LF, FF, CR
      // and SPACE before the doctype; any other prefix (NBSP, U+2028, VT, a
      // BOM after a space, ...) puts the document in quirks mode and moves a
      // CSP meta into <body>, so it is rejected rather than normalized.
      .refine((value) => /^\uFEFF?[\t\n\f\r ]*<!doctype html>/i.test(value), {
        message: "Document must start with <!doctype html>",
      }),
    assets: z.array(freeAssetSchema).max(FREE_ASSET_MAX_COUNT),
  })
  .strict()
  .superRefine((free, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });
    const declared = new Set<string>();
    free.assets.forEach((asset, index) => {
      if (declared.has(asset.id))
        issue(["assets", index, "id"], "Asset ids must be unique");
      declared.add(asset.id);
    });
    if (
      free.assets.reduce((sum, asset) => sum + asset.bytes, 0) >
      FREE_ASSETS_MAX_TOTAL_BYTES
    )
      issue(["assets"], "Assets exceed the 8 MiB total limit");
    const limit = freeDocumentMaxBytes(free.surface);
    const documentBytes = utf8Bytes(free.document);
    if (documentBytes > limit)
      issue(
        ["document"],
        free.surface
          ? `Document exceeds the ${limit / 1024} KiB UTF-8 limit for ${free.surface}`
          : `Document exceeds the ${limit / 1024} KiB UTF-8 limit`,
      );
    const views = free.views ?? [];
    // An oversized list or document is already an issue: skip the route searches (a scan of the document per view).
    const searchRoutes =
      views.length <= FREE_VIEW_MAX_COUNT && documentBytes <= limit;
    const seenIds = new Set<string>();
    const seenRoutes = new Set<string>();
    views.forEach((entry, index) => {
      if (seenIds.has(entry.id))
        issue(["views", index, "id"], "View ids must be unique");
      seenIds.add(entry.id);
      if (seenRoutes.has(entry.route))
        issue(["views", index, "route"], "View routes must be unique");
      seenRoutes.add(entry.route);
      if (searchRoutes && !linksRoute(free.document, entry.route))
        issue(
          ["views", index, "route"],
          `The route "${entry.route}" is not linked as #${entry.route} in the document`,
        );
    });
    if (views[0]?.id === FREE_COMPONENTS_VIEW_ID)
      issue(
        ["views", 0, "id"],
        `The first view is the initial one and cannot be the component sheet ("${FREE_COMPONENTS_VIEW_ID}")`,
      );
    if (free.surface === "landing") {
      // The component sheet may sit beside the one page of a landing.
      if (
        views.filter((entry) => entry.id !== FREE_COMPONENTS_VIEW_ID).length > 1
      )
        issue(
          ["views"],
          "A landing document has at most one view besides the component sheet",
        );
    } else if (free.surface && views.length < 2)
      issue(
        ["views"],
        `${free.surface === "app-navigation" ? "An" : "A"} ${free.surface} document needs at least two views`,
      );
    const referenced = new Set(adaptiveFreeAssetReferences(free.document));
    for (const ref of referenced)
      if (!declared.has(ref))
        issue(["document"], `Document references undeclared asset "${ref}"`);
    free.assets.forEach((asset, index) => {
      if (!referenced.has(asset.id))
        issue(
          ["assets", index, "id"],
          `Asset "${asset.id}" is declared but never referenced`,
        );
    });
  });
export type AdaptiveFree = z.infer<typeof AdaptiveFreeSchema>;

export const AdaptiveSpecSchema = z
  .object({
    schemaVersion: z.literal("2.0"),
    id,
    briefId: id,
    track: z.enum(["focused", "exploratory"]),
    name: text,
    rationale: text,
    tradeoff: text.optional(),
    free: AdaptiveFreeSchema.optional(),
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
    // The context was parsed with the brief; a refinement runs even when it failed, so never parse again here.
    for (const missing of emptyContextFields(bundle.brief.context)) {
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
    const norm = (value: string) =>
      value.toLocaleLowerCase().replace(/\s+/g, " ").trim();
    const concepts = bundle.proposals.flatMap((spec, index) =>
      spec.free?.concept ? [{ index, concept: spec.free.concept }] : [],
    );
    if (concepts.length) {
      // Opt-in is all or nothing among free proposals, so one cannot skip it.
      bundle.proposals.forEach((spec, index) => {
        if (spec.free && !spec.free.concept)
          ctx.addIssue({
            code: "custom",
            path: ["proposals", index, "free", "concept"],
            message: "Every free proposal must declare a concept once any does",
          });
      });
      concepts.forEach(({ index, concept }, at) => {
        const at2 = (key?: string) => [
          "proposals",
          index,
          "free",
          "concept",
          ...(key ? [key] : []),
        ];
        for (const earlier of concepts.slice(0, at)) {
          const ref = `proposals.${earlier.index}`;
          for (const key of ["name", "metaphor"] as const)
            if (norm(concept[key]) === norm(earlier.concept[key]))
              ctx.addIssue({
                code: "custom",
                path: at2(key),
                message: `Same ${key} as ${ref}; each concept needs its own`,
              });
          const differ = FREE_CONCEPT_AXES.filter(
            (key) => norm(concept[key]) !== norm(earlier.concept[key]),
          ).length;
          if (differ < FREE_CONCEPT_MIN_DIFFERENT_AXES)
            ctx.addIssue({
              code: "custom",
              path: at2(),
              message: `Too similar to ${ref} (${differ} of ${FREE_CONCEPT_AXES.length} axes differ; at least ${FREE_CONCEPT_MIN_DIFFERENT_AXES} required)`,
            });
        }
      });
    }
    const { project } = bundle.brief.context;
    const surface = adaptiveSurface(bundle.brief.context);
    bundle.proposals.forEach((spec, index) => {
      const { free } = spec;
      if (!free) return;
      const at = (key: string) => ["proposals", index, "free", key];
      if (surface && !free.surface)
        ctx.addIssue({
          code: "custom",
          path: at("surface"),
          message:
            "Every free proposal must declare a surface when the brief has a surface or a project",
        });
      if (
        surface &&
        spec.track === "focused" &&
        free.surface &&
        free.surface !== surface
      )
        ctx.addIssue({
          code: "custom",
          path: at("surface"),
          message: project
            ? `A focused proposal of an existing project must use the project kind ("${project.kind}"); only exploratory proposals may use another surface`
            : `A focused proposal must use the brief surface ("${surface}"); only exploratory proposals may use another surface`,
        });
      if (
        project?.components.length &&
        !free.views?.some((entry) => entry.id === FREE_COMPONENTS_VIEW_ID)
      )
        ctx.addIssue({
          code: "custom",
          path: at("views"),
          message: `Every free proposal needs a view with id "${FREE_COMPONENTS_VIEW_ID}" (the component sheet) because the project has components`,
        });
    });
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
