import { z } from "zod";

/**
 * The profile `designit detect` prints for an existing project: what kind of
 * surface it is, what it is built with, its screens, design tokens and
 * components, each with the evidence (a path and a reason) behind it.
 *
 * Paths are always relative to `root`, with `/` separators ("." is the root
 * itself). Everything is bounded so a profile can travel inside a brief.
 */

export const PROJECT_PROFILE_VERSION = "1.0";

/** What the project is. `unknown` when nothing in it points to a kind. */
export const SURFACE_KINDS = [
  "landing",
  "spa",
  "dashboard",
  "app-navigation",
  "mobile",
  "unknown",
] as const;
export const SurfaceKindSchema = z.enum(SURFACE_KINDS);
export type SurfaceKind = z.infer<typeof SurfaceKindSchema>;

/** Stable ids of the component kinds (button, inputs, selects, ... badges and tags). */
export const COMPONENT_KINDS = [
  "button",
  "text-input",
  "select",
  /** Checkboxes, radios and switches. */
  "toggle",
  /** Modals and dialogs. */
  "dialog",
  "icon",
  /** Scroll areas and panels. */
  "scroll-panel",
  /** Bars, tabs, menus and sidebars. */
  "navigation",
  /** Tables and lists. */
  "table-list",
  "card",
  /** Alerts and toasts. */
  "alert-toast",
  /** Badges and tags. */
  "badge-tag",
] as const;
export const ComponentKindSchema = z.enum(COMPONENT_KINDS);
export type ComponentKind = z.infer<typeof ComponentKindSchema>;

const text = z.string().max(500);
const path = z.string().min(1).max(500);

/** Why something was reported: the file (relative to the root) and what it showed. */
export const EvidenceSchema = z
  .object({ path, reason: z.string().min(1).max(500) })
  .strict();
export type Evidence = z.infer<typeof EvidenceSchema>;

const evidence = z.array(EvidenceSchema).max(20);

export const CONFIDENCES = ["high", "medium", "low"] as const;

export const LIBRARY_ROLES = [
  "router",
  "ui",
  "charts",
  "data-grid",
  "admin",
  "mobile",
  "styling",
] as const;

export const ProjectProfileSchema = z
  .object({
    schemaVersion: z.literal(PROJECT_PROFILE_VERSION),
    /** Absolute path of the directory that was read (symlinks resolved). */
    root: z.string().min(1).max(4096),
    surface: z
      .object({
        kind: SurfaceKindSchema,
        confidence: z.enum(CONFIDENCES),
        /** Other kinds that also have supporting evidence, strongest first; empty when sure. */
        alternatives: z
          .array(
            z
              .object({
                kind: SurfaceKindSchema.exclude(["unknown"]),
                evidence,
              })
              .strict(),
          )
          .max(4),
        evidence,
      })
      .strict(),
    framework: z
      .object({
        /** next, nuxt, sveltekit, astro, angular, react, vue, svelte, solid, react-native, flutter, ionic, capacitor, html or unknown. */
        name: z.string().min(1).max(60),
        libraries: z
          .array(
            z
              .object({
                name: z.string().min(1).max(100),
                role: z.enum(LIBRARY_ROLES),
                path,
              })
              .strict(),
          )
          .max(60),
        evidence,
      })
      .strict(),
    screens: z
      .array(
        z
          .object({
            name: z.string().min(1).max(100),
            /** Present when a router or the file layout gives the screen a URL path. */
            route: z.string().min(1).max(300).optional(),
            /** The file that declares the screen or its route. */
            path,
          })
          .strict(),
      )
      .max(200),
    tokens: z
      .object({
        colors: z.array(tokenSchema()).max(100),
        fonts: z.array(tokenSchema()).max(100),
        spacing: z.array(tokenSchema()).max(100),
      })
      .strict(),
    components: z
      .array(
        z
          .object({
            kind: ComponentKindSchema,
            name: z.string().min(1).max(100),
            /** "project" for a component the project defines, "library" for one it imports from a UI library. */
            source: z.enum(["project", "library"]),
            library: z.string().min(1).max(100).optional(),
            /** The component's file (project) or the first file that imports it (library). */
            path,
            /** Variant names read from the component (for example `primary`, `size:sm`). */
            variants: z.array(z.string().min(1).max(60)).max(12).optional(),
            evidence: evidence.min(1),
          })
          .strict(),
      )
      .max(300),
    limits: z
      .object({
        filesRead: z.number().int().min(0),
        bytesRead: z.number().int().min(0),
        maxFiles: z.number().int().min(1),
        maxFileBytes: z.number().int().min(1),
        /** True when a cap stopped the scan or cut a file, so the profile may be incomplete. */
        truncated: z.boolean(),
        /** What was cut (`file-count`, `entries`, `bytes`, `depth`, `file:<path>`; these set `truncated`) or skipped on purpose (`generated:<path>`, `skipped:<path>` for test fixtures, `symlink-outside-root`). */
        notes: z.array(text).max(30),
      })
      .strict(),
  })
  .strict();

function tokenSchema() {
  return z
    .object({
      name: z.string().min(1).max(100),
      value: z.string().min(1).max(200),
      path,
    })
    .strict();
}

export type ProjectProfile = z.infer<typeof ProjectProfileSchema>;
export type SurfaceInfo = ProjectProfile["surface"];
export type ProjectComponent = ProjectProfile["components"][number];
export type ProjectToken = ProjectProfile["tokens"]["colors"][number];

export const ConfirmedSurfaceKindSchema = SurfaceKindSchema.exclude([
  "unknown",
]);
export type ConfirmedSurfaceKind = z.infer<typeof ConfirmedSurfaceKindSchema>;

const contextTokens = () => z.array(contextToken()).max(40);
function contextToken() {
  return z
    .object({
      name: z.string().min(1).max(100),
      value: z.string().min(1).max(200),
      path: path.optional(),
    })
    .strict();
}

/**
 * The part of a profile that travels in the adaptive brief once a person has
 * confirmed it (`AdaptiveContext.project`). It reuses only the kind enums
 * (`SurfaceKindSchema` without `unknown`, `ComponentKindSchema`) and the
 * `path` string; the object shapes are its own and are smaller: no evidence,
 * no component `source`, and each list has a tighter cap so the request stays
 * small. Entries of a detected profile must be projected onto these fields
 * before they are passed (the objects are strict).
 *
 * `confirmedByHuman` is the literal `true`: the field cannot be set without
 * the confirmation and authorization step (the agent shows what `designit
 * detect` found and the person says yes). `unknown` is not a kind a person
 * can confirm.
 */
export const ProjectContextSchema = z
  .object({
    kind: ConfirmedSurfaceKindSchema,
    confirmedByHuman: z.literal(true),
    screens: z
      .array(
        z
          .object({
            name: z.string().min(1).max(100),
            route: z.string().min(1).max(300).optional(),
            path: path.optional(),
          })
          .strict(),
      )
      .max(50),
    tokens: z
      .object({
        colors: contextTokens(),
        fonts: contextTokens(),
        spacing: contextTokens(),
      })
      .strict(),
    components: z
      .array(
        z
          .object({
            kind: ComponentKindSchema,
            name: z.string().min(1).max(100),
            variants: z.array(z.string().min(1).max(60)).max(12).optional(),
          })
          .strict(),
      )
      .max(100),
    notes: z.array(z.string().trim().min(1).max(500)).max(30).optional(),
  })
  .strict();
export type ProjectContext = z.infer<typeof ProjectContextSchema>;
