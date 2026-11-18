import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Page } from "@playwright/test";
async function downloaded(page: Page, button: string) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: button }).click(),
  ]);
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}
const workshop = JSON.parse(
  readFileSync("design/generated/shared-workshop/bundle.json", "utf8"),
) as typeof import("../../design/generated/shared-workshop/bundle.json");
const archive = JSON.parse(
  readFileSync("design/generated/reading-archive/bundle.json", "utf8"),
) as typeof import("../../design/generated/reading-archive/bundle.json");

test("adaptive workspace asks for missing project context", async ({
  page,
}) => {
  await page.goto("/?workspace=adaptive");
  await expect(
    page.getByRole("heading", { name: "Conversation workspace" }),
  ).toBeVisible({ timeout: 3000 });
  await page.getByRole("button", { name: "Review context" }).click();
  await expect(page.getByText("What is the project called?")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Download request" }),
  ).toBeDisabled();
  await page
    .getByLabel("Context JSON")
    .fill(JSON.stringify(workshop.brief.context));
  await page.getByRole("button", { name: "Review context" }).click();
  await expect(
    page.getByRole("button", { name: "Download request" }),
  ).toBeEnabled();
  const request = JSON.parse(await downloaded(page, "Download request"));
  expect(request.brief.context).toEqual(workshop.brief.context);
  expect(request.expected).toEqual({ focused: 6, exploratory: 3 });
});

