import type { Browser } from "playwright-core";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  EMPTY_MIN_HEIGHT_RATIO,
  EMPTY_MIN_WIDTH_RATIO,
  VIEWS,
  checkLayout,
  formatLayoutReport,
  type DocumentMeasurements,
  type LayoutMeasurement,
  type LayoutReport,
  type ViewName,
} from "../src/core/layout-quality";
import {
  DOCUMENT_TIMEOUT_DEFAULT_MS,
  RunBudget,
  closeWithin,
  declaredViews,
  documentBudgetMs,
  launchWithin,
  parseCheckArguments,
  requireFreeProposal,
  runBounded,
  timeoutMessage,
  viewHash,
  type Closable,
  type DeclaredView,
} from "../src/core/check-views";
import { composeFreeDocument, resolveAssetsDir } from "../server/free-document";
import { launchChromium } from "../src/cli/chromium";
import { readBounded } from "../server/input";
import {
  importAdaptiveBundle,
  MAX_BUNDLE_BYTES,
} from "../src/studio/adaptive-import";

/**
 * Layout quality check for the free proposals of a bundle. Each document is
 * composed by the session's own composer (assets inlined, CSP injected), loaded
 * in a sandboxed iframe (allow-scripts, opaque origin, host page with
 * frame-src about:) in a fresh Chromium context with every request aborted, at
 * the two Use-view frame widths of src/core/layout-quality.ts. The page is
 * scrolled once so scroll-triggered content appears, then measured in
 * document coordinates. Rules live in src/core/layout-quality.ts. Fully
 * offline: any attempted request or CSP violation is reported in `attempts`.
 *
 * A document that declares `views` is measured in each of them: one page per
 * frame width (the two widths run side by side) loads the document once, then
 * switches views by setting the hash `#/<route>` and waits for the layout to
 * settle (no change for VIEW_QUIET_MS, at most VIEW_SETTLE_MAX_MS) before the
 * same scroll pass and measurement. The first view is the initial one and is
 * measured as a document without views is: no hash is set. Every document has
 * a time budget and the run a global bound (src/core/check-views.ts); a
 * document that exceeds it is reported as a `timeout` finding and its pages
 * are closed.
 */
/** Time for scripts and transitions to settle before measuring the initial view. */
export const SETTLE_MS = 400;
/** Wait after each scroll step so reveal-on-scroll scripts can run. */
export const SCROLL_STEP_MS = 60;
/** After switching view: the layout must not change for this long (ms)... */
export const VIEW_QUIET_MS = 200;
/** ...but the wait for it ends after this long (ms) so a layout that never stops moving cannot stall the check. */
export const VIEW_SETTLE_MAX_MS = 3_000;
/** Playwright's own wait for page operations (loading the frame), per call. */
export const RENDER_TIMEOUT_MS = 30_000;

export interface CheckOutput extends LayoutReport {
  /** Set when `--proposal` limited the check to one proposal. */
  focus?: string;
  /** Proposals without a free document; not measured (none listed under `--proposal`). */
  skipped: string[];
  /** Per proposal: requests that reached the network layer or CSP violations (all blocked). */
  attempts: Record<string, string[]>;
}

const host = (view: ViewName) =>
  `<!doctype html><meta http-equiv="Content-Security-Policy" content="frame-src about:"><style>html,body{margin:0;overflow:hidden}iframe{border:0;display:block;width:${VIEWS[view].width}px;height:${VIEWS[view].height}px}</style><iframe sandbox="allow-scripts"></iframe>`;
