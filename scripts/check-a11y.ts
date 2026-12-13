import type { Browser, Frame, Page } from "playwright-core";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  checkA11y,
  formatA11yReport,
  judgeRun,
  suspectTrap,
  type A11yReport,
  type AxeViolation,
  type Direction,
  type DocumentA11yMeasurements,
  type TabState,
  type ViewA11yMeasurement,
} from "../src/core/a11y-quality";
import { VIEWS, type ViewName } from "../src/core/layout-quality";
import {
  A11Y_PER_VIEW_ALLOWANCE_MS,
  CSP_PROBE_SCRIPT,
  DOCUMENT_TIMEOUT_DEFAULT_MS,
  FREEZE_MOTION_SCRIPT,
  RunBudget,
  closeWithin,
  declaredViews,
  documentBudgetMs,
  hostPage,
  launchWithin,
  parseCheckArguments,
  requireFreeProposal,
  revealScript,
  runBounded,
  switchViewScript,
  timeoutMessage,
  type Closable,
  type DeclaredView,
  type SettleWait,
} from "../src/core/check-views";
import {
  RENDER_TIMEOUT_MS,
  SCROLL_STEP_MS,
  SETTLE_MS,
  VIEW_QUIET_MS,
  VIEW_SETTLE_MAX_MS,
} from "./check-layout";
import { composeFreeDocument, resolveAssetsDir } from "../server/free-document";
import { launchChromium } from "../src/cli/chromium";
import { readBounded } from "../server/input";
import {
  importAdaptiveBundle,
  MAX_BUNDLE_BYTES,
} from "../src/studio/adaptive-import";

/**
 * Accessibility check for the free proposals of a bundle. Each document is
 * composed by the session's own composer (assets inlined, CSP injected),
 * loaded in a sandboxed iframe (allow-scripts, opaque origin, host page with
 * frame-src about:) in a fresh Chromium context with every request aborted, at
 * the two Use-view frame widths, exactly as `check layout` does, and each
 * declared view is reached the same way: the document loads once per width and
 * switches views by setting the hash `#/<route>` (initial view: a fixed wait;
 * other views: wait for the layout to settle, at most VIEW_SETTLE_MAX_MS).
 *
 * In every view: (1) axe-core runs on the document. axe is not a run-time
 * dependency and is never fetched: its source is embedded in the command at
 * build time (`src/cli/axe-source.ts`) and injected into an isolated world of the frame. (2) The
 * keyboard probe presses Tab and then Shift+Tab (real key presses) up to a
 * bound of steps and looks for a trap (src/core/a11y-quality.ts decides).
 * Serious and critical axe violations and keyboard traps are hard findings;
 * moderate and minor violations are warnings. Every document has a time
 * budget and the run a global bound (src/core/check-views.ts); a document
 * that exceeds it is a `timeout` finding and its pages are closed. Fully
 * offline: any attempted request or CSP violation is reported in `attempts`.
 */
/** The most Tab (or Shift+Tab) presses per direction and view. */
export const MAX_TAB_STEPS = 100;
/** Presses beyond what the focusable elements take (one each, more for a time or date field): leaving the page and coming back in. */
export const TAB_STEP_MARGIN = 4;

export interface CheckOutput extends A11yReport {
  /** Set when `--proposal` limited the check to one proposal. */
  focus?: string;
  /** Proposals without a free document; not checked (none listed under `--proposal`). */
  skipped: string[];
  /** Per proposal: requests that reached the network layer or CSP violations (all blocked). */
  attempts: Record<string, string[]>;
}

/** The axe-core source the page runs: the one embedded in the command, or (running from the repository with tsx) the installed devDependency. */
function installedAxeSource(): string {
  return readFileSync(
    createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
    "utf8",
  );
}

