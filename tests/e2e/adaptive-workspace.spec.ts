import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Page } from "@playwright/test";
import {
  MAX_BUNDLE_BYTES,
  MAX_BUNDLE_MIB,
} from "../../src/studio/adaptive-import";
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

test("control expectations on the actual mobile workshop form", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?workspace=adaptive&bundle=shared-workshop");
  const cards = page.locator(".aw-cards button");
  await expect(cards).toHaveCount(9);
  await cards.nth(3).click();
  const preview = page.locator(".adaptive-preview");
  const form = preview.locator("form").first();
  const helper = "Try editing these fields. Nothing is sent or saved.";
  for (const view of ["Use view", "Review view"]) {
    await page.getByRole("button", { name: view, exact: true }).click();
    await expect(form.getByText(helper)).toBeVisible();
    await expect(form).toHaveAccessibleDescription(helper);
    expect(
      await form.evaluate((element) => {
        const notice = element.querySelector(
          "[id='" + element.getAttribute("aria-describedby") + "']",
        )!;
        return Boolean(
          notice.compareDocumentPosition(
            element.querySelector("input, textarea")!,
          ) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
      }),
    ).toBe(true);
  }
  const required = form.locator("[required]").first();
  await form.getByRole("button", { name: "Preview inputs" }).click();
  await expect(required).toBeFocused();
  await expect(form.getByRole("status")).toBeEmpty();
  for (const input of await form.locator("[required]").all())
    await input.fill("Example");
  await form.getByRole("button", { name: "Preview inputs" }).click();
  await expect(form.getByRole("status")).toHaveText("Nothing sent or saved.");
});