const CSP_PROBE = `document.addEventListener("securitypolicyviolation", (e) => { (window.__csp = window.__csp || []).push(e.blockedURI + " (" + e.violatedDirective + ")"); });`;
// Finite animations jump to their end state; reveal-on-scroll scripts get one pass over the page.
const INIT = `(() => {
  const s = document.createElement("style");
  s.textContent = "*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important;scroll-behavior:auto!important}";
  document.head.appendChild(s);
})()`;
// Resolves when nothing in the document has changed for \`quiet\` ms (any DOM mutation or size change of the page), or after \`max\` ms.
// The value says how long it waited and whether it gave up (\`capped\`: the view was still changing).
const SETTLE = `const settle = (quiet, max) => new Promise((done) => {
  let last = Date.now();
  const start = last, touch = () => { last = Date.now(); };
  const mo = new MutationObserver(touch), ro = new ResizeObserver(touch);
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true }); ro.observe(document.documentElement);
  const tick = () => Date.now() - last < quiet && Date.now() - start < max ? setTimeout(tick, 50) : (mo.disconnect(), ro.disconnect(), done({ capped: Date.now() - last < quiet, waited: Date.now() - start }));
  tick();
});`;
const REVEAL = (waitMs: string) => `(async () => {
  ${SETTLE}
  const h = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  const step = Math.max(200, innerHeight * 0.8);
  for (let y = 0, n = 0; y < h && n < 80; y += step, n++) { scrollTo(0, y); await new Promise((r) => setTimeout(r, ${SCROLL_STEP_MS})); }
  scrollTo(0, 0);
  ${waitMs}
})()`;
/** The initial view: one scroll pass, then a fixed wait. */
const PREPARE_INITIAL = REVEAL(
  `await new Promise((r) => setTimeout(r, ${SETTLE_MS}));`,
);
/** Another view: switch by hash, wait for it to settle, one scroll pass, wait for it to settle again (each wait returns `{ capped, waited }`). */
const SWITCH = (route: string) => `(async () => {
  ${SETTLE}
  scrollTo(0, 0);
  location.hash = ${JSON.stringify(viewHash(route))};
  return settle(${VIEW_QUIET_MS}, ${VIEW_SETTLE_MAX_MS});
})()`;
const PREPARE_VIEW = REVEAL(
  `return settle(${VIEW_QUIET_MS}, ${VIEW_SETTLE_MAX_MS});`,
);

const MAX_TEXTS = 4000;
const MAX_BLOCKS = 2000;
/** Painted boxes thinner than this (px) are dividers and hairlines, not filler. */
const MIN_BOX_PX = 6;
/** Graphics smaller than this (px) are icons next to text, not blocks. */
const MIN_VISUAL_PX = 24;
// Plain string, not a function: tsx's keepNames helpers do not exist in the page.
const EXTRACT = `(() => {
  const W = innerWidth, H = innerHeight, texts = [], blocks = [];
  const rd = (n) => Math.round(n * 10) / 10;
  const box = (r) => ({ left: rd(r.left + scrollX), top: rd(r.top + scrollY), right: rd(r.right + scrollX), bottom: rd(r.bottom + scrollY) });
  const csOf = new Map();
  const style = (el) => { let c = csOf.get(el); if (!c) { c = getComputedStyle(el); csOf.set(el, c); } return c; };
  const clear = (c) => c === "rgba(0, 0, 0, 0)" || c === "transparent";
  const painted = (cs) => !clear(cs.backgroundColor) || cs.backgroundImage !== "none" || ["Top", "Right", "Bottom", "Left"].some((s) => parseFloat(cs["border" + s + "Width"]) > 0 && cs["border" + s + "Style"] !== "none" && cs["border" + s + "Style"] !== "hidden");
  const shown = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const apart = (a, b) => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
  const hiddenText = (cs, r) => (cs.position === "absolute" || cs.position === "fixed") && ((cs.clip !== "auto" && /rect\\(\\s*(0|1)(px)?[ ,]+(0|1)(px)?[ ,]+(0|1)(px)?[ ,]+(0|1)(px)?\\s*\\)/.test(cs.clip)) || /inset\\((50|100)%/.test(cs.clipPath) || (r.width <= 2 && r.height <= 2 && cs.overflow !== "visible"));

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node && texts.length < MAX_TEXTS; node = walker.nextNode()) {
    const content = node.textContent.replace(/\\s+/g, " ").trim();
    const el = node.parentElement;
    if (!content || !el || !shown(el)) continue;
    let skip = false, container = null, stopped = false, rotated = false, floating = false, scale = 1;
    const clips = [];
    const svg = !!el.closest("svg");
    for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
      const cs = style(a), r = a.getBoundingClientRect();
      if (a.getAttribute("aria-hidden") === "true" || a.hidden || hiddenText(cs, r)) { skip = true; break; }
      if (cs.position === "fixed") floating = true;
      if (!svg && cs.transform !== "none") {
        const m = new DOMMatrix(cs.transform);
        scale *= Math.hypot(m.a, m.b);
        if (Math.abs(m.b) > 0.01 || Math.abs(m.c) > 0.01) rotated = true;
      }
      if (cs.rotate !== "none" && cs.rotate !== undefined) rotated = true;
      if (a === document.body) continue;
      const scrolls = /auto|scroll/.test(cs.overflowX + cs.overflowY), cuts = /hidden|clip/.test(cs.overflowX + cs.overflowY);
      if (scrolls || cuts) clips.push({ rect: box(r), scrolls });
      if (stopped) continue;
      if (scrolls) { stopped = true; }
      else if (cuts || painted(cs)) { container = box(r); stopped = true; }
    }
    if (skip) continue;
    let size = parseFloat(style(el).fontSize);
    if (svg && el.getScreenCTM) {
      const m = el.getScreenCTM();
      if (m) { scale = Math.hypot(m.a, m.b); if (Math.abs(m.b) > 0.01 || Math.abs(m.c) > 0.01) rotated = true; }
    }
    size = rd(size * scale);
    range.selectNodeContents(node);
    for (const cr of range.getClientRects()) {
      if (cr.width < 1 || cr.height < 1) continue;
      let rect = box(cr);
      if (rect.right <= 0 || rect.bottom <= 0) continue;
      if (clips.some((c) => apart(rect, c.rect))) continue;
      for (const c of clips) if (c.scrolls) rect = { left: Math.max(rect.left, c.rect.left), top: Math.max(rect.top, c.rect.top), right: Math.min(rect.right, c.rect.right), bottom: Math.min(rect.bottom, c.rect.bottom) };
      texts.push({ text: content.slice(0, 60), size, rect, ...(container && { container }), ...(rotated && { rotated }), ...(floating && { floating }) });
      if (texts.length >= MAX_TEXTS) break;
    }
  }

  const minW = ${EMPTY_MIN_WIDTH_RATIO} * W, minH = ${EMPTY_MIN_HEIGHT_RATIO} * H;
  for (const el of document.body.querySelectorAll("*")) {
    if (blocks.length >= MAX_BLOCKS) break;
    if (el.parentElement && el.parentElement.closest("svg")) continue;
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = style(el), tag = el.tagName.toLowerCase(), rect = box(r);
    const decorative = !!el.closest("[aria-hidden='true']");
    if (["img", "video", "canvas", "object", "embed", "svg"].includes(tag)) {
      if (r.width >= MIN_VISUAL_PX && r.height >= MIN_VISUAL_PX && (tag !== "img" || el.naturalWidth > 0))
        blocks.push({ kind: "visual", rect, margin: !decorative && r.width < W * 0.98 });
    } else if (r.width >= MIN_BOX_PX && r.height >= MIN_BOX_PX && painted(cs)) {
      if (/url\\(/.test(cs.backgroundImage) && r.width >= MIN_VISUAL_PX && r.height >= MIN_VISUAL_PX) blocks.push({ kind: "visual", rect, margin: false });
      else if (r.width < minW || r.height < minH) blocks.push({ kind: "box", rect });
    }
  }
  const bottom = Math.max(0, ...texts.map((t) => t.rect.bottom), ...blocks.map((b) => b.rect.bottom));
  return { measurement: { viewport: { width: W, height: H }, pageHeight: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, bottom), texts, blocks }, csp: window.__csp || [] };
})()`
  .replace(/MAX_TEXTS/g, String(MAX_TEXTS))
  .replace(/MAX_BLOCKS/g, String(MAX_BLOCKS))
  .replace(/MIN_BOX_PX/g, String(MIN_BOX_PX))
  .replace(/MIN_VISUAL_PX/g, String(MIN_VISUAL_PX));

