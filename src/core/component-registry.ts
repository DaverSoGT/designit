import { z } from "zod";
import { ComponentKindSchema } from "./project-profile";

/**
 * `design/components.json`, the registry `designit components` writes: the
 * components a project defines or imports, and the raw markup that is not a
 * component yet. Paths are relative to the project root with `/`; nothing in it
 * varies between runs over the same code.
 */

/** The marker that says the command wrote the file, so it may replace it. */
export const COMPONENT_REGISTRY_MARKER = "designit.components";
export const COMPONENT_REGISTRY_VERSION = "1.0";
export const MAX_OCCURRENCES = 10;

const path = z
  .string()
  .min(1)
  .max(4096)
  .refine(
    (value) =>
      !/^(\/|[A-Za-z]:\/)|\\/.test(value) && !value.split("/").includes(".."),
    "must be a relative path with / and no .. segment",
  );

export const ComponentRegistrySchema = z
  .object({
    schema: z.literal(COMPONENT_REGISTRY_MARKER),
    schemaVersion: z.literal(COMPONENT_REGISTRY_VERSION),
    components: z
      .array(
        z
          .object({
            kind: ComponentKindSchema,
            name: z.string().min(1).max(100),
            source: z.enum(["project", "library"]),
            library: z.string().min(1).max(100).optional(),
            /** The component's file (project) or the first file that imports it (library). */
            path,
            variants: z.array(z.string().min(1).max(60)).max(12).optional(),
          })
          .strict(),
      )
      .max(1000),
    patterns: z
      .array(
        z
          .object({
            kind: ComponentKindSchema,
            /** Tag, the attribute that gave the kind and the sorted static classes. */
            signature: z.string().min(1).max(300),
            count: z.number().int().min(1),
            /** The first occurrences by path and line. */
            occurrences: z
              .array(z.object({ path, line: z.number().int().min(1) }).strict())
              .min(1)
              .max(MAX_OCCURRENCES),
            component: z.literal(false),
          })
          .strict()
          .refine(
            ({ count, occurrences }) => occurrences.length <= count,
            "more occurrences than the count",
          ),
      )
      .max(500),
    /** The one artboard a `design/<slug>/handoffs.json` records as implemented. */
    implemented: z
      .object({
        slug: z.string().min(1).max(100),
        artboard: z.string().min(1).max(200),
      })
      .strict()
      .optional(),
    /** sha256 of the registry without it: a hand-edited file no longer matches. */
    digest: z.string().regex(/^[0-9a-f]{64}$/),
    /** True when the registry may be incomplete; `notes` says why. */
    truncated: z.boolean(),
    notes: z.array(z.string().max(4200)).max(100),
  })
  .strict();
export type ComponentRegistry = z.infer<typeof ComponentRegistrySchema>;
export type RegisteredComponent = ComponentRegistry["components"][number];
export type RegisteredPattern = ComponentRegistry["patterns"][number];
export type ImplementedDesign = NonNullable<ComponentRegistry["implemented"]>;
