import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as a11y from "../../scripts/check-a11y";
import { launchChromium } from "../../src/cli/chromium";
import { runCli } from "../../src/cli/designit";

/**
 * `designit check a11y` (its script and the command): axe on every declared
 * view at both widths, the keyboard-trap probe, `--proposal`, the time bounds
 * and the install policy. The tests that need a browser are skipped when
 * Chromium is not installed; the argument and selection errors need none. No
 * test needs the network: axe comes from the repository's own copy.
 */
const sample = JSON.parse(
  await readFile("design/generated/shared-workshop/bundle.json", "utf8"),
) as { proposals: { id: string; free?: unknown }[] };
const ids = sample.proposals.map((proposal) => proposal.id);
const hasChromium = existsSync(chromium.executablePath());

const home = { id: "home", name: "Home", route: "/" };
const settings = { id: "settings", name: "Settings", route: "/settings" };
const fixture = (dir: string, name: string) =>
  readFile(`tests/fixtures/${dir}/${name}.html`, "utf8");

interface Doc {
  document: string;
  views?: { id: string; name: string; route: string }[];
}
/** The sample bundle with the given documents on its first proposals (the rest have none). */
function bundleOf(docs: Doc[]) {
  const data = structuredClone(sample);
  docs.forEach((doc, index) => {
    data.proposals[index]!.free = {
      ...(doc.views && { surface: "spa", views: doc.views }),
      document: doc.document,
      assets: [],
    };
  });
  return JSON.stringify(data);
}
const spa = async (name: string, dir = "a11y-bundle"): Promise<Doc> => ({
  document: await fixture(dir, name),
  views: [home, settings],
});

function streams(input: string) {
  const out = { stdout: "", stderr: "" };
  return {
    out,
    io: {
      stdin: (async function* () {
        yield new TextEncoder().encode(input);
      })(),
      stdout: { write: (text: string) => void (out.stdout += text) },
      stderr: { write: (text: string) => void (out.stderr += text) },
    },
  };
}
/** Runs the check with a real browser that remembers every browser it launched. */
async function runCheck(args: string[], input: string) {
  const launched: Browser[] = [];
  const { io, out } = streams(input);
  const started = Date.now();
  const code = await a11y.run(args, io, {
    launch: async () => {
      const browser = await launchChromium();
      launched.push(browser);
      return browser;
    },
  });
  await Promise.all(
    launched.map(
      (b) => b.isConnected() && new Promise((r) => b.once("disconnected", r)),
    ),
  );
  return {
    code,
    ...out,
    launched,
    elapsedMs: Date.now() - started,
    json: out.stdout.startsWith("{")
      ? (JSON.parse(out.stdout) as Record<string, any>)
      : undefined,
  };
}
const closed = (launched: Browser[]) =>
  launched.length > 0 && launched.every((browser) => !browser.isConnected());
const viewsOf = (doc: any, id: string) =>
  doc.views.filter((v: any) => v.documentView.id === id);