test("control expectations distinguish an ambiguous local action from submission", async ({
  page,
}) => {
  const bundle = structuredClone(workshop);
  const proposal = bundle.proposals[0]!;
  const source = proposal.sections[0]!;
  const target = proposal.sections[1]!;
  Object.assign(source, { action: { label: "Reserve", target: target.id } });
  await page.route("**/design/generated/shared-workshop/bundle.json", (route) =>
    route.fulfill({ json: bundle }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?workspace=adaptive&bundle=shared-workshop");
  const preview = page.locator(".adaptive-preview");
  const action = preview.getByRole("button", {
    name: `Reserve — Go to ${target.title}`,
  });
  await expect(action).toBeVisible();
  await expect(action).not.toHaveAccessibleDescription(/sent|saved|simulat/i);
  await action.focus();
  await page.keyboard.press("Enter");
  await expect(
    preview.locator(`section[id$='-section-${target.id}']`),
  ).toBeFocused();
});

test("mobile use and review views preserve authored content and controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [slug, artifact] of [
    ["shared-workshop", workshop],
    ["reading-archive", archive],
  ] as const) {
    await page.goto(`/?workspace=adaptive&bundle=${slug}`);
    const cards = page.locator(".aw-cards button");
    await expect(cards).toHaveCount(9);
    await expect(
      page.getByRole("button", { name: "Use view", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    for (let i = 0; i < artifact.proposals.length; i++) {
      const proposal = artifact.proposals[i]!;
      await cards.nth(i).click();
      const use = page.getByRole("button", { name: "Use view", exact: true });
      const review = page.getByRole("button", {
        name: "Review view",
        exact: true,
      });
      await use.click();
      await expect(use).toHaveAttribute("aria-pressed", "true");
      const preview = page.locator(".adaptive-preview");
      await expect(preview).toContainText("Not live");
      await expect(preview).toContainText(artifact.brief.context.audience[0]!);
      await expect(preview).not.toContainText(proposal.name);
      await expect(preview).not.toContainText(proposal.rationale);
      await expect(preview.locator(".adaptive-section details")).toHaveCount(0);
      expect(proposal.responsive.narrowOrder[0]).toBe(proposal.primaryFocus);
      expect(
        await preview
          .locator(".adaptive-section")
          .evaluateAll((sections) =>
            sections.map((section) => section.querySelector("h2")?.textContent),
          ),
      ).toEqual(
        proposal.responsive.narrowOrder.map(
          (id) => proposal.sections.find((section) => section.id === id)!.title,
        ),
      );
      const input = preview
        .locator("input:not([type=number]), textarea")
        .first();
      if (await input.count()) await input.fill("kept locally");
      await review.focus();
      await page.keyboard.press("Enter");
      await expect(review).toHaveAttribute("aria-pressed", "true");
      await expect(preview).toContainText(proposal.name);
      await expect(preview).toContainText(proposal.rationale);
      if ("tradeoff" in proposal && proposal.tradeoff)
        await expect(preview).toContainText(proposal.tradeoff);
      await expect(preview.locator(".adaptive-section details")).toHaveCount(
        proposal.decisions.length,
      );
      for (const decision of proposal.decisions) {
        const sectionIndex = proposal.responsive.narrowOrder.indexOf(
          decision.sectionId,
        );
        const section = preview.locator(".adaptive-section").nth(sectionIndex);
        await expect(
          section.locator("details").filter({ hasText: decision.ruleId }),
        ).toContainText(decision.rationale);
      }
      await expect(preview).toContainText("Not live");
      if (await input.count()) await expect(input).toHaveValue("kept locally");
      await use.click();
      if (await input.count()) await expect(input).toHaveValue("kept locally");
    }
  }
});

test("primary task hierarchy distinguishes workshop use views", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?workspace=adaptive&bundle=shared-workshop");
  const cards = page.locator(".aw-cards button");
  await expect(cards).toHaveCount(9);
  const preview = page.locator(".adaptive-preview");
  for (const [index, heading, content] of [
    [1, "Tools to compare", "Wood lathe"],
    [3, "Request preparation", "Intended use"],
  ] as const) {
    const proposal = workshop.proposals[index]!;
    await cards.nth(index).click();
    await expect(preview.getByRole("heading", { level: 1 })).toHaveText(
      workshop.brief.context.projectName,
    );
    await expect(
      preview.getByText(workshop.brief.context.projectName, { exact: true }),
    ).toHaveCount(1);
    await expect(preview).not.toContainText(workshop.brief.context.description);
    await expect(preview).not.toContainText(proposal.name);
    await expect(preview).not.toContainText(proposal.rationale);
    const primary = preview.locator(".adaptive-primary");
    await expect(primary.getByRole("heading", { level: 2 })).toHaveText(
      heading,
    );
    await expect(primary).toContainText(content);
    const sizes = await preview.evaluate((element) => ({
      project: parseFloat(
        getComputedStyle(element.querySelector("h1")!).fontSize,
      ),
      primary: parseFloat(
        getComputedStyle(element.querySelector(".adaptive-primary h2")!)
          .fontSize,
      ),
    }));
    expect(sizes.primary).toBeGreaterThan(sizes.project);
  }
});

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
      // Two bytes per character: one character over the cap.
      ["oversize", "é".repeat(MAX_BUNDLE_BYTES / 2 + 1)],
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
            isolated.getByText(
              `Bundle exceeds the ${MAX_BUNDLE_MIB} MiB size limit`,
              { exact: false },
            ),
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

test("manual workspace keeps the structured preview and notes a free version", async ({
  page,
}) => {
  const data = structuredClone(workshop);
  (data.proposals[0] as Record<string, unknown>).free = {
    document: "<!doctype html><html><body><h1>Free only</h1></body></html>",
    assets: [],
  };
  await page.goto("/?workspace=adaptive");
  await page.getByLabel("Bundle JSON").fill(JSON.stringify(data));
  await page.getByRole("button", { name: "Import pasted bundle" }).click();
  await expect(page.getByText("Bundle accepted:")).toBeVisible();
  const note = page.getByText(
    "This proposal also has a free version, visible only in the agent visual session.",
  );
  const cards = page.locator(".aw-cards button");
  await expect(cards.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(note).toHaveCount(1);
  await expect(page.locator(".adaptive-preview")).toHaveCount(1);
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.getByRole("button", { name: "Review view" }).click();
  await expect(note).toHaveCount(1);
  await expect(page.locator("iframe")).toHaveCount(0);
  await cards.nth(1).click();
  await expect(note).toHaveCount(0);
  await expect(page.locator(".adaptive-preview")).toHaveCount(1);
});
