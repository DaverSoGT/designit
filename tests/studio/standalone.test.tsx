import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { employeeBrief, generateDemo } from "../../src/core";
import { StandalonePreview } from "../../src/studio/StandalonePreview";

it("opens a validated specification without the clipping comparison frame", async () => {
  const { specs } = await generateDemo(employeeBrief);
  const search = `?design=${encodeURIComponent(JSON.stringify(specs[0]))}`;
  const html = renderToStaticMarkup(<StandalonePreview search={search} />);
  expect(html).toContain('class="standalone-preview"');
  expect(html).toContain('role="table"');
  expect(html).toContain('<h1 class="standalone-title">');
  expect(html).not.toContain('class="preview-scroll"');
});

it("rejects malformed and oversized standalone input without rendering model markup", () => {
  for (const design of ["<script>alert(1)</script>", "a".repeat(32_001)]) {
    const html = renderToStaticMarkup(
      <StandalonePreview search={`?design=${encodeURIComponent(design)}`} />,
    );
    expect(html).toContain("Invalid preview");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('class="design-preview"');
  }
});
