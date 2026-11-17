import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  generateDemo,
  generateDesigns,
  demoSpecs,
  employeeBrief,
} from "../../src/core";

async function generate(page: Page) {
  await page.getByRole("button", { name: /Load example/ }).click();
  await page.getByRole("button", { name: /Generate six proposals/ }).click();
  await expect(page.locator(".proposal")).toHaveCount(6);
  await expect(page.locator(".design-preview[data-presentation]")).toHaveCount(
    6,
  );
}

async function generateLegacy(page: Page) {
  const result = await generateDesigns(employeeBrief, {
    seed: "demo",
    provider: {
      async generate() {
        return demoSpecs(employeeBrief, "demo");
      },
    },
  });
  await page.route("**/api/status", (route) =>
    route.fulfill({
      json: { configured: true, provider: "legacy-fixture", model: "mock" },
    }),
  );
  await page.route("**/api/generate", (route) =>
    route.fulfill({ json: result }),
  );
  await page.getByRole("button", { name: /Load example/ }).click();
  await page.getByLabel("Generation mode").selectOption("real");
  await page.getByRole("button", { name: /Generate six proposals/ }).click();
  await expect(page.locator(".proposal")).toHaveCount(6);
  await expect(page.locator(".design-preview[data-presentation]")).toHaveCount(
    0,
  );
}

test("offline exploration, comparison and actual exports", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
  await context.setOffline(true);
  await generate(page);
  await page.getByText("View pairwise comparisons").click();
  await expect(page.locator(".comparison-note details p")).toHaveCount(15);
  const first = page.locator(".proposal").first();
  await first.getByRole("button", { name: "Expand" }).click();
  await first.getByRole("button", { name: "Select", exact: true }).click();
  const downloads: Record<string, string> = {};
  for (const [name, key] of [
    ["DesignSpec JSON", "spec"],
    ["Tokens JSON", "tokens"],
    ["CSS variables", "css"],
    ["Manifest JSON", "manifest"],
  ] as const) {
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: new RegExp(name) }).click();
    const download = await pending;
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    downloads[key] = Buffer.concat(chunks).toString("utf8");
  }
  const spec = JSON.parse(downloads.spec!);
  const manifest = JSON.parse(downloads.manifest!);
  expect(manifest.specId).toBe(spec.id);
  expect(manifest.briefId).toBe(spec.briefId);
  expect(manifest.artifacts).toEqual(
    expect.arrayContaining([
      "design-spec.json",
      "tokens.json",
      "tokens.css",
      "manifest.json",
    ]),
  );
  expect(JSON.parse(downloads.tokens!)).toBeTruthy();
  expect(downloads.css).toContain(spec.tokens.accent);
  expect(errors).toEqual([]);
});

