import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

for (const slug of ["shared-workshop", "reading-archive"]) {
  test(`production artifact ${slug}`, async ({ page, request }) => {
    const source = JSON.parse(
      readFileSync(`design/generated/${slug}/bundle.json`, "utf8"),
    );
    const response = await request.get(`/design/generated/${slug}/bundle.json`);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/^application\/json\b/i);
    expect(await response.json()).toEqual(source);
    await page.goto(`/?workspace=adaptive&bundle=${slug}`);
    await expect(
      page.getByText("Bundle accepted:", { exact: false }),
    ).toBeVisible();
    const cards = page.locator(".aw-cards button");
    await expect(cards).toHaveCount(9);
    await expect(cards.filter({ hasText: "focused /" })).toHaveCount(6);
    await expect(cards.filter({ hasText: "exploratory /" })).toHaveCount(3);
  });
}

test("workspace controls do not override model preview", async ({ page }) => {
  const bundle = readFileSync(
    "design/generated/shared-workshop/bundle.json",
    "utf8",
  );
  await page.goto("/?workspace=adaptive");
  const context = page.getByLabel("Context JSON");
  await expect(context).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(context).toHaveCSS("font-family", "ui-monospace, monospace");
  await context.focus();
  await page.keyboard.press("Tab");
  const review = page.getByRole("button", { name: "Review context" });
  await expect(review).toBeFocused();
  await expect(review).toHaveCSS("outline-color", "rgb(180, 76, 26)");
  await expect(review).toHaveCSS("background-color", "rgb(24, 45, 41)");
  await page.getByLabel("Bundle JSON").fill(bundle);
  await page.getByRole("button", { name: "Import pasted bundle" }).click();
  const cards = page.locator(".aw-cards button");
  await expect(cards).toHaveCount(9);
  await cards.filter({ hasText: "Request checklist" }).click();
  const preview = page.locator(".adaptive-preview");
  const textarea = preview.locator("textarea");
  await expect(textarea).toBeVisible();
  await textarea.focus();
  await expect(textarea).toBeFocused();
  await expect
    .soft(textarea)
    .toHaveCSS("background-color", "rgb(245, 241, 232)");
  await expect.soft(textarea).toHaveCSS("font-family", "system-ui, sans-serif");
  await expect
    .soft(preview)
    .toHaveCSS("background-color", "rgb(245, 241, 232)");
  await expect.soft(preview).toHaveCSS("color", "rgb(24, 45, 41)");
  const primaryButton = preview.locator("form button");
  await expect
    .soft(primaryButton)
    .toHaveCSS("background-color", "rgb(245, 241, 232)");
  await page.keyboard.press("Tab");
  await expect(primaryButton).toBeFocused();
  await expect
    .soft(primaryButton)
    .toHaveCSS("outline-color", "rgb(245, 241, 232)");
  await cards.filter({ hasText: "Reservation map" }).click();
  const input = preview.locator("form input").last();
  await input.focus();
  await expect(input).toBeFocused();
  await expect.soft(input).toHaveCSS("outline-color", "rgb(138, 49, 13)");
  await page.keyboard.press("Tab");
  const button = preview.locator("form button");
  await expect(button).toBeFocused();
  await expect.soft(button).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect.soft(button).toHaveCSS("color", "rgb(138, 49, 13)");
  await expect.soft(button).toHaveCSS("outline-color", "rgb(138, 49, 13)");
  await expect.soft(preview).toHaveCSS("font-family", "Georgia, serif");
});
