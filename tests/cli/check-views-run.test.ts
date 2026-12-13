import {
  execFileSync,
  spawn,
  type ChildProcessWithoutNullStreams,
} from "node:child_process";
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
import * as distinct from "../../scripts/check-distinct";
import * as layout from "../../scripts/check-layout";
import { launchChromium } from "../../src/cli/chromium";

/**
 * `run` of both checks with views, `--proposal` and the time bounds. The tests
 * that need a browser are skipped when Chromium is not installed; the
 * argument and selection errors need none.
 */
const sample = JSON.parse(
  await readFile("design/generated/shared-workshop/bundle.json", "utf8"),
) as { proposals: { id: string; free?: unknown }[] };
const ids = sample.proposals.map((proposal) => proposal.id);
const hasChromium = existsSync(chromium.executablePath());

const read = (dir: string, name: string) =>
  readFile(`tests/fixtures/${dir}/${name}.html`, "utf8");
const home = { id: "home", name: "Home", route: "/" };
const reports = { id: "reports", name: "Reports", route: "/reports" };
const settings = { id: "settings", name: "Settings", route: "/settings" };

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
const spa = async (name: string, views = [home, settings]): Promise<Doc> => ({
  document: await read("layout-bundle", name),
  views,
});
const plain = async (dir: string, name: string): Promise<Doc> => ({
  document: await read(dir, name),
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
/** Runs a check with a real browser that remembers every browser it launched. */
async function runCheck(
  mod: typeof layout | typeof distinct,
  args: string[],
  input: string,
) {
  const launched: Browser[] = [];
  const { io, out } = streams(input);
  const started = Date.now();
  const code = await mod.run(args, io, {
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

describe.each([
  { name: "layout", mod: layout, free: 1 },
  { name: "distinct", mod: distinct, free: 2 },
] as const)("check $name selection and arguments", ({ mod, free }) => {
  const bundle = bundleOf(
    Array.from({ length: free }, () => ({
      document: "<!doctype html><title>x</title><p>hello</p>",
    })),
  );
  const refuses = async (args: string[], input = bundle) => {
    let launches = 0;
    const { io, out } = streams(input);
    const code = await mod.run(args, io, {
      launch: async () => {
        launches++;
        throw new Error("the browser must not start");
      },
    });
    return { code, ...out, launches };
  };

  it("exits 2 naming an unknown --proposal and the proposals of the bundle, before starting a browser", async () => {
    const result = await refuses(["--proposal", "no-such-proposal"]);
    expect(result).toMatchObject({ code: 2, stdout: "", launches: 0 });
    expect(JSON.parse(result.stderr)).toEqual({
      error: `Unknown proposal "no-such-proposal". The bundle has: ${ids.join(", ")}.`,
    });
  });

  it("exits 2 for a --proposal that has no free document", async () => {
    const result = await refuses(["--proposal", ids[free]!]);
    expect(result).toMatchObject({ code: 2, stdout: "", launches: 0 });
    expect(JSON.parse(result.stderr)).toEqual({
      error: `Proposal "${ids[free]}" has no free document to check. Proposals with a free document: ${ids.slice(0, free).join(", ")}.`,
    });
  });

  it("turns a browser launch that never resolves into a run error within the bound", async () => {
    const started = Date.now();
    await expect(
      mod.checkBundle(bundle, {
        runTimeoutMs: 1_000,
        launch: () => new Promise(() => undefined),
      }),
    ).rejects.toThrow(
      /^The browser did not start within the run bound \(1 s\)/,
    );
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("does not invoke the browser launch when no run time is left", async () => {
    let launches = 0;
    await expect(
      mod.checkBundle(bundle, {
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

  it("exits 2 with the allowed range for a --timeout-ms out of bounds, reading no input", async () => {
    const result = await refuses(["--timeout-ms", "10"]);
    expect(result).toMatchObject({ code: 2, stdout: "", launches: 0 });
    expect(JSON.parse(result.stderr).error).toMatch(
      /^--timeout-ms must be a whole number of milliseconds from 1000 to 300000\. Usage: tsx scripts\/check-/,
    );
  });
});

describe.skipIf(!hasChromium)(
  "check layout measures every declared view",
  () => {
    it("passes a document whose three views are clean, at both widths each", async () => {
      const result = await runCheck(
        layout,
        ["--json"],
        bundleOf([await spa("views-clean", [home, reports, settings])]),
      );
      expect(result.code).toBe(0);
      const [doc] = result.json!.documents;
      expect(doc.ok).toBe(true);
      expect(
        doc.views.map((v: any) => [
          v.documentView.id,
          v.view,
          v.viewport.width,
        ]),
      ).toEqual([
        ["home", "desktop", 1118],
        ["home", "mobile", 322],
        ["reports", "desktop", 1118],
        ["reports", "mobile", 322],
        ["settings", "desktop", 1118],
        ["settings", "mobile", 322],
      ]);
      expect(doc.viewResults.map((v: any) => [v.id, v.route, v.ok])).toEqual([
        ["home", "/", true],
        ["reports", "/reports", true],
        ["settings", "/settings", true],
      ]);
      expect(doc.elapsedMs).toBeGreaterThan(0);
      expect(closed(result.launched)).toBe(true);
    }, 60_000);

    it("fails on a hard finding only the second view has; the same document measured as one view passes", async () => {
      const two = await spa("views-second-fails");
      const result = await runCheck(layout, ["--json"], bundleOf([two]));
      expect(result.code).toBe(1);
      const [doc] = result.json!.documents;
      expect(doc.ok).toBe(false);
      const errors = doc.views.flatMap((v: any) => v.errors);
      expect(errors.length).toBeGreaterThan(0);
      for (const finding of errors)
        expect(finding).toMatchObject({
          rule: "font-size",
          viewId: "settings",
          route: "/settings",
        });
      expect(
        doc.views
          .filter((v: any) => v.documentView.id === "home")
          .flatMap((v: any) => v.errors),
      ).toEqual([]);
      expect(doc.viewResults.map((v: any) => [v.id, v.ok])).toEqual([
        ["home", true],
        ["settings", false],
      ]);
      // Only per-view measurement sees it: the initial view of the same document is clean.
      const initialOnly = await runCheck(
        layout,
        ["--json"],
        bundleOf([{ document: two.document }]),
      );
      expect(initialOnly.code).toBe(0);
      expect(initialOnly.json!.documents[0].views).toHaveLength(2);
      expect(initialOnly.json!.documents[0].viewResults).toBeUndefined();
    }, 60_000);

    it("names the view and the route in the plain report", async () => {
      const result = await runCheck(
        layout,
        [],
        bundleOf([await spa("views-second-fails")]),
      );
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("view home #/ desktop 1118px");
      expect(result.stdout).toContain("view settings #/settings mobile 322px");
      expect(result.stdout).toMatch(
        /error (desktop|mobile) font-size \(view settings #\/settings\): .*6px/,
      );
    }, 60_000);

    it("measures a document without views as before: two entries, no view fields", async () => {
      const result = await runCheck(
        layout,
        ["--json"],
        bundleOf([await plain("layout-bundle", "clean")]),
      );
      expect(result.code).toBe(0);
      const [doc] = result.json!.documents;
      expect(doc.views.map((v: any) => v.viewport.width)).toEqual([1118, 322]);
      expect(doc.views.every((v: any) => v.documentView === undefined)).toBe(
        true,
      );
      expect(doc.errors).toEqual([]);
    }, 60_000);

    it("waits a bounded time for a layout that never settles, then measures it", async () => {
      const result = await runCheck(
        layout,
        ["--json"],
        bundleOf([await spa("views-never-settles")]),
      );
      expect(result.code).toBe(0);
      expect(result.json!.documents[0].views).toHaveLength(4);
      expect(result.elapsedMs).toBeLessThan(30_000);
      // Measured as it stood, and said so: a warning on the view that kept changing, none on the initial one.
      const unsettled = result.json!.documents[0].views.flatMap((v: any) =>
        v.warnings.filter((w: any) => w.rule === "unsettled"),
      );
      expect(unsettled).toHaveLength(2);
      for (const w of unsettled) {
        expect(w).toMatchObject({ viewId: "settings", route: "/settings" });
        expect(w.detail.waitedMs).toBeGreaterThanOrEqual(3_000);
      }
      const plain = await runCheck(
        layout,
        [],
        bundleOf([await spa("views-never-settles")]),
      );
      expect(plain.code).toBe(0);
      expect(plain.stdout).toMatch(
        /warning (desktop|mobile) unsettled \(view settings #\/settings\): still changing after waiting \d+ ms/,
      );
    }, 60_000);

    it("waits for a late change inside a fixed-height panel after more than 600 elements, then reports its hard finding", async () => {
      const panel = `<h1>Settings</h1><div style="height:60px;overflow:auto"><p id="t" style="margin:0">Hours</p></div>
<script>addEventListener("hashchange",()=>{let n=0;const t=document.getElementById("t"),id=setInterval(()=>{t.style.fontSize=(++n<20?14+n%3:6)+"px";n>19&&clearInterval(id)},50)})</script>`;
      const document = (await read("layout-bundle", "views-clean"))
        .replace("<main>", `<main><div hidden>${"<i></i>".repeat(700)}</div>`)
        .replace("<h1>Settings</h1>", panel);
      const input = bundleOf([{ document, views: [home, settings] }]);
      const result = await runCheck(layout, ["--json"], input);
      expect(result.code).toBe(1);
      expect(result.stdout).toMatch(/"rule":"font-size".*"viewId":"settings"/);
    }, 60_000);
  },
);

describe.skipIf(!hasChromium)("check layout --proposal", () => {
  it("measures only that proposal's document", async () => {
    const input = bundleOf([
      await spa("views-clean", [home, reports, settings]),
      await spa("views-second-fails"),
    ]);
    const clean = await runCheck(
      layout,
      ["--json", "--proposal", ids[0]!],
      input,
    );
    expect(clean.code).toBe(0);
    expect(clean.json!.documents.map((d: any) => d.id)).toEqual([ids[0]]);
    expect(clean.json!.focus).toBe(ids[0]);
    expect(clean.json!.skipped).toEqual([]);
    const failing = await runCheck(
      layout,
      ["--json", "--proposal", ids[1]!],
      input,
    );
    expect(failing.code).toBe(1);
    expect(failing.json!.documents.map((d: any) => d.id)).toEqual([ids[1]]);
    const text = await runCheck(layout, ["--proposal", ids[0]!], input);
    expect(text.stdout).toMatch(
      /^Layout: PASS( with \d+ warnings?)? \(1 document\)/,
    );
    expect(text.stdout).toContain(`Checked only ${ids[0]} (--proposal)`);
    expect(text.stdout).not.toContain(ids[1]!);
  }, 120_000);

  it("does not compose the other documents, so a broken neighbour does not matter", async () => {
    const data = JSON.parse(
      bundleOf([await spa("views-clean", [home, reports, settings])]),
    );
    // Composing it fails: it needs an assets directory and none was given.
    data.proposals[1].free = {
      document: '<!doctype html><title>x</title><img src="asset:hero" alt="x">',
      assets: [
        {
          id: "hero",
          mediaType: "image/png",
          provenance: "provided",
          alt: "x",
          bytes: 3,
        },
      ],
    };
    const result = await runCheck(
      layout,
      ["--json", "--proposal", ids[0]!],
      JSON.stringify(data),
    );
    expect(result.code).toBe(0);
    const whole = await runCheck(layout, ["--json"], JSON.stringify(data));
    expect(whole.code).toBe(2);
  }, 120_000);
});

describe.skipIf(!hasChromium)("check layout time bounds", () => {
  const hangsOnLoad =
    "<!doctype html><title>x</title><script>for(;;){}</script>";

  it("reports a view that blocks the page as a timeout finding (exit 1), keeps the other documents, and closes the browser", async () => {
    const result = await runCheck(
      layout,
      ["--json", "--timeout-ms", "3000"],
      bundleOf([
        await spa("views-clean", [home, reports, settings]),
        await spa("views-hang"),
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
        message: `${ids[1]} did not finish within 3 s (per-document budget; --timeout-ms changes it)`,
      },
    ]);
    expect(slow.elapsedMs).toBeGreaterThanOrEqual(3_000);
    expect(slow.elapsedMs).toBeLessThan(15_000);
    expect(closed(result.launched)).toBe(true);
    const text = await runCheck(
      layout,
      ["--timeout-ms", "3000"],
      bundleOf([await spa("views-hang")]),
    );
    expect(text.code).toBe(1);
    expect(text.stdout).toContain(
      `error timeout: ${ids[0]} did not finish within 3 s (per-document budget`,
    );
  }, 120_000);

  it("reports a document that blocks while loading, within the bound", async () => {
    const result = await runCheck(
      layout,
      ["--json", "--timeout-ms", "2000"],
      bundleOf([{ document: hangsOnLoad }]),
    );
    expect(result.code).toBe(1);
    expect(result.json!.documents[0].errors[0].rule).toBe("timeout");
    expect(result.elapsedMs).toBeLessThan(20_000);
    expect(closed(result.launched)).toBe(true);
  }, 60_000);

  it("makes the result observable within the run bound even when no close ever resolves", async () => {
    const real = await chromium.launch();
    const stuck = Object.assign(Object.create(real), {
      close: () => new Promise(() => undefined),
    });
    const started = Date.now();
    await layout.checkBundle(bundleOf([{ document: hangsOnLoad }]), {
      runTimeoutMs: 1_500,
      launch: async () => stuck,
    });
    expect(Date.now() - started).toBeLessThan(3_500);
    await real.close();
  }, 60_000);

  const heavy = `<!doctype html><title>x</title>${Array.from({ length: 400 }, (_, i) => `<img src="https://a.invalid/${"p".repeat(90)}/${i}" alt="">`).join("")}`;

  // The bundled command (what `designit` runs), built into a scratch directory next to the dependencies.
  let scratch = "";
  beforeAll(async () => {
    scratch = await mkdtemp(join(tmpdir(), "designit-slow-reader-"));
    await mkdir(join(scratch, "dist-cli"));
    await symlink(resolve("node_modules"), join(scratch, "node_modules"));
    await writeFile(join(scratch, "package.json"), '{"type":"module"}');
    execFileSync(process.execPath, [
      "scripts/build-cli.mjs",
      join(scratch, "dist-cli/designit.js"),
    ]);
  }, 60_000);
  afterAll(() => rm(scratch, { recursive: true, force: true }));

  const tsx = (...args: string[]) =>
    spawn("./node_modules/.bin/tsx", [...args, "--json"]);
  const commands: Record<string, () => ChildProcessWithoutNullStreams> = {
    "check-layout script": () => tsx("scripts/check-layout.ts"),
    "check-distinct script": () => tsx("scripts/check-distinct.ts"),
    "designit check layout": () =>
      spawn(process.execPath, [
        join(scratch, "dist-cli/designit.js"),
        "check",
        "layout",
        "--json",
      ]),
    "designit check distinct": () =>
      spawn(process.execPath, [
        join(scratch, "dist-cli/designit.js"),
        "check",
        "distinct",
        "--json",
      ]),
  };
  it.each(Object.keys(commands))(
    "%s waits for a reader that comes late",
    async (name) => {
      const child = commands[name]!();
      child.stdin.end(bundleOf(Array(6).fill({ document: heavy })));
      child.stdout.pause();
      await Promise.race([
        new Promise((done) => child.on("exit", done)),
        new Promise((done) => setTimeout(done, 10_000)),
      ]);
      let text = "";
      for await (const chunk of child.stdout) text += chunk;
      expect(text.length).toBeGreaterThan(128 * 1024);
      JSON.parse(text);
    },
    120_000,
  );

  it("stops the whole run at the global bound: documents after it are timeouts that name the run bound", async () => {
    const started = Date.now();
    const output = await layout.checkBundle(
      bundleOf([
        { document: hangsOnLoad },
        { document: hangsOnLoad },
        { document: hangsOnLoad },
      ]),
      { timeoutMs: 5_000, runTimeoutMs: 1_500 },
    );
    expect(Date.now() - started).toBeLessThan(20_000);
    expect(output.ok).toBe(false);
    expect(output.errorCount).toBe(3);
    expect(output.documents.map((d) => d.errors[0]!.message)).toEqual([
      `${ids[0]} did not finish: the whole check is bounded to 1.5 s and that time ran out`,
      `${ids[1]} did not finish: the whole check is bounded to 1.5 s and that time ran out`,
      `${ids[2]} did not finish: the whole check is bounded to 1.5 s and that time ran out`,
    ]);
  }, 60_000);
});

describe.skipIf(!hasChromium)(
  "check distinct --proposal and time bounds",
  () => {
    const four = async () => [
      await plain("distinct-bundle", "poster-a"),
      await plain("distinct-bundle", "poster-b"),
      await plain("distinct-bundle", "grid"),
    ];

    it("checks one proposal against the others' initial views", async () => {
      const input = bundleOf(await four());
      const grid = await runCheck(
        distinct,
        ["--json", "--proposal", ids[2]!],
        input,
      );
      // poster-a ~ poster-b is a near-duplicate pair, but it is not grid's problem.
      expect(grid.code).toBe(0);
      expect(grid.json!.focus).toBe(ids[2]);
      expect(grid.json!.proposals.map((p: any) => p.id)).toEqual([ids[2]]);
      expect(grid.json!.pairs.map((p: any) => [p.a, p.b])).toEqual([
        [ids[0], ids[2]],
        [ids[1], ids[2]],
      ]);
      expect(typeof grid.json!.proposals[0].elapsedMs).toBe("number");
      const poster = await runCheck(
        distinct,
        ["--json", "--proposal", ids[0]!],
        input,
      );
      expect(poster.code).toBe(1);
      expect(
        poster
          .json!.pairs.filter((p: any) => p.failed)
          .map((p: any) => [p.a, p.b]),
      ).toEqual([[ids[0], ids[1]]]);
      const text = await runCheck(distinct, ["--proposal", ids[2]!], input);
      expect(text.stdout).toContain(
        `Distinctiveness of ${ids[2]} (initial view) against 2 other proposals: PASS`,
      );
      expect(closed(grid.launched)).toBe(true);
    }, 120_000);

    const hang = {
      document: "<!doctype html><title>x</title><script>for(;;){}</script>",
    };

    it("a hung sibling only drops its pairs under --proposal (exit 0, skipped), and waits only a short sibling budget", async () => {
      const result = await runCheck(
        distinct,
        ["--json", "--proposal", ids[2]!],
        bundleOf([
          await plain("distinct-bundle", "poster-a"),
          hang,
          await plain("distinct-bundle", "grid"),
        ]),
      );
      expect(result.code).toBe(0);
      expect(result.json!.ok).toBe(true);
      expect(result.json!.timeouts).toEqual([]);
      expect(result.json!.skippedPairs).toEqual([
        {
          a: ids[2],
          b: ids[1],
          message: expect.stringContaining(
            `${ids[1]} did not finish within 10 s`,
          ),
          elapsedMs: expect.any(Number),
        },
      ]);
      expect(result.json!.skippedPairs[0].elapsedMs).toBeGreaterThanOrEqual(
        10_000,
      );
      expect(result.json!.pairs.map((p: any) => [p.a, p.b])).toEqual([
        [ids[0], ids[2]],
      ]);
      expect(result.elapsedMs).toBeLessThan(30_000);
      expect(closed(result.launched)).toBe(true);
      const text = await runCheck(
        distinct,
        ["--proposal", ids[2]!, "--timeout-ms", "2000"],
        bundleOf([
          await plain("distinct-bundle", "poster-a"),
          hang,
          await plain("distinct-bundle", "grid"),
        ]),
      );
      expect(text.code).toBe(0);
      expect(text.stdout).toContain(
        `Skipped pairs (not a failure):\n  ${ids[2]} ~ ${ids[1]}: ${ids[1]} did not finish within 2 s`,
      );
    }, 120_000);

    it("the selected proposal's own timeout still fails under --proposal", async () => {
      const result = await runCheck(
        distinct,
        ["--json", "--proposal", ids[1]!, "--timeout-ms", "2000"],
        bundleOf([
          await plain("distinct-bundle", "poster-a"),
          hang,
          await plain("distinct-bundle", "grid"),
        ]),
      );
      expect(result.code).toBe(1);
      expect(result.json!.ok).toBe(false);
      expect(result.json!.timeouts.map((t: any) => t.id)).toEqual([ids[1]]);
      expect(result.json!.skippedPairs).toEqual([]);
    }, 60_000);

    it("reports a document that never finishes as a timeout (exit 1), still compares the rest and closes the browser", async () => {
      const result = await runCheck(
        distinct,
        ["--json", "--timeout-ms", "2000"],
        bundleOf([
          await plain("distinct-bundle", "poster-a"),
          {
            document:
              "<!doctype html><title>x</title><script>for(;;){}</script>",
          },
          await plain("distinct-bundle", "grid"),
        ]),
      );
      expect(result.code).toBe(1);
      expect(result.json!.ok).toBe(false);
      expect(result.json!.timeouts).toHaveLength(1);
      expect(result.json!.timeouts[0]).toMatchObject({
        id: ids[1],
        message: `${ids[1]} did not finish within 2 s (per-document budget; --timeout-ms changes it)`,
      });
      expect(result.json!.pairs).toHaveLength(1);
      expect(result.elapsedMs).toBeLessThan(30_000);
      expect(closed(result.launched)).toBe(true);
    }, 60_000);
  },
);