test("legacy standalone previews retain exact viewport captures and basic accessibility", async ({
  page,
}) => {
  const errors: string[] = [];
  await page.goto("/");
  await generateLegacy(page);
  for (let index = 0; index < 6; index++) {
    const pending = page.waitForEvent("popup");
    await page
      .locator(".proposal")
      .nth(index)
      .getByRole("link", { name: "Open preview" })
      .click();
    const isolated = await pending;
    isolated.on("pageerror", (error) => errors.push(error.message));
    isolated.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await isolated.waitForLoadState();
    const preview = isolated.locator(".design-preview");
    const family = await preview.getAttribute("data-family");
    for (const [width, height] of [
      [1440, 900],
      [768, 1024],
      [390, 844],
    ] as const) {
      await isolated.setViewportSize({ width, height });
      await expect(preview).toBeVisible();
      expect(
        await preview.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      expect(
        await isolated.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const capture = await isolated.screenshot({
        path: `reports/screenshots/final/${family}-${width}.png`,
      });
      expect(capture.readUInt32BE(16)).toBe(width);
      expect(capture.readUInt32BE(20)).toBe(height);
      if (width === 390) {
        expect(
          (await new AxeBuilder({ page: isolated }).analyze()).violations,
        ).toEqual([]);
        const treatment = await preview.getAttribute("data-mobile");
        if (treatment === "select") {
          await preview
            .getByRole("combobox", { name: "Navigate" })
            .selectOption("Employees");
        } else {
          if (treatment === "drawer")
            await preview.getByRole("button", { name: "Menu" }).click();
          const employeeTab = preview.getByRole("button", {
            name: "Employees",
            exact: true,
          });
          await employeeTab.focus();
          await isolated.keyboard.press("Enter");
          await expect(
            preview.getByRole("button", {
              name: "Employees",
              exact: true,
              includeHidden: treatment === "drawer",
            }),
          ).toHaveAttribute("aria-current", "page");
          if (treatment === "drawer") {
            await expect(
              preview.getByRole("button", { name: "Menu" }),
            ).toHaveAttribute("aria-expanded", "false");
            await expect(
              preview.getByRole("navigation", {
                name: "Preview navigation",
                includeHidden: true,
              }),
            ).toBeHidden();
          }
        }
        await expect(preview.getByText("Viewing Employees")).toBeVisible();
      }
    }
    await isolated.close();
  }
  expect(errors).toEqual([]);
});

test("legacy comparison frames reflow and directory interactions keep independent state", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await generateLegacy(page);
  for (const [name, width, height] of [
    ["Desktop", 1440, 900],
    ["Tablet", 768, 1024],
    ["Mobile", 390, 844],
  ] as const) {
    await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
    for (let index = 0; index < 6; index++) {
      const preview = page.locator(".design-preview").nth(index);
      expect(
        await preview.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      await expect(preview).toHaveCSS("width", `${width}px`);
    }
    await page.setViewportSize({ width, height });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  const a = page.locator(".design-preview").first();
  const b = page.locator(".design-preview").nth(1);
  await a.getByLabel("Search employees").fill("not-a-person");
  await expect(a.getByText("No people match these filters.")).toBeVisible();
  await a.getByRole("button", { name: "Clear filters" }).click();
  await a
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("On leave");
  await expect(a.getByText("1 of 3 people")).toBeVisible();
  await a
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("All statuses");
  const navigation = a.getByRole("navigation", { name: "Preview navigation" });
  const employeesLink = navigation.getByRole("button", { name: "Employees" });
  await employeesLink.focus();
  await page.keyboard.press("Enter");
  await expect(employeesLink).toHaveAttribute("aria-current", "page");
  await a.getByRole("button", { name: /Add employee/ }).click();
  await expect(
    a.getByText("Enter a name, valid email and team."),
  ).toBeVisible();
  await expect(
    a.getByRole("table", { name: "Employees" }).getByRole("row"),
  ).toHaveCount(4);
  await expect(a.getByText("3 of 3 people")).toBeVisible();
  await a.getByLabel("Name", { exact: true }).fill("Taylor Example");
  await a.getByLabel("Email", { exact: true }).fill("taylor@example.test");
  await a.getByRole("textbox", { name: "Team", exact: true }).fill("Research");
  await a.getByRole("button", { name: /Add employee/ }).click();
  await expect(a.getByText("4 of 4 people")).toBeVisible();
  await expect(b.getByText("3 of 3 people")).toBeVisible();
});

test("new presentation comparison frames retain independent state", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await generate(page);
  for (const [name, width, height] of [
    ["Desktop", 1440, 900],
    ["Tablet", 768, 1024],
    ["Mobile", 390, 844],
  ] as const) {
    await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
    for (const preview of await page.locator(".design-preview").all()) {
      await expect(preview).toHaveCSS("width", `${width}px`);
      expect(
        await preview.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    }
    await page.setViewportSize({ width, height });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  const a = page.locator('[data-presentation="people-directory"]');
  const b = page.locator('[data-presentation="operations-console"]');
  await a
    .getByRole("searchbox", { name: "Search employees" })
    .fill("not-a-person");
  await expect(a.locator(".directory-person")).toHaveCount(0);
  await expect(b.locator(".console-row")).toHaveCount(12);
  await a.getByRole("button", { name: "Clear filters", exact: true }).click();
  await a
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("On leave");
  await expect(a.locator(".directory-person")).toHaveCount(2);
  await a
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("All statuses");
  await a.locator("summary").click();
  const form = a.locator("form");
  await form.getByLabel("Name", { exact: true }).fill("Taylor Example");
  await form.getByLabel("Email", { exact: true }).fill("taylor@example.test");
  await form.getByLabel("New employee team", { exact: true }).fill("Research");
  await form.getByLabel("Role", { exact: true }).fill("Researcher");
  await form.getByLabel("Location", { exact: true }).fill("Remote");
  await form.getByLabel("Joined", { exact: true }).fill("2026-11-16");
  await form.getByRole("button", { name: "Add employee", exact: true }).click();
  await expect(a.locator(".directory-person")).toHaveCount(13);
  await expect(b.locator(".console-row")).toHaveCount(12);
});

test("real mode handles status, retry, and validated response without network", async ({
  page,
}) => {
  const valid = await generateDemo(employeeBrief, "demo");
  await page.route("**/api/status", (route) =>
    route.fulfill({
      json: { configured: false, provider: "mock", model: null },
    }),
  );
  let calls = 0;
  await page.route("**/api/generate", (route) => {
    calls++;
    expect(route.request().postDataJSON().brief.id).toBe(employeeBrief.id);
    return calls === 1
      ? route.fulfill({ status: 500, json: { error: "Unavailable" } })
      : route.fulfill({ json: valid });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Load example/ }).click();
  const brief = await page.locator("#brief").inputValue();
  await page.getByLabel("Generation mode").selectOption("real");
  await expect(
    page.getByText("No credentials configured. Demo works offline."),
  ).toBeVisible();
  await page.getByRole("button", { name: /Generate six proposals/ }).click();
  await expect(page.getByRole("alert")).toContainText("Unavailable");
  expect(await page.locator("#brief").inputValue()).toBe(brief);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".proposal")).toHaveCount(6);
});

test("rejects malformed provider output and audits blank studio", async ({
  page,
}) => {
  await page.route("**/api/status", (route) =>
    route.fulfill({
      json: { configured: true, provider: "mock", model: "mock" },
    }),
  );
  await page.route("**/api/generate", (route) =>
    route.fulfill({ json: { specs: [] } }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: /Load example/ }).click();
  await page.getByLabel("Generation mode").selectOption("real");
  await page.getByRole("button", { name: /Generate six proposals/ }).click();
  await expect(page.getByRole("alert")).toBeVisible();
});