// Plain strings, not functions: tsx's keepNames helpers do not exist in the page.
const AXE_RUN = `(async () => {
  const result = await axe.run(document, { resultTypes: ["violations"] });
  return result.violations.map((v) => ({
    id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, nodeCount: v.nodes.length,
    nodes: v.nodes.slice(0, 3).map((n) => ({ target: n.target })),
  }));
})()`;
/** Keyboard helpers of the page: the focus state, the focusable elements, a reset of the tab order's starting point. */
const KEYS = `window.__designitKeys = (() => {
  const ids = new WeakMap(), roots = new Map();
  let next = 0;
  const idOf = (el) => { let i = ids.get(el); if (!i) { i = ++next; ids.set(el, i); } return i; };
  const MODAL = 'dialog:modal, [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]';
  const FOCUSABLE = 'a[href], area[href], button, input:not([type="hidden"]), select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable=""], [contenteditable="true"], [tabindex]';
  const label = (el) => {
    const tag = el.tagName.toLowerCase();
    if (el.id) return (tag + "#" + el.id).slice(0, 80);
    const cls = [...el.classList].slice(0, 2).map((c) => "." + c).join("");
    const text = (el.getAttribute("aria-label") || el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 24);
    return (tag + cls + (text ? ' "' + text + '"' : "")).slice(0, 80);
  };
  // Native controls with one Tab stop per part (a time field: hour, minute, AM/PM, picker); the most they take is capped.
  const PARTS = 8;
  const partsOf = (el) => (el.tagName === "INPUT" && /^(time|date|datetime-local|month|week)$/.test(el.type)) || ((el.tagName === "AUDIO" || el.tagName === "VIDEO") && el.controls) ? PARTS : 1;
  // The focused element, resolved through open shadow roots (the outer document reports the host).
  const deepActive = () => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; };
  // The nearest ancestor matching the selector, climbing out of shadow roots (closest stops at their boundary).
  const up = (node, selector) => { for (; node; node = node.getRootNode().host) { const m = node.closest(selector); if (m) return m; } return null; };
  const within = (root) => [...root.querySelectorAll(FOCUSABLE), ...[...root.querySelectorAll("*")].flatMap((h) => h.shadowRoot ? within(h.shadowRoot) : [])];
  const candidates = () => {
    const seenGroups = new Set();
    return within(document).filter((el) => {
      if (el.tabIndex < 0 || el.disabled || up(el, "[inert]") || !el.checkVisibility({ checkVisibilityCSS: true })) return false;
      if (el.tagName === "INPUT" && el.type === "radio" && el.name) { const g = (el.form ? "f" : "d") + el.name; if (seenGroups.has(g)) return false; seenGroups.add(g); }
      return true;
    });
  };
  const inside = (root, node) => { for (; node; node = node.getRootNode().host) if (root.contains(node)) return true; return false; };
  return {
    count: () => { const c = candidates(); return { focusable: c.length, presses: c.reduce((n, el) => n + partsOf(el), 0) }; },
    // A focusable-by-script marker at the start (or end) of the page that holds the tab order's starting point: Tab then goes to the first stop, Shift+Tab to the last, whatever was focused or navigated to before.
    start: (atEnd) => {
      const mark = document.createElement("span");
      mark.id = "__designit_tab_start";
      mark.tabIndex = -1;
      mark.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;overflow:hidden";
      atEnd ? document.body.append(mark) : document.body.prepend(mark);
      mark.focus({ preventScroll: true });
      scrollTo(0, 0);
    },
    finish: () => { const mark = document.getElementById("__designit_tab_start"); if (mark) mark.remove(); },
    state: () => {
      if (!document.hasFocus()) return { at: "outside" };
      const a = deepActive();
      if (!a || a === document.body || a === document.documentElement) return { at: "document" };
      const m = up(a, MODAL);
      if (m) roots.set(idOf(m), m);
      return { at: "element", id: idOf(a), label: label(a), ...(m && { modal: idOf(m) }), ...(partsOf(a) > 1 && { parts: partsOf(a) }) };
    },
    unreached: (visited) => {
      const seen = new Set(visited);
      let n = 0;
      for (const el of candidates()) {
        if (seen.has(idOf(el))) continue;
        el.focus({ preventScroll: true });
        if (deepActive() === el) n++;
      }
      return n;
    },
    focusModal: (id) => { const m = roots.get(id), first = m && within(m)[0]; if (first) first.focus({ preventScroll: true }); },
    // A native modal dialog: whether it refuses Escape, judged by a cancelable cancel event (nothing is closed); undefined for any other modal.
    refusesCancel: (id) => {
      const m = roots.get(id);
      if (!m || !m.matches("dialog:modal")) return undefined;
      const e = new Event("cancel", { cancelable: true });
      m.dispatchEvent(e);
      return e.defaultPrevented;
    },
    // Whether focus is now outside the dialog (or outside the page).
    left: (id) => { const m = roots.get(id), a = deepActive(); return !(document.hasFocus() && a && m && inside(m, a)); },
    // Escape counts when the dialog is gone or no longer modal; its handler may take a moment, so wait up to 500 ms.
    escaped: (id) => new Promise((done) => {
      const t0 = Date.now(), tick = () => {
        const m = roots.get(id), gone = !m || !m.isConnected || !m.checkVisibility({ checkVisibilityCSS: true }) || !m.matches(MODAL);
        gone || Date.now() - t0 > 500 ? done(gone) : setTimeout(tick, 50);
      };
      tick();
    }),
  };
})()`;

