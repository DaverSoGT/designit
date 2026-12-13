import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { checkBundle, type CheckOutput } from "../../scripts/check-layout";

/**
 * Runs the real CLI (scripts/check-layout.ts) on small fixtures in Chromium:
 * hard defects (small text, crossing, overlap) must fail with exit 1, spacing
 * defects (margin, empty area) must only warn with exit 0, the clean one must
 * pass, a document that never finishes must be reported as a timeout
 * (not hang), every declared view must be measured, and nothing may be needed
 * from the network.
 */
test.use({ screenshot: "off", trace: "off", video: "off" });

const bundle = JSON.parse(
  await readFile("design/generated/shared-workshop/bundle.json", "utf8"),
);
const fixture = (name: string) =>
  readFile(`tests/fixtures/layout-bundle/${name}.html`, "utf8");
interface Spa {
  document: string;
  views: { id: string; name: string; route: string }[];
}
/** The shared-workshop bundle with its first proposals carrying the given documents (a document with views is a spa). */
async function bundleWith(documents: (string | Spa)[]) {
  const candidate = structuredClone(bundle);
  const ids: string[] = [];
  for (const [index, entry] of documents.entries()) {
    ids.push(candidate.proposals[index].id);
    candidate.proposals[index].free =
      typeof entry === "string"
        ? { document: entry, assets: [] }
        : {
            surface: "spa",
            views: entry.views,
            document: entry.document,
            assets: [],
          };
  }
  return { json: JSON.stringify(candidate), ids };
}
async function run(names: string[], args: string[] = ["--json"]) {
  const { json, ids } = await bundleWith(await Promise.all(names.map(fixture)));
  return runBundle(json, ids, args);
}
async function runBundle(json: string, ids: string[], args: string[]) {
  const child = spawn(
    "./node_modules/.bin/tsx",
    ["scripts/check-layout.ts", ...args],
    { stdio: "pipe" },
  );
  let [stdout, stderr] = ["", ""];
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.stdin.end(json);
  const [code] = (await once(child, "close")) as [number | null];
  return { code, stdout, stderr, ids };
}
const parse = (stdout: string) => JSON.parse(stdout) as CheckOutput;
const NAMES = [
  "clean",
  "tiny-label",
  "asymmetric",
  "empty-half",
  "overlap",
  "crossing",
];

test("hard defects fail with exit 1; spacing defects only warn", async () => {
  const { code, stdout, ids } = await run(NAMES);
  const report = parse(stdout);
  expect(code).toBe(1);
  expect(report.ok).toBe(false);
  const view = (name: string, which: "desktop" | "mobile") =>
    report.documents
      .find((d) => d.id === ids[NAMES.indexOf(name)])!
      .views.find((v) => v.view === which)!;
  const errors = (name: string, which: "desktop" | "mobile") =>
    view(name, which).errors.map((f) => f.rule);
  const warnings = (name: string, which: "desktop" | "mobile") =>
    view(name, which).warnings.map((f) => f.rule);
  for (const which of ["desktop", "mobile"] as const) {
    expect(errors("clean", which)).toEqual([]);
    expect(warnings("clean", which)).toEqual([]);
    expect(errors("tiny-label", which)).toEqual(["font-size"]);
    expect(errors("asymmetric", which)).toEqual([]);
    expect(warnings("asymmetric", which)).toEqual(["margin"]);
    expect(new Set(errors("overlap", which))).toEqual(new Set(["overlap"]));
    expect(errors("crossing", which)).toEqual(["crossing"]);
  }
  // The half-column is empty at the desktop frame; the mobile layout stacks.
  expect(errors("empty-half", "desktop")).toEqual([]);
  expect(warnings("empty-half", "desktop")).toEqual(["empty-area"]);
  expect(warnings("empty-half", "mobile")).toEqual([]);
  const byId = (name: string) =>
    report.documents.find((d) => d.id === ids[NAMES.indexOf(name)])!;
  expect(byId("clean").ok).toBe(true);
  expect(byId("asymmetric").ok).toBe(true);
  expect(byId("empty-half").ok).toBe(true);
  for (const name of ["tiny-label", "overlap", "crossing"])
    expect(byId(name).ok).toBe(false);
  expect(report.errorCount).toBeGreaterThan(0);
  expect(report.warningCount).toBeGreaterThan(0);
  const clean = byId("clean");
  expect(clean.views.map((v) => v.viewport.width)).toEqual([1118, 322]);
  expect(clean.views[0]!.minFont!.size).toBeGreaterThanOrEqual(11);
  expect(report.skipped).toHaveLength(9 - NAMES.length);
  expect(report.attempts).toEqual({});
});

test("a clean document passes with exit 0 and a readable report", async () => {
  const { code, stdout, ids } = await run(["clean"], []);
  expect(code).toBe(0);
  expect(stdout).toContain("Layout: PASS (1 document)");
  expect(stdout).toContain(`${ids[0]}: PASS`);
  expect(stdout).toContain("Not measured (no free document)");
});