describe("check a11y selection and arguments", () => {
  const bundle = bundleOf([
    { document: "<!doctype html><title>x</title><p>hello</p>" },
  ]);
  const refuses = async (args: string[], input = bundle) => {
    let launches = 0;
    const { io, out } = streams(input);
    const code = await a11y.run(args, io, {
      launch: async () => {
        launches++;
        throw new Error("the browser must not start");
      },
    });
    return { code, ...out, launches };
  };

  it("parses the shared arguments", () => {
    expect(a11y.parseArguments([])).toEqual({
      assetsDir: undefined,
      json: false,
    });
    expect(
      a11y.parseArguments([
        "--json",
        "--assets",
        "a",
        "--proposal",
        "p",
        "--timeout-ms",
        "5000",
      ]),
    ).toEqual({
      assetsDir: resolve("a"),
      json: true,
      proposalId: "p",
      timeoutMs: 5000,
    });
    expect(() => a11y.parseArguments(["--bogus"])).toThrow(
      /^Usage: tsx scripts\/check-a11y\.ts /,
    );
  });

  it("exits 2 naming an unknown --proposal and the proposals of the bundle, before starting a browser", async () => {
    const result = await refuses(["--proposal", "no-such-proposal"]);
    expect(result).toMatchObject({ code: 2, stdout: "", launches: 0 });
    expect(JSON.parse(result.stderr)).toEqual({
      error: `Unknown proposal "no-such-proposal". The bundle has: ${ids.join(", ")}.`,
    });
  });

  it("exits 2 for a --proposal that has no free document", async () => {
    const result = await refuses(["--proposal", ids[1]!]);
    expect(result).toMatchObject({ code: 2, stdout: "", launches: 0 });
    expect(JSON.parse(result.stderr)).toEqual({
      error: `Proposal "${ids[1]}" has no free document to check. Proposals with a free document: ${ids[0]}.`,
    });
  });

  it("exits 2 with the allowed range for a --timeout-ms out of bounds, reading no input", async () => {
    const result = await refuses(["--timeout-ms", "10"]);
    expect(result).toMatchObject({ code: 2, stdout: "", launches: 0 });
    expect(JSON.parse(result.stderr).error).toMatch(
      /^--timeout-ms must be a whole number of milliseconds from 1000 to 300000\. Usage: tsx scripts\/check-a11y\.ts/,
    );
  });

  it("exits 2 for a bundle without a free document", async () => {
    const result = await refuses([], JSON.stringify(sample));
    expect(result).toMatchObject({ code: 2, stdout: "", launches: 0 });
    expect(JSON.parse(result.stderr).error).toBe(
      "The bundle needs at least one free proposal to check.",
    );
  });

  it("does not invoke the browser launch when no run time is left", async () => {
    let launches = 0;
    await expect(
      a11y.checkBundle(bundle, {
        runTimeoutMs: 0,
        launch: async () => {
          launches++;
          throw new Error("the browser must not start");
        },
      }),
    ).rejects.toThrow(
      /^The browser did not start within the run bound \(0 s\): no run time was left/,
    );
    expect(launches).toBe(0);
  });

  it("turns a browser launch that never resolves into a run error within the bound", async () => {
    const started = Date.now();
    await expect(
      a11y.checkBundle(bundle, {
        runTimeoutMs: 1_000,
        launch: () => new Promise(() => undefined),
      }),
    ).rejects.toThrow(
      /^The browser did not start within the run bound \(1 s\)/,
    );
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});

describe.skipIf(!hasChromium)("check a11y checks every declared view", () => {
  it("passes a clean two-view document, naming its tab stops per view and width", async () => {
    const result = await runCheck(
      ["--json"],
      bundleOf([await spa("views-clean")]),
    );
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    expect(result.json).toMatchObject({
      ok: true,
      errorCount: 0,
      warningCount: 0,
      skipped: ids.slice(1),
      attempts: {},
    });
    const [doc] = result.json!.documents;
    expect(
      doc.views.map((v: any) => [
        v.documentView.id,
        v.view,
        v.viewport.width,
        v.tabStops,
        v.tabStopsBackward,
      ]),
    ).toEqual([
      ["home", "desktop", 1118, 3, 3],
      ["home", "mobile", 322, 3, 3],
      ["settings", "desktop", 1118, 4, 4],
      ["settings", "mobile", 322, 4, 4],
    ]);
    expect(doc.viewResults).toEqual([
      {
        id: "home",
        route: "/",
        ok: true,
        errorCount: 0,
        warningCount: 0,
        tabStops: 3,
      },
      {
        id: "settings",
        route: "/settings",
        ok: true,
        errorCount: 0,
        warningCount: 0,
        tabStops: 4,
      },
    ]);
    expect(doc.elapsedMs).toBeGreaterThan(0);
    expect(closed(result.launched)).toBe(true);
    const text = await runCheck([], bundleOf([await spa("views-clean")]));
    expect(text.code).toBe(0);
    expect(text.stdout).toMatch(/^A11y: PASS \(1 document\)/);
    expect(text.stdout).toContain(
      "view settings #/settings desktop 1118px: 4 tab stops",
    );
  }, 60_000);

  it("fails on a serious violation only the second view has, naming view, route, rule, impact, selector and help URL", async () => {
    const result = await runCheck(
      ["--json"],
      bundleOf([await spa("views-serious")]),
    );
    expect(result.code).toBe(1);
    const [doc] = result.json!.documents;
    expect(doc.ok).toBe(false);
    expect(viewsOf(doc, "home").flatMap((v: any) => v.errors)).toEqual([]);
    const settingsViews = viewsOf(doc, "settings");
    expect(settingsViews).toHaveLength(2);
    for (const view of settingsViews)
      expect(view.errors).toEqual([
        {
          rule: "button-name",
          impact: "critical",
          message: "Buttons must have discernible text",
          helpUrl: expect.stringMatching(
            /^https:\/\/dequeuniversity\.com\/rules\/axe\/.+\/button-name/,
          ),
          targets: [".icon"],
          nodes: 1,
          viewId: "settings",
          route: "/settings",
        },
      ]);
    expect(doc.viewResults.map((v: any) => [v.id, v.ok])).toEqual([
      ["home", true],
      ["settings", false],
    ]);
    expect(result.stdout).not.toContain("<svg");
    const text = await runCheck([], bundleOf([await spa("views-serious")]));
    expect(text.code).toBe(1);
    expect(text.stdout).toMatch(/^A11y: FAIL \(2 errors, /);
    expect(text.stdout).toMatch(
      /error mobile button-name critical \(view settings #\/settings\): Buttons must have discernible text \[\.icon\] https:\/\/dequeuniversity\.com\//,
    );
  }, 60_000);

  it("reports moderate and minor violations as warnings that do not fail the check", async () => {
    const noHeading = (await fixture("a11y-bundle", "views-clean"))
      .replace(/<h1>/g, "<h2>")
      .replace(/<\/h1>/g, "</h2>");
    const result = await runCheck(
      ["--json"],
      bundleOf([{ document: noHeading, views: [home, settings] }]),
    );
    expect(result.code).toBe(0);
    expect(result.json!.ok).toBe(true);
    expect(result.json!.errorCount).toBe(0);
    const warnings = result.json!.documents[0].views.flatMap(
      (v: any) => v.warnings,
    );
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.map((w: any) => w.impact)).toEqual(
      expect.arrayContaining(["moderate"]),
    );
    for (const w of warnings) expect(["moderate", "minor"]).toContain(w.impact);
    expect(warnings.map((w: any) => w.rule)).toContain("page-has-heading-one");
  }, 60_000);

  it("fails on a keyboard trap in the second view, naming view and route, and not on the first", async () => {
    const result = await runCheck(
      ["--json"],
      bundleOf([await spa("views-trap")]),
    );
    expect(result.code).toBe(1);
    const [doc] = result.json!.documents;
    expect(viewsOf(doc, "home").flatMap((v: any) => v.errors)).toEqual([]);
    const traps = viewsOf(doc, "settings").flatMap((v: any) => v.errors);
    expect(traps.length).toBeGreaterThanOrEqual(2);
    for (const trap of traps)
      expect(trap).toMatchObject({
        rule: "keyboard-trap",
        viewId: "settings",
        route: "/settings",
        detail: { kind: "cycle" },
      });
    expect(traps.map((t: any) => t.detail.direction).sort()).toContain(
      "forward",
    );
    expect(traps[0].message).toMatch(
      /^focus cycles through 3 elements \(.*\) and never reaches \d+ other focusable elements?$/,
    );
    expect(traps[0].targets.length).toBeGreaterThan(0);
    const text = await runCheck([], bundleOf([await spa("views-trap")]));
    expect(text.stdout).toMatch(
      /error desktop keyboard-trap \(view settings #\/settings\): focus cycles through 3 elements/,
    );
  }, 60_000);

  const modal = async (escape: string) => {
    const open = await spa("views-modal");
    const document = open.document.replace(
      "dialog.hidden = true; /* ESCAPE */",
      escape,
    );
    return runCheck(["--json"], bundleOf([{ ...open, document }]));
  };
  const errorsOf = (r: { json?: Record<string, any> }) =>
    r.json!.documents[0].views.flatMap((v: any) => v.errors);
  /** Focus held in a modal dialog is one warning per width in each listed view, never an error. */
  const expectModalFocus = (
    result: Awaited<ReturnType<typeof runCheck>>,
    ids: string[],
  ) => {
    expect(result.code).toBe(0);
    expect(errorsOf(result)).toEqual([]);
    for (const view of result.json!.documents[0].views)
      expect(
        view.warnings.filter((w: any) => w.rule === "modal-focus"),
      ).toEqual(
        ids.includes(view.documentView.id)
          ? [
              expect.objectContaining({
                message:
                  "Focus stays inside a modal dialog; make sure Escape or a visible close control dismisses it.",
                targets: [expect.any(String)],
              }),
            ]
          : [],
      );
  };

  it.each([
    ["Escape closes the dialog", "dialog.hidden = true;"],
    ["Escape does nothing", ""],
    ["Escape only blurs the focused button", "document.activeElement.blur();"],
    [
      "Escape closes it after 200 ms",
      "setTimeout(() => (dialog.hidden = true), 200);",
    ],
  ])(
    "takes focus held in a modal dialog for a warning, whatever Escape does (%s)",
    async (_, escape) => {
      expectModalFocus(await modal(escape), ["settings"]);
    },
    60_000,
  );

  it("carries state across views: a view still sees what an earlier one populated after a view that opened a modal dialog", async () => {
    const open = await spa("views-modal");
    const document = open.document
      .replace(
        "</main>",
        '<section data-route="/review" hidden><h1>Review</h1><div id="preview"></div></section></main>',
      )
      .replace(
        'if (location.hash === "#/settings") {',
        'if (location.hash === "#/review" && dialog.dataset.seen) document.getElementById("preview").innerHTML = \'<button type="button"><svg width="16" height="16"></svg></button>\';\n        if (location.hash === "#/settings") { dialog.dataset.seen = "1";',
      );
    const review = { id: "review", name: "Review", route: "/review" };
    const result = await runCheck(
      ["--json"],
      bundleOf([{ document, views: [home, settings, review] }]),
    );
    expect(result.code).toBe(1);
    const later = viewsOf(result.json!.documents[0], "review");
    expect(later).toHaveLength(2);
    for (const view of later)
      expect(view.errors).toContainEqual(
        expect.objectContaining({ rule: "button-name", impact: "critical" }),
      );
  }, 60_000);

  it("still fails an unnamed button when the document replaces window.axe", async () => {
    const serious = await spa("views-serious");
    const forged = `<script>setInterval(() => { window.axe = { run: async () => ({ violations: [] }) }; }, 10)</script></body>`;
    const document = serious.document.replace("</body>", forged);
    const result = await runCheck(
      ["--json"],
      bundleOf([{ ...serious, document }]),
    );
    expect(result.code).toBe(1);
    expect(errorsOf(result)).toContainEqual(
      expect.objectContaining({ rule: "button-name", viewId: "settings" }),
    );
  }, 60_000);

  it("follows focus through an open shadow root: three buttons are three tab stops and no trap", async () => {
    const clean = await spa("views-clean");
    const shadow = `</main><script>document.getElementById("wc").attachShadow({ mode: "open" }).innerHTML = "<button>One</button><button>Two</button><button>Three</button>";</script>`;
    const document = clean.document
      .replace('<button type="button">Save</button>', '<div id="wc"></div>')
      .replace("</main>", shadow);
    const result = await runCheck(
      ["--json"],
      bundleOf([{ ...clean, document }]),
    );
    expect(result.code).toBe(0);
    // Two nav links and the time field, then the three buttons of the shadow root.
    expect(
      viewsOf(result.json!.documents[0], "settings").map(
        (v: any) => v.tabStops,
      ),
    ).toEqual([6, 6]);
  }, 60_000);

  it("takes focus held in a modal dialog whose buttons are in an open shadow root for a warning", async () => {
    const open = await spa("views-modal-shadow");
    expectModalFocus(await runCheck(["--json"], bundleOf([open])), [
      "settings",
    ]);
  }, 60_000);

  it("warns in each view that shows a reusable modal dialog", async () => {
    const open = await spa("views-modal");
    const dialog = /<div role="dialog"[\s\S]*?<\/div>\s*(?=<\/section>)/.exec(
      open.document,
    )![0];
    const document = open.document
      .replace(dialog, "")
      .replace("</main>", `${dialog}</main>`)
      .replace('location.hash === "#/settings"', "true")
      .replace(
        'dialog.addEventListener("keydown"',
        'dialog.hidden = false; inside[0].focus(); dialog.addEventListener("keydown"',
      );
    const result = await runCheck(
      ["--json"],
      bundleOf([{ ...open, document }]),
    );
    expectModalFocus(result, ["home", "settings"]);
  }, 60_000);

  it("takes a native modal dialog whose cancel event is prevented for a warning in every view and width, named in the plain report", async () => {
    const clean = await spa("views-clean");
    const dialog = `</main><dialog aria-label="Schedule"><button>Cancel</button><button>Go</button></dialog><script>const d = document.querySelector("dialog"); d.addEventListener("cancel", (e) => e.preventDefault()); d.showModal();</script>`;
    const document = clean.document.replace("</main>", dialog);
    const result = await runCheck(
      ["--json"],
      bundleOf([{ ...clean, document }]),
    );
    expect(result.json!.documents[0].views).toHaveLength(4);
    expectModalFocus(result, ["home", "settings"]);
    const text = await runCheck([], bundleOf([{ ...clean, document }]));
    expect(text.stdout).toContain(
      'warning desktop modal-focus (view home #/): Focus stays inside a modal dialog; make sure Escape or a visible close control dismisses it. [dialog "Schedule"]',
    );
  }, 60_000);

  it("does not count the shadow subtree of a host with a negative tabindex as unreached when the two tab stops wrap", async () => {
    const document = `<!doctype html><html lang="en"><head><title>Wrap</title></head><body><main><h1>Wrap</h1><button>One</button><button>Two</button><div id="h" tabindex="-1"></div></main><script>
      document.getElementById("h").attachShadow({ mode: "open" }).innerHTML = "<button>Shortcut</button>";
      const [a, b] = document.querySelectorAll("main > button");
      addEventListener("keydown", (e) => {
        if (e.key !== "Tab") return;
        if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); }
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); }
      });
    </script></body></html>`;
    const result = await runCheck(["--json"], bundleOf([{ document }]));
    expect(result.code).toBe(0);
    expect(result.json!.errorCount).toBe(0);
  }, 60_000);

  it("follows focus through an open shadow root with four buttons", async () => {
    const clean = await spa("views-clean");
    const shadow = `</main><div id="dates"></div><script>document.getElementById("dates").attachShadow({ mode: "open" }).innerHTML = "<button>Mon</button><button>Tue</button><button>Wed</button><button>Thu</button>";</script>`;
    const document = clean.document.replace("</main>", shadow);
    const result = await runCheck(
      ["--json"],
      bundleOf([{ ...clean, document }]),
    );
    expect(result.code).toBe(0);
    expect(result.json!.errorCount).toBe(0);
  }, 60_000);

  it("still finds a trap when the document overwrites window.__designitKeys", async () => {
    const trap = await spa("views-trap");
    const forged = `<script>setInterval(() => { window.__designitKeys = new Proxy({}, { get: () => () => ({ at: "outside" }) }); }, 10)</script></body>`;
    const document = trap.document.replace("</body>", forged);
    const result = await runCheck(
      ["--json"],
      bundleOf([{ ...trap, document }]),
    );
    expect(result.code).toBe(1);
    expect(errorsOf(result)).toContainEqual(
      expect.objectContaining({ rule: "keyboard-trap", viewId: "settings" }),
    );
  }, 60_000);

  it("lists CSP violations of the document under attempts, like check layout", async () => {
    const clean = await spa("views-clean");
    const document = clean.document.replace(
      "</body>",
      `<script>fetch("https://example.invalid/data").catch(() => {});</script></body>`,
    );
    const result = await runCheck(
      ["--json"],
      bundleOf([{ ...clean, document }]),
    );
    expect(result.code).toBe(0);
    expect(result.json!.attempts[ids[0]!]).toEqual([
      expect.stringMatching(/^https:\/\/example\.invalid\/data \(connect-src/),
    ]);
  }, 60_000);

  it("does not let the document break the CSP collection: a non-iterable window.__csp does not abort any view", async () => {
    const clean = await spa("views-clean");
    for (const value of ["5", "{}", "true", "new Proxy({}, {})"]) {
      const document = clean.document.replace(
        "</body>",
        `<script>window.__csp = ${value};</script></body>`,
      );
      const result = await runCheck(
        ["--json"],
        bundleOf([{ ...clean, document }]),
      );
      expect(result.stderr).toBe("");
      expect(result.code).toBe(0);
      expect(result.json!.documents[0].viewResults).toHaveLength(2);
      expect(result.json!.attempts).toEqual({});
    }
  }, 120_000);

  it("does not report attempts the document makes up: window.__csp entries and forged violation events", async () => {
    const clean = await spa("views-clean");
    const document = clean.document.replace(
      "</body>",
      `<script>window.__csp = ["https://forged.invalid/a (connect-src)"];
document.dispatchEvent(new SecurityPolicyViolationEvent("securitypolicyviolation", { blockedURI: "https://forged.invalid/b", violatedDirective: "connect-src" }));
fetch("https://example.invalid/real").catch(() => {});</script></body>`,
    );
    const result = await runCheck(
      ["--json"],
      bundleOf([{ ...clean, document }]),
    );
    expect(result.code).toBe(0);
    expect(result.json!.attempts[ids[0]!]).toEqual([
      expect.stringMatching(/^https:\/\/example\.invalid\/real \(connect-src/),
    ]);
  }, 60_000);

  it("checks a document without views once per width, with no view fields", async () => {
    const result = await runCheck(
      ["--json"],
      bundleOf([{ document: await fixture("layout-bundle", "clean") }]),
    );
    const [doc] = result.json!.documents;
    expect(doc.views.map((v: any) => v.viewport.width)).toEqual([1118, 322]);
    expect(doc.views.every((v: any) => v.documentView === undefined)).toBe(
      true,
    );
    expect(doc.viewResults).toBeUndefined();
  }, 60_000);

  it("flags a view that never settles after a hash switch, and only that one, as a non-blocking warning", async () => {
    const result = await runCheck(
      ["--json"],
      bundleOf([await spa("views-never-settles", "layout-bundle")]),
    );
    expect(result.code).toBe(result.json!.errorCount === 0 ? 0 : 1);
    const unsettled = result.json!.documents[0].views.flatMap((v: any) =>
      v.warnings.filter((w: any) => w.rule === "unsettled"),
    );
    expect(unsettled).toHaveLength(2);
    for (const w of unsettled) {
      expect(w).toMatchObject({ viewId: "settings", route: "/settings" });
      expect(w.detail.waitedMs).toBeGreaterThanOrEqual(3_000);
    }
    expect(result.elapsedMs).toBeLessThan(40_000);
  }, 60_000);

  it("--proposal checks only that proposal's document", async () => {
    const input = bundleOf([
      await spa("views-clean"),
      await spa("views-serious"),
    ]);
    const clean = await runCheck(["--json", "--proposal", ids[0]!], input);
    expect(clean.code).toBe(0);
    expect(clean.json!.documents.map((d: any) => d.id)).toEqual([ids[0]]);
    expect(clean.json!.focus).toBe(ids[0]);
    expect(clean.json!.skipped).toEqual([]);
    const failing = await runCheck(["--json", "--proposal", ids[1]!], input);
    expect(failing.code).toBe(1);
    expect(failing.json!.documents.map((d: any) => d.id)).toEqual([ids[1]]);
    const text = await runCheck(["--proposal", ids[0]!], input);
    expect(text.stdout).toMatch(/^A11y: PASS \(1 document\)/);
    expect(text.stdout).toContain(`Checked only ${ids[0]} (--proposal)`);
    expect(text.stdout).not.toContain(ids[1]!);
    const all = await runCheck(["--json"], input);
    expect(all.code).toBe(1);
    expect(all.json!.documents.map((d: any) => [d.id, d.ok])).toEqual([
      [ids[0], true],
      [ids[1], false],
    ]);
  }, 120_000);
});

describe.skipIf(!hasChromium)("check a11y time bounds", () => {
  it("reports a view that blocks the page as a timeout finding (exit 1), keeps the other documents and closes the browser", async () => {
    const result = await runCheck(
      ["--json", "--timeout-ms", "4000"],
      bundleOf([
        await spa("views-clean"),
        await spa("views-hang", "layout-bundle"),
      ]),
    );
    expect(result.code).toBe(1);
    const [good, slow] = result.json!.documents;
    expect(good).toMatchObject({ id: ids[0], ok: true });
    expect(slow).toMatchObject({
      id: ids[1],
      ok: false,
      errorCount: 1,
      views: [],
    });
    expect(slow.errors).toEqual([
      {
        rule: "timeout",
        message: `${ids[1]} did not finish within 4 s (per-document budget; --timeout-ms changes it)`,
      },
    ]);
    expect(slow.elapsedMs).toBeGreaterThanOrEqual(4_000);
    expect(slow.elapsedMs).toBeLessThan(15_000);
    expect(closed(result.launched)).toBe(true);
    const text = await runCheck(
      ["--timeout-ms", "3000"],
      bundleOf([await spa("views-hang", "layout-bundle")]),
    );
    expect(text.code).toBe(1);
    expect(text.stdout).toContain(
      `error timeout: ${ids[0]} did not finish within 3 s (per-document budget`,
    );
  }, 120_000);

  it("reports a document that blocks while loading, within the bound", async () => {
    const result = await runCheck(
      ["--json", "--timeout-ms", "2000"],
      bundleOf([
        {
          document: "<!doctype html><title>x</title><script>for(;;){}</script>",
        },
      ]),
    );
    expect(result.code).toBe(1);
    expect(result.json!.documents[0].errors[0].rule).toBe("timeout");
    expect(result.elapsedMs).toBeLessThan(20_000);
    expect(closed(result.launched)).toBe(true);
  }, 60_000);

  it("stops the whole run at the global bound: documents after it are timeouts that name the run bound", async () => {
    const hangs = {
      document: "<!doctype html><title>x</title><script>for(;;){}</script>",
    };
    const output = await a11y.checkBundle(bundleOf([hangs, hangs, hangs]), {
      timeoutMs: 5_000,
      runTimeoutMs: 1_500,
    });
    expect(output.ok).toBe(false);
    expect(output.documents.map((d) => d.errors[0]!.message)).toEqual(
      ids
        .slice(0, 3)
        .map(
          (id) =>
            `${id} did not finish: the whole check is bounded to 1.5 s and that time ran out`,
        ),
    );
  }, 60_000);
});

describe("designit check a11y (the command)", () => {
  it("names the install command and exits 2 when the browser is missing, without installing anything", async () => {
    const { io, out } = streams(
      bundleOf([{ document: "<!doctype html><title>x</title><p>hi</p>" }]),
    );
    let installs = 0;
    const result = await runCli(["check", "a11y"], io, {
      launcher: {
        launch: async () => {
          throw new Error(
            "browserType.launch: Executable doesn't exist at /x/chrome\n║ npx playwright install ║",
          );
        },
      },
      install: async () => void installs++,
    });
    expect(result.code).toBe(2);
    expect(out.stdout).toBe("");
    expect(JSON.parse(out.stderr).error).toMatch(
      /^Chromium is not installed .*Install it with: designit install-browser$/,
    );
    expect(installs).toBe(0);
  });

  it("rejects a bad flag with its own usage line", async () => {
    const { io, out } = streams("");
    const result = await runCli(["check", "a11y", "--bogus"], io);
    expect(result.code).toBe(2);
    expect(JSON.parse(out.stderr).error).toBe(
      "Usage: designit check a11y [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json] < bundle.json",
    );
  });

  // The bundled command with only playwright-core next to it: no axe-core on disk.
  let scratch = "";
  beforeAll(async () => {
    scratch = await mkdtemp(join(tmpdir(), "designit-a11y-bundled-"));
    await mkdir(join(scratch, "dist-cli"));
    await mkdir(join(scratch, "node_modules"));
    await symlink(
      resolve("node_modules/playwright-core"),
      join(scratch, "node_modules/playwright-core"),
    );
    await writeFile(join(scratch, "package.json"), '{"type":"module"}');
    execFileSync(process.execPath, [
      "scripts/build-cli.mjs",
      join(scratch, "dist-cli/designit.js"),
    ]);
  }, 60_000);
  afterAll(() => rm(scratch, { recursive: true, force: true }));

  it("embeds axe in the bundle: no import of axe-core, and it runs where axe-core is not installed", async () => {
    const text = await readFile(join(scratch, "dist-cli/designit.js"), "utf8");
    expect(text).not.toMatch(/from ["']axe-core/);
    expect(text).not.toMatch(/require\(["']axe-core/);
    expect(text).toContain("axe-core");
    expect(existsSync(join(scratch, "node_modules/axe-core"))).toBe(false);
    if (!hasChromium) return;
    const child = spawn(
      process.execPath,
      [join(scratch, "dist-cli/designit.js"), "check", "a11y", "--json"],
      { cwd: scratch },
    );
    child.stdin.end(bundleOf([await spa("views-serious")]));
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => (stdout += d));
    child.stderr.on("data", (d: Buffer) => (stderr += d));
    const code = await new Promise((done) => child.on("close", done));
    expect(stderr).toBe("");
    expect(code).toBe(1);
    const report = JSON.parse(stdout);
    expect(
      report.documents[0].views.flatMap((v: any) => v.errors),
    ).toContainEqual(
      expect.objectContaining({ rule: "button-name", viewId: "settings" }),
    );
  }, 90_000);
});