const KEY_NAMES: Record<Direction, string> = {
  forward: "Tab",
  backward: "Shift+Tab",
};

/** Evaluates an expression in the isolated world of the frame (where axe and the keyboard helpers live). */
type Evaluate = (expression: string) => Promise<unknown>;

/**
 * One Tab (or Shift+Tab) pass over the page: where focus was after each press, and the verdict of `judgeRun`.
 * `escapes` remembers, per modal dialog, whether Escape closed it in this view; the verdict holds for the backward pass.
 * A native modal <dialog> is never given a physical Escape (Chromium would not let a second one cancel it, and it
 * would close a dialog that refused the first): a cancelable `cancel` event stands in and nothing is closed.
 */
async function tabPass(
  page: Page,
  run: Evaluate,
  direction: Direction,
  steps: number,
  escapes: Map<number, boolean>,
) {
  // Focus goes to the frame so that the key presses reach the document; the marker sets where the order starts.
  await page.evaluate(`document.querySelector("iframe").focus()`);
  await run(`window.__designitKeys.start(${direction === "backward"})`);
  const states: TabState[] = [];
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press(KEY_NAMES[direction]);
    states.push((await run(`window.__designitKeys.state()`)) as TabState);
  }
  await run(`window.__designitKeys.finish()`);
  const suspect = suspectTrap(states);
  // A modal dialog the order visits holds focus on purpose: it is a trap only when Escape does not close it.
  const modal = suspect
    ? suspect.modal
    : states.flatMap((state) =>
        state.at === "element" && state.modal !== undefined
          ? [state.modal]
          : [],
      )[0];
  let unreached: number | undefined;
  let escaped: boolean | undefined;
  if (modal !== undefined) {
    escaped = escapes.get(modal);
    if (escaped === undefined) {
      const refuses = (await run(
        `window.__designitKeys.refusesCancel(${modal})`,
      )) as boolean | undefined;
      if (refuses !== undefined) escaped = !refuses;
      else {
        await run(`window.__designitKeys.focusModal(${modal})`);
        await page.keyboard.press("Escape");
        escaped = (await run(
          `window.__designitKeys.escaped(${modal})`,
        )) as boolean;
        if (escaped) {
          // A dialog that is gone (or no longer modal) must also let Tab reach what is outside it.
          await page.keyboard.press("Tab");
          escaped = (await run(
            `window.__designitKeys.left(${modal})`,
          )) as boolean;
        }
      }
      escapes.set(modal, escaped);
    }
  } else if (suspect && (suspect.kind === "cycle" || suspect.onDocument)) {
    // Whether the focus held is a trap depends on what it keeps from reaching.
    unreached = (await run(
      `window.__designitKeys.unreached(${JSON.stringify(
        states.flatMap((state) => (state.at === "element" ? [state.id] : [])),
      )})`,
    )) as number;
  }
  return judgeRun(direction, { states, unreached, escaped });
}

/** Tab forward, then Shift+Tab backward, over the document in its current view. */
async function probeKeyboard(
  page: Page,
  run: Evaluate,
  escapes: Map<number, boolean>,
): Promise<ViewA11yMeasurement["keyboard"]> {
  const { presses } = (await run(`window.__designitKeys.count()`)) as {
    focusable: number;
    presses: number;
  };
  const steps = Math.min(MAX_TAB_STEPS, presses + TAB_STEP_MARGIN);
  const forward = await tabPass(page, run, "forward", steps, escapes);
  const backward = await tabPass(page, run, "backward", steps, escapes);
  return {
    tabStops: forward.stops,
    tabStopsBackward: backward.stops,
    ...(presses + TAB_STEP_MARGIN > MAX_TAB_STEPS && { capped: true }),
    traps: [forward.trap, backward.trap].filter(
      (trap): trap is NonNullable<typeof trap> => trap !== undefined,
    ),
  };
}