for (const [slug, artifact] of [
  ["shared-workshop", workshop],
  ["reading-archive", archive],
] as const) {
  test(`actual example ${slug} selection and rejection`, async ({
    page,
    browser,
  }, info) => {
    await page.goto(`/?workspace=adaptive&bundle=${slug}`);
    await expect(
      page.getByText("Bundle accepted:", { exact: false }),
    ).toBeVisible();
    const cards = page.locator(".aw-cards button");
    await expect(cards).toHaveCount(9);
    await expect(cards.filter({ hasText: "focused /" })).toHaveCount(6);
    await expect(cards.filter({ hasText: "exploratory /" })).toHaveCount(3);
    for (const [size, width] of [
      ["desktop", 1440],
      ["mobile", 390],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      for (let i = 0; i < artifact.proposals.length; i++) {
        await cards.nth(i).click();
        await expect(
          page.getByRole("heading", {
            name: `Selected: ${artifact.proposals[i]!.name}`,
          }),
        ).toBeVisible();
        await expect(page.locator(".adaptive-preview")).toHaveCount(1);
        await page.screenshot({
          path: join(
            "design/adaptive-engine/workspace/captures",
            basename(info.project.outputDir),
            `${slug}-${size}-${i + 1}.png`,
          ),
          fullPage: true,
        });
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const violations = (
        await new AxeBuilder({ page }).analyze()
      ).violations.filter((v) =>
        ["critical", "serious"].includes(v.impact ?? ""),
      );
      expect(violations).toEqual([]);
    }
    await cards.nth(8).focus();
    await page.keyboard.press("Enter");
    const beforeBundle = await downloaded(page, "Export full bundle");
    const beforeSelection = await downloaded(
      page,
      "Export selected proposal and brief",
    );
    expect(JSON.parse(beforeBundle)).toEqual(artifact);
    expect(JSON.parse(beforeSelection)).toMatchObject({
      kind: "adaptive-proposal-handoff",
      brief: artifact.brief,
      proposal: { id: artifact.proposals[8]!.id },
    });
    const badCount = structuredClone(artifact);
    badCount.proposals.pop();
    const badPalette = structuredClone(artifact);
    badPalette.proposals[0]!.composition.tokens.accent =
      badPalette.proposals[0]!.composition.tokens.background;
    const duplicate = structuredClone(artifact);
    duplicate.proposals[1] = {
      ...structuredClone(duplicate.proposals[0]!),
      id: duplicate.proposals[1]!.id,
    };
    for (const [kind, bad] of [
      ["malformed", "{"],
      ["count", JSON.stringify(badCount)],
      ["palette", JSON.stringify(badPalette)],
      ["duplicate", JSON.stringify(duplicate)],
      ["oversize", "é".repeat(524289)],
    ]) {
      const context = await browser.newContext();
      try {
        const isolated = await context.newPage();
        await isolated.goto(page.url());
        await expect(
          isolated.getByText("Bundle accepted:", { exact: false }),
        ).toBeVisible();
        const isolatedCards = isolated.locator(".aw-cards button");
        await expect(isolatedCards).toHaveCount(9);
        await isolatedCards.nth(8).click();
        await expect(isolatedCards.nth(8)).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await expect(
          isolated.getByRole("heading", {
            name: `Selected: ${artifact.proposals[8]!.name}`,
          }),
        ).toBeVisible();
        const fullBefore = await downloaded(isolated, "Export full bundle");
        const selectionBefore = await downloaded(
          isolated,
          "Export selected proposal and brief",
        );
        expect(fullBefore).toBe(beforeBundle);
        expect(selectionBefore).toBe(beforeSelection);
        await isolated.getByLabel("Bundle JSON").fill(bad!);
        if (kind === "oversize") {
          await expect(
            isolated.getByText(/Bundle exceeds the 1 MiB size limit/),
          ).toBeVisible();
        } else {
          await isolated
            .getByRole("button", { name: "Import pasted bundle" })
            .click();
          await expect(isolated.getByText(/Import failed:/)).toContainText(
            "Previous selection is unchanged",
          );
        }
        await expect(isolatedCards).toHaveCount(9);
        await expect(isolatedCards.nth(8)).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await expect(
          isolated.getByRole("heading", {
            name: `Selected: ${artifact.proposals[8]!.name}`,
          }),
        ).toBeVisible();
        expect(await downloaded(isolated, "Export full bundle")).toBe(
          fullBefore,
        );
        expect(
          await downloaded(isolated, "Export selected proposal and brief"),
        ).toBe(selectionBefore);
        console.log(
          `Verified ${slug} ${kind}: nine cards, ninth selection, both downloaded exports unchanged`,
        );
      } finally {
        await context.close();
      }
    }
    await page.getByLabel("Choose bundle file").setInputFiles({
      name: "bundle.json",
      mimeType: "application/json",
      buffer: Buffer.from(beforeBundle),
    });
    await expect(cards.first()).toHaveAttribute("aria-pressed", "true");
  });
}

test("a late example fetch cannot replace a newer import or selection", async ({
  page,
}) => {
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requestStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  await page.route(
    "**/design/generated/shared-workshop/bundle.json",
    async (route) => {
      started();
      await gate;
      await route.continue();
    },
  );
  await page.goto("/?workspace=adaptive&bundle=shared-workshop");
  await requestStarted;
  await page.getByLabel("Bundle JSON").fill(JSON.stringify(archive));
  await page.getByRole("button", { name: "Import pasted bundle" }).click();
  const cards = page.locator(".aw-cards button");
  await expect(cards).toHaveCount(9);
  await cards.nth(1).click();
  const response = page.waitForResponse(
    "**/design/generated/shared-workshop/bundle.json",
  );
  release();
  await response;
  await expect(
    page.getByRole("heading", { name: "Selected: Catalog with context" }),
  ).toBeVisible();
  await expect(cards.nth(1)).toHaveAttribute("aria-pressed", "true");
});

test("invalid slug does not fetch an artifact and legacy route remains", async ({
  page,
}) => {
  const fetched: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/design/generated/"))
      fetched.push(request.url());
  });
  await page.goto("/?workspace=adaptive&bundle=..%2Fsecret");
  await expect(page.getByRole("status")).toContainText("Invalid example slug");
  expect(fetched).toEqual([]);
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: /Conversation workspace/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Load example/ }).click();
  await page.getByRole("button", { name: /Generate six proposals/ }).click();
  await expect(
    page.getByText("Night Shift", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText("Record Room", { exact: true }).first(),
  ).toBeVisible();
  await page.goto("/?workspace=adaptive&design=invalid");
  await expect(
    page.getByRole("heading", { name: "Invalid preview" }),
  ).toBeVisible();
});
