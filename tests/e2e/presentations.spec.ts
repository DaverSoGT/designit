import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { employeeBrief } from "../../src/core";
import { presentationSpecs } from "../../src/core/presentations";

const selectors = {
  "operations-console": ".console-row",
  "editorial-report": ".editorial-person",
  "people-directory": ".directory-person",
  "status-board": ".board-person",
  "workforce-analytics": ".analytics-list article",
  "master-detail": ".inspector-record",
} as const;

for (const spec of presentationSpecs(employeeBrief, "browser-presentations")) {
  test(`${spec.presentation}: actual interactions, accessibility and container reflow`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const family = spec.presentation!;
    for (const [width, height] of [
      [1440, 900],
      [768, 1024],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`/?design=${encodeURIComponent(JSON.stringify(spec))}`);
      const preview = page.locator(
        `.design-preview[data-presentation="${family}"]`,
      );
      const cards = preview.locator(selectors[family]);
      await expect(preview).toBeVisible();
      await expect(cards).toHaveCount(12);
      expect(
        await preview.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: `reports/screenshots/presentations/${family}-${width}.png`,
      });
      const axe = await new AxeBuilder({ page }).analyze();
      expect(
        axe.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        })),
      ).toEqual([]);
      await preview
        .getByRole("searchbox", { name: "Search employees" })
        .fill("Morgan");
      await expect(cards).toHaveCount(1);
      await preview
        .getByRole("searchbox", { name: "Search employees" })
        .fill("not-a-person");
      await expect(cards).toHaveCount(0);
      await expect(
        preview.getByText("No people match these filters.", { exact: false }),
      ).toBeVisible();
      await preview
        .getByRole("searchbox", { name: "Search employees" })
        .fill("");
      await preview
        .getByRole("combobox", { name: "Team", exact: true })
        .selectOption("Engineering");
      await expect(cards).toHaveCount(5);
      await preview
        .getByRole("combobox", { name: "Team", exact: true })
        .selectOption("All teams");
      const status = preview.getByRole("combobox", {
        name: "Status",
        exact: true,
      });
      if (await status.count()) {
        await status.selectOption("On leave");
        await expect(cards).toHaveCount(2);
        await status.selectOption("All statuses");
      }
      if (family === "operations-console") {
        expect(
          await cards
            .first()
            .locator("small")
            .evaluate((el) => {
              const range = document.createRange();
              range.selectNodeContents(el);
              return (
                range.getBoundingClientRect().height <=
                parseFloat(getComputedStyle(el).lineHeight)
              );
            }),
        ).toBe(true);
        await cards.filter({ hasText: "Morgan Vale" }).click();
        await expect(cards.filter({ hasText: "Morgan Vale" })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
      }
      if (family === "status-board") {
        expect(
          await preview
            .getByRole("button", {
              name: "Move Avery Stone to Onboarding",
              exact: true,
            })
            .evaluate((el) => {
              const range = document.createRange();
              range.selectNodeContents(el);
              return (
                range.getBoundingClientRect().height <=
                parseFloat(getComputedStyle(el).lineHeight)
              );
            }),
        ).toBe(true);
        const move = preview.getByRole("button", {
          name: "Move Avery Stone to On leave",
          exact: true,
        });
        await move.focus();
        await page.keyboard.press("Enter");
        await expect(preview.getByRole("status")).toHaveText(
          "Avery Stone moved to On leave.",
        );
        await expect(preview.locator("button:focus")).toHaveAttribute(
          "aria-label",
          /^Move Avery Stone to /,
        );
        await expect(
          preview
            .getByRole("heading", { name: "On leave", exact: true })
            .locator(".."),
        ).toHaveText(/On leave\s*3/);
      }
      if (family === "workforce-analytics") {
        for (const [name, count] of [
          ["Engineering", 5],
          ["Operations", 3],
          ["Design", 2],
          ["Sales", 2],
        ] as const) {
          await expect(
            preview.locator(".analytics-bar").filter({ hasText: name }),
          ).toHaveText(new RegExp(`${name}\\s*${count}\\s*/\\s*12`));
        }
        for (const [name, count] of [
          ["Active", 8],
          ["On leave", 2],
          ["Onboarding", 2],
        ] as const) {
          await expect(
            preview.getByRole("button", {
              name: `${name} · ${count}`,
              exact: true,
            }),
          ).toHaveCount(1);
        }
        for (const [year, count] of [
          [2022, 1],
          [2023, 2],
          [2024, 4],
          [2025, 3],
          [2026, 2],
        ] as const) {
          await expect(
            preview.getByRole("button", {
              name: `${count} ${count === 1 ? "person" : "people"} joined in ${year}`,
              exact: true,
            }),
          ).toHaveCount(1);
        }
        const engineering = preview
          .locator(".analytics-bar")
          .filter({ hasText: "Engineering" });
        await engineering.click();
        await expect(engineering).toHaveAttribute("aria-pressed", "true");
        await expect(cards).toHaveCount(5);
        await preview.locator(".analytics-reset").click();
        await preview
          .getByRole("button", { name: "4 people joined in 2024", exact: true })
          .click();
        await expect(cards).toHaveCount(4);
        await preview.locator(".analytics-reset").click();
        await preview
          .getByRole("button", { name: "On leave · 2", exact: true })
          .click();
        await expect(cards).toHaveCount(2);
        await preview.locator(".analytics-reset").click();
      }
      if (family === "master-detail") {
        await cards.filter({ hasText: "Morgan Vale" }).click();
        const detail = preview.getByRole("region", {
          name: "Selected person",
          exact: true,
        });
        await expect(
          detail.getByRole("heading", { name: "Morgan Vale", exact: true }),
        ).toBeVisible();
        await preview
          .getByRole("combobox", {
            name: "Update Morgan Vale's status",
            exact: true,
          })
          .selectOption("Active");
        await expect(preview.getByRole("status")).toHaveText(
          "Morgan Vale moved to Active.",
        );
        if (width === 390) {
          await expect(cards.first()).toBeHidden();
          await preview.getByRole("button", { name: /All records/ }).click();
          await expect(cards.first()).toBeVisible();
          await expect(
            preview.locator(".inspector-record:focus"),
          ).toHaveAttribute("aria-pressed", "true");
        } else await expect(cards.first()).toBeVisible();
      }
      await preview.locator("summary").click();
      const form = preview.locator("form");
      await form
        .getByRole("button", { name: "Add employee", exact: true })
        .click();
      await expect(preview.getByRole("status")).toHaveText(
        "Enter a name, valid email, team, role, location and joined date.",
      );
      await expect(cards).toHaveCount(12);
      const name = "<img src=x onerror=alert(1)> Example";
      await form.getByLabel("Name", { exact: true }).fill(name);
      await form.getByLabel("Email", { exact: true }).fill("new@example.test");
      await form
        .getByLabel("New employee team", { exact: true })
        .fill("Research");
      await form
        .getByLabel("Role", { exact: true })
        .fill("Accessibility specialist");
      await form.getByLabel("Location", { exact: true }).fill("Remote");
      await form.getByLabel("Joined", { exact: true }).fill("2026-11-16");
      await form
        .getByRole("button", { name: "Add employee", exact: true })
        .click();
      await expect(preview.getByRole("status")).toHaveText(
        `${name} added to this demo.`,
      );
      await expect(cards).toHaveCount(13);
      await expect(cards.filter({ hasText: name })).toHaveCount(1);
      await expect(preview.locator("img")).toHaveCount(0);
      await expect(
        preview.getByRole("combobox", { name: "Team", exact: true }),
      ).toContainText("Research");
      expect(errors).toEqual([]);
    }
  });
}