/** The initial view: one scroll pass, then a fixed wait. */
const PREPARE_INITIAL = revealScript(
  `await new Promise((r) => setTimeout(r, ${SETTLE_MS}));`,
  SCROLL_STEP_MS,
);
/** Another view: switch by hash, wait for it to settle, one scroll pass, wait for it to settle again (each wait returns a `SettleWait`). */
const switchView = (route: string) =>
  switchViewScript(route, VIEW_QUIET_MS, VIEW_SETTLE_MAX_MS);
const PREPARE_VIEW = revealScript(
  `return settle(${VIEW_QUIET_MS}, ${VIEW_SETTLE_MAX_MS});`,
  SCROLL_STEP_MS,
);

/**
 * Checks a document at one frame width in every target view: loads it once in
 * a fresh page, then checks the initial view as is and switches to each other
 * view by hash. A target of `undefined` is a document without views.
 */
async function checkWidth(
  browser: Browser,
  document: string,
  width: ViewName,
  targets: (DeclaredView | undefined)[],
  axeSource: string,
  track: <C extends Closable>(item: C) => C,
): Promise<{ measurements: ViewA11yMeasurement[]; attempts: string[] }> {
  const context = track(
    await browser.newContext({
      viewport: VIEWS[width],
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
  await context.addInitScript(CSP_PROBE_SCRIPT);
  const page = await context.newPage();
  page.setDefaultTimeout(RENDER_TIMEOUT_MS);
  await page.setContent(hostPage(VIEWS[width].width, VIEWS[width].height));
  await page.evaluate(
    `new Promise((done) => { const f = document.querySelector("iframe"); f.onload = () => done(); f.srcdoc = ${JSON.stringify(document)}; })`,
  );
  const frame = await (await page
    .locator("iframe")
    .elementHandle())!.contentFrame();
  if (!frame) throw new Error("the document frame did not load");
  await frame.evaluate(FREEZE_MOTION_SCRIPT);
  // axe and the keyboard helpers run in an isolated world of the frame: they see the DOM but the document's own scripts cannot reach (or replace) them.
  const cdp = await context.newCDPSession(page);
  // The frame is the one the iframe element owns, not whichever frame comes first.
  const { result: iframe } = await cdp.send("Runtime.evaluate", {
    expression: `document.querySelector("iframe")`,
  });
  const { node } = await cdp.send("DOM.describeNode", {
    objectId: iframe.objectId!,
  });
  const { executionContextId: contextId } = await cdp.send(
    "Page.createIsolatedWorld",
    { frameId: node.frameId!, worldName: "designit-checks" },
  );
  const inWorld: Evaluate = async (expression) => {
    const result = await cdp.send("Runtime.evaluate", {
      expression,
      contextId,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description ??
          result.exceptionDetails.text,
      );
    return result.result.value;
  };
  await inWorld(axeSource);
  await inWorld(KEYS);
  const measurements: ViewA11yMeasurement[] = [];
  for (const [index, target] of targets.entries()) {
    let waits: SettleWait[] = [];
    if (index === 0) await frame.evaluate(PREPARE_INITIAL);
    else
      waits = [
        (await frame.evaluate(switchView(target!.route))) as SettleWait,
        (await frame.evaluate(PREPARE_VIEW)) as SettleWait,
      ];
    const violations = (await inWorld(AXE_RUN)) as AxeViolation[];
    for (const entry of (await frame.evaluate(
      `window.__csp || []`,
    )) as string[])
      attempts.add(entry);
    // Escape is judged again in every view: a dialog that closed in one view may refuse it in the next.
    const keyboard = await probeKeyboard(page, inWorld, new Map());
    // A view still changing when a settle wait gave up is checked as it stood, and flagged.
    measurements.push({
      violations,
      keyboard,
      ...(waits.some((wait) => wait.capped) && {
        unsettledMs: waits.reduce((sum, wait) => sum + wait.waited, 0),
      }),
    });
  }
  return {
    measurements,
    attempts: [...attempts]
      .filter((url) => !/^(data|about):/.test(url))
      .map((url) => url.slice(0, 120)),
  };
}

/** Checks every declared view (or the one state) of a document at both widths; the two widths run side by side. */
async function checkDocument(
  browser: Browser,
  id: string,
  document: string,
  views: DeclaredView[],
  axeSource: string,
  track: <C extends Closable>(item: C) => C,
): Promise<{ item: DocumentA11yMeasurements; attempts: string[] }> {
  const targets = views.length ? views : [undefined];
  const widths = Object.keys(VIEWS) as ViewName[];
  const results = await Promise.all(
    widths.map((width) =>
      checkWidth(browser, document, width, targets, axeSource, track),
    ),
  );
  const frames = (index: number) =>
    Object.fromEntries(
      widths.map((width, w) => [width, results[w]!.measurements[index]!]),
    ) as Record<ViewName, ViewA11yMeasurement>;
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
 * Composes, renders and checks the free proposals of a bundle (only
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
    /** Time budget of every document in ms (default: DOCUMENT_TIMEOUT_DEFAULT_MS plus A11Y_PER_VIEW_ALLOWANCE_MS for each view after the first). */
    timeoutMs?: number | undefined;
    /** Bound of the whole run in ms (default: the budgets plus RUN_SETUP_ALLOWANCE_MS, at most RUN_TIMEOUT_MAX_MS). */
    runTimeoutMs?: number | undefined;
    /** Replaces the default Chromium launch (the CLI passes one that names the install command when the browser is missing). */
    launch?: () => Promise<Browser>;
    /** The axe-core source to inject (the CLI passes the one embedded at build time; default: the installed devDependency). */
    axeSource?: string | undefined;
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
    throw new Error("The bundle needs at least one free proposal to check.");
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
  const axeSource = options.axeSource ?? installedAxeSource();
  // Each document's default budget grows with its views; --timeout-ms replaces it for every document.
  const budgets = composed.map(
    ({ views }) =>
      options.timeoutMs ??
      documentBudgetMs(views.length, A11Y_PER_VIEW_ALLOWANCE_MS),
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
    const items: DocumentA11yMeasurements[] = [];
    for (const [index, { id, document, views }] of composed.entries()) {
      const { ms, limit } = budget.next(budgets[index]);
      const started = Date.now();
      const outcome =
        ms > 0
          ? await runBounded(ms, (track) =>
              checkDocument(browser, id, document, views, axeSource, track),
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
      ...checkA11y(items),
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
    formatA11yReport(output),
    ...Object.entries(output.attempts).map(
      ([id, urls]) =>
        `Blocked requests (warning, the session blocks them too) in ${id}: ${urls.join(", ")}`,
    ),
    ...(output.skipped.length
      ? [`Not checked (no free document): ${output.skipped.join(", ")}`]
      : []),
    ...(output.focus !== undefined
      ? [
          `Checked only ${output.focus} (--proposal); the other proposals were not checked.`,
        ]
      : []),
  ].join("\n");
}

const usage = (script: string) =>
  `Usage: tsx scripts/${script} [--assets <dir>] [--proposal <id>] [--timeout-ms <ms>] [--json] < bundle.json`;
/** Parses the arguments after the script name; throws a `CheckUsageError` (the usage text, with the reason when there is one) on anything else. */
export function parseArguments(args: string[], script = "check-a11y.ts") {
  const parsed = parseCheckArguments(args, usage(script));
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
 * Returns the exit code instead of setting it: 0: no hard finding (warnings may exist), 1: a hard finding (a serious or critical axe violation, a keyboard trap, a document that timed out), 2: could not run (wrong arguments, unknown proposal, invalid bundle, no browser).
 */
export async function run(
  argv: string[],
  io: CheckIo,
  options: {
    launch?: () => Promise<Browser>;
    axeSource?: string;
    /** The entry file the usage text names (the standalone wrapper passes its own). */
    script?: string;
  } = {},
): Promise<number> {
  try {
    const { assetsDir, json, proposalId, timeoutMs } = parseArguments(
      argv,
      options.script,
    );
    const output = await checkBundle(
      await readBounded(io.stdin, MAX_BUNDLE_BYTES),
      {
        assetsDir,
        proposalId,
        timeoutMs,
        launch: options.launch,
        axeSource: options.axeSource,
      },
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

// `tsx scripts/check-a11y.ts` still runs the check. The built command marks its
// bundle (build-cli.mjs defines this), so under any file name it never starts here.
declare const __DESIGNIT_BUNDLED__: boolean | undefined;
const entry = process.argv[1];
if (
  typeof __DESIGNIT_BUNDLED__ === "undefined" &&
  entry &&
  import.meta.url === pathToFileURL(entry).href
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