/**
 * Measures a document at one frame width in every target view: loads it once
 * in a fresh page, then measures the initial view as is and switches to each
 * other view by hash. A target of `undefined` is a document without views.
 */
async function measureWidth(
  browser: Browser,
  document: string,
  view: ViewName,
  targets: (DeclaredView | undefined)[],
  track: <C extends Closable>(item: C) => C,
): Promise<{ measurements: LayoutMeasurement[]; attempts: string[] }> {
  const context = track(
    await browser.newContext({
      viewport: VIEWS[view],
      deviceScaleFactor: 1,
      colorScheme: "light",
      serviceWorkers: "block",
    }),
  );
  const attempts = new Set<string>();
  await context.route("**/*", (route) => {
    attempts.add(route.request().url());
    return route.abort();
  });
  await context.addInitScript(CSP_PROBE);
  const page = await context.newPage();
  page.setDefaultTimeout(RENDER_TIMEOUT_MS);
  await page.setContent(host(view));
  await page.evaluate(
    `new Promise((done) => { const f = document.querySelector("iframe"); f.onload = () => done(); f.srcdoc = ${JSON.stringify(document)}; })`,
  );
  const frame = await (await page
    .locator("iframe")
    .elementHandle())!.contentFrame();
  if (!frame) throw new Error("the document frame did not load");
  await frame.evaluate(INIT);
  const measurements: LayoutMeasurement[] = [];
  for (const [index, target] of targets.entries()) {
    if (index === 0) await frame.evaluate(PREPARE_INITIAL);
    let waits: { capped: boolean; waited: number }[] = [];
    if (index > 0)
      waits = [
        (await frame.evaluate(SWITCH(target!.route))) as (typeof waits)[0],
        (await frame.evaluate(PREPARE_VIEW)) as (typeof waits)[0],
      ];
    const { measurement, csp } = (await frame.evaluate(EXTRACT)) as {
      measurement: LayoutMeasurement;
      csp: string[];
    };
    for (const entry of csp) attempts.add(entry);
    // A view still changing when a settle wait gave up is measured as it stood, and flagged.
    measurements.push(
      waits.some((wait) => wait.capped)
        ? {
            ...measurement,
            unsettledMs: waits.reduce((sum, wait) => sum + wait.waited, 0),
          }
        : measurement,
    );
  }
  return {
    measurements,
    attempts: [...attempts]
      .filter((url) => !/^(data|about):/.test(url))
      .map((url) => url.slice(0, 120)),
  };
}

