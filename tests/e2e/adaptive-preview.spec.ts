import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const url = "/tests/fixtures/adaptive-preview.html";
const preview = ".adaptive-preview";
const firstSection = (page: import("@playwright/test").Page) =>
  page.locator(preview).first().locator(".adaptive-section").first();

test("responsive order preserves focus and values without stealing focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto(url);
  const first = page.locator(preview).first();
  const second = page.locator(preview).nth(1);
  const input = first.getByLabel("Your note (required)");
  await input.fill("keep this");
  await page.setViewportSize({ width: 600, height: 900 });
  await expect(firstSection(page)).toHaveAttribute("id", /section-inputs$/);
  expect(
    await first
      .locator(".adaptive-section")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.id.split("-section-")[1]),
      ),
  ).toEqual(["inputs", "metrics", "detail", "collection", "intro"]);
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("keep this");
  const other = second.getByLabel("Your note (required)");
  await other.focus();
  await page.setViewportSize({ width: 1000, height: 900 });
  await expect(firstSection(page)).toHaveAttribute("id", /section-intro$/);
  expect(
    await first
      .locator(".adaptive-section")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.id.split("-section-")[1]),
      ),
  ).toEqual(["intro", "collection", "detail", "inputs", "metrics"]);
  await expect(other).toBeFocused();
  const action = first.getByRole("button", { name: "Go to inputs" });
  await action.focus();
  await page.setViewportSize({ width: 600, height: 900 });
  await expect(firstSection(page)).toHaveAttribute("id", /section-inputs$/);
  await expect(action).toBeFocused();
  await input.focus();
  await page.setViewportSize({ width: 1000, height: 900 });
  await expect(firstSection(page)).toHaveAttribute("id", /section-intro$/);
  await expect(input).toBeFocused();
});

test("exact breakpoint and untrusted text remain bounded", async ({ page }) => {
  await page.setViewportSize({ width: 701, height: 900 });
  await page.goto(`${url}?single=1&variant=escape`);
  await expect(firstSection(page)).toHaveAttribute("id", /section-intro$/);
  await expect(page.locator(preview)).toContainText(
    "<script>window.injected=true</script>",
  );
  expect(
    await page.evaluate(
      () => (window as unknown as { injected?: boolean }).injected,
    ),
  ).toBeUndefined();
  expect(await page.locator(`${preview} script`).count()).toBe(0);
  await page.setViewportSize({ width: 700, height: 900 });
  await expect(firstSection(page)).toHaveAttribute("id", /section-inputs$/);
  await page.goto(`${url}?single=1&variant=unsafe`);
  await expect(page.getByRole("alert")).toContainText("insufficient contrast");
  await expect(page.locator(preview)).toHaveCount(0);
});

