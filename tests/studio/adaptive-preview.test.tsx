import { describe, expect, it } from "vitest";
import { adaptiveAppearanceIssues } from "../../src/studio/adaptive-rendering";
import { renderToStaticMarkup } from "react-dom/server";
import { AdaptivePreview } from "../../src/studio/AdaptivePreview";
import { fixture } from "../fixtures/adaptive-cases";

describe("adaptive preview", () => {
  it("explains form practice before entry and clarifies ambiguous local actions in both views", () => {
    const data = fixture();
    const source = data.spec.sections.find(
      (section) => section.id === "intro",
    )!;
    source.action = { label: "Reserve", target: "inputs" };
    for (const view of ["use", "review"] as const) {
      const html = renderToStaticMarkup(
        <AdaptivePreview {...data} view={view} />,
      );
      const helper = "Try editing these fields. Nothing is sent or saved.";
      expect(html.indexOf(helper)).toBeGreaterThan(-1);
      expect(html.indexOf(helper)).toBeLessThan(html.indexOf("Your note"));
      expect(html).toMatch(/<form[^>]*aria-describedby="([^"]+)"/);
      const id = html.match(/<form[^>]*aria-describedby="([^"]+)"/)![1];
      expect(html).toContain(`id="${id}"`);
      expect(html).toContain("Reserve — Go to Preview inputs");
    }
  });
  it("renders opt-in collections as meaningful reading lists and comparison tables", () => {
    const data = fixture("archive", "comparison");
    const html = renderToStaticMarkup(<AdaptivePreview {...data} />);
    expect(html).toContain("<table");
    expect(html).toContain('scope="col"');
    expect(html).toContain('scope="row"');
    expect(html).toContain("Synthetic material");
    expect(html).toContain("Illustrative entry");
    const reading = renderToStaticMarkup(
      <AdaptivePreview {...fixture("archive", "reading-list")} />,
    );
    expect(reading).toContain("<ol");
    expect(reading).toContain("<h3>A short essay</h3>");
    expect(
      renderToStaticMarkup(<AdaptivePreview {...fixture()} />),
    ).not.toContain("<table");
  });
  it("renders an explicit item detail control without inventing controls for ordinary items", () => {
    const data = fixture();
    const collection = data.spec.sections.find(
      (section) => section.kind === "collection",
    )!;
    if (collection.kind !== "collection") throw new Error("Missing collection");
    collection.items = [
      { title: "First", summary: "First summary", detailTarget: "detail" },
      { title: "Ordinary", summary: "No detail" },
    ] as typeof collection.items;
    const html = renderToStaticMarkup(<AdaptivePreview {...data} />);
    expect(html).toContain("View details for First");
    expect(html).not.toContain("View details for Ordinary");
  });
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

  it("separates use content from review explanations while retaining the default review API", () => {
    const data = fixture();
    const use = renderToStaticMarkup(<AdaptivePreview {...data} view="use" />);
    const review = renderToStaticMarkup(
      <AdaptivePreview {...data} view="review" />,
    );
    const defaultView = renderToStaticMarkup(<AdaptivePreview {...data} />);
    expect(use).toContain("Example lathe");
    expect(use).toContain("Visitors");
    expect(use).toContain("Not live");
    expect(use).not.toContain(data.spec.name);
    expect(use).not.toContain(data.spec.rationale);
    expect(use).not.toContain("Design rationale");
    expect(review).toContain(data.spec.name);
    expect(review).toContain(data.spec.rationale);
    expect(review).toContain("Design rationale");
    expect(defaultView).toContain("Design rationale");
  });

  it("keeps use context compact and highlights the authored primary section in place", () => {
    const data = fixture();
    const html = renderToStaticMarkup(<AdaptivePreview {...data} view="use" />);
    expect(html.match(/Shared workshop/g)).toHaveLength(1);
    expect(html).toContain("<h1>Shared workshop</h1>");
    expect(html).not.toContain(data.brief.context.description);
    expect(html).toContain("For: Visitors");
    expect(html).toMatch(/adaptive-primary[^>]*><h2>Collection<\/h2>/);
    expect(html.indexOf("<h2>About</h2>")).toBeLessThan(
      html.indexOf("<h2>Collection</h2>"),
    );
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