/** Measures every declared view (or the one state) of a document at both widths; the two widths run side by side. */
async function measureDocument(
  browser: Browser,
  id: string,
  document: string,
  views: DeclaredView[],
  track: <C extends Closable>(item: C) => C,
): Promise<{ item: DocumentMeasurements; attempts: string[] }> {
  const targets = views.length ? views : [undefined];
  const widths = Object.keys(VIEWS) as ViewName[];
  const results = await Promise.all(
    widths.map((width) =>
      measureWidth(browser, document, width, targets, track),
    ),
  );
  const frames = (index: number) =>
    Object.fromEntries(
      widths.map((width, w) => [width, results[w]!.measurements[index]!]),
    ) as Record<ViewName, LayoutMeasurement>;
  const attempts = [...new Set(results.flatMap((result) => result.attempts))];
  return {
    item: views.length
      ? {
          id,
          declared: views.map((view, index) => ({
            view,
            frames: frames(index),
          })),
        }
      : { id, views: frames(0) },
    attempts,
  };
}

/**
 * Composes, renders and measures the free proposals of a bundle (only
 * `proposalId` when given). Throws on invalid input, an unknown proposal or an
 * unrenderable document; a document that exceeds its time budget is reported
 * as a `timeout` finding, not thrown.
 */
export async function checkBundle(
  input: string,
  options: {
    assetsDir?: string | undefined;
    /** Check only this proposal. */
    proposalId?: string | undefined;
    /** Time budget of every document in ms (default: DOCUMENT_TIMEOUT_DEFAULT_MS plus PER_VIEW_ALLOWANCE_MS for each view after the first). */
    timeoutMs?: number | undefined;
    /** Bound of the whole run in ms (default: the budgets plus RUN_SETUP_ALLOWANCE_MS, at most RUN_TIMEOUT_MAX_MS). */
    runTimeoutMs?: number | undefined;
    /** Replaces the default Chromium launch (the CLI passes one that offers to install it). */
    launch?: () => Promise<Browser>;
  } = {},
): Promise<CheckOutput> {
  const startedAt = Date.now();
  const bundle = importAdaptiveBundle(input);
  if (options.proposalId !== undefined)
    requireFreeProposal(bundle.proposals, options.proposalId);
  const assetsRoot = options.assetsDir
    ? await resolveAssetsDir(options.assetsDir, [])
    : undefined;
  const free = bundle.proposals.filter(
    (spec) =>
      spec.free &&
      (options.proposalId === undefined || spec.id === options.proposalId),
  );
  if (free.length < 1)
    throw new Error("The bundle needs at least one free proposal to measure.");
  const composed: { id: string; document: string; views: DeclaredView[] }[] =
    [];
  const problems: string[] = [];
  for (const spec of free)
    try {
      composed.push({
        id: spec.id,
        document: await composeFreeDocument({
          proposalId: spec.id,
          free: spec.free!,
          assetsRoot,
        }),
        views: declaredViews(spec.free!),
      });
    } catch (error) {
      problems.push(
        `${spec.id}: ${error instanceof Error ? error.message : "cannot compose"}`,
      );
    }
  if (problems.length)
    throw new Error(`Cannot compose: ${problems.join(" | ")}`);
  // Each document's default budget grows with its views; --timeout-ms replaces it for every document.
  const budgets = composed.map(
    ({ views }) => options.timeoutMs ?? documentBudgetMs(views.length),
  );
  const budget = new RunBudget({
    documentMs: DOCUMENT_TIMEOUT_DEFAULT_MS,
    startedAt,
    runMs: options.runTimeoutMs ?? RunBudget.runBound(budgets),
  });
  const browser = await launchWithin(
    budget.leftMs(),
    options.launch ?? launchChromium,
  );
  try {
    const attempts: Record<string, string[]> = {};
    const items: DocumentMeasurements[] = [];
    for (const [index, { id, document, views }] of composed.entries()) {
      const { ms, limit } = budget.next(budgets[index]);
      const started = Date.now();
      const outcome =
        ms > 0
          ? await runBounded(ms, (track) =>
              measureDocument(browser, id, document, views, track),
            )
          : { timedOut: true as const };
      const elapsedMs = Date.now() - started;
      if (outcome.timedOut) {
        items.push({
          id,
          elapsedMs,
          timeout: timeoutMessage(
            id,
            limit,
            limit === "document" ? budgets[index]! : budget.runBoundMs,
          ),
        });
        continue;
      }
      items.push({ ...outcome.value.item, elapsedMs });
      if (outcome.value.attempts.length) attempts[id] = outcome.value.attempts;
    }
    return {
      ...checkLayout(items),
      ...(options.proposalId !== undefined && { focus: options.proposalId }),
      skipped:
        options.proposalId !== undefined
          ? []
          : bundle.proposals
              .filter((spec) => !spec.free)
              .map((spec) => spec.id),
      attempts,
    };
  } finally {
    await closeWithin(browser, budget.leftMs());
  }
}

