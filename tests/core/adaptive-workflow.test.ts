import { describe, expect, it } from "vitest";
import { createConversationRequest } from "../../src/core/adaptive-workflow";

const context = {
  id: "archive",
  projectName: "Reading archive",
  description: "Explore writing",
  clientRequests: ["Show authors"],
  projectNeeds: ["Find essays"],
  audience: ["Readers"],
  tasks: ["Read"],
  entities: ["Essay"],
  views: ["Catalog"],
  constraints: ["Keyboard"],
  successGoals: ["Find relevant writing"],
  providedContent: [] as {
    text: string;
    provenance: "provided" | "illustrative";
  }[],
};

describe("conversation request", () => {
  it("returns questions rather than a request for missing context", () => {
    const result = createConversationRequest({ ...context, audience: [] });
    expect(result.request).toBeNull();
    expect(result.issues.map((issue) => issue.field)).toContain("audience");
  });
  it("preserves client context and provides a versioned schema and guidance", () => {
    const result = createConversationRequest(context);
    expect(result.request?.brief.context).toEqual(context);
    expect(result.request?.expected).toEqual({ focused: 6, exploratory: 3 });
    expect(result.request?.bundleSchema).toBeTruthy();
    const guidance = JSON.stringify(result.request?.guidance);
    expect(guidance).toContain("ui-ux-manual.md");
    expect(guidance).toContain("adaptive-manual-1");
    expect(guidance).toContain("accessible-interaction");
    expect(guidance).toContain("narrative");
    expect(guidance).toContain("narrowOrder");
  });
});
