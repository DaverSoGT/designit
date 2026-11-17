import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const directory = "design/perceptual-directions";
const files = (await fs.readdir(directory))
  .filter((file) => /^\d\d-.*\.html$/.test(file))
  .sort();
assert.equal(files.length, 6, "Exactly six artboards");
const output = "reports/perceptual-directions";
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const file of files) {
    const source = await fs.readFile(path.join(directory, file), "utf8");
    assert(
      !/https?:\/\/|<script[^>]+src=|<link[^>]+href=|__PEOPLE__/.test(source),
      `${file}: self-contained`,
    );
    for (const width of [1440, 768, 390]) {
      const errors = [];
      const requests = [];
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => {
        if (!request.url().startsWith("file:")) requests.push(request.url());
      });
      const record = {
        file,
        width,
        status: "FAIL",
        checks: [],
        errors,
        requests,
      };
      results.push(record);
      try {
        await page.goto(pathToFileURL(path.resolve(directory, file)).href);
        const cards = page.locator(
          file.startsWith("01")
            ? ".row"
            : file.startsWith("06")
              ? ".record"
              : ".person",
        );
        assert.equal(
          await cards.count(),
          12,
          "Twelve initial fictional people",
        );
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
          "No horizontal overflow",
        );
        await page.screenshot({
          path: `${output}/${file.replace(".html", "")}-${width}.png`,
          fullPage: true,
        });
        const accessibility = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        assert.deepEqual(
          accessibility.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.map((n) => ({
              target: n.target,
              summary: n.failureSummary,
            })),
          })),
          [],
          "WCAG AA automated checks",
        );
        record.checks.push(
          "initial count, responsive overflow, screenshot, automated WCAG AA",
        );
        await page.locator("#search").fill("Morgan");
        assert.equal(await cards.count(), 1, "Name search");
        await page.locator("#search").fill("No matching colleague");
        assert.equal(await cards.count(), 0, "Empty search");
        await page.locator("#search").fill("");
        await page.locator("#team").selectOption("Engineering");
        assert.equal(await cards.count(), 5, "Team filter");
        await page.locator("#team").selectOption("All teams");
        if (await page.locator("#status").count()) {
          await page.locator("#status").selectOption("On leave");
          assert.equal(await cards.count(), 2, "Status filter");
          await page.locator("#status").selectOption("All statuses");
        }
        record.checks.push("name/team/status filters and empty state");
        if (file.startsWith("01")) {
          await cards.first().click();
          assert.match(
            await page.locator("#selected").textContent(),
            /Avery Stone.*People Operations Lead/,
          );
        }
        if (file.startsWith("04")) {
          const mover = page.getByRole("button", {
            name: "Move Avery Stone to On leave",
            exact: true,
          });
          await mover.focus();
          await page.keyboard.press("Enter");
          assert.match(
            await page.locator("#notice").textContent(),
            /Avery Stone moved to On leave/,
          );
          const lane = page.locator(".lane").filter({
            has: page.getByRole("heading", { name: "On leave", exact: true }),
          });
          assert.equal(await lane.locator(".person").count(), 3);
          record.checks.push("keyboard status move and updated lane count");
        }
        if (file.startsWith("05")) {
          await page
            .getByRole("button", { name: "Engineering 5 / 12", exact: true })
            .click();
          assert.equal(await cards.count(), 5);
          await page
            .getByRole("button", { name: "Clear filters", exact: true })
            .click();
          await page
            .getByRole("button", {
              name: "4 people joined in 2024",
              exact: true,
            })
            .click();
          assert.equal(await cards.count(), 4);
          await page
            .getByRole("button", { name: "Clear filters", exact: true })
            .click();
          await page
            .getByRole("button", { name: "On leave · 2", exact: true })
            .click();
          assert.equal(await cards.count(), 2);
          await page
            .getByRole("button", { name: "Clear filters", exact: true })
            .click();
          record.checks.push("department/status/cohort chart exploration");
        }
        if (file.startsWith("06")) {
          await cards.filter({ hasText: "Morgan Vale" }).click();
          assert.equal(
            await page.locator("#person-name").textContent(),
            "Morgan Vale",
          );
          await page.locator("#edit-status").selectOption("Active");
          assert.match(
            await page.locator("#notice").textContent(),
            /Morgan Vale is now Active/,
          );
          if (width <= 600) {
            assert.equal(await page.locator(".master").isVisible(), false);
            await page.getByRole("button", { name: "All records" }).click();
            assert.equal(await page.locator(".master").isVisible(), true);
            assert.equal(
              await page
                .locator(".record[aria-pressed=true]")
                .evaluate((el) => el === document.activeElement),
              true,
            );
          } else assert.equal(await page.locator(".master").isVisible(), true);
          record.checks.push(
            "selected-person detail, editable status, desktop list/mobile back",
          );
        }
        if (file.startsWith("04")) await page.locator("#add-toggle").click();
        else await page.locator("summary").click();
        const form = page.locator("#add-form");
        // User input must remain text, never become executable markup.
        const name = "<img src=x onerror=alert(1)> Example";
        await form.locator("[name=name]").fill(name);
        await form.locator("[name=role]").fill("Accessibility specialist");
        await form.locator("[name=location]").fill("Remote");
        await form.locator("[name=joined]").fill("2026-11-16");
        await form
          .locator("button[type=submit],button:not([type])")
          .last()
          .click();
        if (file.startsWith("06") && width <= 600)
          await page.getByRole("button", { name: "All records" }).click();
        assert.equal(await cards.count(), 13, "Add updates count");
        assert.equal(
          await page.locator("img").count(),
          0,
          "User markup remains text",
        );
        assert.equal(
          await cards.filter({ hasText: name }).count(),
          1,
          "Added employee visible",
        );
        assert.deepEqual(errors, [], "No browser errors");
        assert.deepEqual(requests, [], "No external requests");
        record.checks.push(
          "add employee, updated totals, safe text rendering, no browser errors or remote requests",
        );
        record.status = "PASS";
      } catch (error) {
        record.failure = error.message;
        console.error(`FAIL ${file} ${width}: ${error.message}`);
      } finally {
        await context.close();
      }
      console.log(
        `${record.status} ${file} ${width}: ${record.checks.join("; ")}`,
      );
    }
  }
} finally {
  await browser.close();
  await fs.writeFile(
    `${output}/verification.json`,
    JSON.stringify(results, null, 2) + "\n",
  );
}
const failures = results.filter((r) => r.status === "FAIL");
console.log(
  `Artboards: ${results.length - failures.length}/${results.length} passed; report ${output}/verification.json`,
);
if (failures.length) process.exitCode = 1;
