import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { readFile, writeFile } from "node:fs/promises";
const files = [
  "01-workshop-index.html",
  "02-reading-archive.html",
  "03-reservation-split.html",
];
const index = Number(process.argv[2]) - 1;
if (!files[index]) throw new Error("Choose artboard 1, 2 or 3");
const root = "design/adaptive-engine",
  url = `http://127.0.0.1:5173/${root}/${files[index]}`;
const results = [];
let browser;
try {
  browser = await chromium.launch({ headless: true });
  for (const [name, width, height] of [
    ["desktop", 1440, 1000],
    ["mobile", 390, 844],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const response = await page.goto(url, {
      waitUntil: "load",
      timeout: 10000,
    });
    await page.keyboard.press("Tab");
    const checks = await page.evaluate(() => ({
      main: document.querySelectorAll("main").length,
      heading: document.querySelector("main h1")?.textContent.trim(),
      focused: document.activeElement?.tagName,
      focusVisible: document.activeElement?.matches(":focus-visible"),
      overflow: document.documentElement.scrollWidth > innerWidth,
    }));
    let action;
    if (index === 0) action = await page.locator("main a").getAttribute("href");
    if (index === 1) {
      await page.locator("#query").fill("unmatched phrase");
      await page.locator("#search button").click();
      const empty = await page.locator("#status").textContent();
      await page.locator("#query").fill("");
      await page.locator("#search button").click();
      action = {
        empty,
        reset: await page.locator("#status").textContent(),
        label: await page.locator("label[for=query]").count(),
      };
    }
    if (index === 2) {
      await page.locator("#time").fill("Tuesday afternoon");
      await page.locator("#preview button").click();
      action = {
        feedback: await page.locator("#feedback").textContent(),
        required: await page.locator("#preview input[required]").count(),
        labels: await page.locator("#preview label").count(),
      };
    }
    const axe = await new AxeBuilder({ page }).analyze();
    const violations = axe.violations
      .filter((v) => ["critical", "serious"].includes(v.impact))
      .map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
    const screenshot = `${root}/${String(index + 1).padStart(2, "0")}-${name}.png`;
    await page.screenshot({ path: screenshot, fullPage: true });
    const pass =
      response?.status() === 200 &&
      checks.main === 1 &&
      !!checks.heading &&
      checks.focusVisible &&
      !checks.overflow &&
      !errors.length &&
      !violations.length &&
      (index === 0
        ? !!action
        : index === 1
          ? action.empty.includes("No illustrative") &&
            action.reset.includes("all illustrative") &&
            action.label === 1
          : action.feedback.includes("Nothing was reserved") &&
            action.required === 2 &&
            action.labels === 2);
    results.push({
      viewport: name,
      width,
      height,
      url,
      status: response?.status(),
      checks,
      action,
      axeCriticalSerious: violations,
      axeOther: axe.violations
        .filter((v) => !["critical", "serious"].includes(v.impact))
        .map((v) => v.id),
      errors,
      screenshot,
      pass,
    });
    await context.close();
  }
} catch (error) {
  results.push({ error: String(error), pass: false });
} finally {
  if (browser) await browser.close();
}
let all = {};
try {
  all = JSON.parse(await readFile(`${root}/verification.json`, "utf8"));
} catch {}
all[files[index]] = [...(all[files[index]] || []), results];
await writeFile(
  `${root}/verification.json`,
  JSON.stringify(all, null, 2) + "\n",
);
console.log(JSON.stringify(results, null, 2));
if (results.length !== 2 || results.some((r) => !r.pass)) process.exitCode = 1;
