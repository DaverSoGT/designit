import { z } from "zod";
import { AdaptiveBundleSchema, buildAdaptiveBrief } from "./adaptive";
import guidance from "./adaptive-guidance.json";

type JsonObject = Record<string, unknown>;

/** The bundle JSON Schema; without a project the brief's `project` field is left out, so such a request is the one it always was. */
function bundleSchema(hasProject: boolean) {
  const schema = z.toJSONSchema(AdaptiveBundleSchema);
  if (hasProject) return schema;
  const context = (
    (schema.properties as JsonObject | undefined)?.brief as
      { properties?: { context?: { properties?: JsonObject } } } | undefined
  )?.properties?.context;
  if (context?.properties) delete context.properties.project;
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
