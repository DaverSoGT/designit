import { readFile } from "node:fs/promises";
import { chromium, type Browser } from "playwright-core";
import { describe, expect, it } from "vitest";
import * as a11y from "../../scripts/check-a11y";
import * as layout from "../../scripts/check-layout";
import { isBrowserMissing, launchChromium } from "../../src/cli/chromium";

/** `check layout` and `check a11y` render a mobile surface at 390 x 844 too. Skipped when Chromium is not installed. */
const sample = JSON.parse(
  await readFile("design/generated/shared-workshop/bundle.json", "utf8"),
) as { proposals: { id: string; free?: unknown }[] };
const hasChromium = await chromium.launch().then(
  (browser) => browser.close().then(() => true),
  (error: unknown) => !isBrowserMissing(error),
);

const views = [
  { id: "home", name: "Home", route: "/" },
  { id: "settings", name: "Settings", route: "/settings" },
];
// Small text and a button without a name, shown only in the second view and only
// in a 390 x 844 viewport: the first view is clean at every size.
const DOCUMENT = `<!doctype html>
<html lang="en"><head><title>Phone</title><style>
body { margin: 24px; background: #fff; color: #111; font: 16px/1.5 sans-serif; }
.phone { display: none; }
@media (width: 390px) and (height: 844px) {
  [data-hash="#/settings"] .phone { display: block; }
  p.phone { font-size: 7px; }
}
</style></head><body>
<nav><a href="#/">Home</a> <a href="#/settings">Settings</a></nav>
<main><h1>Phone</h1><p>Readable text.</p><p class="phone">small print</p><button class="phone" type="button"></button></main>
<script>
const show = () => (document.body.dataset.hash = location.hash);
addEventListener("hashchange", show);
show();
</script>
</body></html>`;

/** The sample bundle with the document on its first proposal only, under this surface (none when undefined). */
function bundle(surface: string | undefined, document = DOCUMENT) {
  const data = structuredClone(sample);
  for (const proposal of data.proposals) delete proposal.free;
  data.proposals[0]!.free = {
    ...(surface && { surface, views }),
    document,
    assets: [],
  };
  return JSON.stringify(data);
}

async function run(
  mod: typeof layout | typeof a11y,
  input: string,
  args: string[] = ["--json"],
) {
  const out = { stdout: "", stderr: "" };
  const launched: Browser[] = [];
  const started = Date.now();
  const code = await mod.run(
    args,
    {
      stdin: (async function* () {
        yield new TextEncoder().encode(input);
      })(),
      stdout: { write: (text: string) => void (out.stdout += text) },
      stderr: { write: (text: string) => void (out.stderr += text) },
    },
    {
      launch: async () => {
        const browser = await launchChromium();
        launched.push(browser);
        return browser;
      },
    },
  );
  expect(out.stderr).toBe("");
  return {
    code,
    stdout: out.stdout,
    launched,
    elapsedMs: Date.now() - started,
  };
}

type Entry = {
  view: string;
  documentView?: { id: string };
  viewport: { width: number; height: number };
  errors: { rule: string }[];
};
const summary = (stdout: string) =>
  (
    JSON.parse(stdout) as { documents: { views: Entry[] }[] }
  ).documents[0]!.views.map((entry) => [
    entry.documentView?.id,
    entry.view,
    `${entry.viewport.width}x${entry.viewport.height}`,
    entry.errors.map((finding) => finding.rule),
  ]);

const DEFAULT_WIDTHS = [
  ["desktop", "1118x720"],
  ["mobile", "322x680"],
];

describe.skipIf(!hasChromium).each([
  { name: "layout", mod: layout, rule: "font-size" },
  { name: "a11y", mod: a11y, rule: "button-name" },
])("check $name on a mobile surface", ({ name, mod, rule }) => {
  it("finds what only the second view shows in the 390 x 844 frame", async () => {
    const result = await run(mod, bundle("mobile"));
    expect(result.code).toBe(1);
    expect(summary(result.stdout)).toEqual(
      views.flatMap(({ id }) => [
        [id, "desktop", "1118x720", []],
        [id, "mobile", "322x680", []],
        [id, "phone", "390x844", id === "settings" ? [rule] : []],
      ]),
    );
  }, 120_000);

  it("names the phone width in the plain report", async () => {
    const result = await run(mod, bundle("mobile"), []);
    expect(result.stdout).toContain("view settings #/settings phone 390px: ");
    expect(result.stdout).toMatch(
      new RegExp(`error phone ${rule}.*\\(view settings #/settings\\)`),
    );
    expect(
      result.stdout.startsWith(name === "layout" ? "Layout:" : "A11y:"),
    ).toBe(true);
  }, 120_000);

  it("keeps the document's time budget when only the 390 x 844 frame hangs", async () => {
    const stuck = DOCUMENT.replace(
      "</main>",
      "</main><script>if (innerWidth === 390 && innerHeight === 844) for (;;) {}</script>",
    );
    const result = await run(mod, bundle("mobile", stuck), [
      "--json",
      "--timeout-ms",
      "2000",
    ]);
    expect(result.code).toBe(1);
    expect(JSON.parse(result.stdout).documents[0]).toMatchObject({
      views: [],
      errors: [{ rule: "timeout" }],
    });
    expect(result.elapsedMs).toBeLessThan(20_000);
    expect(result.launched.some((browser) => browser.isConnected())).toBe(
      false,
    );
  }, 60_000);

  it.each(["spa", undefined])(
    "keeps the two widths for surface %s",
    async (surface) => {
      const result = await run(mod, bundle(surface));
      expect(result.code).toBe(0);
      expect(summary(result.stdout)).toEqual(
        (surface ? views.map((view) => view.id) : [undefined]).flatMap((id) =>
          DEFAULT_WIDTHS.map(([width, size]) => [id, width, size, []]),
        ),
      );
    },
    120_000,
  );
});
