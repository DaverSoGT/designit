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
  it("includes optional collection presentations in request schema and truthful guidance", () => {
    const request = createConversationRequest(context).request!;
    const schema = JSON.stringify(request.bundleSchema);
    expect(schema).toContain("reading-list");
    expect(schema).toContain("comparison");
    expect(schema).toContain("columns");
    expect(schema).toContain("detailTarget");
    expect(JSON.stringify(request.guidance)).toContain(
      "Never infer attributes",
    );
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
  it("states the free-mode contract and no longer promises no HTML at all", () => {
    const request = createConversationRequest(context).request!;
    const guidance = JSON.stringify(request.guidance);
    expect(guidance).toContain("Structured proposals are escaped data");
    expect(guidance).toContain("allow-scripts");
    expect(guidance).toContain("without allow-same-origin");
    expect(guidance).toContain("Use view renders a free proposal");
    expect(guidance).not.toContain("only stored and validated");
    expect(guidance).toContain("tradeoff stays required for exploratory");
    expect(guidance).not.toContain("is only ever rendered");
    expect(guidance).not.toContain("external requests are blocked");
    expect(guidance).toContain("asset:<id>");
    expect(guidance).toContain("generated-model");
    expect(guidance).toContain("illustrative: true");
    expect(JSON.stringify(request.bundleSchema)).toContain("generated-code");
  });
  it("asks the prototype's main goal before diverging and before choosing image sources", () => {
    const request = createConversationRequest(context).request!;
    const guidance = request.guidance.instructions.join("\n");
    const ask = guidance.indexOf("Ask the main goal first");
    expect(ask).toBeGreaterThanOrEqual(0);
    expect(ask).toBeLessThan(guidance.indexOf("Diverge first"));
    expect(ask).toBeLessThan(
      guidance.indexOf("Image sources for free proposals"),
    );
    expect(guidance).toContain("main goal of the prototype");
    expect(guidance).toContain("exploring visual direction");
    expect(guidance).toContain("validating content and use");
    expect(guidance).toContain("real customers");
    expect(guidance).toContain("placeholders");
    // The existing safeguards stay in force.
    expect(guidance).toContain("explicit confirmation");
    expect(guidance).toContain('visible "Illustrative" label');
  });
  it("tells the agent to diverge first, which images to use and how to write assets", () => {
    const request = createConversationRequest(context).request!;
    const guidance = request.guidance.instructions.join("\n");
    expect(guidance).toContain("Diverge first");
    expect(guidance).toContain("Before writing any document");
    expect(guidance).toContain("at least 3 of palette, typePairing");
    expect(guidance).toContain("paper, parchment");
    expect(guidance).toContain(
      "generated-code SVG drawn from the supplied data",
    );
    expect(guidance).toContain("never calls an external model or service");
    expect(guidance).toContain("explicit confirmation");
    expect(guidance).toContain('visible "Illustrative" label');
    expect(guidance).toContain("rename it into place");
    expect(JSON.stringify(request.bundleSchema)).toContain("typePairing");
  });
});