test("local actions, forms, unique IDs and keyboard order", async ({
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 900 });
  await page.goto(url);
  const first = page.locator(preview).first();
  const second = page.locator(preview).nth(1);
  const ids = await page
    .locator("[id]")
    .evaluateAll((nodes) => nodes.map((n) => n.id));
  expect(new Set(ids).size).toBe(ids.length);
  await first.getByRole("button", { name: "Go to inputs" }).click();
  await expect(first.locator("section[id$='section-inputs']")).toBeFocused();
  await second.getByRole("button", { name: "Go to inputs" }).click();
  await expect(second.locator("section[id$='section-inputs']")).toBeFocused();
  await first.getByText("Design rationale · hierarchy").click();
  await expect(first.getByText("Lead with the collection.")).toBeVisible();
  const form = first.locator("form");
  await form.getByRole("button", { name: "Preview inputs" }).click();
  await expect(form.getByLabel("Your note (required)")).toBeFocused();
  await expect(form.getByRole("status")).toBeEmpty();
  await form.getByLabel("Your note (required)").fill("Example");
  await form.getByRole("button", { name: "Preview inputs" }).click();
  await expect(form.getByRole("status")).toHaveText("Nothing sent or saved.");
  await first.locator("section[id$='section-inputs']").focus();
  await page.keyboard.press("Tab");
  await expect(form.getByLabel("Your note (required)")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(form.getByLabel("Quantity")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(form.getByLabel("Details")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(form.getByRole("button")).toBeFocused();
  await expect(form.getByLabel("Quantity")).toHaveAttribute("type", "number");
  await expect(form.getByLabel("Details")).toHaveJSProperty(
    "tagName",
    "TEXTAREA",
  );
});

test("keyboard traversal follows desktop and narrow section order", async ({
  page,
}) => {
  for (const [width, expected] of [
    [1000, ["intro", "collection", "inputs"]],
    [600, ["inputs", "collection", "intro"]],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${url}?single=1`);
    await expect(firstSection(page)).toHaveAttribute(
      "id",
      new RegExp(`section-${expected[0]}$`),
    );
    await firstSection(page).focus();
    const visited: string[] = [];
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      const section = await page.evaluate(
        () =>
          document.activeElement
            ?.closest(".adaptive-section")
            ?.id.split("-section-")[1],
      );
      if (!section) break;
      if (visited.at(-1) !== section) visited.push(section);
    }
    expect(visited).toEqual(expected);
  }
});

test("200 percent text reflows at mobile width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${url}?single=1&variant=grid`);
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  await expect(
    page.getByRole("heading", { name: "Index direction" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.getByLabel("Your note (required)")).toBeVisible();
});

test("bounded composition changes geometry and typography", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const measure = async (variant: string) => {
    await page.goto(`${url}?single=1&variant=${variant}`);
    return page.locator(preview).evaluate((el) => {
      const grid = el.querySelector<HTMLElement>(".adaptive-grid")!;
      const sections = Array.from(grid.children) as HTMLElement[];
      return {
        tracks: getComputedStyle(grid)
          .gridTemplateColumns.split(" ")
          .map(Number.parseFloat),
        gap: parseFloat(getComputedStyle(grid).gap),
        font: getComputedStyle(el).fontFamily,
        bg: getComputedStyle(el).backgroundColor,
        color: getComputedStyle(el).color,
        accent: getComputedStyle(el.querySelector("button")!).color,
        rects: sections.map((s) => ({
          x: s.getBoundingClientRect().x,
          y: s.getBoundingClientRect().y,
          w: s.getBoundingClientRect().width,
          align: getComputedStyle(s).textAlign,
          border: getComputedStyle(s).borderTopWidth,
          heading: getComputedStyle(s.querySelector("h2")!).fontSize,
        })),
      };
    });
  };
  const grid = await measure("grid");
  expect(grid.tracks).toHaveLength(3);
  expect(grid.rects[1]!.y).toBeGreaterThan(grid.rects[0]!.y);
  const grid4 = await measure("grid4");
  expect(grid4.tracks).toHaveLength(4);
  const grid2 = await measure("grid2");
  expect(grid2.tracks).toHaveLength(2);
  expect(grid2.rects[1]!.y).toBe(grid2.rects[0]!.y);
  const span = await measure("span");
  expect(span.rects[0]!.w).toBeGreaterThan(grid.rects[0]!.w * 1.8);
  const split = await measure("split");
  expect(split.tracks).toHaveLength(2);
  expect(split.tracks[0]!).toBeGreaterThan(split.tracks[1]!);
  const equal = await measure("split-equal");
  expect(equal.tracks[0]).toBeCloseTo(equal.tracks[1]!, 0);
  expect(equal.tracks[0]).not.toBeCloseTo(grid2.tracks[0]!, 0);
  const trailing = await measure("trailing");
  expect(trailing.tracks[1]!).toBeGreaterThan(trailing.tracks[0]!);
  const stack = await measure("stack");
  expect(stack.tracks).toHaveLength(1);
  expect(stack.rects[1]!.y).toBeGreaterThan(stack.rects[0]!.y);
  expect(stack.gap).toBeGreaterThan(split.gap);
  expect(stack.font).not.toBe(split.font);
  expect(grid.font).not.toBe(split.font);
  const presentation = await measure("presentation");
  expect(presentation.bg).not.toBe(grid.bg);
  expect(presentation.color).not.toBe(grid.color);
  expect(presentation.accent).not.toBe(grid.accent);
  expect(parseFloat(presentation.rects[0]!.border)).toBe(6);
  expect(parseFloat(grid.rects[0]!.border)).toBe(2);
  const quiet = await measure("quiet");
  expect(quiet.rects[0]!.align).toBe("center");
  expect(parseFloat(quiet.rects[0]!.border)).toBe(1);
  expect(presentation.rects[0]!.align).toBe("end");
  expect(parseFloat(presentation.rects[0]!.heading)).toBeGreaterThan(
    parseFloat(grid.rects[0]!.heading),
  );
});

for (const [name, query] of [
  ["workshop-grid", "variant=grid"],
  ["archive-stack", "domain=archive&variant=stack"],
  ["workshop-split", "variant=split"],
] as const) {
  for (const [size, width] of [
    ["desktop", 1440],
    ["mobile", 390],
  ] as const) {
    test(`fixture screenshot and accessibility ${name} ${size}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${url}?single=1&${query}`);
      await expect(
        page.getByText("Test fixtures, not generated proposals."),
      ).toBeVisible();
      await expect(page.locator(preview)).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const results = await new AxeBuilder({ page }).analyze();
      expect(
        results.violations.filter((v) =>
          ["critical", "serious"].includes(v.impact ?? ""),
        ),
      ).toEqual([]);
      await page.screenshot({
        path: `design/adaptive-engine/rendered/${name}-${size}.png`,
        fullPage: true,
      });
    });
  }
}
