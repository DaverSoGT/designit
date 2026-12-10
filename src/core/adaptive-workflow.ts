import { z } from "zod";
import {
  AdaptiveBundleSchema,
  adaptiveSurface,
  buildAdaptiveBrief,
} from "./adaptive";
import guidance from "./adaptive-guidance.json";

type JsonObject = Record<string, unknown>;

/** Delete the property at `path` of a generated JSON Schema; throws when it is not there. */
function removeProperty(schema: unknown, path: string[]) {
  let node = schema as JsonObject | undefined;
  for (const key of path.slice(0, -1))
    node = node?.[key] as JsonObject | undefined;
  const last = path[path.length - 1]!;
  if (!node || !(last in node))
    throw new Error(`bundleSchema: the schema has no \`${path.join(".")}\``);
  delete node[last];
}

const free = ["proposals", "items", "properties", "free", "properties"];
const context = ["brief", "properties", "context", "properties"];

/**
 * The bundle JSON Schema; without a project the brief's `project` field is left
 * out, and without a surface (declared or from the project) neither the
 * context's `surface` nor the free proposal's `surface` and `views` appear, so
 * such a request is the one it always was. Each field is removed at its exact
 * path and the helper throws when the generated schema no longer has it there,
 * so a change in the generator fails loudly instead of leaving a field behind.
 */
function bundleSchema(hasProject: boolean, hasSurface: boolean) {
  const schema = z.toJSONSchema(AdaptiveBundleSchema) as {
    properties?: JsonObject;
  };
  const at = (path: string[]) => ["properties", ...path];
  if (!hasProject) removeProperty(schema, at([...context, "project"]));
  if (!hasSurface) {
    removeProperty(schema, at([...context, "surface"]));
    removeProperty(schema, at([...free, "surface"]));
    removeProperty(schema, at([...free, "views"]));
  }
  return schema;
}

/** With a surface the document limit follows each proposal's declared surface, not one number for all. */
function sizeBySurface(text: string) {
  const limit = ", at most 64 KiB)";
  return text.includes(limit)
    ? text.replace(
        limit,
        "; the size limit follows its declared surface, see guidance.surface)",
      )
    : text;
}

/** Prepare input for a conversation agent; this does not call a model. */
export function createConversationRequest(context: unknown) {
  const { brief, issues } = buildAdaptiveBrief(context);
  if (issues.length) return { issues, request: null };
  // `existingProject` is the 6/3 rule for a project that exists and `surfaces`
  // the per-surface shape and view contract; each goes out only when it applies.
  const { existingProject, surfaces, ...base } = guidance;
  const project = brief.context.project;
  const surface = adaptiveSurface(brief.context);
  const withProject = project ? { ...base, existingProject } : base;
  return {
    issues,
    request: {
      schemaVersion: "1.0" as const,
      kind: "adaptive-conversation-request" as const,
      brief,
      expected: { focused: 6, exploratory: 3 },
      guidance: surface
        ? {
            ...withProject,
            instructions: withProject.instructions.map(sizeBySurface),
            surface: {
              applies: surfaces.applies,
              shape: surfaces.perSurface[surface].shape,
              otherShapes: Object.fromEntries(
                Object.entries(surfaces.perSurface)
                  .filter(([name]) => name !== surface)
                  .map(([name, entry]) => [name, entry.shape]),
              ),
              instructions: [
                ...surfaces.instructions,
                "By declared surface: " +
                  Object.entries(surfaces.perSurface)
                    .map(([name, entry]) => `${name}: ${entry.views}`)
                    .join(" "),
                surfaces.focusedRule,
                ...(project ? [surfaces.existingProject] : []),
                ...(project?.components.length
                  ? [surfaces.componentSheet]
                  : []),
              ],
            },
          }
        : withProject,
      bundleSchema: bundleSchema(project !== undefined, surface !== undefined),
    },
  };
}
