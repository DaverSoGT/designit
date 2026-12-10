import { z } from "zod";
import { AdaptiveBundleSchema, buildAdaptiveBrief } from "./adaptive";
import guidance from "./adaptive-guidance.json";

type JsonObject = Record<string, unknown>;

/**
 * The bundle JSON Schema; without a project the brief's `project` field is left
 * out, so such a request is the one it always was. The field is removed at its
 * exact path (`brief.context.properties.project`) and the helper throws when
 * the generated schema no longer has it there, so a change in the generator
 * fails loudly instead of leaving `project` in a no-project request.
 */
function bundleSchema(hasProject: boolean) {
  const schema = z.toJSONSchema(AdaptiveBundleSchema);
  if (hasProject) return schema;
  const contextProperties = (
    schema.properties as
      | { brief?: { properties?: { context?: { properties?: JsonObject } } } }
      | undefined
  )?.brief?.properties?.context?.properties;
  if (!contextProperties || !("project" in contextProperties))
    throw new Error(
      "bundleSchema: the brief context has no `project` property to remove",
    );
  delete contextProperties.project;
  return schema;
}

/** Prepare input for a conversation agent; this does not call a model. */
export function createConversationRequest(context: unknown) {
  const { brief, issues } = buildAdaptiveBrief(context);
  if (issues.length) return { issues, request: null };
  // `existingProject` is the 6/3 rule for a project that exists; it goes out only with one.
  const { existingProject, ...base } = guidance;
  const hasProject = brief.context.project !== undefined;
  return {
    issues,
    request: {
      schemaVersion: "1.0" as const,
      kind: "adaptive-conversation-request" as const,
      brief,
      expected: { focused: 6, exploratory: 3 },
      guidance: hasProject ? { ...base, existingProject } : base,
      bundleSchema: bundleSchema(hasProject),
    },
  };
}