export function formatOutput(output: CheckOutput): string {
  return [
    formatLayoutReport(output),
    ...Object.entries(output.attempts).map(
      ([id, urls]) =>
        `Blocked requests (warning, the session blocks them too) in ${id}: ${urls.join(", ")}`,
    ),
    ...(output.skipped.length
      ? [`Not measured (no free document): ${output.skipped.join(", ")}`]
      : []),
    ...(output.focus !== undefined
      ? [
          `Checked only ${output.focus} (--proposal); the other proposals were not measured.`,
        ]
      : []),
  ].join("\n");
}

const usage =
  "Usage: tsx scripts/check-layout.ts [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json] < bundle.json";
/** Parses the arguments after the script name; throws a `CheckUsageError` (the usage text, with the reason when there is one) on anything else. */
export function parseArguments(args: string[]) {
  const parsed = parseCheckArguments(args, usage);
  return {
    ...parsed,
    assetsDir:
      parsed.assetsDir === undefined ? undefined : resolve(parsed.assetsDir),
  };
}

/** Streams a run reads and writes; `process` supplies them for the real command, tests and the bundled CLI inject their own. */
export interface CheckIo {
  stdin: AsyncIterable<Uint8Array>;
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
}

/**
 * The whole command: arguments (without node and the script), bundle on
 * `io.stdin`, report on `io.stdout`, errors as `{"error"}` JSON on `io.stderr`.
 * Returns the exit code instead of setting it: 0: no hard finding (warnings may exist), 1: a hard finding (small text, crossing, overlap, a document that timed out), 2: could not run (wrong arguments, unknown proposal, invalid bundle, no browser).
 */
export async function run(
  argv: string[],
  io: CheckIo,
  options: { launch?: () => Promise<Browser> } = {},
): Promise<number> {
  try {
    const { assetsDir, json, proposalId, timeoutMs } = parseArguments(argv);
    const output = await checkBundle(
      await readBounded(io.stdin, MAX_BUNDLE_BYTES),
      { assetsDir, proposalId, timeoutMs, launch: options.launch },
    );
    io.stdout.write(
      `${json ? JSON.stringify(output) : formatOutput(output)}\n`,
    );
    return output.ok ? 0 : 1;
  } catch (error: unknown) {
    io.stderr.write(
      `${JSON.stringify({
        error: error instanceof Error ? error.message : "Unknown error",
      })}\n`,
    );
    return 2;
  }
}

// Only `tsx scripts/check-layout.ts` (the npm script) runs this file directly.
// The file name is checked too: a bundle whose entry file is the executed one
// must not read stdin and run the check; it imports `run` instead.
const entry = process.argv[1];
if (
  entry &&
  import.meta.url === pathToFileURL(entry).href &&
  /^check-layout\.[cm]?[jt]s$/.test(basename(entry))
) {
  // Like console, ignore write errors (a reader that closed the pipe early
  // must not change the check's own exit code).
  for (const stream of [process.stdout, process.stderr])
    stream.on("error", () => undefined);
  void run(process.argv.slice(2), process).then((code) => {
    process.exitCode = code;
    const leave = () => process.exit(code);
    process.stderr.write("", () => process.stdout.write("", leave));
  });
}
