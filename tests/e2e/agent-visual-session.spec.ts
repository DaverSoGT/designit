import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import AxeBuilder from "@axe-core/playwright";

const namePattern = (name: string) =>
  new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

test.use({ screenshot: "off", trace: "off", video: "off" });

const bundleText = await readFile(
  "design/generated/shared-workshop/bundle.json",
  "utf8",
);

test("launcher supports an explicit choice and selected revision on the same link", async ({
  page,
}) => {
  const child = spawn(
    "./node_modules/.bin/tsx",
    ["scripts/agent-visual-session.ts", "serve"],
    { stdio: "pipe" },
  );
  child.stdin.end(bundleText);
  try {
    let output = "";
    while (!output.includes("\n")) {
      const [chunk] = await once(child.stdout, "data");
      output += String(chunk);
    }
    const session = JSON.parse(output.split("\n")[0]!);
    const url = new URL(session.previewUrl);
    const token = url.hash.slice(1);
    const headers = { Authorization: `Bearer ${session.agentToken}` };
    const status = async () =>
      (await fetch(session.agentEndpoint + "/status", { headers })).json();
    await page.goto(url.origin + url.search);
    await expect(page.getByRole("status")).toContainText(
      "Session unavailable or expired",
      { timeout: 10000 },
    );
    // Inject the capability before the app loads, then remove it from the test
    // page URL so Playwright failure reports cannot record the fragment.
    await page.addInitScript((value) => {
      if (location.search !== "?agentVisual=1") return;
      history.replaceState(null, "", `#${value}`);
      const redact = () =>
        history.replaceState(null, "", location.pathname + location.search);
      const observer = new MutationObserver(() => {
        if (document.querySelector(".av-status")) {
          observer.disconnect();
          redact();
        }
      });
      observer.observe(document, { childList: true, subtree: true });
      setTimeout(() => {
        observer.disconnect();
        redact();
      }, 3000);
    }, token);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Visual proposals" }),
    ).toBeVisible();
    await expect(page.getByText("No proposal chosen yet.")).toBeVisible();
    const bundle = JSON.parse(bundleText);
    const cards = page.locator(".aw-cards").getByRole("button");
    for (const card of await cards.all()) {
      const visible = (await card.innerText()).replace(/\s+/g, " ").trim();
      await expect(card).toHaveAccessibleName(namePattern(visible));
    }
    const axe = await new AxeBuilder({ page })
      .include(".aw-cards")
      .withRules(["label-content-name-mismatch"])
      .analyze();
    expect(axe.violations).toEqual([]);
    await page
      .getByRole("button", { name: namePattern(bundle.proposals[1].name) })
      .click();
    expect(await status()).toEqual({ selectedId: null, version: 0 });
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const entered = new Promise<void>((resolve) => {
      started = resolve;
    });
    let posts = 0;
    await page.route("**/__agent_visual/choose", async (route) => {
      posts++;
      started();
      await gate;
      await route.continue();
    });
    const choose = page.getByRole("button", { name: "Choose this proposal" });
    await choose.focus();
    await page.keyboard.press("Enter");
    await entered;
    await expect(choose).toHaveAttribute("aria-disabled", "true");
    await expect(choose).toBeFocused();
    await page.keyboard.press("Enter");
    expect(posts).toBe(1);
    release();
    await expect(
      page.getByText(`Currently chosen: ${bundle.proposals[1].name}`),
    ).toBeVisible();
    await expect(choose).toBeFocused();
    await page.unroute("**/__agent_visual/choose");
    expect(await status()).toEqual({
      selectedId: bundle.proposals[1].id,
      version: 1,
    });
    // A failed snapshot invalidates the displayed selection and blocks further writes.
    await page.route("**/__agent_visual/snapshot", (route) =>
      route.fulfill({ status: 503 }),
    );
    await page.getByRole("button", { name: "Refresh proposals" }).click();
    await expect(page.locator(".av-status").getByRole("status")).toContainText(
      "Session unavailable or expired",
    );
    await expect(page.locator(".av-selection")).toContainText(
      "Selection unavailable",
    );
    await expect(choose).toHaveAttribute("aria-disabled", "true");
    await choose.focus();
    await page.keyboard.press("Enter");
    expect(await status()).toEqual({
      selectedId: bundle.proposals[1].id,
      version: 1,
    });
    await page.unroute("**/__agent_visual/snapshot");
    await page.getByRole("button", { name: "Refresh proposals" }).click();
    await expect(
      page.getByText(`Currently chosen: ${bundle.proposals[1].name}`),
    ).toBeVisible();
    await expect(choose).toHaveAttribute("aria-disabled", "false");

    // Failed choice and failed reconciliation must likewise leave selection unknown.
    await page.route("**/__agent_visual/choose", (route) =>
      route.fulfill({ status: 409 }),
    );
    await page.route("**/__agent_visual/snapshot", (route) =>
      route.fulfill({ status: 503 }),
    );
    await choose.click();
    await expect(page.locator(".av-status").getByRole("status")).toContainText(
      "Choice could not be confirmed",
    );
    await expect(page.locator(".av-selection")).toContainText(
      "Selection unavailable",
    );
    await expect(choose).toHaveAttribute("aria-disabled", "true");
    await page.unroute("**/__agent_visual/choose");
    await page.unroute("**/__agent_visual/snapshot");
    await page.getByRole("button", { name: "Refresh proposals" }).click();
    await expect(
      page.getByText(`Currently chosen: ${bundle.proposals[1].name}`),
    ).toBeVisible();

    bundle.proposals[1].name = "Revised selected direction";
    bundle.proposals[0].name = "Unselected must stay unchanged";
    const response = await fetch(session.agentEndpoint + "/replace", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ id: bundle.proposals[1].id, version: 1, bundle }),
    });
    expect(response.status).toBe(200);
    await page.getByRole("button", { name: "Refresh proposals" }).click();
    await expect(
      page.getByText("Currently chosen: Revised selected direction"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: namePattern(JSON.parse(bundleText).proposals[0].name),
      }),
    ).toBeVisible();
    await expect(page.getByText("Unselected must stay unchanged")).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Review view" }).click();
    await expect(page.locator(".adaptive-preview")).toContainText(
      "Revised selected direction",
    );
    // An external choice makes the browser's version stale. The failed write must not be retried.
    const external = await fetch(url.origin + "/__agent_visual/choose", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Origin: url.origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id: bundle.proposals[0].id, version: 2 }),
    });
    expect(external.status).toBe(200);
    await page.getByRole("button", { name: "Choose this proposal" }).click();
    await expect(page.locator(".av-status").getByRole("status")).toContainText(
      "Choice could not be confirmed",
    );
    await expect(
      page.getByText(
        `Currently chosen: ${JSON.parse(bundleText).proposals[0].name}`,
      ),
    ).toBeVisible();
    expect(await status()).toEqual({
      selectedId: bundle.proposals[0].id,
      version: 3,
    });
    bundle.proposals[0].name = "Focus refreshed direction";
    const focused = await fetch(session.agentEndpoint + "/replace", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ id: bundle.proposals[0].id, version: 3, bundle }),
    });
    expect(focused.status).toBe(200);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(
      page.getByText("Currently chosen: Focus refreshed direction"),
    ).toBeVisible();
    await page.goto(url.origin + "/?workspace=adaptive");
    await expect(
      page.getByRole("heading", { name: "Conversation workspace" }),
    ).toBeVisible();
    await page.goto(url.origin + "/");
    await expect(
      page.getByRole("heading", { name: "Visual proposals" }),
    ).toHaveCount(0);
  } finally {
    await page.close();
    child.kill("SIGTERM");
    await once(child, "close");
  }
});