test("warnings alone pass with exit 0 and are listed as warnings", async () => {
  const { code, stdout, ids } = await run(["asymmetric", "empty-half"], []);
  expect(code).toBe(0);
  expect(stdout).toMatch(/Layout: PASS with \d+ warnings \(2 documents\)/);
  expect(stdout).toContain(`${ids[0]}: PASS with warnings`);
  expect(stdout).toMatch(/warning desktop margin: uneven side margins/);
  expect(stdout).toMatch(/warning desktop empty-area: empty area/);
  expect(stdout).not.toMatch(/\berror (desktop|mobile)\b/);
  const json = parse((await run(["asymmetric", "empty-half"])).stdout);
  expect(json).toMatchObject({ ok: true, errorCount: 0 });
  expect(json.warningCount).toBeGreaterThan(0);
});

test("a hard finding fails with exit 1 and prints the rule and the offending text", async () => {
  for (const name of ["tiny-label", "overlap", "crossing"]) {
    expect((await run([name], ["--json"])).code).toBe(1);
  }
  const { code, stdout } = await run(["crossing"], []);
  expect(code).toBe(1);
  expect(stdout).toContain(
    "Layout: FAIL (2 errors, 0 warnings; 1 of 1 document failing)",
  );
  expect(stdout).toMatch(
    /error mobile crossing: “\$ 7\.500” crosses its container/,
  );
});

test("a bundle without free documents is a usage error (exit 2)", async () => {
  const { code, stderr } = await run([]);
  expect(code).toBe(2);
  expect(JSON.parse(stderr).error).toMatch(/at least one free proposal/);
});

test("a document that never finishes loading is reported as a timeout, not a hang", async () => {
  const hang = "<!doctype html><title>x</title><script>for(;;){}</script>";
  const { json } = await bundleWith([hang]);
  const started = Date.now();
  const output = await checkBundle(json, { timeoutMs: 2_000 });
  expect(output.ok).toBe(false);
  expect(output.documents[0]!.errors).toEqual([
    expect.objectContaining({
      rule: "timeout",
      message: expect.stringMatching(/did not finish within 2 s/),
    }),
  ]);
  expect(Date.now() - started).toBeLessThan(30_000);
});

const home = { id: "home", name: "Home", route: "/" };
const settings = { id: "settings", name: "Settings", route: "/settings" };

test("every declared view is measured: a defect only the second view has fails the check and names the view", async () => {
  const document = await readFile(
    "tests/fixtures/layout-bundle/views-second-fails.html",
    "utf8",
  );
  const clean = await readFile(
    "tests/fixtures/layout-bundle/views-clean.html",
    "utf8",
  );
  const { json, ids } = await bundleWith([
    { document: clean, views: [home, settings] },
    { document, views: [home, settings] },
  ]);
  const all = await runBundle(json, ids, ["--json"]);
  expect(all.code).toBe(1);
  const report = parse(all.stdout);
  expect(report.documents.map((d) => d.ok)).toEqual([true, false]);
  const errors = report.documents[1]!.views.flatMap((v) => v.errors);
  expect(errors.length).toBeGreaterThan(0);
  for (const finding of errors)
    expect(finding).toMatchObject({ viewId: "settings", route: "/settings" });
  const text = await runBundle(json, ids, []);
  expect(text.stdout).toMatch(
    /error (desktop|mobile) font-size \(view settings #\/settings\)/,
  );
  // --proposal limits the check to one document.
  const only = await runBundle(json, ids, ["--json", "--proposal", ids[0]!]);
  expect(only.code).toBe(0);
  expect(parse(only.stdout).documents.map((d) => d.id)).toEqual([ids[0]]);
  const unknown = await runBundle(json, ids, ["--proposal", "nope"]);
  expect(unknown.code).toBe(2);
  expect(JSON.parse(unknown.stderr).error).toMatch(/^Unknown proposal "nope"/);
});

test("page-height belongs only to the tall hash view and affected width", async () => {
  const document = (await fixture("views-clean")).replace(
    'data-route="/reports"',
    'style="height:7900px" data-route="/reports"',
  );
  const { json, ids } = await bundleWith([
    {
      document,
      views: [
        home,
        { id: "second", name: "Reports", route: "/reports" },
        settings,
      ],
    },
  ]);
  const result = await runBundle(json, ids, ["--json"]);
  expect(result.code).toBe(0);
  const doc = parse(result.stdout).documents[0]!;
  expect(doc.views).toHaveLength(6);
  expect(
    doc.views.flatMap((v) =>
      v.warnings
        .filter((w) => w.rule === "page-height")
        .map((w) => [v.viewport.width, w.viewId, w.route]),
    ),
  ).toEqual([[1118, "second", "/reports"]]);
  expect(doc.viewResults?.map((v) => v.ok)).toEqual([true, true, true]);
});
