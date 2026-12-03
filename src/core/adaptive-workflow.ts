import { z } from "zod";
import { AdaptiveBundleSchema, buildAdaptiveBrief } from "./adaptive";
import guidance from "./adaptive-guidance.json";

/** Prepare input for a conversation agent; this does not call a model. */
export function createConversationRequest(context: unknown) {
  const { brief, issues } = buildAdaptiveBrief(context);
  if (issues.length) return { issues, request: null };
  return {
    issues,
    request: {
      schemaVersion: "1.0" as const,
      kind: "adaptive-conversation-request" as const,
      brief,
      expected: { focused: 6, exploratory: 3 },
      guidance,
      bundleSchema: z.toJSONSchema(AdaptiveBundleSchema),
    },
  };
}
