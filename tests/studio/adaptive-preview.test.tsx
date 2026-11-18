import { describe, expect, it } from "vitest";
import { adaptiveAppearanceIssues } from "../../src/studio/adaptive-rendering";
import { renderToStaticMarkup } from "react-dom/server";
import { AdaptivePreview } from "../../src/studio/AdaptivePreview";
import { fixture } from "../fixtures/adaptive-cases";

describe("adaptive preview", () => {
  it("refuses unsafe colors instead of rendering preview data", () => {
    const data = fixture("archive");
    const before = structuredClone(data);
    data.spec.composition.tokens.accent = "#ffffff";
    before.spec.composition.tokens.accent = "#ffffff";
    const html = renderToStaticMarkup(<AdaptivePreview {...data} />);
    expect(html).toContain("insufficient contrast");
    expect(html).not.toContain("Reading archive");
    expect(data).toEqual(before);
  });

  it("renders validated domain content as escaped text and identifies illustrative metrics", () => {
    const data = fixture();
    data.spec.rationale = "<script>unsafe</script>";
    const html = renderToStaticMarkup(<AdaptivePreview {...data} />);
    expect(html).toContain("Shared workshop");
    expect(html).toContain("Example lathe");
    expect(html).toContain("Illustrative");
    expect(html).toContain("&lt;script&gt;unsafe&lt;/script&gt;");
    expect(html).not.toContain("<script>");
  });
});

describe("adaptive appearance issues", () => {
  it("reports unsafe text and accent against the background without changing tokens", () => {
    const tokens = {
      background: "#ffffff",
      text: "#eeeeee",
      accent: "#dddddd",
    };
    const before = { ...tokens };
    expect(adaptiveAppearanceIssues(tokens).map((issue) => issue.pair)).toEqual(
      ["text/background", "accent/background"],
    );
    expect(tokens).toEqual(before);
  });

  it("accepts sufficiently contrasting pairs", () => {
    expect(
      adaptiveAppearanceIssues({
        background: "#ffffff",
        text: "#111111",
        accent: "#0000aa",
      }),
    ).toEqual([]);
  });
});
