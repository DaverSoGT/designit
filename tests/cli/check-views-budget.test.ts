import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { expect, it } from "vitest";
import * as layout from "../../scripts/check-layout";
import {
  DOCUMENT_TIMEOUT_DEFAULT_MS,
  PER_VIEW_ALLOWANCE_MS,
  documentBudgetMs,
} from "../../src/core/check-views";

/**
 * A document with many views whose layout never stops moving takes the longest
 * the check can take per view (two settle waits at their cap). Under the
 * default budget it is measured, with an `unsettled` warning on each view
 * after the first; only an explicit, short `--timeout-ms` makes it a timeout.
 * Its own file so the slow run goes in parallel with the others.
 */
const sample = JSON.parse(
  await readFile("design/generated/shared-workshop/bundle.json", "utf8"),
);
const views = Array.from({ length: 12 }, (_, i) => ({
  id: `v${i}`,
  name: `View ${i}`,
  route: `/v${i}`,
}));
const document = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>x</title><style>body{margin:0;font:16px/1.5 sans-serif}main{max-width:880px;margin:0 auto;padding:20px}[hidden]{display:none}</style></head><body><nav>${views.map((v) => `<a href="#${v.route}">${v.id}</a>`).join(" ")}</nav><main>${views.map((v) => `<section data-route="${v.route}" hidden><h1>${v.name}</h1><p>Body text of the view.</p></section>`).join("")}</main><script>const bar=document.createElement("div");bar.style.cssText="height:4px;background:#000";document.body.append(bar);let n=0;setInterval(()=>{bar.style.height=4+(++n%3)+"px"},40);const show=()=>{const r=location.hash.slice(1)||"/v0";for(const s of document.querySelectorAll("section"))s.hidden=s.dataset.route!==r};addEventListener("hashchange",show);show()</script></body></html>`;
const bundle = () => {
  const data = structuredClone(sample);
  data.proposals[0].free = { surface: "spa", views, document, assets: [] };
  return JSON.stringify(data);
};
const hasChromium = existsSync(chromium.executablePath());
// The real run takes over a minute (that is what it proves), so it only runs on request:
// DESIGNIT_SLOW_TESTS=1 npx vitest run tests/cli/check-views-budget.test.ts
const slow = process.env["DESIGNIT_SLOW_TESTS"] === "1";

it("a 12-view document's default budget outlasts the flat default by more than its worst case needs (fast proof of what the slow run below shows)", () => {
  // Worst case per view after the first: two settle waits, each at its cap.
  const worstCasePerView = 2 * layout.VIEW_SETTLE_MAX_MS;
  expect(PER_VIEW_ALLOWANCE_MS).toBeGreaterThan(worstCasePerView);
  const worstCaseOfTwelve = 11 * worstCasePerView;
  // The flat default could not hold it...
  expect(worstCaseOfTwelve).toBeGreaterThan(DOCUMENT_TIMEOUT_DEFAULT_MS);
  // ...and the scaled budget does, with room.
  expect(documentBudgetMs(12)).toBeGreaterThan(
    DOCUMENT_TIMEOUT_DEFAULT_MS + worstCaseOfTwelve,
  );
});

it.skipIf(!hasChromium || !slow)(
  "measures a 12-view document that never settles under the default budget, with an unsettled warning per later view and width (slow: DESIGNIT_SLOW_TESTS=1)",
  async () => {
    const output = await layout.checkBundle(bundle());
    const [doc] = output.documents;
    expect(doc!.errors).toEqual([]);
    expect(output.ok).toBe(true);
    expect(doc!.views).toHaveLength(24);
    const unsettled = doc!.views.flatMap((v) =>
      v.warnings
        .filter((w) => w.rule === "unsettled")
        .map(() => v.documentView!.id),
    );
    expect(unsettled).toHaveLength(22);
    expect(unsettled).not.toContain("v0");
    // Longer than the flat default would have allowed: the scaled budget is what let it finish.
    expect(doc!.elapsedMs).toBeGreaterThan(60_000);
  },
  240_000,
);

it.skipIf(!hasChromium)(
  "an explicit --timeout-ms still replaces the scaled default",
  async () => {
    const output = await layout.checkBundle(bundle(), { timeoutMs: 2_000 });
    expect(output.ok).toBe(false);
    expect(output.documents[0]!.errors[0]).toMatchObject({ rule: "timeout" });
    expect(output.documents[0]!.errors[0]!.message).toContain(
      "did not finish within 2 s (per-document budget",
    );
  },
  60_000,
);
